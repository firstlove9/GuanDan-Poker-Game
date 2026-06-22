import { Server, Socket } from 'socket.io';
import { RoomManager } from '../room/RoomManager';
import { setupRoomHandlers } from './handlers/roomHandler';
import { setupGameHandlers } from './handlers/gameHandler';

/**
 * 掼蛋 WebSocket 事件配置
 * 兼容德州扑克的 AI 接口格式
 */

export const AI_NAMESPACE = '/ai';

export enum AICommand {
  JOIN = 'join',
  LEAVE = 'leave',
  READY = 'ready',
  PLAY = 'play',
  PASS = 'pass',
  INFO = 'info',
}

export const AI_COMMAND_REGISTRY = {
  [AICommand.JOIN]: { cmd: 'join', args: ['roomId', 'playerName'], desc: '加入房间' },
  [AICommand.LEAVE]: { cmd: 'leave', args: [], desc: '离开房间' },
  [AICommand.READY]: { cmd: 'ready', args: [], desc: '准备' },
  [AICommand.PLAY]: { cmd: 'play', args: ['cardIds'], desc: '出牌' },
  [AICommand.PASS]: { cmd: 'pass', args: [], desc: '过牌' },
  [AICommand.INFO]: { cmd: 'info', args: [], desc: '获取当前牌局信息' },
};

const playerSocketMap: Map<string, string> = new Map();

