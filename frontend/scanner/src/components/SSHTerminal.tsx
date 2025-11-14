'use client';

import { useEffect, useRef, useState, useCallback } from 'react';

// Функция для преобразования ANSI escape-кодов в HTML
const ansiToHtml = (text: string): string => {
  // Базовые ANSI цвета
  const colors: { [key: string]: string } = {
    '30': '#000000', // black
    '31': '#cd3131', // red
    '32': '#0dbc79', // green
    '33': '#e5e510', // yellow
    '34': '#2472c8', // blue
    '35': '#bc3fbc', // magenta
    '36': '#11a8cd', // cyan
    '37': '#e5e5e5', // white
    '90': '#666666', // bright black
    '91': '#f14c4c', // bright red
    '92': '#23d18b', // bright green
    '93': '#f5f543', // bright yellow
    '94': '#3b8eea', // bright blue
    '95': '#d670d6', // bright magenta
    '96': '#29b8db', // bright cyan
    '97': '#e5e5e5', // bright white
  };

  const bgColors: { [key: string]: string } = {
    '40': '#000000',
    '41': '#cd3131',
    '42': '#0dbc79',
    '43': '#e5e510',
    '44': '#2472c8',
    '45': '#bc3fbc',
    '46': '#11a8cd',
    '47': '#e5e5e5',
  };

  let result = '';
  let i = 0;
  let currentStyle = '';

  while (i < text.length) {
    if (text[i] === '\x1b' || text[i] === '\u001b') {
      // Найден escape-код
      i++; // Пропускаем ESC

      if (i < text.length && text[i] === '[') {
        i++; // Пропускаем [
        let code = '';
        // Собираем код до буквы или конца
        while (i < text.length && /[0-9;?]/.test(text[i])) {
          code += text[i];
          i++;
        }
        
        if (i < text.length && text[i] === 'm') {
          // ANSI цветовые коды
          i++; // Пропускаем m
          
          // Обрабатываем коды
          const codes = code.split(';').filter(c => c);
          let fgColor = '';
          let bgColor = '';
          let bold = false;
          let reset = false;

          for (const c of codes) {
            if (c === '0' || c === '') {
              reset = true;
              fgColor = '';
              bgColor = '';
              bold = false;
            } else if (c === '1') {
              bold = true;
            } else if (c === '22') {
              bold = false;
            } else if (c.startsWith('3') && c.length === 2) {
              fgColor = colors[c] || '';
            } else if (c.startsWith('9') && c.length === 2) {
              fgColor = colors[c] || '';
            } else if (c.startsWith('4') && c.length === 2) {
              bgColor = bgColors[c] || '';
            }
          }

          if (reset) {
            currentStyle = '';
          } else {
            const styles: string[] = [];
            if (fgColor) styles.push(`color: ${fgColor}`);
            if (bgColor) styles.push(`background-color: ${bgColor}`);
            if (bold) styles.push('font-weight: bold');
            currentStyle = styles.length > 0 ? ` style="${styles.join('; ')}"` : '';
          }
          continue;
        } else if (i < text.length && (text[i] === 'h' || text[i] === 'l')) {
          // ESC[?2004h, ESC[?2004l - режим вставки (игнорируем полностью)
          i++;
          continue;
        } else if (i < text.length && text[i] === ']') {
          // OSC команды (ESC]0;title\a или ESC]0;title\x1b\\) - игнорируем полностью
          i++; // Пропускаем ]
          // Пропускаем все до \a (\x07) или ESC\ (\x1b\)
          while (i < text.length) {
            if (text[i] === '\x07') {
              i++;
              break;
            } else if (text[i] === '\x1b' && i + 1 < text.length && text[i + 1] === '\\') {
              i += 2;
              break;
            }
            i++;
          }
          continue;
        } else if (i < text.length && text[i] === 'K') {
          // ESC[K - очистка строки (игнорируем)
          i++;
          continue;
        } else if (i < text.length && /[A-Za-z]/.test(text[i])) {
          // Другие управляющие последовательности (игнорируем)
          i++;
          continue;
        } else {
          // Неизвестная последовательность, пропускаем до конца
          while (i < text.length && /[0-9;?]/.test(text[i])) {
            i++;
          }
          if (i < text.length && /[A-Za-z]/.test(text[i])) {
            i++;
          }
          continue;
        }
      } else if (i < text.length && text[i] === ']') {
        // OSC команды без [ (ESC]...)
        i++;
        while (i < text.length) {
          if (text[i] === '\x07') {
            i++;
            break;
          } else if (text[i] === '\x1b' && i + 1 < text.length && text[i + 1] === '\\') {
            i += 2;
            break;
          }
          i++;
        }
        continue;
      }
      
      // Если не распознали код, пропускаем символ
      continue;
    }

    // Обычный символ
    if (text[i] === '\n') {
      result += '<br>';
    } else if (text[i] === ' ') {
      result += '&nbsp;';
    } else if (text[i] === '<') {
      result += '&lt;';
    } else if (text[i] === '>') {
      result += '&gt;';
    } else if (text[i] === '&') {
      result += '&amp;';
    } else {
      result += currentStyle ? `<span${currentStyle}>${text[i]}</span>` : text[i];
    }
    i++;
  }

  return result;
};

interface SSHTerminalProps {
  ip: string;
  username: string;
  password?: string;
  keyFile?: string;
  onClose: () => void;
}

