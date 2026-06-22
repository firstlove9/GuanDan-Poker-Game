import { Server, Socket } from 'socket.io';
import { RoomManager } from '../../room/RoomManager';

export function setupRoomHandlers(socket: Socket, io: Server, roomManager: RoomManager): void {
  const playerId = socket.data.playerId;

  socket.on('room:create', (data: { roomName?: string; isPrivate?: boolean; password?: string; maxHands?: number; playerName?: string }) => {
    try {
      const room = roomManager.createRoom(playerId, data.roomName || '', data.isPrivate || false, data.password, data.maxHands);
      // 房主自动加入
      roomManager.joinRoom(room.roomId, playerId, data.playerName || '房主', false);
      socket.join(room.roomId);
      socket.data.roomId = room.roomId;
      socket.emit('room:created', { room });
      io.emit('room:updated', { type: 'created', room });
    } catch (e: any) {
      socket.emit('error', { message: e.message });
    }
  });

  socket.on('room:join', (data: { roomId: string; playerName: string; password?: string }) => {
    const room = roomManager.getRoom(data.roomId);
    if (room && room.isPrivate && room.password && room.password !== data.password) {
      socket.emit('error', { message: '房间密码错误' });
      return;
    }
    const result = roomManager.joinRoom(data.roomId, playerId, data.playerName, false);
    if (result.success && result.room) {
      socket.join(data.roomId);
      socket.data.roomId = data.roomId;
      socket.emit('room:joined', { room: result.room, playerId, seatIndex: result.seatIndex });
      io.to(data.roomId).emit('room:player_joined', { player: result.room.players.find(p => p.id === playerId), room: result.room });
      io.emit('room:updated', { type: 'updated', room: result.room });
    } else {
      socket.emit('error', { message: result.error });
    }
  });

  socket.on('room:leave', () => {
    const result = roomManager.leaveRoom(playerId);
    if (result.success && result.roomId) {
      socket.leave(result.roomId);
      socket.emit('room:left', {});
      if (result.room) {
        io.to(result.roomId).emit('room:player_left', { playerId, room: result.room });
        io.emit('room:updated', { type: 'updated', room: result.room });
      } else {
        io.emit('room:updated', { type: 'deleted', roomId: result.roomId });
      }
    }
  });

  socket.on('room:ready', (data: { ready: boolean }) => {
    const result = roomManager.setPlayerReady(playerId, data.ready);
    if (result.success && result.room) {
      io.to(result.room.roomId).emit('room:player_ready', { playerId, ready: data.ready, room: result.room });
    }
  });

  socket.on('room:list', () => {
    const rooms = roomManager.getRoomList().filter(r => !r.isPrivate);
    socket.emit('room:list', { rooms });
  });

  socket.on('room:get', (data: { roomId: string }) => {
    const room = roomManager.getRoom(data.roomId);
    if (room) {
      socket.emit('room:info', { room });
    }
  });
}
