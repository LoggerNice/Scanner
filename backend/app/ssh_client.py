import paramiko
from typing import Optional, List, Tuple
from app.models import Node, XrdpSession, NodeStatus
from concurrent.futures import ThreadPoolExecutor
import asyncio
import logging


logging.basicConfig(level=logging.INFO) # Это может быть в main.py, но logger нужно создать здесь
logger = logging.getLogger(__name__) # Создайте logger с именем модуля

class SSHClient:
    def __init__(self, executor: ThreadPoolExecutor):
        self.executor = executor

    async def get_host_info(self, ip: str, username: str, password: Optional[str] = None, 
                           key_file: Optional[str] = None) -> Tuple[Optional[Node], Optional[str]]:
        """Получение информации о хосте через SSH
        
        Returns:
            tuple: (Node или None, сообщение об ошибке или None)
        """
        try:
            future = asyncio.get_event_loop().run_in_executor(
                self.executor,
                self._get_host_info_sync,
                ip,
                username,
                password,
                key_file
            )
            result = await future
            if result is None:
                return None, "Не удалось подключиться по SSH. Проверьте IP адрес, учетные данные и доступность хоста."
            return result, None
        except Exception as e:
            error_msg = str(e)
            print(f"SSH error for {ip}: {error_msg}")
            # Определяем тип ошибки для более понятного сообщения
            if "timeout" in error_msg.lower() or "timed out" in error_msg.lower():
                return None, "Таймаут подключения. Хост не отвечает или недоступен."
            elif "authentication" in error_msg.lower() or "password" in error_msg.lower():
                return None, "Ошибка аутентификации. Проверьте имя пользователя и пароль."
            elif "connection refused" in error_msg.lower() or "connection reset" in error_msg.lower():
                return None, "Соединение отклонено. SSH сервис может быть недоступен на этом хосте."
            elif "no such file" in error_msg.lower() or "key" in error_msg.lower():
                return None, "Ошибка с ключом SSH. Проверьте путь к файлу ключа."
            else:
                return None, f"Ошибка SSH подключения: {error_msg}"

    def _get_host_info_sync(self, ip: str, username: str, password: Optional[str] = None,
                           key_file: Optional[str] = None) -> Optional[Node]:
        """Синхронное получение информации о хосте"""
        ssh = paramiko.SSHClient()
        ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        
        try:
            if key_file:
                ssh.connect(ip, username=username, key_filename=key_file, timeout=10)
            elif password:
                ssh.connect(ip, username=username, password=password, timeout=10)
            else:
                raise ValueError("Не указан пароль или ключ для SSH подключения")

            # Получаем hostname
            stdin, stdout, stderr = ssh.exec_command("hostname")
            hostname = stdout.read().decode().strip()
            if stderr.read():
                hostname = hostname or ip

            # Получаем информацию об ОС
            stdin, stdout, stderr = ssh.exec_command("uname -a")
            os_info = stdout.read().decode().strip()
            if not os_info:
                # Пробуем альтернативную команду для Windows
                stdin, stdout, stderr = ssh.exec_command("systeminfo | findstr /B /C:\"OS Name\"")
                os_info = stdout.read().decode().strip() or "Unknown OS"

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
        except paramiko.AuthenticationException as e:
            raise Exception(f"Ошибка аутентификации: {str(e)}")
        except paramiko.SSHException as e:
            raise Exception(f"Ошибка SSH: {str(e)}")
        except (TimeoutError, OSError) as e:
            error_str = str(e)
            if "timeout" in error_str.lower() or "timed out" in error_str.lower():
                raise Exception(f"Таймаут подключения: {error_str}")
            else:
                raise Exception(f"Ошибка сети: {error_str}")
        except Exception as e:
            raise Exception(f"Ошибка подключения: {str(e)}")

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
                         key_file: Optional[str] = None) -> Tuple[bool, Optional[str]]:
        """Проверка возможности подключения по SSH
        
        Returns:
            tuple: (успешно ли подключение, сообщение об ошибке или None)
        """
        try:
            future = asyncio.get_event_loop().run_in_executor(
                self.executor,
                self._connect_ssh_sync,
                ip,
                username,
                password,
                key_file
            )
            result = await future
            if result:
                return True, None
            else:
                return False, "Не удалось подключиться по SSH"
        except Exception as e:
            error_msg = str(e)
            if "timeout" in error_msg.lower():
                return False, "Таймаут подключения"
            elif "authentication" in error_msg.lower():
                return False, "Ошибка аутентификации"
            elif "connection refused" in error_msg.lower():
                return False, "Соединение отклонено"
            else:
                return False, f"Ошибка подключения: {error_msg}"

    def _connect_ssh_sync(self, ip: str, username: str, password: Optional[str] = None,
                          key_file: Optional[str] = None) -> bool:
        """Синхронная проверка SSH подключения"""
        ssh = paramiko.SSHClient()
        ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        
        try:
            if key_file:
                ssh.connect(ip, username=username, key_filename=key_file, timeout=10)
            elif password:
                ssh.connect(ip, username=username, password=password, timeout=10)
            else:
                raise ValueError("Не указан пароль или ключ для SSH подключения")
            
            ssh.close()
            return True
        except Exception as e:
            raise e

    def shutdown_node(self, ip: str, username: str, password: Optional[str] = None, key_file: Optional[str] = None) -> bool:
        ssh = paramiko.SSHClient()
        ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())

        try:
            if key_file:
                ssh.connect(ip, username=username, key_filename=key_file, timeout=10)
            elif password:
                ssh.connect(ip, username=username, password=password, timeout=10)
            else:
                raise False
            
            stdin, stdout, stderr = ssh.exec_command('sudo -S shutdown now', get_pty=True)

            if password:
                logger.info(f"Отправка пароля")
                stdin.write(password + '\n')
                stdin.flush()

            ssh.close()
            return True
        except Exception as e:
            raise e