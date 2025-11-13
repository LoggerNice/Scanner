'use client';

import { useState } from 'react';
import { useAppDispatch } from '@/store/hooks';
import { scanNetwork } from '@/store/nodesSlice';

export default function ScanForm() {
  const [network, setNetwork] = useState('192.168.1.0/24');
  const [ports, setPorts] = useState('22,445,3389');
  const [loading, setLoading] = useState(false);
  const dispatch = useAppDispatch();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!network.trim()) {
      alert('Введите сеть для сканирования');
      return;
    }

    const portsArray = ports
      .split(',')
      .map((p) => parseInt(p.trim()))
      .filter((p) => !isNaN(p) && p > 0 && p < 65536);

    if (portsArray.length === 0) {
      alert('Введите хотя бы один валидный порт');
      return;
    }

    setLoading(true);
    try {
      await dispatch(scanNetwork({ network, ports: portsArray })).unwrap();
    } catch (error: any) {
      alert(`Ошибка: ${error.message || 'Не удалось выполнить сканирование'}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="bg-[#1a1a1a] rounded-xl p-5 border border-[#262626]">
      <h3 className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-4">Сканировать сеть</h3>
      <div className="space-y-3">
        <input
          type="text"
          placeholder="192.168.1.0/24"
          value={network}
          onChange={(e) => setNetwork(e.target.value)}
          className="w-full px-4 py-2.5 bg-[#0f0f0f] border border-[#262626] rounded-lg text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-[#404040] focus:bg-[#141414] transition-all"
          disabled={loading}
        />
        <input
          type="text"
          placeholder="22, 445, 3389"
          value={ports}
          onChange={(e) => setPorts(e.target.value)}
          className="w-full px-4 py-2.5 bg-[#0f0f0f] border border-[#262626] rounded-lg text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-[#404040] focus:bg-[#141414] transition-all"
          disabled={loading}
        />
        <button
          type="submit"
          disabled={loading}
          className="w-full bg-gray-200 text-gray-900 py-2.5 rounded-lg hover:bg-gray-300 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-medium transition-all"
        >
          {loading ? 'Сканирование...' : 'Сканировать'}
        </button>
      </div>
    </form>
  );
}
