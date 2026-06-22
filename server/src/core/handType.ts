/**
 * 掼蛋牌型识别与牌型比较
 * 
 * 牌型分类（8种基础牌型）：
 * 1. 单张 (Single)
 * 2. 对子 (Pair)
 * 3. 三张 (Triple)
 * 4. 三带二 (TripleWithPair)
 * 5. 顺子 5+连单 (Straight)
 * 6. 连对 3+连对 (ConsecutivePairs)
 * 7. 钢板/三顺 2+连三 (TripleStraight)
 * 8. 炸弹 4+同点 (Bomb)
 * 9. 同花顺 (StraightFlush)
 * 10. 天王炸/四大天王 (RoyalBomb)
 * 
 * 特殊牌：
 * - 级牌(levelRank)：每局升级后当前等级，如级牌=2时，2比A大
 * - 逢人配(wildCard)：红桃级牌可替代任意非王牌组成最大牌型
 * - 进贡/还贡规则
 */

import { Card, NormalCard, rankValue, compareCards, RANK_ORDER, Rank, isNormalCard } from './card';

/** 将已过滤 Joker 的数组转为 NormalCard 类型 */
function asNormal(cards: Card[]): NormalCard[] {
  return cards.filter(isNormalCard);
}

// ==================== 牌型枚举 ====================
export enum HandType {
  SINGLE = 'single',               // 单张
  PAIR = 'pair',                   // 对子
  TRIPLE = 'triple',               // 三张
  TRIPLE_WITH_PAIR = 'triple_with_pair', // 三带二
  STRAIGHT = 'straight',           // 顺子（5+连单）
  CONSECUTIVE_PAIRS = 'consecutive_pairs', // 连对（3+连对）
  TRIPLE_STRAIGHT = 'triple_straight',     // 钢板/三顺（2+连三）
  BOMB = 'bomb',                   // 炸弹（4+同点）
  STRAIGHT_FLUSH = 'straight_flush',       // 同花顺
  ROYAL_BOMB = 'royal_bomb',       // 天王炸
}

export interface HandAnalysis {
  type: HandType;
  cards: Card[];           // 构成牌型的牌（排序后）
  weight: number;           // 用于比较的权重值
  length: number;            // 牌张数
  mainRank?: string;         // 主要点数
  description: string;
}

// 牌型中文名
export const HAND_TYPE_NAMES: Record<HandType, string> = {
  [HandType.SINGLE]: '单张',
  [HandType.PAIR]: '对子',
  [HandType.TRIPLE]: '三张',
  [HandType.TRIPLE_WITH_PAIR]: '三带二',
  [HandType.STRAIGHT]: '顺子',
  [HandType.CONSECUTIVE_PAIRS]: '连对',
  [HandType.TRIPLE_STRAIGHT]: '钢板',
  [HandType.BOMB]: '炸弹',
  [HandType.STRAIGHT_FLUSH]: '同花顺',
  [HandType.ROYAL_BOMB]: '天王炸',
};

/**
 * 掼蛋牌型分析器
 * 接收选中的牌 + levelCard信息，返回牌型分析结果
 */
export class HandTypeAnalyzer {
  private levelRank: Rank;
  private wildSuit: 'hearts' = 'hearts'; // 逢人配花色
  
  constructor(levelRank: Rank) {
    this.levelRank = levelRank;
  }

  /**
   * 获取牌的"有效点数"，考虑级牌和逢人配
   */
  getEffectiveRank(card: Card): { rank: Rank; isWild: boolean } {
    if (card.type === 'joker') {
      return { rank: 'A', isWild: false }; // 王不算逢人配
    }
    return {
      rank: card.rank,
      isWild: card.suit === this.wildSuit && card.rank === this.levelRank
    };
  }

  /**
   * 牌的排序权重（考虑级牌和大小王）
   * 级牌 > A > K > ... > 2（当级牌为2时除外）
   * 大王(16) > 小王(15) > 级牌(14) > A(13) > K(12) > ...
   */
  getSortWeight(card: Card): number {
    if (card.type === 'joker') {
      return card.jokerType === 'big' ? 16 : 15;
    }
    const rv = rankValue(card.rank);
    if (card.rank === this.levelRank) {
      return 14; // 级牌在A之上
    }
    // 级牌占据14后，后续牌依次减一
    if (rv > rankValue(this.levelRank)) {
      return rv; // A=14（如果级牌≠A）或 A=13（如果级牌>A）
    }
    if (rv > rankValue(this.levelRank)) {
      return rv;
    }
    if (card.rank === this.levelRank) return 14;
    if (rv > rankValue(this.levelRank)) return rv;
    return rv;
  }

