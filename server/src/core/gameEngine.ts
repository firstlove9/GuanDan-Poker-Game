/**
 * 掼蛋游戏引擎
 * 4人2v2，两副牌108张，每人27张
 * 逆时针出牌，三人都不出则本轮结束
 * 级牌/逢人配/进贡还贡
 */

import { Card, createDoubleDeck, shuffle, Rank } from './card';
import { HandTypeAnalyzer, HandAnalysis, HAND_TYPE_NAMES, HandType } from './handType';

export interface Player {
  id: string;
  name: string;
  seatIndex: number;   // 0,1,2,3 (逆时针)
  cards: Card[];
  isOut: boolean;       // 是否已出完牌
  finishOrder: number;  // 完牌顺序 0=未完成
}

export interface PlayRecord {
  playerId: string;
  cards: Card[];
  handType: HandType;
  description: string;
}

export enum GamePhase {
  DEALING = 'dealing',
  TRIBUTE = 'tribute',     // 进贡还贡阶段
  PLAYING = 'playing',
  ENDED = 'ended',
}

export interface GameState {
  phase: GamePhase;
  players: Player[];
  currentPlayerIndex: number;
  levelRank: Rank;                    // 当前级牌
  lastPlay: PlayRecord | null;        // 上一手出牌
  passCount: number;                   // 连续pass次数
  roundHistory: PlayRecord[];          // 本轮出牌记录
  finishOrder: string[];               // 完牌顺序 [playerId, ...]
  handNumber: number;                  // 局号
}

export class GameEngine {
  private state: GameState;
  private analyzer: HandTypeAnalyzer;
  
  // 进贡/还贡状态
  private tributeState: {
    phase: 'collect' | 'require_return' | 'done';
    contributions: Map<string, Card>;      // downstreamPlayer -> card 给上家的贡牌
    returns: Map<string, Card>;             // upstreamPlayer -> card 还的牌
    order: ('head' | 'second' | 'third' | 'last')[];
  } = { phase: 'done', contributions: new Map(), returns: new Map(), order: [] };

  constructor(players: { id: string; name: string; seatIndex: number }[], levelRank: Rank) {
    this.analyzer = new HandTypeAnalyzer(levelRank);
    
    this.state = {
      phase: GamePhase.DEALING,
      players: players.map(p => ({
        ...p,
        cards: [],
        isOut: false,
        finishOrder: 0,
      })),
      currentPlayerIndex: 0,
      levelRank,
      lastPlay: null,
      passCount: 0,
      roundHistory: [],
      finishOrder: [],
      handNumber: 1,
    };
  }

  getState(): GameState {
    return this.state;
  }

  getLevelRank(): Rank {
    return this.state.levelRank;
  }

  /**
   * 发牌
   */
  deal(): void {
    const deck = shuffle(createDoubleDeck());
    for (let i = 0; i < 4; i++) {
      this.state.players[i].cards = deck.slice(i * 27, (i + 1) * 27);
      this.state.players[i].isOut = false;
      this.state.players[i].finishOrder = 0;
    }
    // 第一局跳过进贡，直接进入出牌阶段
    this.state.phase = GamePhase.PLAYING;
  }

  /**
   * 获取进贡/还贡状态
   */
  getTributeState() {
    return this.tributeState;
  }

  /**
   * 设置上一局的排名（用于进贡判断）
   */
  setPreviousResult(order: ('head' | 'second' | 'third' | 'last')[]) {
    this.tributeState.order = order;
    this.tributeState.phase = 'collect';
  }

  /**
   * 玩家进贡：下游玩家选一张最大牌（非级牌红桃）给上游
   */
  submitTribute(playerId: string, card: Card): boolean {
    if (this.tributeState.phase !== 'collect') return false;
    this.tributeState.contributions.set(playerId, card);
    // 从手牌中移除
    const player = this.state.players.find(p => p.id === playerId);
    if (player) {
      player.cards = player.cards.filter(c => c.id !== card.id);
    }
    return true;
  }

  /**
   * 上游玩家还贡
   */
  returnTribute(playerId: string, card: Card): boolean {
    if (this.tributeState.phase !== 'require_return') return false;
    this.tributeState.returns.set(playerId, card);
    // 从手牌中移除
    const player = this.state.players.find(p => p.id === playerId);
    if (player) {
      player.cards = player.cards.filter(c => c.id !== card.id);
    }
    return true;
  }

  /**
   * 接收贡牌（添加到手牌）
   */
  receiveCard(playerId: string, card: Card): void {
    const player = this.state.players.find(p => p.id === playerId);
    if (player) {
      player.cards.push(card);
    }
  }

  /**
   * 完成进贡/还贡阶段
   */
  finishTribute(): void {
    this.tributeState.phase = 'done';
    this.state.phase = GamePhase.PLAYING;
    // 首轮由拿到级牌（红桃）的玩家先出
    this.determineFirstPlayer();
  }

