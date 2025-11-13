import asyncio
import ipaddress
import platform
from typing import List, Set
from app.models import Node, NodeStatus, ServiceType
from datetime import datetime
import subprocess
import socket
from concurrent.futures import ThreadPoolExecutor


class NetworkScanner:
    def __init__(self, executor: ThreadPoolExecutor):
        self.executor = executor
        self.is_windows = platform.system().lower() == 'windows'

    async def ping_host(self, ip: str, timeout: int = 1) -> bool:
        """Проверка доступности хоста через ICMP ping"""
        try:
            # Используем ping команду через subprocess
            if self.is_windows:
                # Windows: ping -n 1 -w timeout_ms ip
                proc = await asyncio.create_subprocess_exec(
                    "ping", "-n", "1", "-w", str(timeout * 1000), ip,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE
                )
            else:
                # Linux/Mac: ping -c 1 -W timeout_sec ip
                proc = await asyncio.create_subprocess_exec(
                    "ping", "-c", "1", "-W", str(timeout), ip,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE
                )
            stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=timeout + 1)
            return proc.returncode == 0
        except (asyncio.TimeoutError, Exception):
            return False

    async def check_port(self, ip: str, port: int, timeout: float = 1.0) -> bool:
        """Проверка открытости порта"""
        try:
            future = asyncio.get_event_loop().run_in_executor(
                self.executor,
                self._check_port_sync,
                ip,
                port,
                timeout
            )
            return await future
        except Exception:
            return False

    def _check_port_sync(self, ip: str, port: int, timeout: float) -> bool:
        """Синхронная проверка порта"""
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            sock.settimeout(timeout)
            result = sock.connect_ex((ip, port))
            sock.close()
            return result == 0
        except Exception:
            return False

    async def scan_network(self, network: str, ports: List[int] = [22, 445, 3389]) -> List[Node]:
        """Сканирование сети"""
        try:
            network_obj = ipaddress.ip_network(network, strict=False)
        except ValueError:
            return []

        nodes = []
        tasks = []

        # Сканируем все IP в сети
        for ip in network_obj.hosts():
            ip_str = str(ip)
            tasks.append(self._scan_host(ip_str, ports))

        results = await asyncio.gather(*tasks, return_exceptions=True)
        
        for result in results:
            if isinstance(result, Node):
                nodes.append(result)

        return nodes

    async def _scan_host(self, ip: str, ports: List[int]) -> Node:
        """Сканирование одного хоста"""
        # Проверяем доступность
        is_online = await self.ping_host(ip, timeout=1)
        status = NodeStatus.ONLINE if is_online else NodeStatus.OFFLINE
        
        open_ports = []
        
        if is_online:
            # Проверяем порты параллельно
            port_tasks = [self.check_port(ip, port) for port in ports]
            port_results = await asyncio.gather(*port_tasks, return_exceptions=True)
            
            port_mapping = {
                22: ServiceType.SSH,
                445: ServiceType.SMB,
                3389: ServiceType.XRDP
            }
            
            for port, is_open in zip(ports, port_results):
                if is_open and port in port_mapping:
                    open_ports.append(port_mapping[port])

        return Node(
            ip_address=ip,
            status=status,
            open_ports=open_ports,
            last_scan=datetime.now(),
            is_manual=False
        )
