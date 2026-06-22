/**
 * 掼蛋纸牌定义
 * 两副牌共108张（含大小王各2张）
 */

export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type Rank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'A';
export type JokerType = 'small' | 'big';

export interface NormalCard {
  type: 'normal';
  suit: Suit;
  rank: Rank;
  id: number;       // 0-103 唯一ID（两副牌）
}

export interface JokerCard {
  type: 'joker';
  jokerType: JokerType;
  id: number;
}

export type Card = NormalCard | JokerCard;

export const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

export const SUIT_COLORS: Record<Suit, string> = {
  spades: '#1a1a2e',
  hearts: '#e74c3c',
  diamonds: '#e74c3c',
  clubs: '#1a1a2e',
};

export const RANK_ORDER: Record<Rank, number> = {
  '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8,
  '9': 9, '10': 10, 'J': 11, 'Q': 12, 'K': 13, 'A': 14,
};

export function rankValue(rank: Rank): number {
  return RANK_ORDER[rank];
}

export function cardToString(card: Card): string {
  if (card.type === 'joker') {
    return card.jokerType === 'big' ? '大王' : '小王';
  }
  return `${SUIT_SYMBOLS[card.suit]}${card.rank}`;
}

export function isNormalCard(card: Card): card is NormalCard {
  return card.type === 'normal';
}

export function cardRank(card: Card): string {
  return card.type === 'joker' ? (card.jokerType === 'big' ? 'BJ' : 'SJ') : card.rank;
}

export function cardSuit(card: Card): Suit | undefined {
  return card.type === 'joker' ? undefined : card.suit;
}

export function cardToShortCode(card: Card): string {
  if (card.type === 'joker') {
    return card.jokerType === 'big' ? 'BJ' : 'SJ';
  }
  return `${card.suit[0].toUpperCase()}${card.rank}`;
}

export function compareCards(a: Card, b: Card): number {
  // 大王 > 小王 > 普通牌
  if (a.type === 'joker' && b.type === 'joker') {
    return a.jokerType === 'big' ? (b.jokerType === 'big' ? 0 : 1) : (b.jokerType === 'big' ? -1 : 0);
  }
  if (a.type === 'joker') return 1;
  if (b.type === 'joker') return -1;
  return rankValue(a.rank) - rankValue(b.rank);
}

/**
 * 创建一副牌（54张）
 */
export function createDeck(startId: number): Card[] {
  const cards: Card[] = [];
  const suits: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
  const ranks: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  
  for (const suit of suits) {
    for (const rank of ranks) {
      cards.push({ type: 'normal', suit, rank, id: startId + cards.length });
    }
  }
  cards.push({ type: 'joker', jokerType: 'small', id: startId + cards.length });
  cards.push({ type: 'joker', jokerType: 'big', id: startId + cards.length });
  return cards;
}

/**
 * 创建两副牌（108张）
 */
export function createDoubleDeck(): Card[] {
  return [...createDeck(0), ...createDeck(54)];
}

/**
 * Fisher-Yates 洗牌
 */
export function shuffle(cards: Card[]): Card[] {
  const arr = [...cards];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