  /**
   * 按点数分组
   */
  private groupByRank(cards: Card[]): Map<string, Card[]> {
    const groups = new Map<string, Card[]>();
    for (const c of cards) {
      const key = c.type === 'joker' ? `joker_${c.jokerType}` : c.rank;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(c);
    }
    return groups;
  }

  /**
   * 识别牌的牌型（主入口）
   */
  analyze(cards: Card[]): HandAnalysis | null {
    if (!cards || cards.length === 0) return null;
    
    const sorted = [...cards].sort((a, b) => this.getSortWeight(a) - this.getSortWeight(b));
    const n = sorted.length;

    // 天王炸
    const royalBomb = this.checkRoyalBomb(sorted);
    if (royalBomb) return royalBomb;

    // 炸弹
    const bomb = this.checkBomb(sorted);
    if (bomb) return bomb;

    // 同花顺
    const sf = this.checkStraightFlush(sorted);
    if (sf) return sf;

    // 普通牌型
    if (n === 1) return this.buildSingle(sorted);
    if (n === 2) return this.buildPair(sorted);
    if (n === 3) return this.buildTriple(sorted);
    if (n === 5) {
      // 5张：可能是顺子、同花顺、三带二
      const tp = this.buildTripleWithPair(sorted);
      if (tp) return tp;
      const st = this.buildStraight(sorted);
      if (st) return st;
    }
    if (n === 6) {
      // 6张：可能是连对(3对)或钢板(2组三张)
      const cp = this.buildConsecutivePairs(sorted);
      if (cp) return cp;
      const ts = this.buildTripleStraight(sorted);
      if (ts) return ts;
    }

    // 无法识别的牌型
    return null;
  }

  /**
   * 检查天王炸（四张王牌）
   */
  private checkRoyalBomb(cards: Card[]): HandAnalysis | null {
    if (cards.length !== 4) return null;
    let bigJokers = 0, smallJokers = 0;
    for (const c of cards) {
      if (c.type === 'joker') {
        if (c.jokerType === 'big') bigJokers++;
        else smallJokers++;
      }
    }
    if (bigJokers === 2 && smallJokers === 2) {
      return {
        type: HandType.ROYAL_BOMB,
        cards,
        weight: 99999,
        length: 4,
        description: '天王炸',
      };
    }
    return null;
  }

  /**
   * 检查炸弹（4+张同点数）
   */
  private checkBomb(cards: Card[]): HandAnalysis | null {
    if (cards.length < 4) return null;
    
    // 不能含大小王
    if (cards.some(c => c.type === 'joker')) return null;

    const nc = asNormal(cards);
    const ranks = new Set(nc.map(c => c.rank));
    if (ranks.size === 1) {
      const mainRank = nc[0].rank;
      return {
        type: HandType.BOMB,
        cards,
        weight: 10000 + RANK_ORDER[mainRank] * 100 + cards.length * 10,
        length: cards.length,
        mainRank,
        description: `${cards.length}个${mainRank}炸弹`,
      };
    }
    return null;
  }

  /**
   * 检查同花顺（恰好5张）
   */
  private checkStraightFlush(cards: Card[]): HandAnalysis | null {
    if (cards.length !== 5) return null;
    if (cards.some(c => c.type === 'joker')) return null;

    const nc = asNormal(cards);
    const suit = nc[0].suit;
    if (!nc.every(c => c.suit === suit)) return null;

    // 检查连续
    if (!this.isConsecutive(cards)) return null;

    const maxCard = cards.reduce((max, c) =>
      this.getSortWeight(c) > this.getSortWeight(max) ? c : max
    );
    return {
      type: HandType.STRAIGHT_FLUSH,
      cards,
      weight: 50000 + this.getSortWeight(maxCard) * 100,
      length: cards.length,
      mainRank: nc[nc.length - 1].rank,
      description: `同花顺`,
    };
  }

  // ==================== 单/对/三 ====================

