export interface User {
  id: string;
  name: string;
  avatarUrl: string;
  isHost: boolean;
  isScreenSharing: boolean;
  isCamSharing: boolean;
  isMuted: boolean;
  isDeafened: boolean;
  color: string;
  cameraStreamId?: string;
  screenStreamId?: string;
}

export type VideoType = 'demo' | 'youtube' | 'direct_url';

export interface VideoState {
  videoUrl: string;
  videoType: VideoType;
  title: string;
  playing: boolean;
  currentTime: number;
  updatedAt: number; // Server time
  senderId: string;
}

export interface ChatMessage {
  id: string;
  userId: string;
  userName: string;
  userColor?: string;
  content: string;
  timestamp: number;
  isSystem?: boolean;
  reactionType?: string; // e.g. "heart", "fire", "laughing", "clapping"
}

export interface RoomState {
  roomId: string;
  users: User[];
  videoState: VideoState;
  sharedControls: boolean;
}

// WebSocket Event Structure
export type SocketEvent =
  | { type: 'join-room'; payload: { roomId: string; name: string; avatarUrl: string; isHost: boolean } }
  | { type: 'room-state'; payload: RoomState }
  | { type: 'user-joined'; payload: { user: User } }
  | { type: 'user-left'; payload: { userId: string } }
  | { type: 'chat-message'; payload: ChatMessage }
  | { type: 'video-state-change'; payload: Partial<VideoState> }
  | { type: 'shared-controls-change'; payload: { sharedControls: boolean } }
  | { type: 'typing-state'; payload: { userId: string; isTyping: boolean } }
  | { type: 'signal'; payload: { senderId: string; targetId: string; signal: any } }
  | { type: 'user-media-state'; payload: { userId: string; isScreenSharing: boolean; isCamSharing: boolean; isMuted: boolean; isDeafened: boolean } }
  | { type: 'floating-reaction'; payload: { userId: string; label: string; x: number; y: number } };
