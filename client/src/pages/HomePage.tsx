import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSocketStore } from '../stores/socketStore';

export default function HomePage() {
  const navigate = useNavigate();
  const { connected, createRoom, joinRoom, currentRoomId } = useSocketStore();
  const [name, setName] = useState('');
  const [roomId, setRoomId] = useState('');
  const [roomName, setRoomName] = useState('');

  // 监听房间创建/加入成功后自动跳转
  useEffect(() => {
    if (currentRoomId) {
      navigate(`/room/${currentRoomId}`);
    }
  }, [currentRoomId]);

  const handleCreate = () => {
    if (!name.trim()) return;
    createRoom(roomName || '掼蛋房间', false, undefined, 8, name.trim());
  };

  const handleJoin = () => {
    if (!name.trim() || !roomId.trim()) return;
    joinRoom(roomId.toUpperCase(), name.trim());
  };

  const handleQuickPlay = () => {
    navigate('/lobby');
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-felt-700 via-felt-800 to-felt-600 flex flex-col items-center justify-center p-4">
      {/* 标题 */}
      <div className="text-center mb-12">
        <h1 className="text-6xl font-bold mb-2" style={{
          background: 'linear-gradient(180deg, #f0c060 0%, #d4a030 50%, #b8881e 100%)',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          textShadow: '0 2px 10px rgba(240,192,96,0.3)',
        }}>
          掼 蛋
        </h1>
        <p className="text-gray-400 text-lg">四人组队 · 升级对抗 · 炸弹飞舞</p>
      </div>

      {/* 操作区 */}
      <div className="bg-felt-600 bg-opacity-50 backdrop-blur rounded-2xl p-8 w-full max-w-md shadow-2xl border border-gold-500/20">
        <div className="mb-6">
          <label className="block text-sm text-gray-300 mb-2">你的昵称</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="输入昵称..."
            maxLength={8}
            className="w-full px-4 py-3 bg-felt-700 border border-gold-500/30 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-gold-500"
          />
        </div>

        {/* 加入房间 */}
        <div className="mb-4">
          <label className="block text-sm text-gray-300 mb-2">加入房间</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={roomId}
              onChange={e => setRoomId(e.target.value.toUpperCase())}
              placeholder="房间号..."
              maxLength={6}
              className="flex-1 px-4 py-3 bg-felt-700 border border-gold-500/30 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-gold-500 uppercase"
            />
            <button
              onClick={handleJoin}
              disabled={!name || !roomId}
              className="px-6 py-3 bg-gold-500 hover:bg-gold-600 disabled:bg-gray-600 disabled:text-gray-400 text-felt-800 font-bold rounded-lg transition-colors"
            >
              加入
            </button>
          </div>
        </div>

        {/* 创建房间 */}
        <div className="mb-6">
          <label className="block text-sm text-gray-300 mb-2">创建房间</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={roomName}
              onChange={e => setRoomName(e.target.value)}
              placeholder="房间名称（可选）..."
              maxLength={12}
              className="flex-1 px-4 py-3 bg-felt-700 border border-gold-500/30 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-gold-500"
            />
            <button
              onClick={handleCreate}
              disabled={!name}
              className="px-6 py-3 bg-gold-500 hover:bg-gold-600 disabled:bg-gray-600 disabled:text-gray-400 text-felt-800 font-bold rounded-lg transition-colors"
            >
              创建
            </button>
          </div>
        </div>

        {/* 快速匹配 */}
        <button
          onClick={handleQuickPlay}
          className="w-full py-3 bg-transparent border-2 border-gold-500/50 text-gold-400 hover:bg-gold-500/10 font-bold rounded-lg transition-colors"
        >
          查看房间列表
        </button>
      </div>

      {/* 连接状态 */}
      <div className="mt-6 text-sm">
        <span className={`inline-block w-2 h-2 rounded-full mr-2 ${connected ? 'bg-green-400' : 'bg-red-400'}`} />
        <span className="text-gray-500">{connected ? '已连接服务器' : '连接中...'}</span>
      </div>
    </div>
  );
}
