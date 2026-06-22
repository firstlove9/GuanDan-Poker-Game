/**
 * 掼蛋房间管理器
 */

import { v4 as uuidv4 } from 'uuid';
import { GameEngine, GamePhase, Player } from '../core/gameEngine';
import { Rank } from '../core/card';

export enum RoomStatus {
  WAITING = 'waiting',
  PLAYING = 'playing',
}

export interface RoomPlayer {
  id: string;
  name: string;
  avatar: string;
  seatIndex: number;    // 0,1,2,3 逆时针
  isReady: boolean;
  isOnline: boolean;
  isAI: boolean;
}

export interface Room {
  roomId: string;
  roomName: string;
  hostId: string;
  status: RoomStatus;
  players: RoomPlayer[];
  levelRank: Rank;       // 当前级牌（升级制）
  totalHands: number;    // 总局数
  scoreTeamA: number;    // 队伍0,2得分
  scoreTeamB: number;    // 队伍1,3得分
  createdAt: number;
  isPrivate: boolean;
  password?: string;
  maxHands: number;       // 最大局数，达到后结束
}

export class RoomManager {
  private rooms: Map<string, Room> = new Map();
  private playerRooms: Map<string, string> = new Map();
  private gameEngines: Map<string, GameEngine> = new Map();

  private generateRoomId(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let result = '';
    for (let i = 0; i < 6; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  }

  createRoom(hostId: string, roomName: string, isPrivate: boolean, password?: string, maxHands?: number): Room {
    const roomId = this.generateRoomId();
    const room: Room = {
      roomId,
      roomName: roomName || `掼蛋房间 ${roomId}`,
      hostId,
      status: RoomStatus.WAITING,
      players: [],
      levelRank: '2',
      totalHands: 0,
      scoreTeamA: 0,
      scoreTeamB: 0,
      createdAt: Date.now(),
      isPrivate,
      password,
      maxHands: maxHands || 8,
    };
    this.rooms.set(roomId, room);
    return room;
  }

  getRoom(roomId: string): Room | undefined {
    return this.rooms.get(roomId);
  }

  getRoomList(): Room[] {
    return Array.from(this.rooms.values());
  }

  joinRoom(roomId: string, playerId: string, playerName: string, isAI: boolean = false): { success: boolean; room?: Room; seatIndex?: number; error?: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { success: false, error: '房间不存在' };
    if (room.status === RoomStatus.PLAYING) return { success: false, error: '游戏进行中，请等待下一局' };
    if (room.players.length >= 4) return { success: false, error: '房间已满' };
    if (room.players.some(p => p.id === playerId)) {
      return { success: false, error: '你已在房间中' };
    }

    const usedSeats = new Set(room.players.map(p => p.seatIndex));
    let seatIndex = 0;
    while (usedSeats.has(seatIndex)) seatIndex++;

    const player: RoomPlayer = {
      id: playerId,
      name: playerName || `玩家${seatIndex + 1}`,
      avatar: this.generateAvatar(playerId),
      seatIndex,
      isReady: false,
      isOnline: true,
      isAI,
    };
    room.players.push(player);
    this.playerRooms.set(playerId, roomId);

    return { success: true, room, seatIndex };
  }

  leaveRoom(playerId: string): { success: boolean; roomId?: string; room?: Room; error?: string } {
    const roomId = this.playerRooms.get(playerId);
    if (!roomId) return { success: false, error: '你不在任何房间中' };

    const room = this.rooms.get(roomId);
    if (!room) {
      this.playerRooms.delete(playerId);
      return { success: false, error: '房间不存在' };
    }

    room.players = room.players.filter(p => p.id !== playerId);
    this.playerRooms.delete(playerId);

    if (room.players.length === 0) {
      this.rooms.delete(roomId);
      this.gameEngines.delete(roomId);
    } else if (room.hostId === playerId) {
      room.hostId = room.players[0].id;
    }

    return { success: true, roomId, room };
  }

  setPlayerReady(playerId: string, ready: boolean): { success: boolean; error?: string; allReady?: boolean; room?: Room } {
    const roomId = this.playerRooms.get(playerId);
    if (!roomId) return { success: false, error: '你不在任何房间中' };

    const room = this.rooms.get(roomId);
    if (!room) return { success: false, error: '房间不存在' };

    const player = room.players.find(p => p.id === playerId);
    if (!player) return { success: false, error: '玩家不在房间中' };

    player.isReady = ready;

    const allReady = room.players.length === 4 && room.players.every(p => p.isReady || p.isAI);
    return { success: true, room, allReady };
  }

  startGame(roomId: string): { success: boolean; engine?: GameEngine; room?: Room; error?: string } {
    const room = this.rooms.get(roomId);
    if (!room) return { success: false, error: '房间不存在' };
    if (room.players.length !== 4) return { success: false, error: '需要4名玩家' };

    const players = room.players.map(p => ({
      id: p.id,
      name: p.name,
      seatIndex: p.seatIndex,
    }));

    const engine = new GameEngine(players, room.levelRank);
    engine.deal();
    this.gameEngines.set(roomId, engine);
    room.status = RoomStatus.PLAYING;
    room.totalHands++;

    return { success: true, engine, room };
  }

  getGameEngine(roomId: string): GameEngine | undefined {
    return this.gameEngines.get(roomId);
  }

  getPlayerRoomId(playerId: string): string | undefined {
    return this.playerRooms.get(playerId);
  }

  /**
   * 结算升级
   */
  settleLevelUp(roomId: string, result: { winTeam: number; order: any[] }): number {
    const room = this.rooms.get(roomId);
    if (!room) return 0;

    const winTeam = result.winTeam;
    // 检查是否是双上
    const winOrder = result.order;
    const isDoubleUp = winOrder.filter((o: any) => {
      const p = room.players.find(pp => pp.id === o.playerId);
      return p && p.seatIndex % 2 === winTeam;
    }).length >= 2 && winOrder[0] && winOrder[1] &&
      (room.players.find(p => p.id === winOrder[0].playerId)?.seatIndex ?? 0) % 2 === winTeam &&
      (room.players.find(p => p.id === winOrder[1].playerId)?.seatIndex ?? 0) % 2 === winTeam;

    const levels = isDoubleUp ? 3 : 1;
    if (winTeam === 0) {
      room.scoreTeamA += levels;
    } else {
      room.scoreTeamB += levels;
    }

    // 升级级牌
    const rankOrder: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
    const currentIdx = rankOrder.indexOf(room.levelRank);
    const newIdx = Math.min(currentIdx + levels, rankOrder.length - 1);
    room.levelRank = rankOrder[newIdx];

    return levels;
  }

  endGame(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    room.status = RoomStatus.WAITING;
    room.players.forEach(p => p.isReady = false);
    this.gameEngines.delete(roomId);
  }

  cleanupEmptyRooms(): void {
    for (const [roomId, room] of this.rooms.entries()) {
      if (room.players.length === 0) {
        this.rooms.delete(roomId);
        this.gameEngines.delete(roomId);
      }
    }
  }

  private generateAvatar(playerId: string): string {
    let hash = 0;
    for (let i = 0; i < playerId.length; i++) {
      hash = (hash << 5) - hash + playerId.charCodeAt(i);
      hash = hash & hash;
    }
    return `https://robohash.org/${playerId}?set=set4&size=150x150`;
  }
}
