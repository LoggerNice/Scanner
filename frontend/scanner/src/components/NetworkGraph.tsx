'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { useAppSelector, useAppDispatch } from '@/store/hooks';
import { setSelectedNode, setNodePosition, clearAllNodes } from '@/store/nodesSlice';
import type { Node as NodeType, NodePosition, ServiceType } from '@/types';

interface DraggingNode {
  ip: string;
  offsetX: number;
  offsetY: number;
}

interface NetworkGraphProps {
  searchQuery?: string;
  setSearchQuery?: (query: string) => void;
}

export default function NetworkGraph({ searchQuery = '', setSearchQuery }: NetworkGraphProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dragging, setDragging] = useState<DraggingNode | null>(null);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [clearing, setClearing] = useState(false);

  const { nodes: allNodes, nodePositions, selectedNode } = useAppSelector((state) => state.nodes);
  const dispatch = useAppDispatch();
  const [showSearch, setShowSearch] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  
  // Закрываем поиск при клике вне области (но не при клике на кнопку поиска или само поле)
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (showSearch && 
          searchContainerRef.current && 
          event.target instanceof Node &&
          !searchContainerRef.current.contains(event.target)) {
        setShowSearch(false);
      }
    };

    if (showSearch) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => {
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }
  }, [showSearch]);

  // Фильтруем узлы по поисковому запросу
  const nodes = searchQuery
    ? allNodes.filter((node) => {
        const query = searchQuery.toLowerCase();
        return (
          node.ip_address.toLowerCase().includes(query) ||
          (node.hostname && node.hostname.toLowerCase().includes(query)) ||
          (node.os_info && node.os_info.toLowerCase().includes(query))
        );
      })
    : allNodes;

  const NODE_RADIUS = 30;
  const NODE_SPACING = 100;
  const MIN_ZOOM = 0.1;
  const MAX_ZOOM = 5;
  
  const isDark = true; // Всегда тёмная тема

  const drawNode = useCallback(
    (ctx: CanvasRenderingContext2D, node: NodeType, position: NodePosition, isSelected: boolean, isHovered: boolean, isDarkMode: boolean) => {
      const { x, y } = position;

      // Рисуем узел
      ctx.beginPath();
      ctx.arc(x, y, NODE_RADIUS, 0, 2 * Math.PI);
      
      // Цвет узла в зависимости от статуса
      if (isSelected) {
        ctx.fillStyle = isDarkMode ? '#60a5fa' : '#3b82f6';
      } else if (isHovered) {
        ctx.fillStyle = node.status === 'online' ? (isDarkMode ? '#34d399' : '#10b981') : (isDarkMode ? '#9ca3af' : '#6b7280');
      } else {
        ctx.fillStyle = node.status === 'online' ? (isDarkMode ? '#4ade80' : '#22c55e') : (isDarkMode ? '#6b7280' : '#9ca3af');
      }
      ctx.fill();
      
      // Обводка
      ctx.strokeStyle = isSelected ? (isDarkMode ? '#3b82f6' : '#1d4ed8') : (isDarkMode ? '#e5e7eb' : '#000000');
      ctx.lineWidth = isSelected ? 3 : 2;
      ctx.stroke();

      // IP адрес под узлом
      const textY = y + NODE_RADIUS + 18;
      ctx.fillStyle = isDarkMode ? '#9ca3af' : '#6b7280';
      ctx.font = '11px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(node.ip_address, x, textY);
    },
    []
  );

  const getSubnet = useCallback((ip: string): string => {
    // Получаем подсеть (первые 3 октета IP адреса)
    const parts = ip.split('.');
    if (parts.length >= 3) {
      return `${parts[0]}.${parts[1]}.${parts[2]}`;
    }
    return ip;
  }, []);

  const drawConnections = useCallback(
    (ctx: CanvasRenderingContext2D) => {
      // Группируем узлы по подсетям
      const subnetMap = new Map<string, NodeType[]>();
      
      nodes.forEach((node) => {
        const subnet = getSubnet(node.ip_address);
        if (!subnetMap.has(subnet)) {
          subnetMap.set(subnet, []);
        }
        subnetMap.get(subnet)!.push(node);
      });

      // Рисуем связи между узлами в одной подсети
      subnetMap.forEach((subnetNodes) => {
        if (subnetNodes.length < 2) return;

        // Рисуем связи между всеми узлами в подсети
        for (let i = 0; i < subnetNodes.length; i++) {
          for (let j = i + 1; j < subnetNodes.length; j++) {
            const node1 = subnetNodes[i];
            const node2 = subnetNodes[j];
            
            const pos1 = nodePositions[node1.ip_address];
            const pos2 = nodePositions[node2.ip_address];
            
            if (!pos1 || !pos2) continue;

            // Определяем цвет связи в зависимости от статуса узлов
            const bothOnline = node1.status === 'online' && node2.status === 'online';
            const connectionColor = bothOnline 
              ? (isDark ? 'rgba(74, 222, 128, 0.3)' : 'rgba(34, 197, 94, 0.3)')
              : (isDark ? 'rgba(107, 114, 128, 0.2)' : 'rgba(156, 163, 175, 0.2)');

            // Рисуем линию связи
            ctx.beginPath();
            ctx.moveTo(pos1.x, pos1.y);
            ctx.lineTo(pos2.x, pos2.y);
            ctx.strokeStyle = connectionColor;
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        }
      });
    },
    [nodes, nodePositions, isDark, getSubnet]
  );

  // Преобразует координаты экрана в координаты мира с учетом зума и панорамирования
  const screenToWorld = useCallback((screenX: number, screenY: number) => {
    return {
      x: (screenX - pan.x) / zoom,
      y: (screenY - pan.y) / zoom,
    };
  }, [zoom, pan]);

  // Преобразует координаты мира в координаты экрана
  const worldToScreen = useCallback((worldX: number, worldY: number) => {
    return {
      x: worldX * zoom + pan.x,
      y: worldY * zoom + pan.y,
    };
  }, [zoom, pan]);

  const getNodeAtPosition = useCallback(
    (screenX: number, screenY: number): NodeType | null => {
      const worldPos = screenToWorld(screenX, screenY);
      
      for (const node of nodes) {
        const pos = nodePositions[node.ip_address];
        if (!pos) continue;

        const dx = worldPos.x - pos.x;
        const dy = worldPos.y - pos.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance <= NODE_RADIUS) {
          return node;
        }
      }
      return null;
    },
    [nodes, nodePositions, screenToWorld]
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      const node = getNodeAtPosition(x, y);
      if (node) {
        const pos = nodePositions[node.ip_address];
        if (pos) {
          const worldPos = screenToWorld(x, y);
          setDragging({
            ip: node.ip_address,
            offsetX: worldPos.x - pos.x,
            offsetY: worldPos.y - pos.y,
          });
        }
      } else {
        if (e.button === 0 || e.button === 2) {
          e.preventDefault();
          setIsPanning(true);
          setPanStart({ x: x - pan.x, y: y - pan.y });
        }
        dispatch(setSelectedNode(null));
      }
    },
    [nodes, nodePositions, dispatch, getNodeAtPosition, screenToWorld, pan]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (isPanning) {
        setPan({
          x: x - panStart.x,
          y: y - panStart.y,
        });
      } else if (dragging) {
        const worldPos = screenToWorld(x, y);
        const newPosition: NodePosition = {
          x: worldPos.x - dragging.offsetX,
          y: worldPos.y - dragging.offsetY,
        };
        dispatch(setNodePosition({ ip: dragging.ip, position: newPosition }));
      } else {
        const node = getNodeAtPosition(x, y);
        setHoveredNode(node?.ip_address || null);
      }
    },
    [isPanning, panStart, dragging, dispatch, getNodeAtPosition, screenToWorld]
  );

  const handleMouseUp = useCallback(() => {
    setDragging(null);
    setIsPanning(false);
  }, []);

  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (dragging || isPanning) return;

      const canvas = canvasRef.current;
      if (!canvas) return;

      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      const node = getNodeAtPosition(x, y);
      if (node) {
        dispatch(setSelectedNode(node));
      }
    },
    [dragging, isPanning, dispatch, getNodeAtPosition]
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      const canvas = canvasRef.current;
      if (!canvas) return;

      const rect = canvas.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      // Вычисляем точку в мировых координатах до зума
      const worldX = (mouseX - pan.x) / zoom;
      const worldY = (mouseY - pan.y) / zoom;

      // Изменяем зум
      const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
      const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom * zoomFactor));

      // Вычисляем новое смещение, чтобы точка под курсором осталась на месте
      const newPanX = mouseX - worldX * newZoom;
      const newPanY = mouseY - worldY * newZoom;

      setZoom(newZoom);
      setPan({ x: newPanX, y: newPanY });
    },
    [zoom, pan]
  );

  const handleZoomIn = useCallback(() => {
    const newZoom = Math.min(MAX_ZOOM, zoom * 1.2);
    setZoom(newZoom);
  }, [zoom]);

  const handleZoomOut = useCallback(() => {
    const newZoom = Math.max(MIN_ZOOM, zoom / 1.2);
    setZoom(newZoom);
  }, [zoom]);

  const handleResetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleClearCanvas = useCallback(async () => {
    if (!confirm('Удалить все узлы с доски?')) {
      return;
    }
    
    setClearing(true);
    try {
      await dispatch(clearAllNodes()).unwrap();
    } catch (error: any) {
      alert(`Ошибка: ${error.message || 'Не удалось очистить доску'}`);
    } finally {
      setClearing(false);
    }
  }, [dispatch]);


  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const updateCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;

      // Устанавливаем размер canvas с учетом devicePixelRatio для четкости
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;

      // Устанавливаем размер canvas в CSS единицах
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;

      // Сбрасываем трансформацию и масштабируем контекст для правильного отображения
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(dpr, dpr);

      // Очищаем canvas
      ctx.clearRect(0, 0, rect.width, rect.height);

      // Применяем трансформацию зума и панорамирования
      ctx.save();
      ctx.translate(pan.x, pan.y);
      ctx.scale(zoom, zoom);

      // Рисуем связи
      drawConnections(ctx);

      // Рисуем узлы
      nodes.forEach((node) => {
        const position = nodePositions[node.ip_address];
        if (position) {
          const isSelected = selectedNode?.ip_address === node.ip_address;
          const isHovered = hoveredNode === node.ip_address;
          drawNode(ctx, node, position, isSelected, isHovered, isDark);
        }
      });

      ctx.restore();
    };

    updateCanvas();

    // Используем ResizeObserver для отслеживания изменений размера контейнера
    const resizeObserver = new ResizeObserver(() => {
      updateCanvas();
    });

    resizeObserver.observe(canvas);

    // Обработчик изменения размера окна (на случай изменения devicePixelRatio)
    const handleResize = () => {
      updateCanvas();
    };

    window.addEventListener('resize', handleResize);
    
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
    };
  }, [nodes, nodePositions, selectedNode, hoveredNode, drawNode, drawConnections, isDark, zoom, pan]);

  return (
    <div className="relative w-full h-full">
      <canvas
        ref={canvasRef}
        className={`w-full h-full ${
          isPanning 
            ? 'cursor-grab' 
            : dragging 
            ? 'cursor-grabbing' 
            : hoveredNode 
            ? 'cursor-pointer' 
            : 'cursor-move'
        }`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onClick={handleClick}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()} // Предотвращаем контекстное меню при правой кнопке
      />
      
      {/* Поле поиска - абсолютное позиционирование */}
      {setSearchQuery && (
        <div ref={searchContainerRef} className="absolute top-4 right-4 flex items-center gap-2 z-10">
          {showSearch && (
            <div className="flex items-center gap-2 bg-[#1a1a1a] border border-[#404040] rounded-lg px-3 shadow-xl z-20 h-9">
              <input
                type="text"
                placeholder="IP адрес, hostname..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 px-3 bg-transparent text-sm text-gray-200 placeholder-gray-600 focus:outline-none w-64 transition-all"
                autoFocus
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="text-gray-500 hover:text-gray-300 transition-colors w-5 h-5 flex items-center justify-center"
                  aria-label="Очистить поиск"
                >
                  ×
                </button>
              )}
              {searchQuery && (
                <div className="text-xs text-gray-500 whitespace-nowrap">
                  {nodes.length}/{allNodes.length}
                </div>
              )}
            </div>
          )}
          <button
            onClick={() => setShowSearch(!showSearch)}
            className={`bg-[#1a1a1a] border border-[#404040] text-gray-400 p-2 rounded-lg hover:bg-[#262626] hover:text-gray-300 hover:border-[#505050] transition-all shadow-lg h-9 w-9 flex items-center justify-center ${searchQuery ? 'bg-[#262626] border-[#505050] text-gray-300' : ''}`}
            aria-label="Поиск узлов"
            title="Поиск узлов"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </button>
        </div>
      )}
      
      {/* Кнопки управления зумом */}
      <div className="absolute top-4 right-4 flex flex-col gap-2 z-10" style={{ marginTop: setSearchQuery ? '52px' : '0' }}>
        <button
          onClick={handleZoomIn}
          className="bg-[#1a1a1a] border border-[#404040] text-gray-400 p-2 rounded-lg hover:bg-[#262626] hover:text-gray-300 hover:border-[#505050] transition-all shadow-lg"
          aria-label="Увеличить"
          title="Увеличить"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
          </svg>
        </button>
        <button
          onClick={handleZoomOut}
          className="bg-[#1a1a1a] border border-[#404040] text-gray-400 p-2 rounded-lg hover:bg-[#262626] hover:text-gray-300 hover:border-[#505050] transition-all shadow-lg"
          aria-label="Уменьшить"
          title="Уменьшить"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
          </svg>
        </button>
        <button
          onClick={handleResetZoom}
          className="bg-[#1a1a1a] border border-[#404040] text-gray-400 p-2 rounded-lg hover:bg-[#262626] hover:text-gray-300 hover:border-[#505050] transition-all shadow-lg"
          aria-label="Сбросить зум"
          title="Сбросить зум"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
        </button>
        {nodes.length > 0 && (
          <button
            onClick={handleClearCanvas}
            disabled={clearing}
            className="bg-[#1a1a1a] border border-[#404040] text-gray-400 p-2 rounded-lg hover:bg-[#262626] hover:text-gray-300 hover:border-[#505050] transition-all shadow-lg disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label="Очистить доску"
            title="Очистить доску"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
              />
            </svg>
          </button>
        )}
      </div>
      
      {/* Индикатор уровня зума */}
      <div className="absolute bottom-4 right-4 bg-[#1a1a1a] border border-[#404040] text-gray-400 px-3 py-1.5 rounded-lg text-xs font-medium shadow-lg">
        {Math.round(zoom * 100)}%
      </div>
    </div>
  );
}
