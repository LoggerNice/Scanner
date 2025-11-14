import { useEffect, useRef } from 'react';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { checkNodesStatus } from '@/store/nodesSlice';

/**
 * Хук для мониторинга статуса узлов в real-time
 * @param interval Интервал проверки в миллисекундах (по умолчанию 30 секунд)
 * @param enabled Включен ли мониторинг (по умолчанию true)
 */
export function useNodeStatusMonitor(interval: number = 30000, enabled: boolean = true) {
  const dispatch = useAppDispatch();
  const { nodes } = useAppSelector((state) => state.nodes);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const nodesRef = useRef(nodes);

  // Обновляем ref при изменении узлов
  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    if (!enabled) {
      // Очищаем интервал, если мониторинг отключен
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    if (nodesRef.current.length === 0) {
      // Если нет узлов, просто ждем
      return;
    }

    // Функция для проверки статуса всех узлов
    const checkStatus = async () => {
      const ipAddresses = nodesRef.current.map((node) => node.ip_address);
      if (ipAddresses.length > 0) {
        try {
          await dispatch(checkNodesStatus(ipAddresses)).unwrap();
        } catch (error) {
          // Тихая ошибка - не прерываем мониторинг
          console.error('Ошибка при проверке статуса узлов:', error);
        }
      }
    };

    // Выполняем первую проверку сразу
    checkStatus();

    // Устанавливаем периодическую проверку
    intervalRef.current = setInterval(checkStatus, interval);

    // Очистка при размонтировании или изменении зависимостей
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [dispatch, interval, enabled, nodes.length]); // Добавляем nodes.length для перезапуска при изменении количества узлов

  // Возвращаем функцию для ручной проверки
  return {
    checkStatus: async () => {
      const ipAddresses = nodesRef.current.map((node) => node.ip_address);
      if (ipAddresses.length > 0) {
        try {
          await dispatch(checkNodesStatus(ipAddresses)).unwrap();
        } catch (error) {
          console.error('Ошибка при проверке статуса узлов:', error);
          throw error;
        }
      }
    },
  };
}
