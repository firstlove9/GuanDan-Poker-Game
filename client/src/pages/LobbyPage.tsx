import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSocketStore } from '../stores/socketStore';
import { RoomData } from '../types';

export default function LobbyPage() {
  const navigate = useNavigate();
  const { socket, connected, playerId, joinRoom } = useSocketStore();
  const [rooms, setRooms] = useState<RoomData[]>([]);
  const [joinName, setJoinName] = useState('');
  const [selectedRoom, setSelectedRoom] = useState<string | null>(null);

  useEffect(() => {
    if (!connected) return;
    // 请求房间列表
    socket?.emit('room:list');
    
    const handleList = (data: { rooms: RoomData[] }) => {
      setRooms(data.rooms || []);
    };
    socket?.on('room:list', handleList);
    
    // 定时刷新
    const interval = setInterval(() => socket?.emit('room:list'), 3000);
    
    return () => {
      socket?.off('room:list', handleList);
      clearInterval(interval);
    };
  }, [socket, connected]);

  const handleJoin = (room: RoomData) => {
    if (!joinName.trim()) return;
    joinRoom(room.roomId, joinName.trim());
    navigate(`/room/${room.roomId}`);
  };

  const handleBack = () => navigate('/');

  return (
    <div className="min-h-screen bg-gradient-to-b from-felt-700 to-felt-800 p-4">
      {/* 顶部 */}
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <button onClick={handleBack} className="text-gray-400 hover:text-white transition-colors">
            ← 返回首页
          </button>
          <h1 className="text-2xl font-bold text-gold-400">掼蛋房间大厅</h1>
          <div className="w-16" />
        </div>

        <div className="mb-4">
          <input
            type="text"
            value={joinName}
            onChange={e => setJoinName(e.target.value)}
            placeholder="输入你的昵称（加入房间用）..."
            maxLength={8}
            className="w-full px-4 py-3 bg-felt-600 border border-gold-500/30 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-gold-500"
          />
        </div>

        {/* 房间列表 */}
        {rooms.length === 0 ? (
          <div className="text-center text-gray-500 py-20">
            <p className="text-4xl mb-4">🃏</p>
            <p>暂无房间，快去创建一个吧！</p>
          </div>
        ) : (
          <div className="grid gap-3">
            {rooms.map(room => (
              <div
                key={room.roomId}
                className={`bg-felt-600 bg-opacity-50 rounded-xl p-4 border transition-all cursor-pointer ${
                  selectedRoom === room.roomId ? 'border-gold-500 shadow-lg shadow-gold-500/10' : 'border-gray-700 hover:border-gold-500/50'
                }`}
                onClick={() => setSelectedRoom(room.roomId)}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-bold text-white">{room.roomName}</h3>
                    <p className="text-sm text-gray-400">
                      房间号: <span className="text-gold-400 font-mono">{room.roomId}</span>
                      {' · '}级牌: {room.levelRank}
                      {' · '}第{room.totalHands + 1}局
                    </p>
                    <p className="text-sm text-gray-400">
                      比分: 队伍A {room.scoreTeamA} : {room.scoreTeamB} 队伍B
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <p className="text-sm text-gray-400">
                        <span className="text-gold-400 font-bold">{room.players.length}</span>/4 人
                      </p>
                      <p className="text-xs">
                        {room.status === 'playing' ? (
                          <span className="text-red-400">游戏中</span>
                        ) : (
                          <span className="text-green-400">等待中</span>
                        )}
                      </p>
                    </div>
                    <button
                      onClick={(e) => { e.stopPropagation(); handleJoin(room); }}
                      disabled={!joinName.trim() || room.status === 'playing' || room.players.length >= 4}
                      className="px-4 py-2 bg-gold-500 hover:bg-gold-600 disabled:bg-gray-600 disabled:text-gray-400 text-felt-800 font-bold rounded-lg transition-colors text-sm"
                    >
                      {room.status === 'playing' ? '观战' : room.players.length >= 4 ? '已满' : '加入'}
                    </button>
                  </div>
                </div>

                {/* 玩家头像行 */}
                <div className="flex gap-2 mt-3">
                  {room.players.map((p, i) => (
                    <div key={p.id} className="flex items-center gap-1 text-xs text-gray-400">
                      <span className={`w-2 h-2 rounded-full ${p.isOnline ? 'bg-green-400' : 'bg-red-400'}`} />
                      <span>{p.name}</span>
                      {p.isReady && <span className="text-gold-400">✓</span>}
                    </div>
                  ))}
                  {room.players.length === 0 && <span className="text-xs text-gray-500">暂无玩家</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}