  private buildSingle(cards: Card[]): HandAnalysis {
    const w = this.getSortWeight(cards[0]);
    return {
      type: HandType.SINGLE,
      cards,
      weight: w,
      length: 1,
      description: this.getCardName(cards[0])
    };
  }

  private buildPair(cards: Card[]): HandAnalysis | null {
    if (cards.length !== 2) return null;
    // 两个大王或两个小王也算对子
    if (cards[0].type === 'joker' && cards[1].type === 'joker') {
      if (cards[0].jokerType === cards[1].jokerType) {
        const isBig = cards[0].jokerType === 'big';
        return {
          type: HandType.PAIR,
          cards,
          weight: isBig ? 16 : 15,
          length: 2,
          mainRank: isBig ? '大王' : '小王',
          description: `对${isBig ? '大' : '小'}王`,
        };
      }
      return null; // 一大一小王不是对子
    }
    if (cards.some(c => c.type === 'joker')) return null;
    const nc = asNormal(cards);
    if (nc[0].rank !== nc[1].rank) return null;
    return {
      type: HandType.PAIR,
      cards,
      weight: RANK_ORDER[nc[0].rank],
      length: 2,
      mainRank: nc[0].rank,
      description: `对${nc[0].rank}`,
    };
  }

  private buildTriple(cards: Card[]): HandAnalysis | null {
    if (cards.some(c => c.type === 'joker')) return null;
    const nc = asNormal(cards);
    if (nc[0].rank !== nc[1].rank || nc[1].rank !== nc[2].rank) return null;
    return {
      type: HandType.TRIPLE,
      cards,
      weight: RANK_ORDER[nc[0].rank] + 100,
      length: 3,
      mainRank: nc[0].rank,
      description: `三个${nc[0].rank}`,
    };
  }

  /**
   * 三带二
   */
  private buildTripleWithPair(cards: Card[]): HandAnalysis | null {
    if (cards.length !== 5) return null;
    const groups = this.groupByRank(cards);
    
    const entries = Array.from(groups.entries());
    let tripleRank = '';
    let pairRank = '';
    let pairGroup: Card[] = [];
    
    for (const [rankKey, group] of entries) {
      if (group.length === 3 && !rankKey.startsWith('joker')) {
        tripleRank = rankKey;
      } else if (group.length === 2) {
        // 对子可以是两个大王、两个小王、或普通对子
        if (rankKey.startsWith('joker')) {
          // joker_big 或 joker_small 的组，检查是否是同类型王
          if (group.every(c => c.type === 'joker' && c.jokerType === (group[0] as any).jokerType)) {
            pairRank = rankKey === 'joker_big' ? '大王' : '小王';
            pairGroup = group;
          }
        } else {
          pairRank = rankKey;
          pairGroup = group;
        }
      }
    }
    
    if (!tripleRank || !pairRank) return null;
    
    return {
      type: HandType.TRIPLE_WITH_PAIR,
      cards,
      weight: RANK_ORDER[tripleRank as Rank] + 200,
      length: 5,
      mainRank: tripleRank,
      description: `三带二(${tripleRank}带${pairRank})`,
    };
  }

  /**
   * 顺子（恰好5张连单）
   */
  private buildStraight(cards: Card[]): HandAnalysis | null {
    if (cards.length !== 5) return null;
    if (cards.some(c => c.type === 'joker')) return null;
    
    const nc = asNormal(cards);
    // 必须不重复点数
    const rankSet = new Set(nc.map(c => c.rank));
    if (rankSet.size !== cards.length) return null;
    
    if (!this.isConsecutive(cards)) return null;
    
    return {
      type: HandType.STRAIGHT,
      cards,
      weight: 400 + this.getSortWeight(cards[cards.length - 1]) * 2 + cards.length,
      length: cards.length,
      mainRank: nc[nc.length - 1].rank,
      description: `顺子`,
    };
  }