export function setupWebSocket(io: Server, roomManager: RoomManager): void {
  io.on('connection', (socket: Socket) => {
    console.log(`[掼蛋] 玩家连接: ${socket.id}`);

    let playerId: string;
    const queryPlayerId = socket.handshake.query.playerId as string | undefined;

    if (queryPlayerId && roomManager.getPlayerRoomId(queryPlayerId)) {
      playerId = queryPlayerId;
      console.log(`[掼蛋] 重连: ${playerId}`);
    } else {
      playerId = `player_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    socket.data.playerId = playerId;
    playerSocketMap.set(playerId, socket.id);

    socket.emit('connected', {
      playerId,
      message: '连接成功',
    });

    // 自动重连到之前房间
    const currentRoomId = roomManager.getPlayerRoomId(playerId);
    if (currentRoomId) {
      socket.join(currentRoomId);
      socket.data.roomId = currentRoomId;
      const room = roomManager.getRoom(currentRoomId);
      if (room) {
        const player = room.players.find(p => p.id === playerId);
        if (player) {
          player.isOnline = true;
        }
        socket.emit('room:joined', { room, playerId });
        io.to(currentRoomId).emit('room:player_joined', { player, room });

        // 如果游戏进行中，发送手牌
        const engine = roomManager.getGameEngine(currentRoomId);
        if (engine) {
          const state = engine.getState();
          const p = state.players.find(pp => pp.id === playerId);
          if (p) {
            socket.emit('game:deal', {
              cards: p.cards.map(c => ({
                id: c.id,
                suit: c.type === 'normal' ? c.suit : undefined,
                rank: c.type === 'normal' ? c.rank : undefined,
                joker: c.type === 'joker' ? c.jokerType : undefined,
                code: c.type === 'joker' ? (c.jokerType === 'big' ? 'BJ' : 'SJ') : `${c.suit[0].toUpperCase()}${c.rank}`,
                display: c.type === 'joker' ? (c.jokerType === 'big' ? '大王' : '小王') : `${'♠♥♦♣'['spades hearts diamonds clubs'.split(' ').indexOf(c.suit)]}${c.rank}`,
              })),
              levelRank: state.levelRank,
              handNumber: state.handNumber,
            });
          }
        }
      }
    }

    setupRoomHandlers(socket, io, roomManager);
    setupGameHandlers(socket, io, roomManager);

    // 聊天
    socket.on('chat:send', (data: { message: string }) => {
      const roomId = socket.data.roomId;
      if (!roomId) return;
      const room = roomManager.getRoom(roomId);
      const player = room?.players.find(p => p.id === playerId);
      io.to(roomId).emit('chat:message', {
        playerId,
        playerName: player?.name || '未知',
        message: data.message,
        timestamp: Date.now(),
      });
    });

    socket.on('disconnect', () => {
      console.log(`[掼蛋] 玩家断开: ${socket.id}`);
      const roomId = roomManager.getPlayerRoomId(playerId);
      if (roomId) {
        const room = roomManager.getRoom(roomId);
        if (room) {
          const player = room.players.find(p => p.id === playerId);
          if (player) {
            player.isOnline = false;
            io.to(roomId).emit('room:player_left', { playerId, room });
          }
        }
      }
      playerSocketMap.delete(playerId);
    });
  });

  // ========== AI 接口 ==========
  const aiNamespace = io.of(AI_NAMESPACE);
  aiNamespace.on('connection', (socket: Socket) => {
    console.log(`[掼蛋-AI] AI客户端连接: ${socket.id}`);

    const queryPlayerId = socket.handshake.query.playerId as string | undefined;
    const aiPlayerId = queryPlayerId || `ai_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    socket.data.playerId = aiPlayerId;
    socket.data.isAI = true;

    socket.emit('ai:connected', {
      ok: true,
      playerId: aiPlayerId,
      namespace: AI_NAMESPACE,
      protocol: '1.0',
      commands: Object.values(AI_COMMAND_REGISTRY),
    });

    // AI命令处理
    socket.on('ai:join', (data: { roomId: string; playerName: string }) => {
      const result = roomManager.joinRoom(data.roomId, aiPlayerId, data.playerName, true);
      socket.emit('ai:join_result', result);
    });

    socket.on('ai:leave', () => {
      const result = roomManager.leaveRoom(aiPlayerId);
      socket.emit('ai:leave_result', result);
    });

    socket.on('ai:ready', () => {
      const result = roomManager.setPlayerReady(aiPlayerId, true);
      socket.emit('ai:ready_result', result);
    });

    socket.on('ai:play', (data: { cardIds: number[] }) => {
      const roomId = roomManager.getPlayerRoomId(aiPlayerId);
      if (!roomId) {
        socket.emit('ai:play_result', { success: false, error: '不在房间中' });
        return;
      }
      const engine = roomManager.getGameEngine(roomId);
      if (!engine) {
        socket.emit('ai:play_result', { success: false, error: '游戏未开始' });
        return;
      }
      const state = engine.getState();
      const player = state.players.find(p => p.id === aiPlayerId);
      if (!player) {
        socket.emit('ai:play_result', { success: false, error: '玩家不存在' });
        return;
      }
      const selectedCards = player.cards.filter(c => data.cardIds.includes(c.id));
      const result = engine.playCards(aiPlayerId, selectedCards);
      socket.emit('ai:play_result', result);
    });

    socket.on('ai:pass', () => {
      const roomId = roomManager.getPlayerRoomId(aiPlayerId);
      if (!roomId) {
        socket.emit('ai:pass_result', { success: false, error: '不在房间中' });
        return;
      }
      const engine = roomManager.getGameEngine(roomId);
      if (!engine) {
        socket.emit('ai:pass_result', { success: false, error: '游戏未开始' });
        return;
      }
      const result = engine.pass(aiPlayerId);
      socket.emit('ai:pass_result', result);
    });

    socket.on('ai:info', () => {
      const roomId = roomManager.getPlayerRoomId(aiPlayerId);
      if (!roomId) {
        socket.emit('ai:info_result', { success: false, error: '不在房间中' });
        return;
      }
      const engine = roomManager.getGameEngine(roomId);
      if (!engine) {
        socket.emit('ai:info_result', { success: false, error: '游戏未开始' });
        return;
      }
      const state = engine.getState();
      const player = state.players.find(p => p.id === aiPlayerId);
      socket.emit('ai:info_result', {
        success: true,
        data: {
          handCards: player?.cards.map(c => ({
            id: c.id,
            suit: c.type === 'normal' ? c.suit : undefined,
            rank: c.type === 'normal' ? c.rank : undefined,
            joker: c.type === 'joker' ? c.jokerType : undefined,
          })),
          currentPlayerId: state.players[state.currentPlayerIndex]?.id,
          lastPlay: state.lastPlay ? {
            playerId: state.lastPlay.playerId,
            cards: state.lastPlay.cards.map(c => ({
              id: c.id,
              suit: c.type === 'normal' ? c.suit : undefined,
              rank: c.type === 'normal' ? c.rank : undefined,
              joker: c.type === 'joker' ? c.jokerType : undefined,
            })),
            description: state.lastPlay.description,
            handType: state.lastPlay.handType,
          } : null,
          levelRank: state.levelRank,
          players: state.players.map(p => ({
            id: p.id,
            name: p.name,
            seatIndex: p.seatIndex,
            cardCount: p.cards.length,
            isOut: p.isOut,
            finishOrder: p.finishOrder,
          })),
        },
      });
    });

    socket.on('disconnect', () => {
      console.log(`[掼蛋-AI] AI客户端断开: ${socket.id}`);
    });
  });

  // 定期清理空房间
  setInterval(() => {
    roomManager.cleanupEmptyRooms();
  }, 60000);
}
