import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { Node, NodeCreate, NodeUpdate, NodePosition } from '@/types';
import { api } from '@/utils/api';

interface NodesState {
  nodes: Node[];
  nodePositions: Record<string, NodePosition>;
  selectedNode: Node | null;
  loading: boolean;
  error: string | null;
}

const initialState: NodesState = {
  nodes: [],
  nodePositions: {},
  selectedNode: null,
  loading: false,
  error: null,
};

// Async thunks
export const fetchNodes = createAsyncThunk('nodes/fetchNodes', async () => {
  const response = await api.getNodes();
  return response;
});

export const shutdownNode = createAsyncThunk(
  'nodes/shutdownNode',
  async ({ ip, username, password, key_file }: { ip: string; username: string; password?: string; key_file?: string }) => {
    const response = await api.shutdownNode(ip, username, password, key_file); // Вызов из api-client
    return response; // Возвращает { message: string }
  }
);

export const createNode = createAsyncThunk('nodes/createNode', async (nodeData: NodeCreate) => {
  const response = await api.createNode(nodeData);
  return response;
});

export const updateNode = createAsyncThunk(
  'nodes/updateNode',
  async ({ ip, data }: { ip: string; data: NodeUpdate }) => {
    const response = await api.updateNode(ip, data);
    return response;
  }
);

export const deleteNode = createAsyncThunk('nodes/deleteNode', async (ip: string) => {
  await api.deleteNode(ip);
  return ip;
});

export const clearAllNodes = createAsyncThunk('nodes/clearAllNodes', async () => {
  await api.deleteAllNodes();
  return true;
});

export const scanNetwork = createAsyncThunk(
  'nodes/scanNetwork',
  async ({ network, ports }: { network: string; ports: number[] }) => {
    const response = await api.scanNetwork(network, ports);
    return response;
  }
);

export const getSSHInfo = createAsyncThunk(
  'nodes/getSSHInfo',
  async ({ ip, username, password, key_file }: { ip: string; username: string; password?: string; key_file?: string }) => {
    const response = await api.getSSHInfo(ip, username, password, key_file);
    return response;
  }
);

export const checkNodesStatus = createAsyncThunk<Node[], string[]>(
  'nodes/checkNodesStatus',
  async (ipAddresses: string[]) => {
    const response = await api.checkNodesStatus(ipAddresses);
    return response;
  }
);