  /**
   * 确定首轮出牌玩家（有红桃级牌的玩家先出）
   */
  private determineFirstPlayer(): void {
    for (let i = 0; i < 4; i++) {
      const p = this.state.players[i];
      if (p.cards.some(c => 
        c.type === 'normal' && 
        c.suit === 'hearts' && 
        c.rank === this.state.levelRank
      )) {
        this.state.currentPlayerIndex = i;
        return;
      }
    }
  }

  /**
   * 开始新一轮出牌
   */
  startNewRound(): void {
    this.state.lastPlay = null;
    this.state.passCount = 0;
    this.state.roundHistory = [];
  }

  /**
   * 玩家出牌
   */
  playCards(playerId: string, cards: Card[]): { success: boolean; analysis?: HandAnalysis; error?: string } {
    const player = this.state.players.find(p => p.id === playerId);
    if (!player) return { success: false, error: '玩家不存在' };
    
    const playerIndex = this.state.players.findIndex(p => p.id === playerId);
    if (playerIndex !== this.state.currentPlayerIndex) {
      return { success: false, error: '还没轮到你出牌' };
    }

    // 验证这些牌是否在玩家手牌中
    const playerCardIds = new Set(player.cards.map(c => c.id));
    for (const c of cards) {
      if (!playerCardIds.has(c.id)) {
        return { success: false, error: '你没有这张牌' };
      }
    }

    // 分析牌型
    const analysis = this.analyzer.analyze(cards);
    if (!analysis) {
      return { success: false, error: '无效的牌型组合' };
    }

    // 如果有上家出牌，必须比上家大
    if (this.state.lastPlay) {
      const prevAnalysis = this.analyzer.analyze(this.state.lastPlay.cards);
      if (prevAnalysis) {
        if (!this.analyzer.canBeat(analysis, prevAnalysis)) {
          return { 
            success: false, 
            error: `你的牌型不够大！需要出比「${this.state.lastPlay.description}」更大的牌型，或出炸弹/同花顺/天王炸`
          };
        }
      }
    }

    // 从手牌移除
    for (const c of cards) {
      player.cards = player.cards.filter(pc => pc.id !== c.id);
    }

    // 更新出牌记录
    this.state.lastPlay = {
      playerId,
      cards,
      handType: analysis.type,
      description: analysis.description,
    };
    this.state.roundHistory.push(this.state.lastPlay);
    this.state.passCount = 0;

    // 检查是否出完牌
    if (player.cards.length === 0) {
      player.isOut = true;
      player.finishOrder = this.state.finishOrder.length + 1;
      this.state.finishOrder.push(playerId);

      // 出完牌后：新轮从队友开始（接风规则）
      const teammateIndex = (playerIndex + 2) % 4;
      const teammate = this.state.players[teammateIndex];
      this.startNewRound();
      if (!teammate.isOut) {
        this.state.currentPlayerIndex = teammateIndex;
      } else {
        this.advanceToNextPlayer();
      }

      // 检查游戏是否结束（3人出完即结束，第4人自动末游）
      if (this.state.finishOrder.length >= 3) {
        // 给最后一个没出完的人标记末游
        const lastPlayer = this.state.players.find(p => !p.isOut);
        if (lastPlayer) {
          lastPlayer.isOut = true;
          lastPlayer.finishOrder = 4;
          this.state.finishOrder.push(lastPlayer.id);
        }
        this.state.phase = GamePhase.ENDED;
      }
    } else {
      this.advanceToNextPlayer();
    }

    return { success: true, analysis };
  }

  /**
   * 玩家过/PASS
   */
  pass(playerId: string): { success: boolean; error?: string; newRound?: boolean } {
    const playerIndex = this.state.players.findIndex(p => p.id === playerId);
    if (playerIndex !== this.state.currentPlayerIndex) {
      return { success: false, error: '还没轮到你' };
    }

    // 如果是本轮第一个出牌（无上家），不能pass
    if (!this.state.lastPlay) {
      return { success: false, error: '你是本轮第一个出牌，必须出牌！' };
    }

    this.state.passCount++;

    // 三人连续pass → 本轮结束，新轮开始
    if (this.state.passCount >= 3) {
      // 先记住上一手出牌人的索引，再清空
      const lastPlayPlayerIndex = this.findLastPlayPlayerIndex();
      this.startNewRound();
      this.state.currentPlayerIndex = lastPlayPlayerIndex;
      return { success: true, newRound: true };
    }

    this.advanceToNextPlayer();
    return { success: true };
  }

