'use client';

import { useState } from 'react';
import { useAppDispatch } from '@/store/hooks';
import { createNode } from '@/store/nodesSlice';

export default function AddNodeForm() {
  const [ipAddress, setIpAddress] = useState('');
  const [hostname, setHostname] = useState('');
  const [loading, setLoading] = useState(false);
  const dispatch = useAppDispatch();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!ipAddress.trim()) {
      alert('Введите IP адрес');
      return;
    }

    // Простая валидация IP
    const ipRegex = /^(\d{1,3}\.){3}\d{1,3}$/;
    if (!ipRegex.test(ipAddress)) {
      alert('Неверный формат IP адреса');
      return;
    }

    setLoading(true);
    try {
      await dispatch(createNode({ ip_address: ipAddress, hostname: hostname || undefined })).unwrap();
      setIpAddress('');
      setHostname('');
    } catch (error: any) {
      alert(`Ошибка: ${error.message || 'Не удалось создать узел'}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="bg-[#1a1a1a] rounded-xl p-5 border border-[#262626]">
      <h3 className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-4">Добавить узел</h3>
      <div className="space-y-3">
        <input
          type="text"
          placeholder="192.168.1.1"
          value={ipAddress}
          onChange={(e) => setIpAddress(e.target.value)}
          className="w-full px-4 py-2.5 bg-[#0f0f0f] border border-[#262626] rounded-lg text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-[#404040] focus:bg-[#141414] transition-all"
          disabled={loading}
        />
        <input
          type="text"
          placeholder="Имя хоста (опционально)"
          value={hostname}
          onChange={(e) => setHostname(e.target.value)}
          className="w-full px-4 py-2.5 bg-[#0f0f0f] border border-[#262626] rounded-lg text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-[#404040] focus:bg-[#141414] transition-all"
          disabled={loading}
        />
        <button
          type="submit"
          disabled={loading}
          className="w-full bg-gray-200 text-gray-900 py-2.5 rounded-lg hover:bg-gray-300 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-medium transition-all"
        >
          {loading ? 'Добавление...' : 'Добавить'}
        </button>
      </div>
    </form>
  );
}
