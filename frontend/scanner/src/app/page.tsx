'use client';

import { useEffect, useState } from 'react';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { fetchNodes, initializeNodePositions } from '@/store/nodesSlice';
import { useNodeStatusMonitor } from '@/hooks/useNodeStatusMonitor';
import NetworkGraph from '@/components/NetworkGraph';
import NodeDetailsPanel from '@/components/NodeDetailsPanel';
import AddNodeForm from '@/components/AddNodeForm';
import ScanForm from '@/components/ScanForm';

export default function Home() {
  const dispatch = useAppDispatch();
  const { nodes, loading, selectedNode } = useAppSelector((state) => state.nodes);
  const [isLeftPanelOpen, setIsLeftPanelOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Включаем мониторинг статуса узлов в real-time (проверка каждые 30 секунд)
  useNodeStatusMonitor(30000, true);

  useEffect(() => {
    dispatch(fetchNodes());
  }, [dispatch]);

  useEffect(() => {
    if (nodes.length > 0) {
      dispatch(initializeNodePositions());
    }
  }, [nodes.length, dispatch]);

  return (
    <div className="flex flex-col h-screen bg-[#0f0f0f]">
      {/* Основной контент */}
      <div className="flex flex-1 overflow-hidden relative">
        {/* Левая панель с формами */}
        <div className={`relative bg-[#141414] flex flex-col transition-all duration-300 ease-in-out overflow-visible ${
          isLeftPanelOpen ? 'w-72' : 'w-0'
        }`}>
          <div className={`flex-1 overflow-y-auto ${isLeftPanelOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
            <div className="p-6 space-y-6">
              <ScanForm />
              <AddNodeForm />
            </div>
            
            {/* Статистика */}
            <div className="px-6 pb-6">
              <div className="bg-[#1a1a1a] rounded-xl p-5 border border-[#262626]">
                <h3 className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-4">Статистика</h3>
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-500">Всего узлов</span>
                    <span className="text-sm font-semibold text-gray-200">{nodes.length}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-500">Online</span>
                    <span className="text-sm font-semibold text-emerald-400">
                      {nodes.filter((n) => n.status === 'online').length}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-500">Offline</span>
                    <span className="text-sm font-semibold text-gray-500">
                      {nodes.filter((n) => n.status === 'offline').length}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        
        {/* Кнопка переключения панели */}
        <button
          onClick={() => setIsLeftPanelOpen(!isLeftPanelOpen)}
          className={`absolute top-1/2 z-20 bg-[#1a1a1a] border border-[#404040] text-gray-400 p-2 rounded-full hover:bg-[#262626] hover:text-gray-300 hover:border-[#505050] transition-all shadow-lg ${
            isLeftPanelOpen ? 'left-[17rem] transform -translate-y-1/2' : 'left-0 transform -translate-y-1/2 rotate-180'
          }`}
          aria-label={isLeftPanelOpen ? 'Скрыть панель' : 'Показать панель'}
        >
          <svg
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M15 19l-7-7 7-7"
            />
          </svg>
        </button>

        {/* Центральная область с графом */}
        <div className="flex-1 relative bg-[#0f0f0f]">
          {loading && nodes.length === 0 ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center space-y-4">
                <div className="animate-spin rounded-full h-8 w-8 border-2 border-gray-700 border-t-gray-400 mx-auto"></div>
                <p className="text-sm text-gray-500">Загрузка узлов...</p>
              </div>
            </div>
          ) : (
            <NetworkGraph searchQuery={searchQuery} setSearchQuery={setSearchQuery} />
          )}
        </div>

        {/* Правая панель с деталями - показывается только при выборе узла */}
        {selectedNode && (
          <div className="absolute top-0 right-0 h-full z-10 transition-transform duration-300 ease-in-out">
            <NodeDetailsPanel />
          </div>
        )}
      </div>
    </div>
  );
}
