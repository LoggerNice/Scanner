export enum NodeStatus {
  ONLINE = "online",
  OFFLINE = "offline"
}

export enum ServiceType {
  SSH = "ssh",
  SMB = "smb",
  XRDP = "xrdp"
}

export interface XrdpSession {
  user: string;
  ip_address: string;
  session_id?: string;
}

export interface Node {
  id?: number;
  ip_address: string;
  hostname?: string;
  status: NodeStatus;
  open_ports: ServiceType[];
  xrdp_sessions: XrdpSession[];
  os_info?: string;
  last_scan?: string;
  is_manual: boolean;
}

export interface NodeCreate {
  ip_address: string;
  hostname?: string;
}

export interface NodeUpdate {
  ip_address?: string;
  hostname?: string;
}

export interface ScanRequest {
  network: string;
  ports: number[];
}

export interface SSHConnectRequest {
  ip_address: string;
  username: string;
  password?: string;
  key_file?: string;
}

export interface NodePosition {
  x: number;
  y: number;
}

export interface NodeWithPosition extends Node {
  position: NodePosition;
}
