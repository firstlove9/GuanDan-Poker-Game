export interface CardData {
  id: number;
  suit?: 'spades' | 'hearts' | 'diamonds' | 'clubs';
  rank?: string;
  joker?: 'small' | 'big';
  code: string;
  display: string;
}

export interface PlayerInfo {
  id: string;
  name: string;
  seatIndex: number;
  cardCount: number;
  isOut?: boolean;
  finishOrder?: number;
  isOnline?: boolean;
  isReady?: boolean;
  avatar?: string;
  isAI?: boolean;
}

export interface RoomData {
  roomId: string;
  roomName: string;
  hostId: string;
  status: 'waiting' | 'playing';
  players: PlayerInfo[];
  levelRank: string;
  totalHands: number;
  scoreTeamA: number;
  scoreTeamB: number;
  createdAt: number;
  isPrivate: boolean;
  maxHands: number;
}

export interface LastPlayData {
  playerId: string;
  description: string;
  cards?: CardData[];
  handType?: string;
}

/** 单个座位上的出牌记录 */
export interface SeatPlayRecord {
  playerId: string;
  playerName: string;
  seatIndex: number;
  cards: CardData[];
  description: string;
  handType: string;
  isPass?: boolean;
}

export interface GameStateData {
  players: PlayerInfo[];
  levelRank: string;
  handNumber: number;
  currentPlayerId: string | null;
  lastPlay: LastPlayData | null;
  canPass: boolean;
}

export interface ChatMessage {
  playerId: string;
  playerName: string;
  message: string;
  timestamp: number;
}
