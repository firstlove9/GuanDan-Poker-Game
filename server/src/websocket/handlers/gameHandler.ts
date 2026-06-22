import { Server, Socket } from 'socket.io';
import { RoomManager, RoomPlayer } from '../../room/RoomManager';
import { Card, cardToString, cardToShortCode, RANK_ORDER } from '../../core/card';

/** 将牌按点数降序、花色排序（♠♥♦♣），方便前端展示 */
function sortCardsForDisplay(cards: Card[]): Card[] {
  const suitOrder: Record<string, number> = { spades: 0, hearts: 1, diamonds: 2, clubs: 3 };
  return [...cards].sort((a, b) => {
    // 王牌排最前面
    if (a.type === 'joker' && b.type === 'joker') {
      return a.jokerType === 'big' ? -1 : 1;
    }
    if (a.type === 'joker') return -1;
    if (b.type === 'joker') return 1;
    // 按点数降序
    const ra = RANK_ORDER[a.rank] || 0;
    const rb = RANK_ORDER[b.rank] || 0;
    if (ra !== rb) return rb - ra;
    // 同点数按花色排
    return (suitOrder[a.suit] || 0) - (suitOrder[b.suit] || 0);
  });
}

export function setupGameHandlers(socket: Socket, io: Server, roomManager: RoomManager): void {
  const playerId = socket.data.playerId;

  socket.on('game:start', () => {
    const roomId = socket.data.roomId;
    if (!roomId) {
      socket.emit('error', { message: '你不在任何房间中' });
      return;
    }

    const result = roomManager.startGame(roomId);
    if (!result.success || !result.engine || !result.room) {
      socket.emit('error', { message: result.error });
      return;
    }

    const engine = result.engine;
    const state = engine.getState();

    // 给每个玩家发牌
    for (const p of state.players) {
      const playerSocket = findPlayerSocket(io, p.id);
      if (playerSocket) {
        playerSocket.emit('game:deal', {
          cards: p.cards.map(c => ({
            id: c.id,
            suit: c.type === 'normal' ? c.suit : undefined,
            rank: c.type === 'normal' ? c.rank : undefined,
            joker: c.type === 'joker' ? c.jokerType : undefined,
            code: cardToShortCode(c),
            display: cardToString(c),
          })),
          levelRank: state.levelRank,
          handNumber: state.handNumber,
        });
      }
    }

    // 通知所有玩家游戏开始
    io.to(roomId).emit('game:started', {
      players: state.players.map(p => ({
        id: p.id,
        name: p.name,
        seatIndex: p.seatIndex,
        cardCount: p.cards.length,
      })),
      levelRank: state.levelRank,
      handNumber: state.handNumber,
      currentPlayerId: state.players[state.currentPlayerIndex]?.id,
    });

    // 更新房间状态
    io.to(roomId).emit('room:updated', { type: 'updated', room: result.room });

    // 通知当前玩家出牌
    emitPlayerTurn(io, roomId, engine, state);
  });

  socket.on('game:play', (data: { cardIds: number[] }) => {
    const roomId = socket.data.roomId;
    if (!roomId) return;

    const engine = roomManager.getGameEngine(roomId);
    if (!engine) return;

    const state = engine.getState();
    const player = state.players.find(p => p.id === playerId);
    if (!player) return;

    // 找到选中的牌
    const selectedCards = player.cards.filter(c => data.cardIds.includes(c.id));
    if (selectedCards.length !== data.cardIds.length) return;

    const result = engine.playCards(playerId, selectedCards);
    if (!result.success) {
      socket.emit('game:action_error', { message: result.error });
      return;
    }

    // 广播出牌动作（包含seatIndex和playerName）
    const sortedPlayedCards = sortCardsForDisplay(selectedCards);
    io.to(roomId).emit('game:play_result', {
      playerId,
      playerName: player.name,
      seatIndex: player.seatIndex,
      cards: sortedPlayedCards.map(c => ({
        id: c.id,
        suit: c.type === 'normal' ? c.suit : undefined,
        rank: c.type === 'normal' ? c.rank : undefined,
        joker: c.type === 'joker' ? c.jokerType : undefined,
        code: cardToShortCode(c),
        display: cardToString(c),
      })),
      handType: result.analysis?.type,
      description: result.analysis?.description,
      cardCount: player.cards.length,
    });

    // 更新手牌给对应玩家
    const playerSocket = findPlayerSocket(io, playerId);
    if (playerSocket) {
      playerSocket.emit('game:hand_update', {
        cards: player.cards.map(c => ({
          id: c.id,
          suit: c.type === 'normal' ? c.suit : undefined,
          rank: c.type === 'normal' ? c.rank : undefined,
          joker: c.type === 'joker' ? c.jokerType : undefined,
          code: cardToShortCode(c),
          display: cardToString(c),
        })),
      });
    }

    // 检查游戏结束
    const newState = engine.getState();
    if (newState.phase === 'ended' as any) {
      const gameResult = engine.getResult();
      if (gameResult) {
        const levels = roomManager.settleLevelUp(roomId, { winTeam: gameResult.winTeam, order: gameResult.order });
        roomManager.endGame(roomId);
        
        io.to(roomId).emit('game:ended', {
          result: gameResult,
          levels,
          players: newState.players.map(p => ({
            id: p.id,
            name: p.name,
            seatIndex: p.seatIndex,
            finishOrder: p.finishOrder,
          })),
        });

        // 更新房间信息
        const room = roomManager.getRoom(roomId);
        if (room) {
          io.to(roomId).emit('room:updated', { type: 'updated', room });
        }
      }
      return;
    }

    emitPlayerTurn(io, roomId, engine, newState);
  });

  socket.on('game:pass', () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;

    const engine = roomManager.getGameEngine(roomId);
    if (!engine) return;

    const state = engine.getState();
    const player = state.players.find(p => p.id === playerId);
    if (!player) return;

    const result = engine.pass(playerId);
    if (!result.success) {
      socket.emit('game:action_error', { message: result.error });
      return;
    }

    // 包含seatIndex和playerName
    io.to(roomId).emit('game:player_passed', {
      playerId,
      playerName: player.name,
      seatIndex: player.seatIndex,
    });

    if (result.newRound) {
      io.to(roomId).emit('game:new_round', {});
    }

    emitPlayerTurn(io, roomId, engine, engine.getState());
  });

  socket.on('game:hints', () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const engine = roomManager.getGameEngine(roomId);
    if (!engine) return;
    const hints = engine.getHints(playerId);
    socket.emit('game:hints', {
      hints: hints.map(h => ({
        cardIds: h.cards.map(c => c.id),
        cards: h.cards.map(c => cardToString(c)),
        type: h.analysis.type,
        description: h.analysis.description,
      })),
    });
  });
}

function findPlayerSocket(io: Server, playerId: string): Socket | undefined {
  const sockets = io.sockets.sockets;
  for (const [, s] of sockets) {
    if (s.data.playerId === playerId) return s;
  }
  return undefined;
}

function emitPlayerTurn(io: Server, roomId: string, engine: any, state: any): void {
  const currentPlayer = state.players[state.currentPlayerIndex];
  if (!currentPlayer || currentPlayer.isOut) return;

  const canPass = state.lastPlay !== null;

  io.to(roomId).emit('game:player_turn', {
    playerId: currentPlayer.id,
    playerName: currentPlayer.name,
    canPass,
    lastPlay: state.lastPlay ? {
      playerId: state.lastPlay.playerId,
      description: state.lastPlay.description,
    } : null,
  });
}
