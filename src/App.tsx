import React, { useState, useEffect, useRef } from 'react';
import { User, VideoState, ChatMessage, RoomState } from './types';
import CreateJoinRoom from './components/CreateJoinRoom';
import VideoPlayer from './components/VideoPlayer';
import SidebarChat from './components/SidebarChat';
import { EmojiReactions, EmojiReactionsRef } from './components/EmojiReactions';
import { LogOut, Copy, Check, AlertCircle } from 'lucide-react';

export default function App() {
  // Auth & Routing States
  const [joined, setJoined] = useState(false);
  const [roomId, setRoomId] = useState('');
  const [nickname, setNickname] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [isHost, setIsHost] = useState(false);

  // Sync Room Data
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [videoState, setVideoState] = useState<VideoState>({
    videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
    videoType: 'demo',
    title: 'FIFA World Cup 2026 Promo Trailer',
    playing: false,
    currentTime: 0,
    updatedAt: Date.now(),
    senderId: '',
  });
  const [sharedControls, setSharedControls] = useState(true);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  
  // Copy Link State
  const [copied, setCopied] = useState(false);

  // WebRTC Media Sharing States
  const [isCamOn, setIsCamOn] = useState(false);
  const [isMicOn, setIsMicOn] = useState(false);
  const [localCameraStream, setLocalCameraStream] = useState<MediaStream | null>(null);
  const [localScreenShareStream, setLocalScreenShareStream] = useState<MediaStream | null>(null);

  // Remote streams maps mapped by peer/user id
  const [remoteCameraStreams, setRemoteCameraStreams] = useState<Map<string, MediaStream>>(new Map());
  const [remoteScreenShareStreams, setRemoteScreenShareStreams] = useState<Map<string, MediaStream>>(new Map());

  const socketRef = useRef<WebSocket | null>(null);
  const reactionsRef = useRef<EmojiReactionsRef>(null);
  const userIdRef = useRef<string>('');

  // WebRTC Peers References
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());

  // Keep references to prevent stale closures in WebSocket and WebRTC callbacks
  const localCameraStreamRef = useRef<MediaStream | null>(null);
  const localScreenShareStreamRef = useRef<MediaStream | null>(null);
  const currentUserRef = useRef<User | null>(null);
  const nicknameRef = useRef<string>('');
  const avatarUrlRef = useRef<string>('');
  const isHostRef = useRef<boolean>(false);
  const sharedControlsRef = useRef<boolean>(true);
  const candidateQueueRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());

  useEffect(() => { localCameraStreamRef.current = localCameraStream; }, [localCameraStream]);
  useEffect(() => { localScreenShareStreamRef.current = localScreenShareStream; }, [localScreenShareStream]);
  useEffect(() => { currentUserRef.current = currentUser; }, [currentUser]);
  useEffect(() => { nicknameRef.current = nickname; }, [nickname]);
  useEffect(() => { avatarUrlRef.current = avatarUrl; }, [avatarUrl]);
  useEffect(() => { isHostRef.current = isHost; }, [isHost]);
  useEffect(() => { sharedControlsRef.current = sharedControls; }, [sharedControls]);

  // Handle Join Lobby
  const handleJoinLobby = (targetRoomId: string, name: string, targetAvatarUrl: string, createNew: boolean) => {
    setRoomId(targetRoomId);
    setNickname(name);
    setAvatarUrl(targetAvatarUrl);
    setIsHost(createNew);
    setJoined(true);

    // Automatically update the browser URL to contain the roomId as a query param
    const currentUrl = new URL(window.location.href);
    currentUrl.searchParams.set('room', targetRoomId);
    window.history.replaceState({}, '', currentUrl.toString());
  };

  // Sync clipboard room copy
  const handleCopyInviteLink = () => {
    const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${roomId}`;
    navigator.clipboard.writeText(inviteUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  // Renegotiate all peer connections to update added/removed tracks
  const renegotiateAll = () => {
    peersRef.current.forEach((pc, targetUserId) => {
      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .then(() => {
          sendSocketEvent('signal', {
            targetId: targetUserId,
            signal: pc.localDescription,
          });
        })
        .catch((err) => console.error(`Error renegotiating peer ${targetUserId}:`, err));
    });
  };

  // Centralized local media stream and WebRTC track management
  const updateLocalMediaStream = async (nextCamOn: boolean, nextMicOn: boolean) => {
    // If we don't need either, we should stop everything
    if (!nextCamOn && !nextMicOn) {
      if (localCameraStream) {
        localCameraStream.getTracks().forEach((track) => track.stop());
      }
      setLocalCameraStream(null);
      setIsCamOn(false);
      setIsMicOn(false);
      updateLocalUserState({ isCamSharing: false, isMuted: true, cameraStreamId: undefined });
      
      // Remove all tracks from peers
      peersRef.current.forEach((pc) => {
        pc.getSenders().forEach((sender) => {
          if (sender.track && !sender.track.label.includes('screen')) {
            try { pc.removeTrack(sender); } catch (e) {}
          }
        });
      });
      setTimeout(() => renegotiateAll(), 200);
      return;
    }

    try {
      const constraints: MediaStreamConstraints = {};
      if (nextCamOn) {
        constraints.video = { width: 320, height: 240, frameRate: 15 };
      } else {
        constraints.video = false;
      }
      if (nextMicOn) {
        constraints.audio = true;
      } else {
        constraints.audio = false;
      }

      const stream = await navigator.mediaDevices.getUserMedia(constraints);

      // Stop old tracks to avoid resource leaks
      if (localCameraStream) {
        localCameraStream.getTracks().forEach((track) => track.stop());
      }

      setLocalCameraStream(stream);
      setIsCamOn(nextCamOn);
      setIsMicOn(nextMicOn);
      updateLocalUserState({
        isCamSharing: nextCamOn,
        isMuted: !nextMicOn,
        cameraStreamId: stream.id
      });

      // Update tracks on all active peer connections
      peersRef.current.forEach((pc) => {
        // First remove any existing cam/mic tracks
        pc.getSenders().forEach((sender) => {
          if (sender.track && !sender.track.label.includes('screen')) {
            try { pc.removeTrack(sender); } catch (e) {}
          }
        });
        // Add new tracks
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
      });

      setTimeout(() => renegotiateAll(), 200);

    } catch (err) {
      console.warn("Could not retrieve media tracks with constraints:", err);
      // Fallback: update local state only
      setIsCamOn(nextCamOn);
      setIsMicOn(nextMicOn);
      updateLocalUserState({
        isCamSharing: nextCamOn,
        isMuted: !nextMicOn,
        cameraStreamId: nextCamOn ? 'simulated_cam_id' : undefined
      });
    }
  };

  // Toggle Camera
  const handleToggleCam = async () => {
    await updateLocalMediaStream(!isCamOn, isMicOn);
  };

  // Toggle Microphone
  const handleToggleMic = async () => {
    await updateLocalMediaStream(isCamOn, !isMicOn);
  };

  // Toggle Screen Cast Sharing on principal window
  const handleToggleScreenShare = async () => {
    try {
      const isCurrentlyScreenSharing = currentUser?.isScreenSharing;
      if (isCurrentlyScreenSharing) {
        if (localScreenShareStream) {
          localScreenShareStream.getTracks().forEach(t => t.stop());
        }
        setLocalScreenShareStream(null);
        updateLocalUserState({ isScreenSharing: false, screenStreamId: undefined });
        
        // Let peers know
        updateScreenShareToPeers(null);
      } else {
        // Start screen grab
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true
        });
        setLocalScreenShareStream(stream);
        updateLocalUserState({ isScreenSharing: true, screenStreamId: stream.id });

        // Auto-stop monitor
        stream.getVideoTracks()[0].onended = () => {
          setLocalScreenShareStream(null);
          updateLocalUserState({ isScreenSharing: false, screenStreamId: undefined });
          updateScreenShareToPeers(null);
        };

        // Stream screen grab track coordinates across peer groups
        updateScreenShareToPeers(stream);
      }
    } catch (err) {
      console.warn("Screen grab media error. Check secure protocol HTTPS or browser permission:", err);
      // Mock Screen Share transition as highly-interactive fallback
      const mockState = !currentUser?.isScreenSharing;
      updateLocalUserState({ isScreenSharing: mockState, screenStreamId: mockState ? 'simulated_screen_id' : undefined });
    }
  };

  // Relay screen share tracks to all connected WebRTC connections
  const updateScreenShareToPeers = (stream: MediaStream | null) => {
    peersRef.current.forEach((pc) => {
      // Find and remove old video or audio sender containing screen
      pc.getSenders().forEach((sender) => {
        if (sender.track) {
          const isCamTrack = localCameraStream && localCameraStream.getTracks().includes(sender.track);
          if (!isCamTrack) {
            try { pc.removeTrack(sender); } catch (e) {}
          }
        }
      });
      // Add new if provided
      if (stream) {
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
      }
    });

    // Trigger renegotiation
    setTimeout(() => renegotiateAll(), 200);
  };

  // Update localized metadata with user-media status changes
  const updateLocalUserState = (updates: Partial<User>) => {
    if (!currentUser) return;
    const updatedUser = { ...currentUser, ...updates };
    setCurrentUser(updatedUser);

    setUsers((prev) => prev.map((u) => (u.id === currentUser.id ? { ...u, ...updates } : u)));

    // Emit state updating package to server
    sendSocketEvent('user-media-state', updates);
  };

  // Helper WS communications
  const sendSocketEvent = (type: string, payload: any) => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ type, payload }));
    }
  };

  // Peer Connection WebRTC Orchestration
  const createPeerConnection = (targetUserId: string, initiateOffer: boolean): RTCPeerConnection => {
    // If peer connection already exists, reuse it
    if (peersRef.current.has(targetUserId)) {
      return peersRef.current.get(targetUserId)!;
    }

    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ],
    });

    peersRef.current.set(targetUserId, pc);

    // Relay local tracks
    const activeCameraStream = localCameraStreamRef.current;
    if (activeCameraStream) {
      activeCameraStream.getTracks().forEach((track) => {
        pc.addTrack(track, activeCameraStream);
      });
    }
    const activeScreenShareStream = localScreenShareStreamRef.current;
    if (activeScreenShareStream) {
      activeScreenShareStream.getTracks().forEach((track) => {
        pc.addTrack(track, activeScreenShareStream);
      });
    }

    // Capture candidates and send to target
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendSocketEvent('signal', {
          targetId: targetUserId,
          signal: { candidate: event.candidate },
        });
      }
    };

    // Receive streaming tracks using highly reliable track count and ID/label signatures
    pc.ontrack = (event) => {
      const [remoteStream] = event.streams;
      if (!remoteStream) return;
      
      setUsers((currentUsers) => {
        const senderObj = currentUsers.find((u) => u.id === targetUserId);
        
        // Let's identify the stream:
        const hasVideo = remoteStream.getVideoTracks().length > 0;
        const videoTrackType = remoteStream.getVideoTracks()[0]?.label || '';
        
        // Check if matching screen share patterns
        const isScreen = (
          (senderObj?.screenStreamId && remoteStream.id === senderObj.screenStreamId) ||
          (senderObj?.isScreenSharing && remoteStream.id !== senderObj?.cameraStreamId) ||
          (videoTrackType.toLowerCase().includes('screen') || videoTrackType.toLowerCase().includes('window'))
        );
        
        if (hasVideo && isScreen) {
          setRemoteScreenShareStreams((prev) => {
            const next = new Map(prev);
            next.set(targetUserId, remoteStream);
            return next;
          });
        } else {
          setRemoteCameraStreams((prev) => {
            const next = new Map(prev);
            next.set(targetUserId, remoteStream);
            return next;
          });
        }
        return currentUsers;
      });
    };

    // Connection renegotiation flow
    if (initiateOffer) {
      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .then(() => {
          sendSocketEvent('signal', {
            targetId: targetUserId,
            signal: pc.localDescription,
          });
        })
        .catch((err) => console.error('Error creating RTC offer:', err));
    }

    return pc;
  };

  // Connect to WS backend on Joined
  useEffect(() => {
    if (!joined || !roomId) return;

    let isMounted = true;
    let socket: WebSocket | null = null;
    let reconnectTimeout: any = null;

    const connect = () => {
      if (!isMounted) return;

      // Resolve protocol
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}`;
      
      socket = new WebSocket(wsUrl);
      socketRef.current = socket;

      socket.onopen = () => {
        console.log('Real-time synchronization channel online.');
        // Send initial join-room trigger, conveying preferred userId if we are reconnecting
        if (socket && socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({
            type: 'join-room',
            payload: {
              roomId,
              name: nickname,
              avatarUrl,
              isHost,
              userId: userIdRef.current || undefined,
            },
          }));
        }
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          const { type, payload } = data;

          if (type === 'ping') {
            // Heartbeat check; reply with pong to keep connection alive
            if (socket && socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify({ type: 'pong' }));
            }
            return;
          }

          switch (type) {
            case 'room-state': {
              const room: RoomState = payload;
              setUsers(room.users);
              setSharedControls(room.sharedControls);
              setVideoState(room.videoState);
              // Identify self
              const me = room.users.find((u) => u.name === nickname);
              if (me) {
                setCurrentUser(me);
                setIsHost(me.isHost);
                userIdRef.current = me.id; // Store for persistent reconnects
              }
              break;
            }

            case 'user-joined': {
              const { user } = payload;
              setUsers((prev) => {
                // Avoid duplicates
                if (prev.some((u) => u.id === user.id)) return prev;
                return [...prev, user];
              });

              // Set up WebRTC connection channel with the newly joined attendee
              createPeerConnection(user.id, true);
              break;
            }

            case 'user-left': {
              const { userId } = payload;
              setUsers((prev) => prev.filter((u) => u.id !== userId));
              
              // Clean up RTC peer connection
              if (peersRef.current.has(userId)) {
                peersRef.current.get(userId)?.close();
                peersRef.current.delete(userId);
              }
              setRemoteCameraStreams((prev) => {
                const next = new Map(prev);
                next.delete(userId);
                return next;
              });
              setRemoteScreenShareStreams((prev) => {
                const next = new Map(prev);
                next.delete(userId);
                return next;
              });
              break;
            }

            case 'chat-message': {
              const msg: ChatMessage = payload;
              setChatMessages((prev) => [...prev, msg]);
              break;
            }

            case 'video-state-change': {
              const updState: VideoState = payload;
              setVideoState(updState);
              break;
            }

            case 'shared-controls-change': {
              setSharedControls(payload.sharedControls);
              break;
            }

            case 'typing-state': {
              const { userId, isTyping } = payload;
              setTypingUsers((prev) => {
                if (isTyping) {
                  if (prev.includes(userId)) return prev;
                  return [...prev, userId];
                } else {
                  return prev.filter((id) => id !== userId);
                }
              });
              break;
            }

            case 'user-media-state': {
              const { userId, ...updates } = payload;
              setUsers((prev) => {
                const nextUsers = prev.map((u) => (u.id === userId ? { ...u, ...updates } : u));
                
                if (updates.isScreenSharing === false) {
                  setRemoteScreenShareStreams((prevStreams) => {
                    const nextStreams = new Map(prevStreams);
                    nextStreams.delete(userId);
                    return nextStreams;
                  });
                }
                return nextUsers;
              });
              break;
            }

            case 'signal': {
              const { senderId, signal } = payload;
              const pc = createPeerConnection(senderId, false);

              if (signal.candidate) {
                if (pc.remoteDescription && pc.remoteDescription.type) {
                  pc.addIceCandidate(new RTCIceCandidate(signal.candidate)).catch((err) =>
                    console.error('Failure adding candidate:', err)
                  );
                } else {
                  if (!candidateQueueRef.current.has(senderId)) {
                    candidateQueueRef.current.set(senderId, []);
                  }
                  candidateQueueRef.current.get(senderId)!.push(signal.candidate);
                }
              } else {
                pc.setRemoteDescription(new RTCSessionDescription(signal))
                  .then(() => {
                    // Drain any queued ICE candidates for this peer connection
                    const queue = candidateQueueRef.current.get(senderId) || [];
                    queue.forEach((cand) => {
                      pc.addIceCandidate(new RTCIceCandidate(cand)).catch((err) =>
                        console.error('Error adding queued candidate:', err)
                      );
                    });
                    candidateQueueRef.current.set(senderId, []);

                    if (signal.type === 'offer') {
                      return pc.createAnswer()
                        .then((answer) => pc.setLocalDescription(answer))
                        .then(() => {
                          sendSocketEvent('signal', {
                            targetId: senderId,
                            signal: pc.localDescription,
                          });
                        });
                    }
                  })
                  .catch((err) => console.error('Error handling remote signals:', err));
              }
              break;
            }

            case 'floating-reaction': {
              const { label } = payload;
              
              // Randomize position based on unique offset
              const leftOffset = 20 + Math.random() * 60;
              reactionsRef.current?.addFloatingReaction(label, leftOffset);
              break;
            }
          }
        } catch (err) {
          console.error('Error in WebSocket parsing:', err);
        }
      };

      socket.onclose = () => {
        console.log('Real-time synchronization socket terminated. Reconnecting in 3 seconds...');
        if (isMounted) {
          reconnectTimeout = setTimeout(() => {
            connect();
          }, 3000); // Trigger auto-reconnect after 3 seconds
        }
      };

      socket.onerror = (err) => {
        console.error('WebSocket connection error encountered:', err);
        socket?.close();
      };
    };

    connect();

    // Clean up connections on component unmount
    return () => {
      isMounted = false;
      if (socket) {
        socket.close();
      }
      if (reconnectTimeout) {
        clearTimeout(reconnectTimeout);
      }
      peersRef.current.forEach((pc) => pc.close());
      peersRef.current.clear();
      if (localCameraStream) {
        localCameraStream.getTracks().forEach((t) => t.stop());
      }
      if (localScreenShareStream) {
        localScreenShareStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [joined, roomId]);

  // Handle Playback controllers change
  const handleVideoStateChange = (nextState: Partial<VideoState>) => {
    const updated = { ...nextState, updatedAt: Date.now() };
    setVideoState((prev) => ({ ...prev, ...updated }));
    sendSocketEvent('video-state-change', updated);
  };

  // Post text message to chat stands
  const handleSendMessage = (content: string) => {
    sendSocketEvent('chat-message', { content });
  };

  // Broadcaster float emoji reacting event
  const handleSendReaction = (emoji: string) => {
    // Render locally immediately
    reactionsRef.current?.addFloatingReaction(emoji);
    
    // Broadcast to server
    sendSocketEvent('floating-reaction', {
      label: emoji,
      x: 50 + Math.random() * 30,
      y: 100,
    });
  };

  // Broadcast user currently typing status
  const handleTyping = (isTyping: boolean) => {
    sendSocketEvent('typing-state', { isTyping });
  };

  // Change room controls permission
  const handleToggleRoomControls = () => {
    if (!isHost) return;
    const nextControls = !sharedControls;
    setSharedControls(nextControls);
    sendSocketEvent('shared-controls-change', { sharedControls: nextControls });
  };

  // Exit Room back to main menu
  const handleLeaveRoom = () => {
    if (window.confirm("Do you want to leave of this synchronized watch stand?")) {
      setJoined(false);
      setUsers([]);
      setCurrentUser(null);
      setChatMessages([]);
      window.location.search = ''; // Strip URL search query
    }
  };

  const activeScreenShareUser = users.find((u) => u.isScreenSharing && u.id !== currentUser?.id) || (currentUser?.isScreenSharing ? currentUser : null);

  const activeScreenShareStream = activeScreenShareUser
    ? (activeScreenShareUser.id === currentUser?.id ? localScreenShareStream : remoteScreenShareStreams.get(activeScreenShareUser.id) || null)
    : null;

  if (!joined) {
    return <CreateJoinRoom onJoin={handleJoinLobby} />;
  }

  return (
    <div className="min-h-screen bg-black text-zinc-100 flex flex-col selection:bg-emerald-600 selection:text-white" id="watchparty-stand">
      
      {/* Delicate ambient noise background overlay */}
      <div className="absolute top-0 right-1/4 w-[450px] h-[350px] bg-zinc-900/40 rounded-full blur-[100px] pointer-events-none"></div>
      <div className="absolute top-12 left-1/3 w-[300px] h-[300px] bg-emerald-950/5 rounded-full blur-[100px] pointer-events-none"></div>

      {/* STADIUM TOP BAR */}
      <header className="bg-zinc-950 border-b border-zinc-900 px-4 md:px-6 py-3 relative z-20 shadow-xl" id="header-bar">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row gap-3 justify-between items-center">
          
          {/* Logo Name & Live Status Badge */}
          <div className="flex items-center gap-3">
            <div className="p-2 rounded bg-zinc-900 border border-zinc-800 text-emerald-400 font-bold select-none text-xs">
              ⚽
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xs uppercase font-black tracking-widest text-zinc-100 font-display">
                  FIFA watch stands
                </h1>
                <span className="text-[9px] bg-emerald-950/50 text-emerald-400 border border-emerald-900/30 font-bold font-mono px-2 py-0.5 rounded uppercase flex items-center gap-1.5">
                  <span className="w-1 h-1 bg-emerald-400 rounded-full animate-pulse"></span> SYSTEM OK
                </span>
              </div>
              <p className="text-[10px] text-zinc-500 font-mono tracking-tight">STADIUM MULTICAST SESSION LIVE</p>
            </div>
          </div>

          {/* Lobby Sync & Actions */}
          <div className="flex flex-wrap items-center gap-2 md:gap-4 justify-center md:justify-end">
            
            {/* Control Permissions Toggle (Host Only) */}
            {isHost ? (
              <button
                onClick={handleToggleRoomControls}
                className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider py-1.5 px-3 bg-zinc-900 border border-zinc-800 rounded text-zinc-450 hover:text-white hover:bg-zinc-800 cursor-pointer"
                title="Toggle who can play/pause stream"
                id="lock-toggle"
              >
                {sharedControls ? '🔓 Shared Controls' : '🔒 Host Controls'}
              </button>
            ) : (
              <span className="text-[9px] px-2.5 py-1.5 rounded bg-zinc-900 text-zinc-500 font-mono font-bold uppercase tracking-wider border border-zinc-850 select-none text-center">
                {sharedControls ? '🔓 Friend controls on' : '🔒 Host restricted controls'}
              </span>
            )}

            {/* Stadium Code Sharing Link Button */}
            <div className="flex items-center bg-zinc-900 border border-zinc-850 rounded p-1" id="sharebox">
              <span className="text-[10px] font-mono text-zinc-400 px-2 font-bold select-all truncate max-w-[120px]">
                {roomId}
              </span>
              <button
                onClick={handleCopyInviteLink}
                className="p-1.5 rounded bg-zinc-800 text-zinc-100 hover:bg-zinc-700 active:scale-95 transition-all outline-none font-bold uppercase tracking-wide flex items-center gap-1 text-[10px] cursor-pointer"
                title="Copy share link"
                id="copy-invite-link"
              >
                {copied ? <Check size={10} className="text-emerald-400" /> : <Copy size={10} />}
                <span>{copied ? 'Copied' : 'Invite'}</span>
              </button>
            </div>

            {/* Leave Room Button */}
            <button
              onClick={handleLeaveRoom}
              className="p-2 bg-red-955/20 hover:bg-zinc-900 border border-red-900/30 text-red-400 hover:text-red-300 rounded text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer"
              title="Exit watch party"
              id="exit-lobby-btn"
            >
              <LogOut size={11} />
              <span className="hidden sm:inline">Exit Stand</span>
            </button>
          </div>

        </div>
      </header>

      {/* MAIN WATCH PARTY PANELS GRID */}
      <main className="flex-1 w-full max-w-7xl mx-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 relative z-10" id="cinema-frame">
        
        {/* LEFT COMPONENT: STYLISH CINEMA STREAM SCREEN */}
        <div className="lg:col-span-8 flex flex-col gap-4 h-full min-h-[350px] lg:min-h-0 relative" id="left-cinema-column">
          
          <div className="flex-1 relative rounded-xl overflow-hidden shadow-2xl">
            <VideoPlayer
              videoState={videoState}
              currentUser={currentUser}
              usersInRoom={users}
              sharedControls={sharedControls}
              onVideoStateChange={handleVideoStateChange}
              screenShareStream={activeScreenShareStream}
              remoteScreenShareUser={activeScreenShareUser}
            />
            
            {/* FLOATING DRIVEN EMOJI OVERLAYS */}
            <EmojiReactions ref={reactionsRef} />
          </div>

          {/* Quick Instructions / Guidance Box */}
          <div className="bg-zinc-950/40 border border-zinc-900 p-3.5 rounded text-[10px] text-zinc-500 font-mono flex items-center gap-2" id="footer-assistance">
            <AlertCircle className="text-emerald-500 shrink-0" size={12} />
            <span>
              <strong>ADMIN STRAP:</strong> Toggle <strong>Camera</strong> to join video stands. Click <strong>Invite</strong> to copy the passkey and share with friends to experience synced watching streams together.
            </span>
          </div>

        </div>

        {/* RIGHT COMPONENT: STAND CHAT & FACE VIDEOS */}
        <div className="lg:col-span-4 h-[600px] lg:h-auto min-h-[450px]" id="right-sidebar-column">
          <SidebarChat
            roomId={roomId}
            users={users}
            currentUser={currentUser}
            chatMessages={chatMessages}
            onSendMessage={handleSendMessage}
            typingUsers={typingUsers}
            onTyping={handleTyping}
            onSendReaction={handleSendReaction}
            localCameraStream={localCameraStream}
            isCamOn={isCamOn}
            isMicOn={isMicOn}
            onToggleCam={handleToggleCam}
            onToggleMic={handleToggleMic}
            onToggleScreenShare={handleToggleScreenShare}
            remoteCameraStreams={remoteCameraStreams}
          />
        </div>

      </main>

    </div>
  );
}
