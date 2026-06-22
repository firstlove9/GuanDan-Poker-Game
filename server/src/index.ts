/**
 * 掼蛋游戏服务器
 * 4人组队掼蛋，108张牌，级牌/逢人配/进贡还贡
 */

import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';

import { RoomManager } from './room/RoomManager';
import { setupWebSocket } from './websocket';

dotenv.config();

const app = express();
const httpServer = createServer(app);
const PORT = process.env.PORT || 3001;

const io = new Server(httpServer, {
  cors: {
    origin: true,
    methods: ['GET', 'POST'],
    credentials: true,
  },
  pingInterval: 10000,
  pingTimeout: 30000,
});

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

const roomManager = new RoomManager();

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 统计端API
app.post('/api', (req, res) => {
  const { action, roomId } = req.body || {};
  
  switch (action) {
    case 'room:list': {
      const rooms = roomManager.getRoomList();
      res.json({ rooms });
      break;
    }
    case 'room:get': {
      const room = roomManager.getRoom(roomId);
      res.json({ room });
      break;
    }
    default:
      res.status(400).json({ error: 'Unknown action' });
  }
});

// 静态文件
const clientDistPath = path.resolve(process.cwd(), '..', 'client', 'dist');
app.use(express.static(clientDistPath));
app.get('*', (_req, res) => {
  res.sendFile(path.join(clientDistPath, 'index.html'));
});

setupWebSocket(io, roomManager);

httpServer.listen(PORT, () => {
  console.log('🀄 掼蛋服务器已启动');
  console.log(`📡 HTTP API: http://localhost:${PORT}`);
  console.log(`🔌 WebSocket: ws://localhost:${PORT}`);
  console.log(`🏥 健康检查: http://localhost:${PORT}/health`);
});

process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down');
  httpServer.close(() => process.exit(0));
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down');
  httpServer.close(() => process.exit(0));
});
