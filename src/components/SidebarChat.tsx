import React, { useState, useEffect, useRef } from 'react';
import { User, ChatMessage } from '../types';
import { Send, Camera, Mic, MicOff, Tv, VideoOff, Sparkles, Users } from 'lucide-react';

interface SidebarChatProps {
  roomId: string;
  users: User[];
  currentUser: User | null;
  chatMessages: ChatMessage[];
  onSendMessage: (content: string, reactionType?: string) => void;
  typingUsers: string[];
  onTyping: (isTyping: boolean) => void;
  onSendReaction: (emoji: string) => void;
  
  // Media controls (Cam / Mic toggle from main deck)
  localCameraStream: MediaStream | null;
  isCamOn: boolean;
  isMicOn: boolean;
  onToggleCam: () => void;
  onToggleMic: () => void;
  onToggleScreenShare: () => void;
  
  // Remote user camera track streams mapping
  remoteCameraStreams: Map<string, MediaStream>;
}

export default function SidebarChat({
  roomId,
  users,
  currentUser,
  chatMessages,
  onSendMessage,
  typingUsers,
  onTyping,
  onSendReaction,
  
  localCameraStream,
  isCamOn,
  isMicOn,
  onToggleCam,
  onToggleMic,
  onToggleScreenShare,
  
  remoteCameraStreams,
}: SidebarChatProps) {
  const [chatInput, setChatInput] = useState('');
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Auto scroll to latest message when updated
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setChatInput(e.target.value);
    
    // Typing indicator flow
    onTyping(true);
    
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
    }
    
    typingTimerRef.current = setTimeout(() => {
      onTyping(false);
    }, 1500);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;

    onSendMessage(chatInput.trim());
    setChatInput('');
    onTyping(false);
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
    }
  };

  const handleEmojiClick = (emoji: string) => {
    onSendReaction(emoji);
  };

  // Convert current typing users array to a human-readable sentence
  const getTypingSentence = () => {
    const activeTyping = typingUsers.filter(uid => uid !== currentUser?.id);
    if (activeTyping.length === 0) return '';
    
    const names = activeTyping.map(uid => users.find(u => u.id === uid)?.name || 'Someone');
    if (names.length === 1) return `${names[0]} is typing...`;
    if (names.length === 2) return `${names[0]} and ${names[1]} are typing...`;
    return `${names.length} friends are typing...`;
  };

  // Ref hook to map local capture webcam video element
  const localVideoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (localVideoRef.current && localCameraStream && isCamOn) {
      localVideoRef.current.srcObject = localCameraStream;
    }
  }, [localCameraStream, isCamOn]);

  // Predefined cool emojis
  const EMOJI_PILLS = ['⚽', '🔥', '❤️', '👏', '🏆', '👀'];

  return (
    <div className="flex flex-col h-full bg-zinc-950 text-zinc-100 border border-zinc-800 rounded-xl overflow-hidden shadow-2xl" id="sidebar-panel">
      
      {/* 2x2 Webcam / Presence Grid on top */}
      <div className="p-3 bg-zinc-900 border-b border-zinc-800" id="webcam-grid-container">
        <div className="flex justify-between items-center mb-2 px-1">
          <span className="text-[10px] uppercase font-black tracking-widest text-zinc-400 flex items-center gap-1.5 font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            Watch stands ({users.length})
          </span>
          <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest font-bold">
            ROOM: {roomId}
          </span>
        </div>

        {/* 2x2 camera stand grid */}
        <div className="grid grid-cols-2 gap-2" id="facecam-match-box">
          {/* We show up to 4 video card spaces to perfectly match the design mockup */}
          {Array.from({ length: 4 }).map((_, index) => {
            const user = users[index];
            
            if (!user) {
              // Placeholder for empty seat
              return (
                <div 
                  key={`vacant-${index}`}
                  className="aspect-video bg-zinc-950/40 border border-dashed border-zinc-800 rounded flex flex-col justify-center items-center text-center p-2 text-zinc-600 transition-all hover:bg-zinc-900/40"
                >
                  <Users className="opacity-10 mb-1" size={14} />
                  <span className="text-[8px] font-mono tracking-widest uppercase opacity-45">EMPTY SEAT</span>
                </div>
              );
            }

            const isMe = user.id === currentUser?.id;
            const remoteCamStream = remoteCameraStreams.get(user.id);
            const showRealCam = (isMe && isCamOn && localCameraStream) || (!isMe && user.isCamSharing && remoteCamStream);

            return (
              <div
                key={user.id}
                className="aspect-video bg-zinc-900 border border-zinc-800 rounded overflow-hidden relative group shadow shadow-black flex flex-col items-center justify-center"
                style={{ outline: isMe ? "1px solid rgba(16, 185, 129, 0.2)" : "none" }}
              >
                {/* VIDEO OR WAVEFORM STREAM AREA */}
                {showRealCam ? (
                  isMe ? (
                    <video
                      ref={localVideoRef}
                      className="w-full h-full object-cover scale-x-[-1]"
                      autoPlay
                      playsInline
                      muted
                    />
                  ) : (
                    <video
                      ref={el => {
                        if (el && remoteCamStream) {
                          el.srcObject = remoteCamStream;
                          el.play().catch(e => console.log("Stream video error:", e));
                        }
                      }}
                      className="w-full h-full object-cover"
                      autoPlay
                      playsInline
                    />
                  )
                ) : (
                  // BEAUTIFUL HIGH-FIDELITY LIVE RECONSTRUCTED AVATAR (FALLBACK SIMULATOR)
                  <div className="w-full h-full flex flex-col items-center justify-center p-3 relative bg-gradient-to-b from-zinc-900 to-zinc-950">
                    {/* Simulated pulse wave background when sound would be relayed */}
                    {(!user.isMuted) && (
                      <div className="absolute inset-0 bg-emerald-500/5 animate-pulse rounded-full blur-xl"></div>
                    )}
                    
                    <img
                      src={user.avatarUrl}
                      alt={user.name}
                      className="w-9 h-9 rounded-full bg-zinc-950 border border-zinc-800 shadow-md transform group-hover:scale-105 transition-all"
                      referrerPolicy="no-referrer"
                    />

                    {/* Microphone Sound wave dynamic indicator */}
                    {!user.isMuted ? (
                      <div className="flex gap-0.5 mt-2 h-3 items-end">
                        <div className="w-[2px] bg-emerald-400 rounded-full animate-[bounce_1.2s_infinite]"></div>
                        <div className="w-[2px] bg-zinc-600 rounded-full animate-[bounce_0.8s_infinite_delay-100]"></div>
                        <div className="w-[2px] bg-emerald-400 rounded-full animate-[bounce_1.5s_infinite_delay-200]"></div>
                        <div className="w-[2px] bg-zinc-600 rounded-full animate-[bounce_1s_infinite_delay-300]"></div>
                      </div>
                    ) : (
                      <span className="text-[7px] text-zinc-600 font-mono tracking-widest mt-1 uppercase font-bold">MUTED</span>
                    )}
                  </div>
                )}

                {/* Outer Status tags */}
                <div className="absolute inset-x-0 bottom-0 bg-black/75 backdrop-blur-[1px] px-2 py-0.5 flex justify-between items-center z-10" id="name-tag-bar">
                  <span className="text-[10px] font-bold truncate max-w-[80px]" style={{ color: user.color }}>
                    {user.name} {isMe ? '(You)' : ''}
                  </span>
                  
                  {/* Status icons badge */}
                  <div className="flex gap-1 items-center">
                    {user.isHost && (
                      <span className="text-[7px] bg-emerald-600 text-white font-extrabold px-1 py-px rounded uppercase scale-[0.85]" title="Referee Stand Host">
                        HOST
                      </span>
                    )}
                    {user.isMuted && (
                      <MicOff size={9} className="text-red-400" />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* QUICK WEBCAM CAPTURE WORKBAR (Under webcam grid) */}
      <div className="bg-zinc-950 px-3 py-2 border-b border-zinc-900 flex justify-around items-center" id="media-capture-dashboard">
        <button
          onClick={onToggleCam}
          className={`flex-1 mx-1 flex items-center justify-center gap-1 py-2 rounded text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-all ${
            isCamOn 
              ? 'bg-emerald-600 text-white shadow hover:bg-emerald-500' 
              : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-white border border-zinc-800'
          }`}
          title="Turn Camera On/Off"
          id="camera-stream-toggler"
        >
          {isCamOn ? <Camera size={12} /> : <VideoOff size={12} />}
          <span>Camera</span>
        </button>

        <button
          onClick={onToggleMic}
          className={`flex-1 mx-1 flex items-center justify-center gap-1 py-2 rounded text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-all ${
            isMicOn 
              ? 'bg-emerald-600 text-white shadow hover:bg-emerald-500' 
              : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-white border border-zinc-800'
          }`}
          title="Toggle Mic Audio"
          id="mic-stream-toggler"
        >
          {isMicOn ? <Mic size={12} /> : <MicOff size={12} />}
          <span>Mic</span>
        </button>

        <button
          onClick={onToggleScreenShare}
          className={`flex-1 mx-1 flex items-center justify-center gap-1 py-2 rounded text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-all ${
            currentUser?.isScreenSharing
              ? 'bg-red-700 text-white shadow hover:bg-red-600'
              : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-white border border-zinc-800'
          }`}
          title="Share screen to stand"
          id="screen-sharing-toggler"
        >
          <Tv size={12} />
          <span>Cast Stand</span>
        </button>
      </div>

      {/* CHAT MESSAGES PANEL */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 flex flex-col justify-between min-h-[180px]" id="scrolling-chat-board">
        
        {/* Messages list context */}
        <div className="flex-1 space-y-3 overflow-y-auto pr-1" id="chat-scroller">
          {chatMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-zinc-500 p-4 mt-6">
              <Sparkles className="text-emerald-500 opacity-20 mb-1.5 animate-pulse" size={20} />
              <p className="text-[10px] font-mono uppercase tracking-widest opacity-70">Watch Stand Chat</p>
              <p className="text-[9px] text-zinc-600 mt-1">Direct messaging and crowd triggers stack here.</p>
            </div>
          ) : (
            chatMessages.map((msg) => {
              if (msg.isSystem) {
                return (
                  <div key={msg.id} className="text-center py-1 flex justify-center items-center">
                    <span className="text-[9px] font-mono tracking-wider px-2.5 py-1 rounded bg-zinc-900 border border-zinc-850 text-emerald-400 max-w-full truncate uppercase">
                      ⚽ {msg.content}
                    </span>
                  </div>
                );
              }

              const isMe = msg.userId === currentUser?.id;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col max-w-[85%] ${isMe ? 'ml-auto items-end' : 'mr-auto items-start'}`}
                >
                  <div className="flex items-center gap-1 mb-0.5">
                    <span 
                      className="text-[10px] font-bold" 
                      style={{ color: msg.userColor || '#10b981' }}
                    >
                      {msg.userName}
                    </span>
                    <span className="text-[8px] text-zinc-600 font-mono">
                      {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div 
                    className={`px-3 py-2 rounded text-xs break-all shadow-md ${
                      isMe 
                        ? 'bg-emerald-600 text-white rounded-tr-none font-medium' 
                        : 'bg-zinc-900 text-zinc-200 border border-zinc-800 rounded-tl-none font-medium'
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              );
            })
          )}
          <div ref={chatBottomRef} />
        </div>

        {/* Floating Typing Indicator */}
        {getTypingSentence() && (
          <div className="text-[9px] text-emerald-400 font-mono px-1 flex items-center gap-2 uppercase tracking-wide" id="typing-alert">
            <span className="inline-flex gap-0.5">
              <span className="w-1 h-1 bg-emerald-400 rounded-full animate-bounce"></span>
              <span className="w-1 h-1 bg-emerald-400 rounded-full animate-bounce delay-100"></span>
              <span className="w-1 h-1 bg-emerald-400 rounded-full animate-bounce delay-200"></span>
            </span>
            <span>{getTypingSentence()}</span>
          </div>
        )}
      </div>

      {/* QUICK BURST REACTION FLOATING CONTROLS */}
      <div className="px-3 pt-2 bg-zinc-950 flex gap-2 justify-center items-center border-t border-zinc-900" id="burst-reactions-line">
        <span className="text-[9px] text-zinc-500 uppercase tracking-widest font-mono font-bold">EMOJI ACCENT:</span>
        <div className="flex gap-2 overflow-x-auto select-none py-1">
          {EMOJI_PILLS.map((emoji) => (
            <button
              key={emoji}
              onClick={() => handleEmojiClick(emoji)}
              className="text-base p-1 hover:scale-125 transition-transform duration-100 select-none cursor-pointer"
              title={`Cast synchronized ${emoji} crowd wave`}
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>

      {/* FOOTER MESSAGING INPUT BOX */}
      <div className="p-3 bg-zinc-900 border-t border-zinc-800" id="chat-input-board">
        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            id="chat-input-box"
            type="text"
            placeholder="Type message..."
            value={chatInput}
            onChange={handleInputChange}
            className="flex-1 px-3 py-2 text-xs rounded bg-zinc-950 border border-zinc-800 focus:border-zinc-700 outline-none text-zinc-100 focus:ring-1 focus:ring-zinc-800 font-mono placeholder:text-zinc-600"
          />
          <button
            type="submit"
            disabled={!chatInput.trim()}
            className="p-2 rounded bg-emerald-600 text-white font-bold hover:bg-emerald-500 active:scale-[0.97] transition-all disabled:opacity-40 disabled:hover:scale-100 cursor-pointer"
            id="chat-submit-btn"
          >
            <Send size={12} />
          </button>
        </form>
      </div>

    </div>
  );
}
