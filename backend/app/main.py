from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect, Query, BackgroundTasks, Request
from fastapi.middleware.cors import CORSMiddleware
from typing import List, Optional
from concurrent.futures import ThreadPoolExecutor
import asyncio
import logging
import warnings
import json
import paramiko
import os

from app.models import Node, NodeCreate, NodeUpdate, ScanRequest, SSHConnectRequest, CheckStatusRequest, NodeStatus
from app.database import Database
from app.scanner import NetworkScanner
from app.ssh_client import SSHClient

# Настройка логирования
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Подавляем предупреждения о deprecation от paramiko/cryptography
warnings.filterwarnings('ignore', category=DeprecationWarning, module='paramiko')
warnings.filterwarnings('ignore', category=DeprecationWarning, module='cryptography')

app = FastAPI(title="Network Topology Scanner API")

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Инициализация компонентов
db = Database()
scanner = None
ssh_client = None
executor = ThreadPoolExecutor(max_workers=20)


@app.on_event("startup")
async def startup():
    global scanner, ssh_client
    await db.init_db()
    scanner = NetworkScanner(executor)
    ssh_client = SSHClient(executor)


@app.on_event("shutdown")
async def shutdown():
    executor.shutdown(wait=True)


@app.post("/api/shutdown/{ip_address}")
async def shutdown_node(ip_address: str, ssh_request: SSHConnectRequest):
    """
    Эндпоинт для запроса выключения узла.
    Ожидает JSON с полями: username, password (опционально), key_file (опционально) в теле запроса.
    """
    success = await ssh_client.shutdown_node(
        ip_address,
        ssh_request.username,
        ssh_request.password,
        ssh_request.key_file
    )

    if not success:
        raise HTTPException(
            status_code=400, 
            detail=error_message or "SSH connection failed"
        )
    
    return {"message": "SSH connection successful"}


@app.get("/api/nodes", response_model=List[Node])
async def get_nodes():
    """Получить все узлы"""
    return await db.get_all_nodes()


@app.get("/api/nodes/{ip_address}", response_model=Node)
async def get_node(ip_address: str):
    """Получить узел по IP"""
    node = await db.get_node_by_ip(ip_address)
    if not node:
        raise HTTPException(status_code=404, detail="Node not found")
    return node


@app.post("/api/nodes", response_model=Node)
async def create_node(node_data: NodeCreate):
    """Создать новый узел вручную"""
    existing = await db.get_node_by_ip(node_data.ip_address)
    if existing:
        raise HTTPException(status_code=400, detail="Node with this IP already exists")
    
    node = Node(
        ip_address=node_data.ip_address,
        hostname=node_data.hostname,
        status=NodeStatus.OFFLINE,
        is_manual=True
    )
    return await db.create_node(node)


@app.put("/api/nodes/{ip_address}", response_model=Node)
async def update_node(ip_address: str, node_data: NodeUpdate):
    """Обновить узел"""
    existing = await db.get_node_by_ip(ip_address)
    if not existing:
        raise HTTPException(status_code=404, detail="Node not found")
    
    # Обновляем только переданные поля
    if node_data.ip_address:
        existing.ip_address = node_data.ip_address
    if node_data.hostname is not None:
        existing.hostname = node_data.hostname
    
    return await db.update_node(ip_address, existing)


@app.delete("/api/nodes/{ip_address}")
async def delete_node(ip_address: str):
    """Удалить узел"""
    success = await db.delete_node(ip_address)
    if not success:
        raise HTTPException(status_code=404, detail="Node not found")
    return {"message": "Node deleted successfully"}


@app.delete("/api/nodes")
async def delete_all_nodes():
    """Удалить все узлы"""
    count = await db.delete_all_nodes()
    return {"message": f"Deleted {count} nodes", "count": count}


@app.post("/api/scan", response_model=List[Node])
async def scan_network(scan_request: ScanRequest):
    """Сканировать сеть"""
    nodes = await scanner.scan_network(scan_request.network, scan_request.ports)
    
    # Сохраняем в БД только онлайн узлы
    online_nodes = [node for node in nodes if node.status == NodeStatus.ONLINE]
    for node in online_nodes:
        await db.upsert_node(node)
    
    return online_nodes


