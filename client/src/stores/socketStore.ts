import { io, Socket } from 'socket.io-client';
import { create } from 'zustand';
import { CardData, PlayerInfo, RoomData, GameStateData, ChatMessage, SeatPlayRecord } from '../types';

interface SocketStore {
  socket: Socket | null;
  playerId: string | null;
  connected: boolean;
  myHand: CardData[];
  room: RoomData | null;
  currentRoomId: string | null;
  gameState: GameStateData | null;
  chatMessages: ChatMessage[];
  error: string | null;
  /** 每个座位最近的出牌/过牌记录 (0-3) */
  seatPlays: Record<number, SeatPlayRecord | null>;
  /** 提示信息 */
  hints: { cardIds: number[]; description: string }[];

  connect: (serverUrl?: string) => void;
  disconnect: () => void;
  createRoom: (name: string, isPrivate: boolean, password?: string, maxHands?: number, playerName?: string) => void;
  joinRoom: (roomId: string, name: string) => void;
  leaveRoom: () => void;
  toggleReady: () => void;
  startGame: () => void;
  playCards: (cardIds: number[]) => void;
  pass: () => void;
  getHints: () => void;
  sendChat: (msg: string) => void;
  setError: (err: string | null) => void;
}

export const useSocketStore = create<SocketStore>((set, get) => ({
  socket: null,
  playerId: null,
  connected: false,
  myHand: [],
  room: null,
  currentRoomId: null,
  gameState: null,
  chatMessages: [],
  error: null,
  seatPlays: { 0: null, 1: null, 2: null, 3: null },
  hints: [],

  connect: (serverUrl) => {
    const url = serverUrl || 'http://localhost:3001';
    const socket = io(url, { transports: ['websocket', 'polling'] });

    socket.on('connected', (data: { playerId: string }) => {
      set({ playerId: data.playerId, connected: true });
      console.log('[掼蛋] 已连接:', data.playerId);
    });

    socket.on('room:created', (data: { room: RoomData }) => {
      set({ room: data.room, currentRoomId: data.room.roomId });
    });

    socket.on('room:joined', (data: { room: RoomData; playerId: string; seatIndex?: number }) => {
      set({ room: data.room, currentRoomId: data.room.roomId });
    });

    socket.on('room:player_joined', (data: { room: RoomData }) => {
      set({ room: data.room });
    });

    socket.on('room:player_left', (data: { room: RoomData }) => {
      set({ room: data.room });
    });

    socket.on('room:player_ready', (data: { room: RoomData }) => {
      set({ room: data.room });
    });

    socket.on('room:left', () => {
      set({ room: null, currentRoomId: null, gameState: null, myHand: [], seatPlays: { 0: null, 1: null, 2: null, 3: null } });
    });

    socket.on('room:list', (data: { rooms: RoomData[] }) => {
      set((state) => ({ ...state }));
    });

    socket.on('room:updated', (data: { type: string; room: RoomData }) => {
      if (data.room) {
        set({ room: data.room });
      }
    });

    socket.on('game:deal', (data: { cards: CardData[]; levelRank: string }) => {
      set({ myHand: data.cards, seatPlays: { 0: null, 1: null, 2: null, 3: null } });
    });

    socket.on('game:hand_update', (data: { cards: CardData[] }) => {
      set({ myHand: data.cards });
    });

    socket.on('game:started', (data: GameStateData) => {
      set((state) => ({
        gameState: data,
        room: state.room ? { ...state.room, status: 'playing' } : null,
        seatPlays: { 0: null, 1: null, 2: null, 3: null },
      }));
    });

    socket.on('game:play_result', (data: { playerId: string; playerName: string; seatIndex: number; cards: CardData[]; description: string; cardCount: number; handType: string }) => {
      set((state) => {
        const seatPlays = { ...state.seatPlays };
        seatPlays[data.seatIndex] = {
          playerId: data.playerId,
          playerName: data.playerName,
          seatIndex: data.seatIndex,
          cards: data.cards,
          description: data.description,
          handType: data.handType,
          isPass: false,
        };

        // 更新gameState中的玩家剩余牌数
        const gameState = state.gameState ? {
          ...state.gameState,
          lastPlay: { playerId: data.playerId, description: data.description, handType: data.handType, cards: data.cards },
          players: state.gameState.players.map(p =>
            p.id === data.playerId ? { ...p, cardCount: data.cardCount } : p
          ),
        } : null;

        return { seatPlays, gameState };
      });
    });

    socket.on('game:player_turn', (data: { playerId: string; playerName: string; canPass: boolean; lastPlay: any }) => {
      set((state) => ({
        gameState: state.gameState ? {
          ...state.gameState,
          currentPlayerId: data.playerId,
          lastPlay: data.lastPlay || null,
          canPass: data.canPass,
        } : null,
      }));
    });

    socket.on('game:player_passed', (data: { playerId: string; playerName: string; seatIndex: number }) => {
      set((state) => {
        const seatPlays = { ...state.seatPlays };
        seatPlays[data.seatIndex] = {
          playerId: data.playerId,
          playerName: data.playerName,
          seatIndex: data.seatIndex,
          cards: [],
          description: '不出',
          handType: '',
          isPass: true,
        };
        return { seatPlays };
      });
    });

    socket.on('game:new_round', () => {
      set((state) => ({
        gameState: state.gameState ? { ...state.gameState, lastPlay: null } : null,
        seatPlays: { 0: null, 1: null, 2: null, 3: null },
      }));
    });

    socket.on('game:ended', (data: any) => {
      set({ gameState: null, seatPlays: { 0: null, 1: null, 2: null, 3: null } });
    });

    socket.on('game:action_error', (data: { message: string }) => {
      set({ error: data.message });
    });

    socket.on('game:hints', (data: { hints: { cardIds: number[]; cards: string[]; type: string; description: string }[] }) => {
      set({ hints: data.hints.map(h => ({ cardIds: h.cardIds, description: h.description })) });
    });

    socket.on('chat:message', (data: ChatMessage) => {
      set((state) => ({ chatMessages: [...state.chatMessages.slice(-50), data] }));
    });

    socket.on('error', (data: { message: string }) => {
      set({ error: data.message });
    });

    set({ socket });
  },

  disconnect: () => {
    get().socket?.disconnect();
    set({ socket: null, connected: false, playerId: null, room: null, gameState: null, myHand: [], seatPlays: { 0: null, 1: null, 2: null, 3: null } });
  },

  createRoom: (name, isPrivate, password, maxHands, playerName) => {
    get().socket?.emit('room:create', { roomName: name, isPrivate, password, maxHands, playerName });
  },

  joinRoom: (roomId, name) => {
    get().socket?.emit('room:join', { roomId, playerName: name });
  },

  leaveRoom: () => {
    get().socket?.emit('room:leave');
  },

  toggleReady: () => {
    const state = get();
    const player = state.room?.players.find(p => p.id === state.playerId);
    get().socket?.emit('room:ready', { ready: !player?.isReady });
  },

  startGame: () => {
    get().socket?.emit('game:start');
  },

  playCards: (cardIds) => {
    get().socket?.emit('game:play', { cardIds });
  },

  pass: () => {
    get().socket?.emit('game:pass');
  },

  getHints: () => {
    get().socket?.emit('game:hints');
  },

  sendChat: (msg) => {
    get().socket?.emit('chat:send', { message: msg });
  },

  setError: (err) => set({ error: err }),
}));
