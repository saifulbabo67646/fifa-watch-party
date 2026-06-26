import express from 'express';
import path from 'path';
import http from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import { RoomState, ChatMessage, VideoState, User } from './src/types';

dotenv.config();

const app = express();
const server = http.createServer(app);
const PORT = 3000;

// Store for rooms
// Key: roomId, Value: RoomState
const rooms = new Map<string, RoomState>();

// Keep track of WS connection -> metadata mapping
interface ClientMetadata {
  id: string;
  name: string;
  roomId: string;
  isHost: boolean;
  avatarUrl: string;
  isScreenSharing: boolean;
  isCamSharing: boolean;
  isMuted: boolean;
  isDeafened: boolean;
  color: string;
}
const clients = new Map<WebSocket, ClientMetadata>();

// Helper to broadcast to a room
function broadcastToRoom(roomId: string, message: any, excludeSocket?: WebSocket) {
  const payload = JSON.stringify(message);
  for (const [ws, meta] of clients.entries()) {
    if (meta.roomId === roomId && ws !== excludeSocket && ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

// Set up WebSocket server
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit('connection', ws, request);
  });
});

wss.on('connection', (ws: WebSocket) => {
  ws.on('message', (messageBuffer) => {
    try {
      const message = JSON.parse(messageBuffer.toString());
      const { type, payload } = message;

      if (type === 'pong') {
        // Keep-alive acknowledgement, no action required
        return;
      }

      if (type === 'join-room') {
        const { roomId, name, avatarUrl, isHost, userId: preferredUserId } = payload;
        
        // Generate or reuse connection ID
        const userId = preferredUserId || 'user_' + Math.random().toString(36).substring(2, 9);

        // If a client already exists with the same ID, close their old socket connection to avoid ghost sessions
        for (const [oldWs, oldMeta] of clients.entries()) {
          if (oldMeta.id === userId && oldWs !== ws) {
            console.log(`Closing stale socket connection for user: ${userId}`);
            try {
              oldWs.close();
            } catch (e) {}
            clients.delete(oldWs);
          }
        }

        const userColors = [
          '#f87171', '#fb923c', '#fbbf24', '#34d399', 
          '#22d3ee', '#60a5fa', '#818cf8', '#c084fc', '#f472b6'
        ];
        const userColor = userColors[Math.floor(Math.random() * userColors.length)];

        const newUser: User = {
          id: userId,
          name: name || 'Anonymous Player',
          avatarUrl: avatarUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${userId}`,
          isHost: isHost || false,
          isScreenSharing: false,
          isCamSharing: false,
          isMuted: false,
          isDeafened: false,
          color: userColor,
        };

        // Cache socket metadata
        clients.set(ws, {
          id: userId,
          name: newUser.name,
          roomId,
          isHost: newUser.isHost,
          avatarUrl: newUser.avatarUrl,
          isScreenSharing: false,
          isCamSharing: false,
          isMuted: false,
          isDeafened: false,
          color: userColor,
        });

        // Initialize or update room state
        let room = rooms.get(roomId);
        if (!room) {
          room = {
            roomId,
            users: [],
            videoState: {
              videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
              videoType: 'demo',
              title: 'FIFA World Cup 2026 Promo Trailer',
              playing: false,
              currentTime: 0,
              updatedAt: Date.now(),
              senderId: userId,
            },
            sharedControls: true,
          };
          rooms.set(roomId, room);
        }

        // If no hosts in room, make this user the host
        const hasHost = room.users.some(u => u.isHost);
        if (!hasHost) {
          newUser.isHost = true;
          const currentMeta = clients.get(ws);
          if (currentMeta) {
            currentMeta.isHost = true;
          }
        }

        // Add user to room's active users list
        room.users.push(newUser);

        // Send current room state back to the joining user
        ws.send(JSON.stringify({
          type: 'room-state',
          payload: room
        }));

        // Broadcast user joined notification to the room
        broadcastToRoom(roomId, {
          type: 'user-joined',
          payload: { user: newUser }
        }, ws);

        // Send a system message to the chat room
        const systemMessage: ChatMessage = {
          id: 'sys_' + Math.random().toString(36).substring(2, 9),
          userId: 'system',
          userName: 'Match Referee',
          content: `${newUser.name} entered the watch stand! ⚽🔥`,
          timestamp: Date.now(),
          isSystem: true,
        };
        broadcastToRoom(roomId, {
          type: 'chat-message',
          payload: systemMessage
        });

      } else {
        // For existing clients, retrieve metadata
        const clientMeta = clients.get(ws);
        if (!clientMeta) return;

        const { roomId, id: userId, name: userName } = clientMeta;
        const room = rooms.get(roomId);
        if (!room) return;

        switch (type) {
          case 'chat-message': {
            const chatMsg: ChatMessage = {
              id: 'msg_' + Math.random().toString(36).substring(2, 9),
              userId,
              userName,
              userColor: clientMeta.color,
              content: payload.content,
              timestamp: Date.now(),
              reactionType: payload.reactionType,
            };
            broadcastToRoom(roomId, {
              type: 'chat-message',
              payload: chatMsg
            });
            break;
          }

          case 'video-state-change': {
            // Check permissions: room should have sharedControls enabled, or the user is host
            const isUserHost = room.users.find(u => u.id === userId)?.isHost;
            if (room.sharedControls || isUserHost) {
              room.videoState = {
                ...room.videoState,
                ...payload,
                updatedAt: Date.now(),
                senderId: userId,
              };
              rooms.set(roomId, room);

              // Broadcast update to all other room members
              broadcastToRoom(roomId, {
                type: 'video-state-change',
                payload: room.videoState
              }, ws);
            }
            break;
          }

          case 'shared-controls-change': {
            const isUserHost = room.users.find(u => u.id === userId)?.isHost;
            if (isUserHost) {
              room.sharedControls = payload.sharedControls;
              rooms.set(roomId, room);
              
              broadcastToRoom(roomId, {
                type: 'shared-controls-change',
                payload: { sharedControls: room.sharedControls }
              });

              // Send system message
              broadcastToRoom(roomId, {
                type: 'chat-message',
                payload: {
                  id: 'sys_' + Math.random().toString(36).substring(2, 9),
                  userId: 'system',
                  userName: 'Control Deck',
                  content: `Room controls are now ${room.sharedControls ? 'Shared (All Friends)' : 'Host-Only'}`,
                  timestamp: Date.now(),
                  isSystem: true,
                } as ChatMessage
              });
            }
            break;
          }

          case 'typing-state': {
            broadcastToRoom(roomId, {
              type: 'typing-state',
              payload: { userId, isTyping: payload.isTyping }
            }, ws);
            break;
          }

          case 'user-media-state': {
            // Update local presence of user inside the room structure
            const userIdx = room.users.findIndex(u => u.id === userId);
            if (userIdx !== -1) {
              room.users[userIdx] = {
                ...room.users[userIdx],
                ...payload
              };
              
              // Maintain state of sharing flags in cache
              clientMeta.isScreenSharing = payload.isScreenSharing ?? clientMeta.isScreenSharing;
              clientMeta.isCamSharing = payload.isCamSharing ?? clientMeta.isCamSharing;
              clientMeta.isMuted = payload.isMuted ?? clientMeta.isMuted;
              clientMeta.isDeafened = payload.isDeafened ?? clientMeta.isDeafened;
              clients.set(ws, clientMeta);

              // Broadcast user updated state to the rest of the room
              broadcastToRoom(roomId, {
                type: 'user-media-state',
                payload: {
                  userId,
                  ...payload
                }
              }, ws);
            }
            break;
          }

          case 'signal': {
            // Relays WebRTC SDP/ICE signal descriptions to a targeted user
            const { targetId, signal } = payload;
            
            // Find target WebSocket
            for (const [targetWs, targetMeta] of clients.entries()) {
              if (targetMeta.id === targetId && targetWs.readyState === WebSocket.OPEN) {
                targetWs.send(JSON.stringify({
                  type: 'signal',
                  payload: {
                    senderId: userId,
                    signal
                  }
                }));
                break;
              }
            }
            break;
          }

          case 'floating-reaction': {
            broadcastToRoom(roomId, {
              type: 'floating-reaction',
              payload: {
                userId,
                label: payload.label,
                x: payload.x,
                y: payload.y
              }
            }, ws);
            break;
          }
        }
      }
    } catch (err) {
      console.error('Error processing websocket message', err);
    }
  });

  ws.on('close', () => {
    const clientMeta = clients.get(ws);
    if (!clientMeta) return;

    const { roomId, id: userId, name: userName } = clientMeta;
    clients.delete(ws);

    const room = rooms.get(roomId);
    if (room) {
      // Remove user from list
      room.users = room.users.filter(u => u.id !== userId);

      // System notification message to other room members
      const systemMessage: ChatMessage = {
        id: 'sys_' + Math.random().toString(36).substring(2, 9),
        userId: 'system',
        userName: 'Match Referee',
        content: `${userName} left the watch stand. 👋`,
        timestamp: Date.now(),
        isSystem: true,
      };
      
      broadcastToRoom(roomId, {
        type: 'chat-message',
        payload: systemMessage
      });

      // If room is now empty, delete room state
      if (room.users.length === 0) {
        rooms.delete(roomId);
      } else {
        // If the user who disconnected was the host, re-assign host to the first available user
        if (clientMeta.isHost) {
          const firstUser = room.users[0];
          firstUser.isHost = true;

          // Update host state in cached metadata as well
          for (const [clientWs, meta] of clients.entries()) {
            if (meta.id === firstUser.id) {
              meta.isHost = true;
              clients.set(clientWs, meta);
              break;
            }
          }

          // Let the room know about new host
          broadcastToRoom(roomId, {
            type: 'chat-message',
            payload: {
              id: 'sys_' + Math.random().toString(36).substring(2, 9),
              userId: 'system',
              userName: 'System Deck',
              content: `${firstUser.name} is now host.`,
              timestamp: Date.now(),
              isSystem: true,
            } as ChatMessage
          });
        }

        // Send updated event
        broadcastToRoom(roomId, {
          type: 'user-left',
          payload: { userId }
        });
      }
    }
  });
});

// Periodic keep-alive ping loop to prevent any idle timeouts by cloud proxies (Cloud Run, Nginx, etc.)
setInterval(() => {
  for (const [ws, meta] of clients.entries()) {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'ping' }));
      } catch (err) {
        console.error(`Periodic active ping delivery failure for participant: ${meta.id}`, err);
      }
    }
  }
}, 25000); // 25 seconds keeps it solid under 30s threshold limits

// Configure health endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', roomsCount: rooms.size, activeConnections: clients.size });
});

// Configure Vite integration
async function main() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Express custom server running on http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  console.error('Failed to start full-stack server:', err);
});
