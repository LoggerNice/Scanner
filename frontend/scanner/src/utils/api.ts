import { Node, NodeCreate, NodeUpdate, ScanRequest, SSHConnectRequest } from '@/types';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private async request<T>(endpoint: string, options?: RequestInit): Promise<T> {
    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'Unknown error' }));
      throw new Error(error.detail || `HTTP error! status: ${response.status}`);
    }

    return response.json();
  }

  async shutdownNode(ip: string, username: string, password?: string, key_file?: string): Promise<{ message: string }> {
    return this.request<{ message: string }>(`/api/shutdown/${ip}`, {
      method: 'POST',
      body: JSON.stringify({ ip_address: ip, username, password, key_file }),
    });
  }

  async getNodes(): Promise<Node[]> {
    return this.request<Node[]>('/api/nodes');
  }

  async getNode(ip: string): Promise<Node> {
    return this.request<Node>(`/api/nodes/${ip}`);
  }

  async createNode(nodeData: NodeCreate): Promise<Node> {
    return this.request<Node>('/api/nodes', {
      method: 'POST',
      body: JSON.stringify(nodeData),
    });
  }

  async updateNode(ip: string, nodeData: NodeUpdate): Promise<Node> {
    return this.request<Node>(`/api/nodes/${ip}`, {
      method: 'PUT',
      body: JSON.stringify(nodeData),
    });
  }

  async deleteNode(ip: string): Promise<void> {
    return this.request<void>(`/api/nodes/${ip}`, {
      method: 'DELETE',
    });
  }

  async deleteAllNodes(): Promise<{ message: string; count: number }> {
    return this.request<{ message: string; count: number }>('/api/nodes', {
      method: 'DELETE',
    });
  }

  async scanNetwork(network: string, ports: number[]): Promise<Node[]> {
    return this.request<Node[]>('/api/scan', {
      method: 'POST',
      body: JSON.stringify({ network, ports }),
    });
  }

  async getSSHInfo(ip: string, username: string, password?: string, key_file?: string): Promise<Node> {
    return this.request<Node>(`/api/nodes/${ip}/ssh-info`, {
      method: 'POST',
      body: JSON.stringify({ ip_address: ip, username, password, key_file }),
    });
  }

  async testSSHConnection(ip: string, username: string, password?: string, key_file?: string): Promise<void> {
    return this.request<void>(`/api/nodes/${ip}/ssh-connect`, {
      method: 'POST',
      body: JSON.stringify({ ip_address: ip, username, password, key_file }),
    });
  }

  async checkNodesStatus(ipAddresses: string[]): Promise<Node[]> {
    return this.request<Node[]>('/api/nodes/check-status', {
      method: 'POST',
      body: JSON.stringify({ ip_addresses: ipAddresses }),
    });
  }
}

export const api = new ApiClient(API_BASE_URL);
