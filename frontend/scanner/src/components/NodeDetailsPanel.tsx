'use client';

import { useAppSelector, useAppDispatch } from '@/store/hooks';
import { setSelectedNode, getSSHInfo, deleteNode } from '@/store/nodesSlice';
import { ServiceType } from '@/types';
import { useState } from 'react';

export default function NodeDetailsPanel() {
  const { selectedNode } = useAppSelector((state) => state.nodes);
  const dispatch = useAppDispatch();
  const [sshForm, setSshForm] = useState({ username: '', password: '', key_file: '' });
  const [loading, setLoading] = useState(false);

  if (!selectedNode) {
    return null;
  }

  const handleClose = () => {
    dispatch(setSelectedNode(null));
  };

  const handleGetSSHInfo = async () => {
    if (!sshForm.username) {
      alert('Введите имя пользователя');
      return;
    }

    setLoading(true);
    try {
      await dispatch(
        getSSHInfo({
          ip: selectedNode.ip_address,
          username: sshForm.username,
          password: sshForm.password || undefined,
          key_file: sshForm.key_file || undefined,
        })
      ).unwrap();
    } catch (error: any) {
      alert(`Ошибка: ${error.message || 'Не удалось подключиться'}`);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteNode = async () => {
    if (!confirm(`Удалить узел ${selectedNode.ip_address}?`)) {
      return;
    }

    try {
      await dispatch(deleteNode(selectedNode.ip_address)).unwrap();
      dispatch(setSelectedNode(null));
    } catch (error: any) {
      alert(`Ошибка: ${error.message || 'Не удалось удалить узел'}`);
    }
  };

  const handleConnectSSH = () => {
    // В реальном приложении здесь можно открыть SSH клиент или терминал
    alert(`Подключение к SSH: ${selectedNode.ip_address}`);
  };

  const handleConnectSMB = () => {
    // В реальном приложении здесь можно открыть SMB подключение
    const smbPath = `\\\\${selectedNode.ip_address}\\`;
    alert(`SMB путь: ${smbPath}`);
  };

  return (
    <div className="w-80 bg-[#141414] flex flex-col h-full">
      <div className="p-6 border-b border-[#262626] flex justify-between items-center">
        <h2 className="text-sm font-medium text-gray-300">Детали узла</h2>
        <button
          onClick={handleClose}
          className="text-gray-500 hover:text-gray-300 text-lg leading-none transition-colors w-6 h-6 flex items-center justify-center rounded hover:bg-[#1a1a1a]"
        >
          ×
        </button>
      </div>

      <div className="p-6 flex-1 overflow-y-auto">
        <div className="space-y-6">
          <div>
            <label className="text-xs font-medium text-gray-500 uppercase tracking-wider block mb-2">IP адрес</label>
            <p className="text-base font-mono text-gray-200">{selectedNode.ip_address}</p>
          </div>

          {selectedNode.hostname && (
            <div>
              <label className="text-xs font-medium text-gray-500 uppercase tracking-wider block mb-2">Имя хоста</label>
              <p className="text-base text-gray-200">{selectedNode.hostname}</p>
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-gray-500 uppercase tracking-wider block mb-2">Статус</label>
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${selectedNode.status === 'online' ? 'bg-emerald-400' : 'bg-gray-500'}`}></div>
              <p className={`text-sm ${selectedNode.status === 'online' ? 'text-emerald-400' : 'text-gray-500'}`}>
                {selectedNode.status === 'online' ? 'Online' : 'Offline'}
              </p>
            </div>
          </div>

          {selectedNode.os_info && (
            <div>
              <label className="text-xs font-medium text-gray-500 uppercase tracking-wider block mb-2">ОС</label>
              <p className="text-sm text-gray-400 font-mono">{selectedNode.os_info}</p>
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-gray-500 uppercase tracking-wider block mb-3">Открытые порты</label>
            <div className="flex flex-wrap gap-2">
              {selectedNode.open_ports.map((port) => (
                <span
                  key={port}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                    port === ServiceType.SSH
                      ? 'bg-[#3d2e00] text-yellow-400 border border-yellow-400/20'
                      : port === ServiceType.SMB
                      ? 'bg-[#2d1a3d] text-purple-400 border border-purple-400/20'
                      : 'bg-[#3d1a2d] text-pink-400 border border-pink-400/20'
                  }`}
                >
                  {port.toUpperCase()}
                </span>
              ))}
              {selectedNode.open_ports.length === 0 && (
                <span className="text-sm text-gray-600">Нет открытых портов</span>
              )}
            </div>
          </div>

          {selectedNode.xrdp_sessions && selectedNode.xrdp_sessions.length > 0 && (
            <div>
              <label className="text-xs font-medium text-gray-500 uppercase tracking-wider block mb-3">Активные xrdp сессии</label>
              <div className="space-y-2">
                {selectedNode.xrdp_sessions.map((session, index) => (
                  <div key={index} className="bg-[#1a1a1a] border border-[#262626] rounded-lg p-3">
                    <p className="font-medium text-gray-200 text-sm mb-1">{session.user}</p>
                    <p className="text-xs text-gray-500">IP: {session.ip_address}</p>
                    {session.session_id && (
                      <p className="text-xs text-gray-600 mt-1">Session ID: {session.session_id}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="border-t border-[#262626] pt-6">
            <h3 className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-4">Подключение по SSH</h3>
            <div className="space-y-3">
              <input
                type="text"
                placeholder="Имя пользователя"
                value={sshForm.username}
                onChange={(e) => setSshForm({ ...sshForm, username: e.target.value })}
                className="w-full px-4 py-2.5 bg-[#0f0f0f] border border-[#262626] rounded-lg text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-[#404040] focus:bg-[#141414] transition-all"
              />
              <input
                type="password"
                placeholder="Пароль (опционально)"
                value={sshForm.password}
                onChange={(e) => setSshForm({ ...sshForm, password: e.target.value })}
                className="w-full px-4 py-2.5 bg-[#0f0f0f] border border-[#262626] rounded-lg text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-[#404040] focus:bg-[#141414] transition-all"
              />
              <input
                type="text"
                placeholder="Путь к ключу (опционально)"
                value={sshForm.key_file}
                onChange={(e) => setSshForm({ ...sshForm, key_file: e.target.value })}
                className="w-full px-4 py-2.5 bg-[#0f0f0f] border border-[#262626] rounded-lg text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-[#404040] focus:bg-[#141414] transition-all"
              />
              <button
                onClick={handleGetSSHInfo}
                disabled={loading}
                className="w-full bg-gray-200 text-gray-900 py-2.5 rounded-lg hover:bg-gray-300 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-medium transition-all"
              >
                {loading ? 'Загрузка...' : 'Получить информацию'}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {selectedNode.open_ports.includes(ServiceType.SSH) && (
              <button
                onClick={handleConnectSSH}
                className="w-full bg-gray-200 text-gray-900 py-2.5 rounded-lg hover:bg-gray-300 text-sm font-medium transition-all"
              >
                Подключиться по SSH
              </button>
            )}
            {selectedNode.open_ports.includes(ServiceType.SMB) && (
              <button
                onClick={handleConnectSMB}
                className="w-full bg-gray-200 text-gray-900 py-2.5 rounded-lg hover:bg-gray-300 text-sm font-medium transition-all"
              >
                Подключиться по SMB
              </button>
            )}
          </div>

          <div className="border-t border-[#262626] pt-6">
            <button
              onClick={handleDeleteNode}
              className="w-full bg-[#1a1a1a] border border-[#404040] text-gray-400 py-2.5 rounded-lg hover:bg-[#262626] hover:text-gray-300 hover:border-[#505050] text-sm font-medium transition-all"
            >
              Удалить узел
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
