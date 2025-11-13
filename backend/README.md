# Network Topology Scanner - Backend

FastAPI бэкенд для сканирования и управления сетевой топологией.

## Установка

```bash
pip install -r requirements.txt
```

## Запуск

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

API будет доступен по адресу: http://localhost:8000

## API Endpoints

- `GET /api/nodes` - Получить все узлы
- `GET /api/nodes/{ip_address}` - Получить узел по IP
- `POST /api/nodes` - Создать новый узел
- `PUT /api/nodes/{ip_address}` - Обновить узел
- `DELETE /api/nodes/{ip_address}` - Удалить узел
- `POST /api/scan` - Сканировать сеть
- `POST /api/nodes/{ip_address}/ssh-info` - Получить информацию через SSH
- `POST /api/nodes/{ip_address}/ssh-connect` - Проверить SSH подключение
- `GET /api/health` - Проверка здоровья API

## Документация

После запуска доступна автоматическая документация:
- Swagger UI: http://localhost:8000/docs
- ReDoc: http://localhost:8000/redoc