export default function SSHTerminal({ ip, username, password, keyFile, onClose }: SSHTerminalProps) {
  const [output, setOutput] = useState<string>('');
  const [input, setInput] = useState<string>('');
  const [connected, setConnected] = useState<boolean>(false);
  const [connecting, setConnecting] = useState<boolean>(true);
  const wsRef = useRef<WebSocket | null>(null);
  const outputEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
  const wsUrl = API_BASE_URL.replace('http://', 'ws://').replace('https://', 'wss://');

  useEffect(() => {
    // Подключаемся к WebSocket
    const connect = () => {
      try {
        const wsUrlFull = `${wsUrl}/api/ssh/terminal?ip=${encodeURIComponent(ip)}&username=${encodeURIComponent(username)}`;
        console.log('Connecting to WebSocket:', wsUrlFull);
        const ws = new WebSocket(wsUrlFull);
        
        ws.onopen = () => {
          console.log('WebSocket connected');
          setConnected(true);
          setConnecting(false);
          // Отправляем учетные данные для аутентификации
          try {
            ws.send(JSON.stringify({
              type: 'auth',
              password: password || '',
              key_file: keyFile || ''
            }));
          } catch (e) {
            console.error('Error sending auth:', e);
            setOutput((prev) => prev + '\n[Ошибка] Не удалось отправить учетные данные\n');
          }
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'output') {
              setOutput((prev) => prev + data.data);
              // Прокручиваем вниз
              setTimeout(() => {
                outputEndRef.current?.scrollIntoView({ behavior: 'smooth' });
              }, 10);
            } else if (data.type === 'error') {
              setOutput((prev) => prev + `\n[Ошибка] ${data.message}\n`);
              setConnecting(false);
            } else if (data.type === 'connected') {
              setOutput('SSH подключение установлено. Введите команды...\n\n');
            }
          } catch (e) {
            // Если не JSON, добавляем как текст
            setOutput((prev) => prev + event.data);
          }
        };

        ws.onerror = (error) => {
          console.error('WebSocket error:', error);
          // Получаем более детальную информацию об ошибке
          const errorMessage = ws.readyState === WebSocket.CONNECTING 
            ? 'Не удалось установить соединение с сервером. Проверьте, что сервер запущен и доступен.'
            : 'Ошибка WebSocket соединения';
          setOutput((prev) => prev + `\n[Ошибка подключения] ${errorMessage}\n`);
          setConnecting(false);
          setConnected(false);
        };

        ws.onclose = (event) => {
          console.log('WebSocket closed:', event.code, event.reason);
          setConnected(false);
          if (event.code !== 1000) {
            // Нормальное закрытие имеет код 1000
            const reason = event.reason || 'Неизвестная причина';
            setOutput((prev) => prev + `\n[Соединение закрыто] Код: ${event.code}, Причина: ${reason}\n`);
          } else {
            setOutput((prev) => prev + '\n[Соединение закрыто]\n');
          }
        };

        wsRef.current = ws;
      } catch (error: any) {
        console.error('Failed to create WebSocket:', error);
        setConnecting(false);
        setOutput(`[Ошибка] Не удалось создать WebSocket соединение: ${error.message || 'Неизвестная ошибка'}\n`);
      }
    };

    connect();

    return () => {
      if (wsRef.current) {
        wsRef.current.close(1000, 'Component unmounting');
        wsRef.current = null;
      }
    };
  }, [ip, username, password, keyFile, wsUrl]);

  const handleSend = useCallback(() => {
    if (!connected || !wsRef.current || !input.trim()) {
      return;
    }

    const command = input.trim();
    wsRef.current.send(JSON.stringify({
      type: 'command',
      command: command
    }));

    setOutput((prev) => prev + `$ ${command}\n`);
    setInput('');
    inputRef.current?.focus();
  }, [connected, input]);

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSend();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div 
        className="flex flex-col w-[90vw] h-[80vh] max-w-4xl bg-[#141414] border border-[#262626] rounded-lg shadow-2xl overflow-hidden"
      >
        {/* Заголовок терминала */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#1a1a1a] border-b border-[#262626]">
          <div className="flex items-center gap-3">
            <div className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-gray-500'}`}></div>
            <span className="text-sm font-medium text-gray-300">
              SSH: {username}@{ip}
            </span>
          </div>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-300 text-xl leading-none transition-colors w-8 h-8 flex items-center justify-center rounded hover:bg-[#262626]"
            aria-label="Закрыть"
          >
            ×
          </button>
        </div>

        {/* Вывод терминала */}
        <div className="flex-1 overflow-y-auto p-4 font-mono text-sm bg-[#0f0f0f]">
          <div className="text-gray-300 break-words">
            {connecting && !connected && (
              <span className="text-yellow-400">Подключение к {ip}...</span>
            )}
            <div 
              dangerouslySetInnerHTML={{ __html: ansiToHtml(output) }}
              style={{ whiteSpace: 'pre-wrap' }}
            />
            <div ref={outputEndRef} />
          </div>
        </div>

        {/* Поле ввода */}
        <div className="border-t border-[#262626] p-4 bg-[#1a1a1a] flex items-center gap-3">
          <span className="text-gray-500 text-sm font-mono">$</span>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={handleKeyPress}
            disabled={!connected}
            placeholder={connected ? "Введите команду..." : "Подключение..."}
            className="flex-1 bg-[#0f0f0f] border border-[#262626] rounded px-4 py-2 text-gray-200 outline-none font-mono text-sm disabled:opacity-50 focus:border-[#404040] transition-colors"
            autoFocus
          />
          <button
            onClick={handleSend}
            disabled={!connected || !input.trim()}
            className="px-4 py-2 bg-[#262626] text-gray-300 rounded text-sm hover:bg-[#404040] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Отправить
          </button>
        </div>
      </div>
    </div>
  );
}
