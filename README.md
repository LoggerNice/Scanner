# Network Topology Scanner

Веб-приложение для визуализации и управления сетевой топологией в локальной подсети.

## Архитектура

- **Фронтенд**: Next.js (App Router), TypeScript, Tailwind CSS, Redux Toolkit
- **Бэкенд**: Python + FastAPI, SQLite
- **Коммуникация**: REST API

## Функционал

### Бэкенд (FastAPI)
- Сканирование локальной подсети (ICMP ping, TCP порты)
- Определение открытых портов (SSH, SMB, xrdp)
- Подключение по SSH через Paramiko
- Получение информации о хостах (hostname, ОС)
- Получение списка активных xrdp сессий
- Хранение данных в SQLite
- Асинхронная обработка запросов

### Фронтенд (Next.js)
- Интерактивная визуализация графа на canvas
- Перетаскивание узлов мышью
- Добавление/удаление узлов
- Сканирование сети
- Боковая панель с деталями узла
- Получение информации через SSH
- Адаптивный UI

## Установка и запуск

### Бэкенд

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

API будет доступен по адресу: http://localhost:8000
Документация API: http://localhost:8000/docs

### Фронтенд

```bash
cd frontend/scanner
npm install
npm run dev
```

Приложение будет доступно по адресу: http://localhost:3000

## Настройка

### Переменные окружения

**Фронтенд** (`.env.local`):
```
NEXT_PUBLIC_API_URL=http://localhost:8000
```

## Использование

1. Запустите бэкенд и фронтенд
2. Откройте приложение в браузере
3. Используйте форму "Сканировать сеть" для автоматического обнаружения узлов
4. Или добавьте узлы вручную через форму "Добавить узел"
5. Кликните на узел для просмотра деталей
6. Перетаскивайте узлы мышью для изменения их позиции
7. Используйте SSH подключение для получения дополнительной информации о хостах

## Структура проекта

```
Scanner/
├── backend/
│   ├── app/
│   │   ├── main.py          # FastAPI приложение
│   │   ├── models.py        # Pydantic модели
│   │   ├── database.py      # Работа с SQLite
│   │   ├── scanner.py       # Сетевой сканер
│   │   └── ssh_client.py    # SSH клиент
│   └── requirements.txt
├── frontend/
│   └── scanner/
│       ├── src/
│       │   ├── app/         # Next.js App Router
│       │   ├── components/  # React компоненты
│       │   ├── store/       # Redux store
│       │   ├── types/       # TypeScript типы
│       │   └── utils/       # Утилиты (API клиент)
│       └── package.json
└── README.md
```

## API Endpoints

- `GET /api/nodes` - Получить все узлы
- `GET /api/nodes/{ip_address}` - Получить узел по IP
- `POST /api/nodes` - Создать новый узел
- `PUT /api/nodes/{ip_address}` - Обновить узел
- `DELETE /api/nodes/{ip_address}` - Удалить узел
- `POST /api/scan` - Сканировать сеть
- `POST /api/nodes/{ip_address}/ssh-info` - Получить информацию через SSH
- `POST /api/nodes/{ip_address}/ssh-connect` - Проверить SSH подключение

## Требования

- Python 3.8+
- Node.js 18+
- npm или yarn

## Примечания

- Для работы SSH функций требуется доступ к хостам по SSH
- Сканирование сети может занять некоторое время в зависимости от размера подсети
- На Windows для ping используются параметры `-n` и `-w`, на Linux/Mac - `-c` и `-W`
