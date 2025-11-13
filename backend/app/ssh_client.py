import paramiko
from typing import Optional, List
from app.models import Node, XrdpSession
from concurrent.futures import ThreadPoolExecutor
import asyncio


class SSHClient:
    def __init__(self, executor: ThreadPoolExecutor):
        self.executor = executor

    async def get_host_info(self, ip: str, username: str, password: Optional[str] = None, 
                           key_file: Optional[str] = None) -> Optional[Node]:
        """Получение информации о хосте через SSH"""
        try:
            future = asyncio.get_event_loop().run_in_executor(
                self.executor,
                self._get_host_info_sync,
                ip,
                username,
                password,
                key_file
            )
            return await future
        except Exception as e:
            print(f"SSH error for {ip}: {e}")
            return None

    def _get_host_info_sync(self, ip: str, username: str, password: Optional[str] = None,
                           key_file: Optional[str] = None) -> Optional[Node]:
        """Синхронное получение информации о хосте"""
        ssh = paramiko.SSHClient()
        ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        
        try:
            if key_file:
                ssh.connect(ip, username=username, key_filename=key_file, timeout=5)
            elif password:
                ssh.connect(ip, username=username, password=password, timeout=5)
            else:
                return None

            # Получаем hostname
            stdin, stdout, stderr = ssh.exec_command("hostname")
            hostname = stdout.read().decode().strip()

            # Получаем информацию об ОС
            stdin, stdout, stderr = ssh.exec_command("uname -a")
            os_info = stdout.read().decode().strip()

            # Получаем xrdp сессии
            xrdp_sessions = self._get_xrdp_sessions(ssh)

            ssh.close()

            return Node(
                ip_address=ip,
                hostname=hostname,
                os_info=os_info,
                xrdp_sessions=xrdp_sessions,
                status=NodeStatus.ONLINE
            )
        except Exception as e:
            print(f"SSH connection error: {e}")
            return None

    def _get_xrdp_sessions(self, ssh: paramiko.SSHClient) -> List[XrdpSession]:
        """Получение списка активных xrdp сессий"""
        sessions = []
        try:
            # Пробуем через loginctl (systemd)
            stdin, stdout, stderr = ssh.exec_command("loginctl list-sessions --no-legend 2>/dev/null")
            output = stdout.read().decode().strip()
            
            if output:
                for line in output.split('\n'):
                    if line.strip():
                        parts = line.split()
                        if len(parts) >= 3:
                            session_id = parts[0]
                            user = parts[2]
                            
                            # Получаем информацию о сессии
                            stdin2, stdout2, stderr2 = ssh.exec_command(
                                f"loginctl show-session {session_id} -p RemoteHost -p Display 2>/dev/null"
                            )
                            session_info = stdout2.read().decode().strip()
                            
                            ip_address = "unknown"
                            for info_line in session_info.split('\n'):
                                if 'RemoteHost=' in info_line:
                                    ip_address = info_line.split('=')[1].strip()
                            
                            sessions.append(XrdpSession(
                                user=user,
                                ip_address=ip_address,
                                session_id=session_id
                            ))
            
            # Если loginctl не работает, пробуем через who
            if not sessions:
                stdin, stdout, stderr = ssh.exec_command("who")
                output = stdout.read().decode().strip()
                
                for line in output.split('\n'):
                    if line.strip():
                        parts = line.split()
                        if len(parts) >= 5:
                            user = parts[0]
                            # Пытаемся извлечь IP из строки
                            ip_address = parts[4] if len(parts) > 4 else "unknown"
                            sessions.append(XrdpSession(
                                user=user,
                                ip_address=ip_address
                            ))
        except Exception as e:
            print(f"Error getting xrdp sessions: {e}")
        
        return sessions

    async def connect_ssh(self, ip: str, username: str, password: Optional[str] = None,
                         key_file: Optional[str] = None) -> bool:
        """Проверка возможности подключения по SSH"""
        try:
            future = asyncio.get_event_loop().run_in_executor(
                self.executor,
                self._connect_ssh_sync,
                ip,
                username,
                password,
                key_file
            )
            return await future
        except Exception:
            return False

    def _connect_ssh_sync(self, ip: str, username: str, password: Optional[str] = None,
                          key_file: Optional[str] = None) -> bool:
        """Синхронная проверка SSH подключения"""
        ssh = paramiko.SSHClient()
        ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        
        try:
            if key_file:
                ssh.connect(ip, username=username, key_filename=key_file, timeout=5)
            elif password:
                ssh.connect(ip, username=username, password=password, timeout=5)
            else:
                return False
            
            ssh.close()
            return True
        except Exception:
            return False
