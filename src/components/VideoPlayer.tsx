import React, { useRef, useState, useEffect } from 'react';
import { User, VideoState } from '../types';
import { Play, Pause, Volume2, VolumeX, Maximize, Tv, Film, Layers } from 'lucide-react';
import { DEMO_VIDEOS } from './PreSetAvatars';
import { motion } from 'motion/react';
import Hls from 'hls.js';

interface VideoPlayerProps {
  videoState: VideoState;
  currentUser: User | null;
  usersInRoom: User[];
  sharedControls: boolean;
  onVideoStateChange: (state: Partial<VideoState>) => void;
  screenShareStream: MediaStream | null;
  remoteScreenShareUser: User | null;
}

export default function VideoPlayer({
  videoState,
  currentUser,
  usersInRoom,
  sharedControls,
  onVideoStateChange,
  screenShareStream,
  remoteScreenShareUser,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [customUrl, setCustomUrl] = useState('');
  const [showUrlSelector, setShowUrlSelector] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [activeSource, setActiveSource] = useState<'broadcast' | 'screen_share'>('broadcast');
  const [isRemoteAudioMuted, setIsRemoteAudioMuted] = useState(true);

  // Determine if current user can control the video
  const canControl = sharedControls || (currentUser?.isHost);

  // Check who is screen-sharing in room (either remote or local)
  const screenShareUser = remoteScreenShareUser || (currentUser?.isScreenSharing ? currentUser : null);

  // Auto-switch view source when screenshare is started or ended
  useEffect(() => {
    if (screenShareUser) {
      setActiveSource('screen_share');
    } else {
      setActiveSource('broadcast');
    }
  }, [screenShareUser ? screenShareUser.id : '']);

  // Sync source stream URL or initialize Hls.js live adapter
  useEffect(() => {
    const video = videoRef.current;
    if (!video || activeSource === 'screen_share') return;

    const streamUrl = videoState.videoUrl;
    const isHlsUrl = streamUrl.endsWith('.m3u8') || streamUrl.includes('.m3u8') || streamUrl.includes('master.m3u8');
    
    let hlsInstance: Hls | null = null;

    if (isHlsUrl) {
      if (Hls.isSupported()) {
        hlsInstance = new Hls({
          maxMaxBufferLength: 8,
          lowLatencyMode: true,
          enableWorker: true,
          backBufferLength: 5,
        });
        hlsInstance.loadSource(streamUrl);
        hlsInstance.attachMedia(video);
        hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
          if (videoState.playing) {
            video.play().catch((err) => console.log('HLS play request blocked:', err));
          }
        });
        hlsInstance.on(Hls.Events.ERROR, (event, data) => {
          if (data.fatal) {
            switch (data.type) {
              case Hls.ErrorTypes.NETWORK_ERROR:
                console.warn("HLS network error, attempting recovery...");
                hlsInstance?.startLoad();
                break;
              case Hls.ErrorTypes.MEDIA_ERROR:
                console.warn("HLS media error, attempting recovery...");
                hlsInstance?.recoverMediaError();
                break;
              default:
                console.error("Unhandleable fatal HLS error, rebuilding layer...", data);
                break;
            }
          }
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        // Native support (Safari)
        video.src = streamUrl;
      }
    } else {
      video.src = streamUrl;
      video.load();
    }

    return () => {
      if (hlsInstance) {
        hlsInstance.destroy();
      }
    };
  }, [videoState.videoUrl, activeSource]);

  // Play/Pause and Hard synchronization on state events
  useEffect(() => {
    const video = videoRef.current;
    if (!video || activeSource === 'screen_share' || videoState.videoType === 'youtube' || isSyncing) return;

    // Handle play/pause state
    if (videoState.playing && video.paused) {
      video.play().catch((err) => console.log('Autoplay request blocked:', err));
    } else if (!videoState.playing && !video.paused) {
      video.pause();
    }
    setIsPlaying(videoState.playing);

    // Calculate host target time considering elapsed since trigger
    const elapsed = videoState.playing ? (Date.now() - videoState.updatedAt) / 1000 : 0;
    const hostTargetTime = videoState.currentTime + elapsed;

    const timeDiff = Math.abs(video.currentTime - hostTargetTime);

    // Hard seek only if off by a significant amount (e.g. > 4 seconds)
    if (timeDiff > 4.0) {
      setIsSyncing(true);
      video.currentTime = Math.max(0, hostTargetTime);
      setTimeout(() => setIsSyncing(false), 400);
    }
  }, [videoState.playing, videoState.currentTime, videoState.updatedAt, activeSource]);

  // Continuous micro-drift adjustment using HTML5 PlaybackRate (Speed Catch-Up)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || activeSource === 'screen_share' || isSyncing || videoState.videoType === 'youtube') return;

    const checkInterval = setInterval(() => {
      if (!videoState.playing || video.paused) {
        video.playbackRate = 1.0;
        return;
      }

      const elapsed = (Date.now() - videoState.updatedAt) / 1000;
      const hostEstimatedTime = videoState.currentTime + elapsed;
      const clientTime = video.currentTime;
      const drift = hostEstimatedTime - clientTime;

      // Safe bounds validation
      const isLiveFeed = videoState.videoUrl.includes('.m3u8') || videoState.videoUrl.endsWith('.m3u8') || duration === Infinity || isNaN(duration);

      // Perform a smooth playback rate adjustment to resolve minor buffering latencies
      if (drift > 0.4 && drift <= 4.0) {
        // Client is slightly behind: play 15% faster to catch up smoothly
        video.playbackRate = 1.15;
      } else if (drift < -0.4 && drift >= -4.0) {
        // Client is slightly ahead: play 15% slower to let the host catch up
        video.playbackRate = 0.85;
      } else if (Math.abs(drift) > 4.0) {
        // Drastically out of sync: force a hard seek
        setIsSyncing(true);
        if (isLiveFeed) {
          video.currentTime = hostEstimatedTime;
        } else {
          video.currentTime = Math.min(hostEstimatedTime, duration || video.duration || Infinity);
        }
        video.playbackRate = 1.0;
        setTimeout(() => setIsSyncing(false), 300);
      } else {
        // Within 0.4 seconds sync window: play normal
        video.playbackRate = 1.0;
      }
    }, 1000);

    return () => clearInterval(checkInterval);
  }, [videoState, activeSource, isSyncing, duration]);

  // Local stream is resolved dynamically via a robust inline callback ref to assure rendering coverage.

  // Handle local user actions
  const handleTogglePlay = () => {
    if (!canControl) return;

    const nextPlaying = !isPlaying;
    setIsPlaying(nextPlaying);

    if (videoRef.current) {
      if (nextPlaying) {
        videoRef.current.play().catch(err => console.log(err));
      } else {
        videoRef.current.pause();
      }
      
      // Notify other users
      onVideoStateChange({
        playing: nextPlaying,
        currentTime: videoRef.current.currentTime,
      });
    }
  };

  const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canControl || !videoRef.current) return;
    
    const value = parseFloat(e.target.value);
    videoRef.current.currentTime = value;
    setCurrentTime(value);

    onVideoStateChange({
      currentTime: value,
    });
  };

  const handleTimeUpdate = () => {
    if (!videoRef.current || isSyncing) return;
    setCurrentTime(videoRef.current.currentTime);

    // If host, periodically sync playback position to let newly joined user catch up (throttle sync rate)
    if (currentUser?.isHost && isPlaying && Math.floor(videoRef.current.currentTime) % 4 === 0) {
      onVideoStateChange({
        currentTime: videoRef.current.currentTime,
      });
    }
  };

  const handleLoadedMetadata = () => {
    if (!videoRef.current) return;
    setDuration(videoRef.current.duration);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = parseFloat(e.target.value);
    setVolume(value);
    setIsMuted(value === 0);
    if (videoRef.current) {
      videoRef.current.volume = value;
      videoRef.current.muted = value === 0;
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
    }
  };

  const handleFullscreen = () => {
    if (containerRef.current) {
      if (!document.fullscreenElement) {
        containerRef.current.requestFullscreen().catch(err => {
          console.error(`Error attempting to enable fullscreen: ${err.message}`);
        });
      } else {
        document.exitFullscreen();
      }
    }
  };

  const handleSelectDemoVideo = (title: string, url: string) => {
    if (!canControl) return;
    
    onVideoStateChange({
      title,
      videoUrl: url,
      videoType: 'demo',
      currentTime: 0,
      playing: false,
    });
    setCustomUrl('');
    setShowUrlSelector(false);
  };

  const handleCustomUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim() || !canControl) return;
    
    // Check type
    const isYoutube = customUrl.includes('youtube.com') || customUrl.includes('youtu.be');
    const finalType = isYoutube ? 'youtube' : 'direct_url';
    const finalUrl = customUrl.trim();
    const title = isYoutube ? "Interactive YouTube Broadcaster" : "Custom Direct Video Stream";

    onVideoStateChange({
      title,
      videoUrl: finalUrl,
      videoType: finalType,
      currentTime: 0,
      playing: false,
    });

    setShowUrlSelector(false);
  };

  const formatTime = (timeInSeconds: number) => {
    if (isNaN(timeInSeconds)) return "00:00";
    const minutes = Math.floor(timeInSeconds / 60);
    const seconds = Math.floor(timeInSeconds % 60);
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  // Convert YouTube standard watch url to embed format
  const getEmbedYoutubeUrl = (url: string) => {
    try {
      let videoId = '';
      if (url.includes('youtu.be/')) {
        videoId = url.split('youtu.be/')[1]?.split('?')[0];
      } else if (url.includes('v=')) {
        videoId = url.split('v=')[1]?.split('&')[0];
      } else if (url.includes('embed/')) {
        videoId = url.split('embed/')[1]?.split('?')[0];
      }
      return videoId ? `https://www.youtube.com/embed/${videoId}?autoplay=1&controls=1` : url;
    } catch (e) {
      return url;
    }
  };

  // Check who is screen-sharing in room (either remote or local)
  const activeStream = screenShareStream;

  return (
    <div className="flex flex-col h-full bg-zinc-950 rounded-xl overflow-hidden border border-zinc-800 shadow-2xl relative" id="watchparty-main-deck">
      
      {/* Upper Status Indicator */}
      <div className="bg-zinc-900 px-4 py-2.5 border-b border-zinc-800 flex justify-between items-center text-xs" id="upper-stream-strip">
        <div className="flex items-center gap-2">
          {screenShareUser ? (
            <div className="flex bg-zinc-950 p-1 rounded border border-zinc-800 gap-1 select-none">
              <button
                type="button"
                onClick={() => setActiveSource('broadcast')}
                className={`px-2.5 py-1 text-[9px] font-black uppercase rounded tracking-widest transition-all cursor-pointer ${
                  activeSource === 'broadcast'
                    ? 'bg-emerald-600 text-white font-bold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                📺 Broadcast
              </button>
              <button
                type="button"
                onClick={() => setActiveSource('screen_share')}
                className={`px-2.5 py-1 text-[9px] font-black uppercase rounded tracking-widest flex items-center gap-1 transition-all cursor-pointer ${
                  activeSource === 'screen_share'
                    ? 'bg-red-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-205'
                }`}
              >
                <span className="w-1.5 h-1.5 bg-red-400 rounded-full animate-pulse"></span>
                🖥️ {screenShareUser.name}'s Cast
              </button>
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-emerald-950/45 text-emerald-400 border border-emerald-900/30 font-mono text-[10px] tracking-widest uppercase font-bold">
              <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></span>
              LIVE MULTICAST ON
            </span>
          )}
          <span className="text-zinc-400 font-semibold hidden sm:inline truncate max-w-[150px] font-mono text-[11px]">
            {activeSource === 'screen_share' ? "Desktop Cast Feed" : videoState.title}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[10px] font-mono bg-zinc-950 text-zinc-550 px-2 py-0.5 rounded border border-zinc-850">
            LATENCY: 12ms
          </span>
          <button
            onClick={() => setShowUrlSelector(!showUrlSelector)}
            className="flex items-center gap-1 text-emerald-400 hover:text-emerald-300 px-2.5 py-1 rounded hover:bg-zinc-850 transition-colors uppercase font-bold text-[10px] tracking-widest cursor-pointer"
            id="channel-change-btn"
          >
            <Layers size={11} /> Change Channel
          </button>
        </div>
      </div>

      {/* Media Board Container */}
      <div 
        ref={containerRef}
        className="flex-1 bg-black relative flex items-center justify-center overflow-hidden aspect-video group"
        id="video-screen-container"
      >
        {/* URL SELECTOR DROPDOWN OVERLAY */}
        {showUrlSelector && (
          <div className="absolute inset-0 bg-black/95 z-55 p-6 flex flex-col justify-center overflow-auto" id="channel-picker">
            <h3 className="text-sm font-black uppercase tracking-widest text-zinc-100 mb-4 text-center flex items-center justify-center gap-2 font-display">
              <Tv className="text-emerald-400" size={16} /> Select Watch Party Arena Channel
            </h3>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-2xl mx-auto w-full mb-4">
              {DEMO_VIDEOS.map((demo, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectDemoVideo(demo.title, demo.url)}
                  disabled={!canControl}
                  className={`p-3.5 text-left rounded bg-zinc-900 hover:bg-zinc-850 border transition-all cursor-pointer ${
                    videoState.videoUrl === demo.url ? 'border-emerald-500 bg-emerald-950/10' : 'border-zinc-800'
                  } ${!canControl ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <div className="text-xs font-bold text-zinc-100 truncate flex items-center gap-1.5">
                    <Film size={12} className="text-emerald-400" /> {demo.title}
                  </div>
                  <div className="flex justify-between items-center text-[9px] text-zinc-550 mt-2 font-mono uppercase tracking-wider">
                    <span>STADIUM BROADCAST</span>
                    <span className="text-emerald-400 font-bold">{demo.durationText}</span>
                  </div>
                </button>
              ))}
            </div>

            <form onSubmit={handleCustomUrlSubmit} className="max-w-xl mx-auto w-full bg-zinc-900 p-4 rounded border border-zinc-800">
              <h4 className="text-[9px] font-black text-zinc-400 uppercase tracking-widest mb-2 font-mono">Stream custom source URL</h4>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Paste direct MP4 or YouTube Video URL"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs rounded bg-zinc-950 border border-zinc-800 text-zinc-100 outline-none focus:border-zinc-700 font-mono"
                  id="custom-stream-url-field"
                />
                <button
                  type="submit"
                  disabled={!canControl || !customUrl.trim()}
                  className="px-4 py-2 text-xs rounded bg-emerald-600 text-white font-bold uppercase tracking-wider hover:bg-emerald-500 transition-colors disabled:opacity-50 cursor-pointer"
                  id="custom-stream-apply-btn"
                >
                  Apply
                </button>
              </div>
              <p className="text-[9px] text-zinc-500 mt-2 font-mono">
                Supports standard MP4 elements, Live HLS feeds, or default YouTube watch links.
              </p>
            </form>

            <button
              onClick={() => setShowUrlSelector(false)}
              className="mt-6 text-[10px] uppercase font-bold tracking-widest text-zinc-500 hover:text-zinc-350 transition-colors cursor-pointer self-center"
            >
              Cancel &amp; Close Selector
            </button>
          </div>
        )}

        {/* SCREEN SHARE PRESENTATION (WebRTC remote / local) */}
        {activeSource === 'screen_share' && screenShareUser ? (
          <div className="w-full h-full bg-black flex items-center justify-center text-zinc-300" id="screen-share-presentation">
            {screenShareUser.id === currentUser?.id ? (
              // Local stream playback
              <video
                ref={(el) => {
                  if (el && screenShareStream) {
                    el.srcObject = screenShareStream;
                    el.play().catch((e) => console.log('Local screen stream error:', e));
                  }
                }}
                className="w-full h-full object-contain"
                muted
                playsInline
                controls={false}
              />
            ) : activeStream ? (
              // Remote WebRTC screen-share stream playback
              <div className="w-full h-full relative flex items-center justify-center">
                <video
                  ref={(el) => {
                    if (el && activeStream) {
                      el.srcObject = activeStream;
                      el.play().catch((e) => {
                        console.warn('Autoplay unmuted blocked, applying muted fallback:', e);
                        // Force muted fallback to clear the black screen and make it play instantly
                        el.muted = true;
                        el.play().catch((err) => console.error('Secondary play error on muted video:', err));
                      });
                    }
                  }}
                  className="w-full h-full object-contain"
                  autoPlay
                  playsInline
                  muted={isRemoteAudioMuted}
                  controls={false}
                />
                
                {/* Micro unmute controller trigger to clear any browser autoplay blocks */}
                <div className="absolute bottom-4 right-4 z-20 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setIsRemoteAudioMuted(!isRemoteAudioMuted)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer shadow-lg shadow-black/85 ${
                      isRemoteAudioMuted 
                        ? 'bg-red-650 hover:bg-red-600 text-white border-red-500 animate-pulse' 
                        : 'bg-zinc-900/90 hover:bg-zinc-850 text-zinc-100 border-zinc-750'
                    }`}
                  >
                    {isRemoteAudioMuted ? <VolumeX size={12} className="text-white-400" /> : <Volume2 size={12} className="text-emerald-400" />}
                    <span>{isRemoteAudioMuted ? 'Unmute Stream Sound' : 'Mute Stream Sound'}</span>
                  </button>
                </div>
              </div>
            ) : (
              // Fallback during WebRTC ICE handshake delay or sandboxed layout blockages
              <div className="text-center p-6 bg-zinc-950/85 backdrop-blur border border-zinc-850 rounded-xl" id="fallback-handshake">
                <Tv className="mx-auto text-emerald-500 mb-3 animate-pulse" size={32} />
                <h4 className="text-xs font-black uppercase tracking-widest text-zinc-100 font-mono">WebRTC Cast Handshake...</h4>
                <p className="text-[10px] text-zinc-400 mt-1 max-w-xs mx-auto leading-relaxed">
                  P2P screen casting may take a moment to negotiate or face sandbox blocks inside containerized frames.
                </p>
                <div className="mt-4 flex flex-col gap-2 max-w-[200px] mx-auto">
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block px-3 py-1.5 text-[9px] uppercase tracking-widest font-black bg-emerald-600 hover:bg-emerald-500 rounded text-white text-center transition-colors shadow shadow-black"
                  >
                    🚀 Open App in New Tab
                  </a>
                  <button
                    type="button"
                    onClick={() => setActiveSource('broadcast')}
                    className="px-3 py-1.5 text-[9px] uppercase tracking-widest font-black bg-zinc-850 hover:bg-zinc-800 rounded text-zinc-200 transition-colors cursor-pointer"
                  >
                    📺 Watch Stadium Feed
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* STANDARD MOVIE / SPORT VIDEO CONSOLE (Demo, Custom Direct Url, YouTube URL) */
          <>
            {videoState.videoType === 'youtube' ? (
              // YouTube Embed frame player
              <iframe
                src={getEmbedYoutubeUrl(videoState.videoUrl)}
                title="FIFA Web Player"
                className="w-full h-full absolute inset-0 pointer-events-auto border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              ></iframe>
            ) : (
              // Direct HLS or MP4 file element
              <video
                ref={videoRef}
                src={videoState.videoUrl}
                onClick={handleTogglePlay}
                onTimeUpdate={handleTimeUpdate}
                onLoadedMetadata={handleLoadedMetadata}
                className="w-full h-full object-contain cursor-pointer"
                playsInline
              />
            )}

            {/* Play Overlap Indicator (Non-Youtube only) */}
            {videoState.videoType !== 'youtube' && !isPlaying && (
              <button 
                onClick={handleTogglePlay}
                disabled={!canControl}
                className="absolute p-4 rounded-full bg-emerald-600 text-white shadow-2xl hover:scale-105 active:scale-95 transition-all text-center border border-emerald-500/50 items-center justify-center flex cursor-pointer z-10"
                id="main-screen-play-overlay"
              >
                <Play size={20} fill="white" />
              </button>
            )}

            {/* Locked Control Overlay for Guests */}
            {!canControl && (
              <div className="absolute top-2 right-2 bg-black/85 px-2.5 py-1 rounded text-[9px] text-yellow-500 font-bold uppercase tracking-widest border border-yellow-500/20 z-10 pointer-events-none" id="guest-lock">
                HOST LOCKED PLAYBACK
              </div>
            )}
          </>
        )}
      </div>

      {/* Control Console deck (Only fully operative for hosts or when shared controls active) */}
      {!screenShareUser && videoState.videoType !== 'youtube' && (
        <div className="bg-zinc-900 px-4 py-3 border-t border-zinc-805 flex flex-col gap-2 relative z-30" id="video-custom-controls">
          
          {/* Progress Timeline slider */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono text-zinc-500">{formatTime(currentTime)}</span>
            <input
              type="range"
              min={0}
              max={duration || 100}
              step={0.1}
              value={currentTime}
              onChange={handleSeekChange}
              disabled={!canControl}
              className={`flex-1 h-1 appearance-none rounded bg-zinc-800 accent-emerald-500 focus:outline-none cursor-pointer ${
                !canControl ? 'opacity-40 cursor-not-allowed' : ''
              }`}
              id="timeline-scroller"
            />
            <span className="text-[10px] font-mono text-zinc-500">{formatTime(duration)}</span>
          </div>

          {/* Buttons Row */}
          <div className="flex justify-between items-center mt-1">
            <div className="flex items-center gap-3">
              {/* Play Pause */}
              <button
                onClick={handleTogglePlay}
                disabled={!canControl}
                className={`text-zinc-300 hover:text-white transition-all cursor-pointer ${!canControl ? 'opacity-40 cursor-not-allowed' : 'hover:scale-110'}`}
                title={isPlaying ? "Pause" : "Play"}
                id="footer-play-btn"
              >
                {isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
              </button>

              {/* Volume sliders */}
              <div className="flex items-center gap-1.5">
                <button
                  onClick={handleToggleMute}
                  className="text-zinc-400 hover:text-zinc-200 transition-all cursor-pointer"
                  title={isMuted ? "Unmute" : "Mute"}
                  id="volume-mute-btn"
                >
                  {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  className="w-16 h-1 rounded bg-zinc-800 accent-emerald-500 select-none cursor-pointer"
                  id="volume-slider"
                />
              </div>

              {/* Sync check system indicator */}
              <div className="flex items-center gap-1.5 text-[9px] text-zinc-500 uppercase font-bold tracking-wider font-mono hidden sm:flex">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                <span>Active Stream Synced</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleFullscreen}
                className="p-1 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
                title="Fullscreen"
                id="fullscreen-scroller"
              >
                <Maximize size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