@app.post("/api/nodes/{ip_address}/ssh-info", response_model=Node)
async def get_ssh_info(ip_address: str, ssh_request: SSHConnectRequest):
    """Получить информацию о хосте через SSH"""
    node_info, error_message = await ssh_client.get_host_info(
        ip_address,
        ssh_request.username,
        ssh_request.password,
        ssh_request.key_file
    )
    
    if not node_info:
        raise HTTPException(
            status_code=400, 
            detail=error_message or "Failed to connect via SSH"
        )
    
    # Обновляем существующий узел или создаем новый
    existing = await db.get_node_by_ip(ip_address)
    if existing:
        existing.hostname = node_info.hostname
        existing.os_info = node_info.os_info
        existing.xrdp_sessions = node_info.xrdp_sessions
        existing.status = node_info.status
        return await db.update_node(ip_address, existing)
    else:
        node_info.ip_address = ip_address
        return await db.create_node(node_info)


@app.post("/api/nodes/{ip_address}/ssh-connect")
async def test_ssh_connection(ip_address: str, ssh_request: SSHConnectRequest):
    """Проверить возможность подключения по SSH"""
    success, error_message = await ssh_client.connect_ssh(
        ip_address,
        ssh_request.username,
        ssh_request.password,
        ssh_request.key_file
    )
    
    if not success:
        raise HTTPException(
            status_code=400, 
            detail=error_message or "SSH connection failed"
        )
    
    return {"message": "SSH connection successful"}


@app.post("/api/nodes/check-status", response_model=List[Node])
async def check_nodes_status(request: CheckStatusRequest):
    """Проверить статус узлов в real-time"""
    try:
        if not request.ip_addresses:
            return []
        
        # Получаем все узлы из БД
        all_nodes = await db.get_all_nodes()
        nodes_to_check = [node for node in all_nodes if node.ip_address in request.ip_addresses]
        
        if not nodes_to_check:
            return []
        
        # Проверяем статус каждого узла
        updated_nodes = []
        check_tasks = []
        
        for node in nodes_to_check:
            # Используем стандартные порты для проверки
            ports = [22, 445, 3389]
            check_tasks.append(scanner._scan_host(node.ip_address, ports))
        
        results = await asyncio.gather(*check_tasks, return_exceptions=True)
        
        for node, result in zip(nodes_to_check, results):
            if isinstance(result, Exception):
                # Сохраняем текущий статус узла (не обновляем, но возвращаем для синхронизации)
                updated_nodes.append(node)
            elif isinstance(result, Node):
                # Обновляем статус и порты
                node.status = result.status
                node.open_ports = result.open_ports
                node.last_scan = result.last_scan
                
                # Сохраняем в БД
                try:
                    updated_node = await db.update_node(node.ip_address, node)
                    updated_nodes.append(updated_node)
                except Exception as e:
                    logger.error(f"Ошибка при обновлении узла {node.ip_address} в БД: {e}")
                    # Возвращаем обновленный узел даже если не удалось сохранить в БД
                    updated_nodes.append(node)
        return updated_nodes
    except Exception as e:
        logger.error(f"Критическая ошибка при проверке статуса узлов: {e}")
        raise HTTPException(status_code=500, detail=f"Ошибка при проверке статуса узлов: {str(e)}")