  /**
   * 玩家提示：给出所有可出的牌型组合
   */
  getHints(playerId: string): { cards: Card[]; analysis: HandAnalysis }[] {
    const player = this.state.players.find(p => p.id === playerId);
    if (!player) return [];

    const hints: { cards: Card[]; analysis: HandAnalysis }[] = [];
    const allCards = player.cards;
    
    // 获取上家牌型
    let prevAnalysis: HandAnalysis | null = null;
    if (this.state.lastPlay) {
      prevAnalysis = this.analyzer.analyze(this.state.lastPlay.cards);
    }

    // 简单提示：找单张、对子、炸弹等
    // 按点数分组
    const groups = new Map<string, Card[]>();
    for (const c of allCards) {
      const key = c.type === 'joker' ? `joker_${c.jokerType}` : c.rank;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(c);
    }

    // 单张
    for (const c of allCards) {
      const a = this.analyzer.analyze([c]);
      if (a && (!prevAnalysis || this.analyzer.canBeat(a, prevAnalysis))) {
        hints.push({ cards: [c], analysis: a });
      }
    }

    // 对子
    for (const [, group] of groups) {
      if (group.length >= 2 && group[0].type === 'normal') {
        const cards = group.slice(0, 2);
        const a = this.analyzer.analyze(cards);
        if (a && (!prevAnalysis || this.analyzer.canBeat(a, prevAnalysis))) {
          hints.push({ cards, analysis: a });
        }
      }
    }

    // 三张
    for (const [, group] of groups) {
      if (group.length >= 3 && group[0].type === 'normal') {
        const cards = group.slice(0, 3);
        const a = this.analyzer.analyze(cards);
        if (a && (!prevAnalysis || this.analyzer.canBeat(a, prevAnalysis))) {
          hints.push({ cards, analysis: a });
        }
      }
    }

    // 炸弹
    for (const [, group] of groups) {
      if (group.length >= 4 && group[0].type === 'normal') {
        const cards = group.slice(0, 4);
        const a = this.analyzer.analyze(cards);
        if (a && (!prevAnalysis || this.analyzer.canBeat(a, prevAnalysis))) {
          hints.push({ cards, analysis: a });
        }
      }
    }

    // 天王炸
    let bigJ = 0, smallJ = 0;
    for (const c of allCards) {
      if (c.type === 'joker') {
        if (c.jokerType === 'big') bigJ++; else smallJ++;
      }
    }
    if (bigJ >= 2 && smallJ >= 2) {
      const jokers = allCards.filter(c => c.type === 'joker');
      const royalCards = [
        ...jokers.filter(c => c.type === 'joker' && c.jokerType === 'big').slice(0, 2),
        ...jokers.filter(c => c.type === 'joker' && c.jokerType === 'small').slice(0, 2),
      ];
      const a = this.analyzer.analyze(royalCards);
      if (a && (!prevAnalysis || this.analyzer.canBeat(a, prevAnalysis))) {
        hints.push({ cards: royalCards, analysis: a });
      }
    }

    return hints;
  }

  // ==================== 辅助方法 ====================

  private advanceToNextPlayer(): void {
    for (let i = 1; i <= 4; i++) {
      const nextIndex = (this.state.currentPlayerIndex + i) % 4;
      const nextPlayer = this.state.players[nextIndex];
      if (!nextPlayer.isOut) {
        this.state.currentPlayerIndex = nextIndex;
        return;
      }
    }
    // 所有玩家都已出完牌
    this.state.phase = GamePhase.ENDED;
  }

  private findLastPlayPlayerIndex(): number {
    if (this.state.lastPlay) {
      return this.state.players.findIndex(p => p.id === this.state.lastPlay!.playerId);
    }
    return this.state.currentPlayerIndex;
  }

  /**
   * 获取当前操作玩家
   */
  getCurrentPlayer(): Player | null {
    return this.state.players[this.state.currentPlayerIndex] || null;
  }

  /**
   * 获取结算结果
   */
  getResult(): {
    order: { playerId: string; rank: 'head' | 'second' | 'third' | 'last' }[];
    winTeam: number; // 0=teamA, 1=teamB
  } | null {
    if (this.state.phase !== GamePhase.ENDED) return null;
    if (this.state.finishOrder.length < 3) return null;

    const order = this.state.finishOrder.map((pid, i) => ({
      playerId: pid,
      rank: (['head', 'second', 'third', 'last'] as const)[i],
    }));

    // teamA = seat 0,2; teamB = seat 1,3
    const teamA = this.state.players.filter(p => p.seatIndex % 2 === 0);
    const teamB = this.state.players.filter(p => p.seatIndex % 2 === 1);
    
    const teamAFinished = teamA.filter(p => p.isOut).length;
    const teamBFinished = teamB.filter(p => p.isOut).length;
    
    return {
      order,
      winTeam: teamAFinished >= 2 ? 0 : 1,
    };
  }
}