  /**
   * 连对/三连对（恰好3对=6张）
   */
  private buildConsecutivePairs(cards: Card[]): HandAnalysis | null {
    if (cards.length !== 6) return null;
    if (cards.some(c => c.type === 'joker')) return null;

    const groups = this.groupByRank(cards);
    const entries = Array.from(groups.entries());
    
    // 必须恰好3组，每组恰好2张
    if (entries.length !== 3) return null;
    if (!entries.every(([, g]) => g.length === 2)) return null;
    
    // 按点数排序
    const sortedRanks = entries
      .map(([rk]) => rk as Rank)
      .sort((a, b) => RANK_ORDER[a] - RANK_ORDER[b]);
    
    if (!this.areConsecutiveRanks(sortedRanks)) return null;
    
    return {
      type: HandType.CONSECUTIVE_PAIRS,
      cards,
      weight: 800 + RANK_ORDER[sortedRanks[sortedRanks.length - 1]] * 2 + sortedRanks.length * 3,
      length: cards.length,
      mainRank: sortedRanks[sortedRanks.length - 1],
      description: `三连对`,
    };
  }

  /**
   * 钢板/三顺（恰好2组三张=6张）
   */
  private buildTripleStraight(cards: Card[]): HandAnalysis | null {
    if (cards.length !== 6) return null;
    if (cards.some(c => c.type === 'joker')) return null;

    const groups = this.groupByRank(cards);
    const entries = Array.from(groups.entries());
    
    // 必须恰好2组，每组恰好3张
    if (entries.length !== 2) return null;
    if (!entries.every(([, g]) => g.length === 3)) return null;
    
    const sortedRanks = entries
      .map(([rk]) => rk as Rank)
      .sort((a, b) => RANK_ORDER[a] - RANK_ORDER[b]);
    
    if (!this.areConsecutiveRanks(sortedRanks)) return null;
    
    return {
      type: HandType.TRIPLE_STRAIGHT,
      cards,
      weight: 2000 + RANK_ORDER[sortedRanks[sortedRanks.length - 1]] * 5,
      length: cards.length,
      mainRank: sortedRanks[sortedRanks.length - 1],
      description: `钢板`,
    };
  }

  // ==================== 工具方法 ====================

  /**
   * 检查是否连续（含逢人配）
   */
  private isConsecutive(cards: Card[]): boolean {
    const sorted = [...cards].sort((a, b) => {
      const wa = this.getSortWeight(a);
      const wb = this.getSortWeight(b);
      return wa - wb;
    });
    
    for (let i = 0; i < sorted.length - 1; i++) {
      const w1 = this.getSortWeight(sorted[i]);
      const w2 = this.getSortWeight(sorted[i + 1]);
      if (w2 - w1 !== 1) return false;
    }
    return true;
  }

  private areConsecutiveRanks(ranks: Rank[]): boolean {
    for (let i = 0; i < ranks.length - 1; i++) {
      if (RANK_ORDER[ranks[i + 1]] - RANK_ORDER[ranks[i]] !== 1) return false;
    }
    return true;
  }

  private getCardName(card: Card): string {
    if (card.type === 'joker') return card.jokerType === 'big' ? '大王' : '小王';
    return `${card.suit[0]}${card.rank}`;
  }

  /**
   * 比较两个已识别的牌型
   * returns: >0 if a > b, <0 if a < b, 0 if equal/不可比
   * 
   * 标准掼蛋牌型大小：
   * 天王炸 > 6+张炸弹 > 同花顺 > 5张炸弹 > 4张炸弹 > 其他普通牌型
   * 普通牌型之间必须同类型同张数才能比较
   */
  compareHands(a: HandAnalysis, b: HandAnalysis): number {
    // 天王炸最大
    if (a.type === HandType.ROYAL_BOMB && b.type !== HandType.ROYAL_BOMB) return 1;
    if (b.type === HandType.ROYAL_BOMB && a.type !== HandType.ROYAL_BOMB) return -1;
    if (a.type === HandType.ROYAL_BOMB && b.type === HandType.ROYAL_BOMB) return 0;

    // 获取特殊牌型的等级
    const aLevel = this.getSpecialLevel(a);
    const bLevel = this.getSpecialLevel(b);

    // 如果一个是特殊牌型，另一个是普通牌型
    if (aLevel > 0 && bLevel === 0) return 1;
    if (aLevel === 0 && bLevel > 0) return -1;

    // 两个都是特殊牌型，按等级比较
    if (aLevel > 0 && bLevel > 0) {
      if (aLevel !== bLevel) return aLevel - bLevel;
      // 同等级特殊牌型内部比较
      if (a.type === HandType.BOMB && b.type === HandType.BOMB) {
        // 同张数炸弹比点数
        if (a.length !== b.length) return a.length - b.length;
        return a.weight - b.weight;
      }
      if (a.type === HandType.STRAIGHT_FLUSH && b.type === HandType.STRAIGHT_FLUSH) {
        return a.weight - b.weight;
      }
      return 0;
    }

    // 两个都是普通牌型：必须同类型才可比
    if (a.type !== b.type) return 0;
    return a.weight - b.weight;
  }

