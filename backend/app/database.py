import aiosqlite
from typing import List, Optional
from app.models import Node, NodeStatus, ServiceType, XrdpSession
from datetime import datetime
import json


class Database:
    def __init__(self, db_path: str = "network_topology.db"):
        self.db_path = db_path

    async def init_db(self):
        """Инициализация базы данных"""
        async with aiosqlite.connect(self.db_path) as db:
            await db.execute("""
                CREATE TABLE IF NOT EXISTS nodes (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ip_address TEXT UNIQUE NOT NULL,
                    hostname TEXT,
                    status TEXT NOT NULL,
                    open_ports TEXT,
                    os_info TEXT,
                    last_scan TEXT,
                    is_manual INTEGER DEFAULT 0
                )
            """)
            await db.commit()

    async def get_all_nodes(self) -> List[Node]:
        """Получить все узлы"""
        async with aiosqlite.connect(self.db_path) as db:
            db.row_factory = aiosqlite.Row
            async with db.execute("SELECT * FROM nodes") as cursor:
                rows = await cursor.fetchall()
                nodes = []
                for row in rows:
                    open_ports = json.loads(row["open_ports"] or "[]")
                    node = Node(
                        id=row["id"],
                        ip_address=row["ip_address"],
                        hostname=row["hostname"],
                        status=NodeStatus(row["status"]),
                        open_ports=[ServiceType(p) for p in open_ports],
                        os_info=row["os_info"],
                        last_scan=datetime.fromisoformat(row["last_scan"]) if row["last_scan"] else None,
                        is_manual=bool(row["is_manual"])
                    )
                    nodes.append(node)
                return nodes

    async def get_node_by_ip(self, ip_address: str) -> Optional[Node]:
        """Получить узел по IP"""
        async with aiosqlite.connect(self.db_path) as db:
            db.row_factory = aiosqlite.Row
            async with db.execute(
                "SELECT * FROM nodes WHERE ip_address = ?", (ip_address,)
            ) as cursor:
                row = await cursor.fetchone()
                if row:
                    open_ports = json.loads(row["open_ports"] or "[]")
                    return Node(
                        id=row["id"],
                        ip_address=row["ip_address"],
                        hostname=row["hostname"],
                        status=NodeStatus(row["status"]),
                        open_ports=[ServiceType(p) for p in open_ports],
                        os_info=row["os_info"],
                        last_scan=datetime.fromisoformat(row["last_scan"]) if row["last_scan"] else None,
                        is_manual=bool(row["is_manual"])
                    )
                return None

    async def create_node(self, node: Node) -> Node:
        """Создать новый узел"""
        async with aiosqlite.connect(self.db_path) as db:
            open_ports_json = json.dumps([p.value for p in node.open_ports])
            await db.execute(
                """INSERT INTO nodes (ip_address, hostname, status, open_ports, os_info, last_scan, is_manual)
                   VALUES (?, ?, ?, ?, ?, ?, ?)""",
                (
                    node.ip_address,
                    node.hostname,
                    node.status.value,
                    open_ports_json,
                    node.os_info,
                    node.last_scan.isoformat() if node.last_scan else None,
                    1 if node.is_manual else 0
                )
            )
            await db.commit()
            return await self.get_node_by_ip(node.ip_address)

    async def update_node(self, ip_address: str, node: Node) -> Optional[Node]:
        """Обновить узел"""
        async with aiosqlite.connect(self.db_path) as db:
            open_ports_json = json.dumps([p.value for p in node.open_ports])
            await db.execute(
                """UPDATE nodes SET ip_address = ?, hostname = ?, status = ?, open_ports = ?, 
                   os_info = ?, last_scan = ?, is_manual = ? WHERE ip_address = ?""",
                (
                    node.ip_address,
                    node.hostname,
                    node.status.value,
                    open_ports_json,
                    node.os_info,
                    node.last_scan.isoformat() if node.last_scan else None,
                    1 if node.is_manual else 0,
                    ip_address
                )
            )
            await db.commit()
            return await self.get_node_by_ip(node.ip_address)

    async def delete_node(self, ip_address: str) -> bool:
        """Удалить узел"""
        async with aiosqlite.connect(self.db_path) as db:
            cursor = await db.execute("DELETE FROM nodes WHERE ip_address = ?", (ip_address,))
            await db.commit()
            return cursor.rowcount > 0

    async def delete_all_nodes(self) -> int:
        """Удалить все узлы"""
        async with aiosqlite.connect(self.db_path) as db:
            cursor = await db.execute("DELETE FROM nodes")
            await db.commit()
            return cursor.rowcount

    async def upsert_node(self, node: Node) -> Node:
        """Создать или обновить узел"""
        existing = await self.get_node_by_ip(node.ip_address)
        if existing:
            return await self.update_node(node.ip_address, node)
        else:
            return await self.create_node(node)
