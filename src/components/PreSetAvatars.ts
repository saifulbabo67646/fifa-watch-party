export interface PreSetIdentity {
  name: string;
  avatarUrl: string;
}

export const PRESET_AVATARS = [
  "https://api.dicebear.com/7.x/pixel-art/svg?seed=striker",
  "https://api.dicebear.com/7.x/pixel-art/svg?seed=gk",
  "https://api.dicebear.com/7.x/pixel-art/svg?seed=defender",
  "https://api.dicebear.com/7.x/pixel-art/svg?seed=midfielder",
  "https://api.dicebear.com/7.x/pixel-art/svg?seed=ref",
  "https://api.dicebear.com/7.x/pixel-art/svg?seed=fan1",
  "https://api.dicebear.com/7.x/pixel-art/svg?seed=fan2",
  "https://api.dicebear.com/7.x/pixel-art/svg?seed=coach",
];

export const PRESET_NAMES = [
  "Striker King 👑",
  "Goal Machine ⚽",
  "Corner Specialist",
  "Golden Boot Fan",
  "VAR Assistant 📺",
  "Super Sub Star ⭐",
  "Pitch Invader 🏃‍♂️",
  "Derby Fanatic",
  "Midfield Maestro",
  "Tiki Taka Tactician",
];

export const getRandomPreset = (): PreSetIdentity => {
  const avatar = PRESET_AVATARS[Math.floor(Math.random() * PRESET_AVATARS.length)];
  const name = PRESET_NAMES[Math.floor(Math.random() * PRESET_NAMES.length)];
  return { name, avatarUrl: avatar };
};

export const DEMO_VIDEOS = [
  {
    title: "FIFA World Cup 2026 Promo Trailer (Demo)",
    url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    type: "demo" as const,
    durationText: "10 min",
  },
  {
    title: "Sintel Cinematic Fantasy Short Film",
    url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4",
    type: "demo" as const,
    durationText: "15 min",
  },
  {
    title: "Tears of Steel Sci-Fi CGI Film",
    url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4",
    type: "demo" as const,
    durationText: "12 min",
  },
  {
    title: "Subaru BRZ Sports Car Drift (High Definition)",
    url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/SubaruOutback.mp4",
    type: "demo" as const,
    durationText: "2 min",
  },
];
