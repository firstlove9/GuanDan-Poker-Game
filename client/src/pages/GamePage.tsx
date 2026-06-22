import { useEffect, useState, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSocketStore } from '../stores/socketStore';
import { CardData, SeatPlayRecord } from '../types';

// ===== 常量 =====
const SUIT_SYMBOLS: Record<string, string> = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' };

// ===== 腾讯掼蛋式理牌 =====
// 返回分组：每组是同一点数的牌（方便竖向叠放显示炸弹/同花顺）
function arrangeCardsGrouped(cards: CardData[]): CardData[][] {
  const jokers = cards.filter(c => c.joker);
  const normals = cards.filter(c => !c.joker);

  // 按点数分组
  const groups: Map<string, CardData[]> = new Map();
  for (const c of normals) {
    const key = c.rank || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(c);
  }

  // 同级牌按花色排：♠ ♥ ♦ ♣
  const suitOrder: Record<string, number> = { spades: 0, hearts: 1, diamonds: 2, clubs: 3 };
  for (const [, g] of groups) {
    g.sort((a, b) => (suitOrder[a.suit || ''] || 0) - (suitOrder[b.suit || ''] || 0));
  }

  // 按点数降序排列分组
  const result: CardData[][] = [];
  const bigJokers = jokers.filter(j => j.joker === 'big');
  const smallJokers = jokers.filter(j => j.joker === 'small');
  if (bigJokers.length > 0) result.push(bigJokers);
  if (smallJokers.length > 0) result.push(smallJokers);

  const ranks = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'];
  for (const r of ranks) {
    if (groups.has(r)) result.push(groups.get(r)!);
  }

  return result;
}

function getCardColor(card: CardData): string {
  if (card.joker === 'big') return '#e74c3c';
  if (card.joker === 'small') return '#2c3e50';
  if (card.suit === 'hearts' || card.suit === 'diamonds') return '#e74c3c';
  return '#1a1a2e';
}

// ===== 小扑克牌组件（出牌区用） =====
function MiniCard({ card, size = 'normal' }: { card: CardData; size?: 'normal' | 'small' }) {
  const isJoker = !!card.joker;
  const color = getCardColor(card);
  const sz = size === 'small' ? 40 : 50;
  const fontSize = size === 'small' ? 10 : 12;
  const symbolSize = size === 'small' ? 14 : 18;

  return (
    <div style={{
      width: sz, height: sz * 1.4,
      background: 'linear-gradient(145deg, #fff 0%, #f0ebe0 100%)',
      borderRadius: 4, border: '1px solid #ccc',
      display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-start',
      padding: '3px 0 0 4px',
      position: 'relative', flexShrink: 0,
      boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
    }}>
      {isJoker ? (
        <span style={{ fontSize: fontSize, color, fontWeight: 'bold', lineHeight: 1.2, writingMode: 'vertical-rl' }}>
          {card.joker === 'big' ? '大王' : '小王'}
        </span>
      ) : (
        <>
          <span style={{ fontSize: fontSize, color, fontWeight: 'bold', lineHeight: 1 }}>{card.rank}</span>
          <span style={{ fontSize: symbolSize, color, lineHeight: 1 }}>{SUIT_SYMBOLS[card.suit || '']}</span>
        </>
      )}
    </div>
  );
}

// ===== 出牌展示区 =====
function PlayArea({ record }: { record: SeatPlayRecord | null }) {
  if (!record) return null;

  const isPass = record.isPass;
  const isBomb = record.handType === 'bomb' || record.handType === 'tianwang' || record.handType === 'tonghuashun';

  return (
    <div className="flex flex-col items-center animate-slideIn">
      {isPass ? (
        <span className="text-gray-400 text-sm font-bold bg-black/30 px-3 py-1 rounded-lg">不出</span>
      ) : (
        <>
          <div className="flex items-end">
            {record.cards.map((card, i) => (
              <div key={card.id} style={{ marginLeft: i > 0 ? -6 : 0, zIndex: i }}>
                <MiniCard card={card} size="small" />
              </div>
            ))}
          </div>
          <span className={`text-xs mt-1 font-bold px-2 py-0.5 rounded ${
            isBomb ? 'bg-red-500/30 text-red-300' : 'bg-gold-500/20 text-gold-300'
          }`}>
            {record.description}
          </span>
        </>
      )}
    </div>
  );
}

