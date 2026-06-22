import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSocketStore } from '../stores/socketStore';

export default function RoomPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { room, playerId, connected, toggleReady, startGame, leaveRoom, error, setError } = useSocketStore();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (error) {
      const timer = setTimeout(() => setError(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [error]);

  useEffect(() => {
    if (room?.status === 'playing') {
      navigate(`/game/${roomId}`);
    }
  }, [room?.status]);

  const me = room?.players.find(p => p.id === playerId);
  const isHost = room?.hostId === playerId;
  const allReady = room?.players.length === 4 && room.players.every(p => p.isReady || p.isAI);

  const copyRoomId = () => {
    if (roomId) {
      navigator.clipboard.writeText(roomId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleLeave = () => {
    leaveRoom();
    navigate('/lobby');
  };

  const seatLabels = ['东', '南', '西', '北'];
  const seatEmojis = ['🐉', '🐍', '🐯', '🐢'];

  // 获取对家位置
  const teammateIndex = me ? (me.seatIndex + 2) % 4 : -1;
  const teammate = room?.players.find(p => p.seatIndex === teammateIndex);

  return (
    <div className="min-h-screen bg-gradient-to-b from-felt-700 to-felt-800 p-4 flex flex-col items-center">
      {/* 顶部 */}
      <div className="w-full max-w-2xl flex items-center justify-between mb-6">
        <button onClick={handleLeave} className="text-gray-400 hover:text-white">← 离开房间</button>
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gold-400">{room?.roomName || '掼蛋房间'}</h1>
          <p className="text-sm text-gray-400">
            房间号: <span className="text-gold-400 font-mono cursor-pointer" onClick={copyRoomId}>{roomId}</span>
            {copied ? ' ✓已复制' : ' (点击复制)'}
            {' · '}级牌: <span className="text-gold-400">{room?.levelRank}</span>
            {' · '}第{room?.totalHands ? room.totalHands + 1 : 1}局
          </p>
          <p className="text-sm text-gray-500">
            队伍A (东+西) {room?.scoreTeamA || 0} : {room?.scoreTeamB || 0} 队伍B (南+北)
          </p>
        </div>
        <div className="w-20" />
      </div>

      {/* 错误提示 */}
      {error && (
        <div className="w-full max-w-2xl mb-4 p-3 bg-red-900/50 border border-red-500/50 rounded-lg text-red-300 text-sm">
          {error}
        </div>
      )}

      {/* 牌桌 */}
      <div className="relative w-full max-w-lg aspect-square mb-6">
        {/* 桌面背景 */}
        <div className="absolute inset-0 bg-felt-600 bg-opacity-40 rounded-full border-4 border-double border-gold-500/30 shadow-inner" />
        
        {/* 中央信息 */}
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="text-center">
            <p className="text-5xl mb-2 font-bold text-gold-400">掼蛋</p>
            <p className="text-gray-500 text-sm">{room?.players.length || 0}/4 玩家</p>
          </div>
        </div>

        {/* 4个座位 */}
        {[0, 1, 2, 3].map(seatIdx => {
          const player = room?.players.find(p => p.seatIndex === seatIdx);
          const isMe = player?.id === playerId;
          const isTeammate = seatIdx === teammateIndex;
          const pos = [
            { top: '5%', left: '50%' },   // 上（对家）东 0
            { top: '50%', right: '5%' },   // 右 南 1
            { top: '80%', left: '50%' },   // 下（自己）西 2
            { top: '50%', left: '5%' },    // 左 北 3
          ][seatIdx];

          return (
            <div
              key={seatIdx}
              className="absolute transform -translate-x-1/2 -translate-y-1/2"
              style={pos as any}
            >
              {player ? (
                <div className={`text-center p-3 rounded-xl min-w-[100px] ${
                  isMe ? 'bg-gold-500/20 border-2 border-gold-500' :
                  isTeammate ? 'bg-blue-500/20 border-2 border-blue-500/50' :
                  'bg-felt-800/80 border border-gray-700'
                }`}>
                  <p className="text-lg mb-1">{seatEmojis[seatIdx]}</p>
                  <p className="text-sm font-bold text-white">{player.name}</p>
                  <p className="text-xs text-gray-400">{seatLabels[seatIdx]}位</p>
                  <div className={`mt-1 px-2 py-0.5 rounded-full text-xs inline-block ${
                    player.isReady ? 'bg-green-500/20 text-green-400' : 'bg-gray-700 text-gray-400'
                  }`}>
                    {player.isReady ? '已准备' : '未准备'}
                  </div>
                  {player.isAI && <p className="text-xs text-blue-400 mt-1">🤖 AI</p>}
                </div>
              ) : (
                <div className="text-center p-3 rounded-xl min-w-[100px] bg-felt-800/50 border border-dashed border-gray-700">
                  <p className="text-2xl text-gray-600 mb-1">🪑</p>
                  <p className="text-xs text-gray-500">空位</p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 底部操作 */}
      <div className="w-full max-w-md flex items-center justify-center gap-4">
        <button
          onClick={toggleReady}
          className={`px-8 py-3 rounded-xl font-bold transition-all ${
            me?.isReady
              ? 'bg-green-600 hover:bg-green-700 text-white'
              : 'bg-gold-500 hover:bg-gold-600 text-felt-800'
          }`}
        >
          {me?.isReady ? '取消准备' : '准备'}
        </button>

        {isHost && (
          <button
            onClick={startGame}
            disabled={!allReady}
            className="px-8 py-3 bg-red-600 hover:bg-red-700 disabled:bg-gray-600 disabled:text-gray-400 text-white font-bold rounded-xl transition-all"
          >
            开始游戏
          </button>
        )}
      </div>

      {!allReady && room?.players.length === 4 && (
        <p className="text-sm text-gray-500 mt-3">等待所有玩家准备...</p>
      )}
    </div>
  );
}