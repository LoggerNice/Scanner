from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from typing import List
from concurrent.futures import ThreadPoolExecutor
import asyncio

from app.models import Node, NodeCreate, NodeUpdate, ScanRequest, SSHConnectRequest, NodeStatus
from app.database import Database
from app.scanner import NetworkScanner
from app.ssh_client import SSHClient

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
    node_info = await ssh_client.get_host_info(
        ip_address,
        ssh_request.username,
        ssh_request.password,
        ssh_request.key_file
    )
    
    if not node_info:
        raise HTTPException(status_code=400, detail="Failed to connect via SSH")
    
    # Обновляем существующий узел или создаем новый
    existing = await db.get_node_by_ip(ip_address)
    if existing:
        existing.hostname = node_info.hostname
        existing.os_info = node_info.os_info
        existing.xrdp_sessions = node_info.xrdp_sessions
        return await db.update_node(ip_address, existing)
    else:
        node_info.ip_address = ip_address
        return await db.create_node(node_info)


@app.post("/api/nodes/{ip_address}/ssh-connect")
async def test_ssh_connection(ip_address: str, ssh_request: SSHConnectRequest):
    """Проверить возможность подключения по SSH"""
    success = await ssh_client.connect_ssh(
        ip_address,
        ssh_request.username,
        ssh_request.password,
        ssh_request.key_file
    )
    
    if not success:
        raise HTTPException(status_code=400, detail="SSH connection failed")
    
    return {"message": "SSH connection successful"}


@app.get("/api/health")
async def health_check():
    """Проверка здоровья API"""
    return {"status": "ok"}