  /**
   * 获取特殊牌型的等级（用于跨类型比较）
   * 0=普通牌型, 1=4张炸弹, 2=5张炸弹, 3=同花顺, 4=6张炸弹, 5=7张炸弹, ...
   * 99=天王炸
   */
  private getSpecialLevel(analysis: HandAnalysis): number {
    if (analysis.type === HandType.ROYAL_BOMB) return 99;
    if (analysis.type === HandType.STRAIGHT_FLUSH) return 3;
    if (analysis.type === HandType.BOMB) {
      // 4张=1, 5张=2, 6张=4, 7张=5, 8张=6, ...
      const n = analysis.length;
      if (n <= 4) return 1;
      if (n === 5) return 2;
      return n - 2; // 6→4, 7→5, 8→6, ...
    }
    return 0;
  }

  /**
   * 检查某种牌型是否可以打过上家牌型
   */
  canBeat(myAnalysis: HandAnalysis | null, prevAnalysis: HandAnalysis | null): boolean {
    if (!myAnalysis) return false;
    if (!prevAnalysis) return true; // 无上家，任意合法牌型可出

    // 天王炸可以打任意牌型
    if (myAnalysis.type === HandType.ROYAL_BOMB) return true;

    // 天王炸不能被打（除非另一个天王炸，上面已处理）
    if (prevAnalysis.type === HandType.ROYAL_BOMB) return false;

    const myLevel = this.getSpecialLevel(myAnalysis);
    const prevLevel = this.getSpecialLevel(prevAnalysis);

    // 特殊牌型 vs 特殊牌型：等级高的赢
    if (myLevel > 0 && prevLevel > 0) {
      if (myLevel > prevLevel) return true;
      if (myLevel < prevLevel) return false;
      // 同等级：比内部大小
      return this.compareHands(myAnalysis, prevAnalysis) > 0;
    }

    // 特殊牌型 vs 普通牌型：特殊牌型赢
    if (myLevel > 0 && prevLevel === 0) return true;

    // 普通牌型 vs 特殊牌型：不能打
    if (myLevel === 0 && prevLevel > 0) return false;

    // 普通牌型 vs 普通牌型：必须同类型
    if (myAnalysis.type !== prevAnalysis.type) return false;
    return this.compareHands(myAnalysis, prevAnalysis) > 0;
  }
}

/**
 * 智能理牌：将手牌按牌型组合最优解排列
 * 模仿腾讯大掼蛋的智能AI理牌功能
 */
export function arrangeHand(cards: Card[]): Card[][] {
  if (cards.length === 0) return [];
  
  const result: Card[][] = [];
  const remaining = [...cards];
  
  // 1. 先找出大小王
  const jokers = remaining.filter(c => c.type === 'joker');
  const nonJokers = remaining.filter(c => c.type !== 'joker');
  
  // 把王放最前面
  if (jokers.length > 0) {
    jokers.sort((a, b) => compareCards(b, a)); // 大王在前
    result.push(jokers);
  }
  
  // 2. 找出逢人配（红桃级牌）
  // 3. 按点数分组排序普通牌
  const sorted = [...nonJokers].sort((a, b) => compareCards(b, a)); // 降序
  
  // 按点数分组，保留同点数牌
  const nc = asNormal(nonJokers);
  const groups: Map<string, NormalCard[]> = new Map();
  for (const c of nc) {
    const key = c.rank;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(c);
  }
  
  // 按rank降序遍历分组
  const rankOrder: Rank[] = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'];
  
  for (const r of rankOrder) {
    const group = groups.get(r);
    if (group && group.length > 0) {
      // 同级牌按花色排：♠ ♥ ♦ ♣（但同花色放在一起）
      group.sort((a, b) => {
        const suitOrder: Record<string, number> = { spades: 0, hearts: 1, diamonds: 2, clubs: 3 };
        return suitOrder[a.suit] - suitOrder[b.suit];
      });
      result.push(group);
    }
  }
  
  return result;
}
