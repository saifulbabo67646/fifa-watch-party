import React, { useState } from 'react';
import { PRESET_AVATARS, getRandomPreset } from './PreSetAvatars';
import { Play, Tv, Users, Shuffle, Check } from 'lucide-react';
import { motion } from 'motion/react';

interface CreateJoinRoomProps {
  onJoin: (roomId: string, name: string, avatarUrl: string, isHost: boolean) => void;
}

export default function CreateJoinRoom({ onJoin }: CreateJoinRoomProps) {
  const [name, setName] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState('');
  const [roomIdInput, setRoomIdInput] = useState('');
  const [errorError, setError] = useState('');

  // Auto-init with random presets
  React.useEffect(() => {
    const preset = getRandomPreset();
    setName(preset.name);
    setSelectedAvatar(preset.avatarUrl);
    
    // Check if there is a roomId in URL
    const params = new URLSearchParams(window.location.search);
    const urlRoomId = params.get('room') || params.get('roomId');
    if (urlRoomId) {
      setRoomIdInput(urlRoomId);
    }
  }, []);

  const handleRandomize = () => {
    const preset = getRandomPreset();
    setName(preset.name);
    setSelectedAvatar(preset.avatarUrl);
  };

  const handleJoin = (e: React.FormEvent, createNew: boolean = false) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Please enter a team nickname!');
      return;
    }

    let targetRoomId = roomIdInput.trim();
    if (createNew) {
      // Generate a cool stadium / world cup match-room ID
      const arenas = ['stadium-x', 'metlife-arena', 'azteca-court', 'bc-place', 'sofi-dome', 'hardrock-field'];
      const randomArena = arenas[Math.floor(Math.random() * arenas.length)];
      const randomNum = Math.floor(1000 + Math.random() * 9000);
      targetRoomId = `${randomArena}-${randomNum}`;
    }

    if (!targetRoomId) {
      setError('Please provide an Arena Code or click Get Arena Kick-Off!');
      return;
    }

    // Pass the configurations back
    onJoin(targetRoomId, name.trim(), selectedAvatar, createNew);
  };

  return (
    <div className="min-h-screen bg-black text-zinc-100 flex flex-col items-center justify-center p-6 selection:bg-emerald-600 selection:text-white" id="join-lobby">
      {/* Subtle organic elegant background glow */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-zinc-850/50 rounded-full blur-[100px] pointer-events-none"></div>
      <div className="absolute bottom-10 right-1/4 w-96 h-96 bg-emerald-900/5 rounded-full blur-[120px] pointer-events-none"></div>

      <motion.div 
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-xl"
      >
        {/* Banner Logo */}
        <div className="text-center mb-6" id="logo-badge">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-zinc-900 border border-zinc-800 rounded-full text-[10px] font-bold tracking-widest uppercase mb-3 text-zinc-400">
            <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></span>
            FIFA WATCH STANDS • 2026
          </div>
          <h1 className="text-2xl md:text-3xl font-black tracking-tight uppercase text-zinc-100 font-display">
            SYNCHRONIZED CO-WATCH SYSTEM
          </h1>
          <p className="text-zinc-500 text-xs mt-2 max-w-md mx-auto">
            Live screen sharing, synchronized streaming playback controllers, high-fidelity chat triggers, and interactive webcam channels.
          </p>
        </div>

        {/* Main Card */}
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-6 md:p-8 shadow-2xl" id="lobby-card">
          <form onSubmit={(e) => handleJoin(e, false)} className="space-y-6">
            
            {/* Nickname and Randomizer Row */}
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <label className="text-[10px] font-black uppercase tracking-widest text-zinc-400">YOUR TEAM NICKNAME</label>
                <button
                  type="button"
                  onClick={handleRandomize}
                  className="flex items-center gap-1 text-[10px] text-emerald-400 hover:text-emerald-300 font-bold tracking-wider uppercase transition-colors cursor-pointer"
                  title="Randomize name and avatar seed"
                >
                  <Shuffle size={11} /> Randomize
                </button>
              </div>
              <input
                id="name-input"
                type="text"
                placeholder="Enter nickname (e.g. Marcus, Sarah)"
                maxLength={20}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-3 rounded bg-zinc-900 border border-zinc-800 focus:border-zinc-700 outline-none text-zinc-100 transition-all text-xs font-medium placeholder:text-zinc-650"
              />
            </div>

            {/* Avatar Selector Grid */}
            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-zinc-400 block">CHOOSE WALLET IDENTIFIER AVATAR</label>
              <div className="grid grid-cols-4 gap-3 bg-zinc-900 p-3 rounded border border-zinc-800" id="avatar-grid">
                {PRESET_AVATARS.map((avatar, idx) => {
                  const isSelected = selectedAvatar === avatar;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedAvatar(avatar)}
                      className={`relative aspect-square rounded overflow-hidden border transition-all p-1 bg-zinc-950 hover:scale-[1.03] cursor-pointer ${
                        isSelected ? 'border-emerald-500 bg-emerald-950/10' : 'border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      <img
                        src={avatar}
                        alt={`Avatar ${idx}`}
                        className="w-full h-full object-contain"
                        referrerPolicy="no-referrer"
                      />
                      {isSelected && (
                        <div className="absolute right-1 top-1 bg-emerald-600 text-white rounded-full p-0.5" id="check-icon">
                          <Check size={8} strokeWidth={4} />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {errorError && (
              <p className="text-red-400 text-xs bg-red-950/20 border border-red-900/30 p-2.5 rounded text-center font-medium">
                {errorError}
              </p>
            )}

            {/* Join an existing arena section */}
            <div className="space-y-2 relative pt-4 border-t border-zinc-800">
              <label className="text-[10px] font-black uppercase tracking-widest text-zinc-400 block">JOIN EXISTING STADIUM ROOM</label>
              <div className="flex gap-2">
                <input
                  id="room-input"
                  type="text"
                  placeholder="e.g. stadium-x-5432"
                  value={roomIdInput}
                  onChange={(e) => setRoomIdInput(e.target.value)}
                  className="flex-1 px-4 py-3 rounded bg-zinc-900 border border-zinc-800 focus:border-zinc-700 outline-none text-zinc-100 transition-all text-xs font-mono"
                />
                <button
                  type="submit"
                  id="join-btn"
                  className="px-5 py-3 rounded bg-zinc-800 hover:bg-zinc-700 transition-colors font-bold text-xs text-zinc-100 uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                >
                  <Users size={14} /> Join Room
                </button>
              </div>
            </div>

            {/* Create new room Section / Divider */}
            <div className="flex items-center my-4">
              <div className="flex-1 border-t border-zinc-800"></div>
              <span className="px-3 text-[9px] uppercase text-zinc-500 font-mono tracking-widest">or spawn custom host stand</span>
              <div className="flex-1 border-t border-zinc-800"></div>
            </div>

            <button
              type="button"
              id="create-room-btn"
              onClick={(e) => handleJoin(e, true)}
              className="w-full p-3.5 rounded bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] font-bold text-xs uppercase tracking-widest text-white flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer"
            >
              <Tv size={16} />
              Set Up New Watch Stand
            </button>

          </form>
        </div>

        {/* Feature quick tour */}
        <div className="grid grid-cols-3 gap-2 mt-6 text-center text-[10px] text-zinc-500 font-mono tracking-tight" id="feature-guide">
          <div className="p-2.5 bg-zinc-950/40 border border-zinc-900 rounded">
            <div className="text-emerald-400 font-bold mb-0.5 uppercase tracking-wide">💻 P2P WebRTC</div>
            Broadcasting cams and presentation grids
          </div>
          <div className="p-2.5 bg-zinc-950/40 border border-zinc-900 rounded">
            <div className="text-emerald-400 font-bold mb-0.5 uppercase tracking-wide">🔄 Real-time Sync</div>
            Sync seek and playback controls
          </div>
          <div className="p-2.5 bg-zinc-950/40 border border-zinc-900 rounded">
            <div className="text-emerald-400 font-bold mb-0.5 uppercase tracking-wide">📈 Co-Active Chat</div>
            Floating emojis and typing trackers
          </div>
        </div>
      </motion.div>
    </div>
  );
}