const nodesSlice = createSlice({
  name: 'nodes',
  initialState,
  reducers: {
    setSelectedNode: (state, action: PayloadAction<Node | null>) => {
      state.selectedNode = action.payload;
    },
    setNodePosition: (state, action: PayloadAction<{ ip: string; position: NodePosition }>) => {
      state.nodePositions[action.payload.ip] = action.payload.position;
    },
    initializeNodePositions: (state) => {
      // Инициализируем позиции для узлов, у которых их еще нет
      state.nodes.forEach((node, index) => {
        if (!state.nodePositions[node.ip_address]) {
          const angle = (2 * Math.PI * index) / state.nodes.length;
          const radius = 200;
          state.nodePositions[node.ip_address] = {
            x: 400 + radius * Math.cos(angle),
            y: 300 + radius * Math.sin(angle),
          };
        }
      });
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(shutdownNode.fulfilled, (state, action) => {
        console.log(action.payload.message);
      })
      .addCase(shutdownNode.rejected, (state, action) => {
        console.error('Ошибка при выключении узла:', action.error);
        state.error = action.error.message || 'Failed to shutdown node';
      })

      .addCase(fetchNodes.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchNodes.fulfilled, (state, action) => {
        state.loading = false;
        state.nodes = action.payload;
        // Инициализируем позиции для новых узлов
        action.payload.forEach((node, index) => {
          if (!state.nodePositions[node.ip_address]) {
            const angle = (2 * Math.PI * index) / action.payload.length;
            const radius = 200;
            state.nodePositions[node.ip_address] = {
              x: 400 + radius * Math.cos(angle),
              y: 300 + radius * Math.sin(angle),
            };
          }
        });
      })
      .addCase(fetchNodes.rejected, (state, action) => {
        state.loading = false;
        state.error = action.error.message || 'Failed to fetch nodes';
      })
      .addCase(createNode.fulfilled, (state, action) => {
        state.nodes.push(action.payload);
        // Инициализируем позицию для нового узла
        if (!state.nodePositions[action.payload.ip_address]) {
          const index = state.nodes.length - 1;
          const angle = (2 * Math.PI * index) / state.nodes.length;
          const radius = 200;
          state.nodePositions[action.payload.ip_address] = {
            x: 400 + radius * Math.cos(angle),
            y: 300 + radius * Math.sin(angle),
          };
        }
      })
      .addCase(updateNode.fulfilled, (state, action) => {
        const index = state.nodes.findIndex((n) => n.ip_address === action.payload.ip_address);
        if (index !== -1) {
          state.nodes[index] = action.payload;
        }
      })
      .addCase(deleteNode.fulfilled, (state, action) => {
        state.nodes = state.nodes.filter((n) => n.ip_address !== action.payload);
        delete state.nodePositions[action.payload];
        if (state.selectedNode?.ip_address === action.payload) {
          state.selectedNode = null;
        }
      })
      .addCase(clearAllNodes.fulfilled, (state) => {
        state.nodes = [];
        state.nodePositions = {};
        state.selectedNode = null;
      })
      .addCase(scanNetwork.fulfilled, (state, action) => {
        // Обновляем существующие узлы и добавляем новые
        action.payload.forEach((newNode) => {
          const index = state.nodes.findIndex((n) => n.ip_address === newNode.ip_address);
          if (index !== -1) {
            state.nodes[index] = newNode;
          } else {
            state.nodes.push(newNode);
            // Инициализируем позицию для нового узла
            if (!state.nodePositions[newNode.ip_address]) {
              const nodeIndex = state.nodes.length - 1;
              const angle = (2 * Math.PI * nodeIndex) / state.nodes.length;
              const radius = 200;
              state.nodePositions[newNode.ip_address] = {
                x: 400 + radius * Math.cos(angle),
                y: 300 + radius * Math.sin(angle),
              };
            }
          }
        });
      })
      .addCase(getSSHInfo.fulfilled, (state, action) => {
        const index = state.nodes.findIndex((n) => n.ip_address === action.payload.ip_address);
        if (index !== -1) {
          state.nodes[index] = action.payload;
        } else {
          state.nodes.push(action.payload);
        }
        if (state.selectedNode?.ip_address === action.payload.ip_address) {
          state.selectedNode = action.payload;
        }
      })
      .addCase(checkNodesStatus.fulfilled, (state, action) => {
        // Обновляем статусы узлов в real-time
        action.payload.forEach((updatedNode) => {
          const index = state.nodes.findIndex((n) => n.ip_address === updatedNode.ip_address);
          if (index !== -1) {
            // Создаем новый объект узла для правильного обновления состояния
            const updatedNodeData = {
              ...state.nodes[index],
              status: updatedNode.status,
              open_ports: updatedNode.open_ports,
              last_scan: updatedNode.last_scan,
            };
            state.nodes[index] = updatedNodeData;
            // Обновляем выбранный узел, если он был изменен (создаем новый объект)
            if (state.selectedNode?.ip_address === updatedNode.ip_address) {
              state.selectedNode = { ...updatedNodeData };
            }
          }
        });
      })
      .addCase(checkNodesStatus.rejected, (state, action) => {
        // Логируем ошибку, но не прерываем работу приложения
        console.error('Ошибка при проверке статуса узлов:', action.error);
      });
  },
});

export const { setSelectedNode, setNodePosition, initializeNodePositions } = nodesSlice.actions;
export default nodesSlice.reducer;
