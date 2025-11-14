from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime
from enum import Enum


class NodeStatus(str, Enum):
    ONLINE = "online"
    OFFLINE = "offline"


class ServiceType(str, Enum):
    SSH = "ssh"
    SMB = "smb"
    XRDP = "xrdp"


class XrdpSession(BaseModel):
    user: str
    ip_address: str
    session_id: Optional[str] = None


class Node(BaseModel):
    id: Optional[int] = None
    ip_address: str = Field(..., description="IP адрес узла")
    hostname: Optional[str] = None
    status: NodeStatus = NodeStatus.OFFLINE
    open_ports: List[ServiceType] = Field(default_factory=list)
    xrdp_sessions: List[XrdpSession] = Field(default_factory=list)
    os_info: Optional[str] = None
    last_scan: Optional[datetime] = None
    is_manual: bool = False  # Добавлен вручную или обнаружен сканером


class NodeCreate(BaseModel):
    ip_address: str
    hostname: Optional[str] = None


class NodeUpdate(BaseModel):
    ip_address: Optional[str] = None
    hostname: Optional[str] = None


class ScanRequest(BaseModel):
    network: str = Field(default="192.168.1.0/24", description="Сеть для сканирования (CIDR)")
    ports: List[int] = Field(default=[22, 445, 3389], description="Порты для сканирования")


class SSHConnectRequest(BaseModel):
    ip_address: str
    username: str
    password: Optional[str] = None
    key_file: Optional[str] = None


class CheckStatusRequest(BaseModel):
    ip_addresses: List[str] = Field(..., description="Список IP адресов для проверки статуса")