@app.websocket("/api/ssh/terminal")
async def ssh_terminal(websocket: WebSocket, ip: str = Query(...), username: str = Query(...)):
    """WebSocket endpoint для SSH терминала"""
    try:
        await websocket.accept()
        logger.info(f"WebSocket connection accepted for {username}@{ip}")
    except Exception as e:
        logger.error(f"Failed to accept WebSocket connection: {e}")
        return
    
    ssh_client_instance = None
    ssh_channel = None
    
    try:
        # Ждем учетные данные от клиента
        try:
            auth_data = await websocket.receive_text()
            auth = json.loads(auth_data)
        except json.JSONDecodeError as e:
            logger.error(f"Invalid JSON in auth data: {e}")
            await websocket.send_json({"type": "error", "message": "Неверный формат данных аутентификации"})
            await websocket.close()
            return
        except Exception as e:
            logger.error(f"Error receiving auth data: {e}")
            await websocket.send_json({"type": "error", "message": f"Ошибка получения данных: {str(e)}"})
            await websocket.close()
            return
        
        if auth.get("type") != "auth":
            await websocket.send_json({"type": "error", "message": "Ожидается аутентификация"})
            await websocket.close()
            return
        
        password = auth.get("password", "")
        key_file = auth.get("key_file", "")
        
        # Подключаемся к SSH через executor (синхронная операция)
        def connect_ssh():
            ssh = paramiko.SSHClient()
            ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
            
            if key_file:
                ssh.connect(ip, username=username, key_filename=key_file, timeout=10)
            else:
                ssh.connect(ip, username=username, password=password, timeout=10)
            
            # Настраиваем терминал с правильной кодировкой
            channel = ssh.invoke_shell(term='xterm-256color', width=120, height=40)
            # Устанавливаем кодировку для канала
            channel.set_combine_stderr(True)
            return ssh, channel
        
        try:
            ssh, channel = await asyncio.get_event_loop().run_in_executor(executor, connect_ssh)
            ssh_client_instance = ssh
            ssh_channel = channel
            
            await websocket.send_json({"type": "connected", "message": "SSH подключение установлено"})
            
            # Функция для чтения вывода SSH
            async def read_ssh_output():
                try:
                    while True:
                        # Проверяем готовность данных через executor
                        def check_recv_ready():
                            return channel.recv_ready()
                        
                        if await asyncio.get_event_loop().run_in_executor(executor, check_recv_ready):
                            def recv_data():
                                try:
                                    # Пытаемся декодировать с UTF-8, если не получается - используем cp1251 (Windows) или latin-1
                                    raw_data = channel.recv(1024)
                                    try:
                                        return raw_data.decode('utf-8', errors='replace')
                                    except UnicodeDecodeError:
                                        try:
                                            return raw_data.decode('cp1251', errors='replace')
                                        except UnicodeDecodeError:
                                            return raw_data.decode('latin-1', errors='replace')
                                except Exception as decode_error:
                                    logger.error(f"Ошибка декодирования данных: {decode_error}")
                                    return ""
                            
                            data = await asyncio.get_event_loop().run_in_executor(executor, recv_data)
                            if data:
                                await websocket.send_json({"type": "output", "data": data})
                        await asyncio.sleep(0.1)
                except Exception as e:
                    logger.error(f"Ошибка чтения SSH вывода: {e}")
            
            # Запускаем чтение вывода в фоне
            read_task = asyncio.create_task(read_ssh_output())
            
            # Обрабатываем команды от клиента
            while True:
                try:
                    message = await websocket.receive_text()
                    data = json.loads(message)
                    
                    if data.get("type") == "command":
                        command = data.get("command", "")
                        if command:
                            # Отправляем команду через executor
                            def send_command(cmd):
                                channel.send(cmd + "\n")
                            await asyncio.get_event_loop().run_in_executor(executor, send_command, command)
                    elif data.get("type") == "close":
                        break
                        
                except WebSocketDisconnect:
                    break
                except Exception as e:
                    logger.error(f"Ошибка обработки команды: {e}")
                    await websocket.send_json({"type": "error", "message": str(e)})
            
            read_task.cancel()
            
        except paramiko.AuthenticationException:
            await websocket.send_json({"type": "error", "message": "Ошибка аутентификации SSH"})
        except paramiko.SSHException as e:
            await websocket.send_json({"type": "error", "message": f"Ошибка SSH: {str(e)}"})
        except Exception as e:
            await websocket.send_json({"type": "error", "message": f"Ошибка подключения: {str(e)}"})
            
    except WebSocketDisconnect:
        pass
    except Exception as e:
        logger.error(f"Ошибка WebSocket: {e}")
        try:
            await websocket.send_json({"type": "error", "message": str(e)})
        except:
            pass
    finally:
        # Закрываем SSH соединение
        if ssh_channel:
            try:
                def close_channel():
                    ssh_channel.close()
                await asyncio.get_event_loop().run_in_executor(executor, close_channel)
            except:
                pass
        if ssh_client_instance:
            try:
                def close_ssh():
                    ssh_client_instance.close()
                await asyncio.get_event_loop().run_in_executor(executor, close_ssh)
            except:
                pass
        try:
            await websocket.close()
        except:
            pass


@app.get("/api/health")
async def health_check():
    """Проверка здоровья API"""
    return {"status": "ok"}