// ===== 主页面 =====
export default function GamePage() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { room, gameState, myHand, playerId, seatPlays, playCards, pass, getHints, sendChat, chatMessages, error, hints, setError } = useSocketStore();

  const [selectedCardIds, setSelectedCardIds] = useState<Set<number>>(new Set());
  const [chatInput, setChatInput] = useState('');
  const [hintIndex, setHintIndex] = useState(0);
  const [showChat, setShowChat] = useState(false);

  // 腾讯掼蛋式分组理牌
  const cardGroups = useMemo(() => arrangeCardsGrouped(myHand), [myHand]);

  // 清除错误提示
  useEffect(() => {
    if (error) {
      const timer = setTimeout(() => setError(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [error]);

  // 计算相对座位
  const mySeatIndex = room?.players.find(p => p.id === playerId)?.seatIndex ?? 0;
  const relToAbs = (rel: number): number => (mySeatIndex + rel) % 4;

  const isMyTurn = gameState?.currentPlayerId === playerId;

  const toggleCard = (cardId: number) => {
    if (!isMyTurn) return;
    const next = new Set(selectedCardIds);
    if (next.has(cardId)) next.delete(cardId); else next.add(cardId);
    setSelectedCardIds(next);
  };

  const handlePlay = () => {
    if (selectedCardIds.size === 0) return;
    playCards(Array.from(selectedCardIds));
    setSelectedCardIds(new Set());
    setHintIndex(0);
  };

  const handlePass = () => {
    if (!gameState?.canPass) return;
    pass();
    setSelectedCardIds(new Set());
  };

  const handleHint = () => {
    getHints();
    setTimeout(() => {
      const state = useSocketStore.getState();
      if (state.hints.length > 0) {
        const idx = hintIndex % state.hints.length;
        setSelectedCardIds(new Set(state.hints[idx].cardIds));
        setHintIndex(idx + 1);
      }
    }, 200);
  };

  const handleSendChat = () => {
    if (!chatInput.trim()) return;
    sendChat(chatInput.trim());
    setChatInput('');
  };

  const getPlayerInfo = (absSeat: number) => {
    const p = room?.players.find(p => p.seatIndex === absSeat);
    const gp = gameState?.players?.find(p => p.seatIndex === absSeat);
    return p ? { ...p, cardCount: gp?.cardCount ?? p.cardCount, isOut: gp?.isOut, finishOrder: gp?.finishOrder } : null;
  };

  const getSeatPlay = (absSeat: number): SeatPlayRecord | null => seatPlays[absSeat] ?? null;

  if (!room || !gameState) {
    return (
      <div className="h-screen bg-gradient-to-b from-[#0a2e1a] to-[#071a10] flex items-center justify-center">
        <div className="text-center">
          <p className="text-4xl mb-4 font-bold text-gold-400">掼蛋</p>
          <p className="text-gray-400">等待游戏开始...</p>
        </div>
      </div>
    );
  }

  const seats = [0, 1, 2, 3].map(rel => relToAbs(rel));

  return (
    <div className="h-screen bg-gradient-to-b from-[#0a2e1a] to-[#071a10] relative overflow-hidden select-none" style={{ fontFamily: "'Microsoft YaHei', 'PingFang SC', sans-serif" }}>

      {/* ===== 顶部信息栏 ===== */}
      <div className="absolute top-0 left-0 right-0 h-10 flex items-center justify-between px-4 bg-black/30 z-30">
        <div className="flex items-center gap-2 text-xs">
          <span className="text-gray-400">第{gameState.handNumber}局</span>
          <span className="bg-gold-500/30 text-gold-300 px-2 py-0.5 rounded font-bold">{gameState.levelRank}级</span>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="text-blue-300">我方 {room.scoreTeamA}</span>
          <span className="text-gray-500">:</span>
          <span className="text-red-300">{room.scoreTeamB} 对方</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowChat(!showChat)} className="text-gray-400 hover:text-white text-sm">💬</button>
        </div>
      </div>

      {/* ===== 错误提示 ===== */}
      {error && (
        <div className="absolute top-12 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-red-900/80 border border-red-500/50 rounded-lg text-red-200 text-sm animate-fadeIn">
          {error}
        </div>
      )}

      {/* ===== 牌桌区域（居中紧凑） ===== */}
      <div className="absolute inset-0 flex items-center justify-center" style={{ top: 40, bottom: 220 }}>

        <div className="relative w-[360px] h-[280px]">
          {/* 桌面背景 */}
          <div className="absolute inset-0 rounded-[50%] bg-gradient-to-b from-[#1a5c3a] to-[#0d3d22] border-4 border-[#2a7a4a] shadow-[0_0_40px_rgba(0,0,0,0.5)]" />
          <div className="absolute inset-4 rounded-[50%] bg-gradient-to-b from-[#1e6b42]/50 to-transparent" />

          {/* ===== 对家（上方） ===== */}
          <div className="absolute -top-16 left-1/2 -translate-x-1/2 flex flex-col items-center">
            <PlayerLabel player={getPlayerInfo(seats[2])} isCurrentTurn={gameState.currentPlayerId === getPlayerInfo(seats[2])?.id} isTeammate={true} />
            <div className="mt-1">
              <PlayArea record={getSeatPlay(seats[2])} />
            </div>
          </div>

          {/* ===== 左家 ===== */}
          <div className="absolute top-1/2 -translate-y-1/2 -left-24 flex flex-col items-center">
            <PlayerLabel player={getPlayerInfo(seats[3])} isCurrentTurn={gameState.currentPlayerId === getPlayerInfo(seats[3])?.id} isTeammate={false} />
            <div className="mt-1">
              <PlayArea record={getSeatPlay(seats[3])} />
            </div>
          </div>

          {/* ===== 右家 ===== */}
          <div className="absolute top-1/2 -translate-y-1/2 -right-24 flex flex-col items-center">
            <PlayerLabel player={getPlayerInfo(seats[1])} isCurrentTurn={gameState.currentPlayerId === getPlayerInfo(seats[1])?.id} isTeammate={false} />
            <div className="mt-1">
              <PlayArea record={getSeatPlay(seats[1])} />
            </div>
          </div>

          {/* ===== 自己出牌区（下方） ===== */}
          <div className="absolute -bottom-16 left-1/2 -translate-x-1/2">
            <PlayArea record={getSeatPlay(seats[0])} />
          </div>

          {/* ===== 中央信息 ===== */}
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center">
              {gameState.currentPlayerId && gameState.currentPlayerId !== playerId && (
                <p className="text-gold-300/70 text-xs animate-pulse">
                  等待 {gameState.players?.find(p => p.id === gameState.currentPlayerId)?.name} 出牌
                </p>
              )}
              {isMyTurn && (
                <p className="text-gold-400 text-sm font-bold animate-pulse">
                  你的回合
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ===== 自己的玩家标签 ===== */}
      <div className="absolute left-4 flex flex-col items-center" style={{ bottom: 224 }}>
        <PlayerLabel player={getPlayerInfo(seats[0])} isCurrentTurn={isMyTurn} isTeammate={false} isMe={true} />
      </div>

      {/* ===== 底部手牌区 ===== */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent" style={{ height: 215 }}>
        {/* 操作按钮行 */}
        <div className="flex justify-center items-center gap-3 pt-2 pb-1" style={{ height: 44 }}>
          {isMyTurn ? (
            <>
              <button
                onClick={handlePlay}
                disabled={selectedCardIds.size === 0}
                className="px-6 py-1.5 bg-gradient-to-b from-[#f0c060] to-[#d4a030] hover:from-[#f8d080] hover:to-[#e0b040] disabled:from-gray-600 disabled:to-gray-700 disabled:text-gray-400 text-[#3a2a0a] font-bold rounded-lg text-sm shadow-lg transition-all active:scale-95"
              >
                出牌{selectedCardIds.size > 0 ? `(${selectedCardIds.size}张)` : ''}
              </button>
              {gameState.canPass && (
                <button
                  onClick={handlePass}
                  className="px-6 py-1.5 bg-gradient-to-b from-gray-500 to-gray-600 hover:from-gray-400 hover:to-gray-500 text-white font-bold rounded-lg text-sm shadow-lg transition-all active:scale-95"
                >
                  不出
                </button>
              )}
              <button
                onClick={handleHint}
                className="px-4 py-1.5 bg-gradient-to-b from-[#3a7a5a] to-[#2a5a3a] hover:from-[#4a8a6a] hover:to-[#3a6a4a] text-white font-bold rounded-lg text-sm shadow-lg transition-all active:scale-95"
              >
                提示
              </button>
            </>
          ) : (
            <span className="text-gray-500 text-xs">等待出牌...</span>
          )}
        </div>

        {/* 手牌 - 腾讯掼蛋式理牌：同级牌水平微偏展开 */}
        <div className="flex justify-center items-end px-2 overflow-x-auto" style={{ height: 165 }}>
          <div className="flex items-end">
            {cardGroups.map((group, gi) => {
              const isBomb = group.length >= 4;

              return (
                <div
                  key={gi}
                  className="flex items-end"
                  style={{
                    marginLeft: gi > 0 ? (cardGroups.length > 15 ? 3 : 6) : 0,
                    marginRight: 2,
                  }}
                >
                  {group.map((card, ci) => {
                    const isSelected = selectedCardIds.has(card.id);
                    const color = getCardColor(card);
                    const isJoker = !!card.joker;
                    // 同级牌之间微偏移，保证每张牌的点数花色都可见
                    const overlapX = group.length <= 1 ? 0 : ci * 14;

                    return (
                      <div
                        key={card.id}
                        onClick={() => toggleCard(card.id)}
                        className="transition-all duration-100 cursor-pointer"
                        style={{
                          marginLeft: ci > 0 ? -38 + 14 : 0, // 重叠大部分但保留14px可见区域
                          zIndex: isSelected ? 100 : gi * 10 + ci,
                          transform: isSelected ? 'translateY(-20px)' : 'translateY(0)',
                        }}
                      >
                        <div style={{
                          width: 52, height: 72,
                          background: isSelected
                            ? 'linear-gradient(145deg, #fff8e0 0%, #f0e0b0 100%)'
                            : isBomb
                            ? 'linear-gradient(145deg, #fff5f5 0%, #ffe0e0 100%)'
                            : 'linear-gradient(145deg, #ffffff 0%, #e8e0d0 100%)',
                          borderRadius: 5,
                          border: isSelected ? '2px solid #f0c060' : isBomb ? '2px solid #e74c3c' : '1px solid #bbb',
                          display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-start',
                          padding: '3px 0 0 4px',
                          position: 'relative',
                          boxShadow: isSelected
                            ? '0 6px 20px rgba(240,192,96,0.5)'
                            : isBomb
                            ? '0 2px 8px rgba(231,76,60,0.3)'
                            : '0 2px 6px rgba(0,0,0,0.3)',
                        }}>
                          {isJoker ? (
                            <span style={{ fontSize: 11, color, fontWeight: 'bold', lineHeight: 1.2, writingMode: 'vertical-rl' }}>
                              {card.joker === 'big' ? '大王' : '小王'}
                            </span>
                          ) : (
                            <>
                              <span style={{ fontSize: 14, color, fontWeight: 'bold', lineHeight: 1 }}>{card.rank}</span>
                              <span style={{ fontSize: 16, color, lineHeight: 1.2 }}>{SUIT_SYMBOLS[card.suit || '']}</span>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ===== 聊天面板 ===== */}
      {showChat && (
        <div className="absolute bottom-48 right-4 w-56 max-h-44 bg-black/70 rounded-xl p-2 border border-gray-700/50 z-40 flex flex-col">
          <div className="flex-1 overflow-y-auto text-xs space-y-1 mb-2 max-h-24">
            {chatMessages.slice(-8).map((msg, i) => (
              <p key={i}>
                <span className="text-gold-400">{msg.playerName}:</span>{' '}
                <span className="text-white">{msg.message}</span>
              </p>
            ))}
          </div>
          <div className="flex gap-1">
            <input
              type="text"
              value={chatInput}
              onChange={e => setChatInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSendChat()}
              placeholder="说点什么..."
              className="flex-1 px-2 py-1 bg-gray-800 rounded text-white text-xs placeholder-gray-600 focus:outline-none"
            />
            <button onClick={handleSendChat} className="px-2 py-1 bg-gold-500 rounded text-[#3a2a0a] text-xs font-bold">发</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ===== 玩家标签组件 =====
function PlayerLabel({ player, isCurrentTurn, isTeammate, isMe }: {
  player: { id: string; name: string; seatIndex: number; cardCount: number; isOut?: boolean; finishOrder?: number; isAI?: boolean } | null;
  isCurrentTurn: boolean;
  isTeammate: boolean;
  isMe?: boolean;
}) {
  if (!player) return null;

  const finishLabels: Record<number, string> = { 1: '头游', 2: '二游', 3: '三游', 4: '末游' };

  return (
    <div className={`flex items-center gap-2 px-3 py-1.5 rounded-xl transition-all duration-300 ${
      isCurrentTurn ? 'ring-2 ring-gold-400 shadow-[0_0_12px_rgba(240,192,96,0.3)]' : ''
    } ${
      isMe ? 'bg-gold-500/20 border border-gold-500/50' :
      isTeammate ? 'bg-blue-500/15 border border-blue-500/40' :
      'bg-black/40 border border-gray-600/40'
    }`}>
      <div className="w-8 h-8 rounded-full bg-gradient-to-b from-gray-600 to-gray-800 flex items-center justify-center text-sm border border-gray-500/50">
        {player.isAI ? '🤖' : isMe ? '😎' : isTeammate ? '🤝' : '😈'}
      </div>
      <div className="text-left">
        <p className="text-xs font-bold text-white leading-tight max-w-[60px] truncate">{player.name}</p>
        {player.isOut && player.finishOrder ? (
          <span className={`text-[10px] font-bold ${
            player.finishOrder === 1 ? 'text-gold-400' :
            player.finishOrder === 2 ? 'text-green-400' :
            player.finishOrder === 3 ? 'text-blue-400' : 'text-gray-400'
          }`}>{finishLabels[player.finishOrder]}</span>
        ) : (
          <span className="text-[10px] text-gray-400">{player.cardCount}张</span>
        )}
      </div>
      {isTeammate && (
        <span className="text-[9px] bg-blue-500/30 text-blue-300 px-1 py-0.5 rounded">队友</span>
      )}
    </div>
  );
}
