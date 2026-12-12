import { AgentRole } from '../tools/agent-tool.types';
import { inventoryAgent } from './inventory/inventory.agent';
import { logisticsAgent } from './logistics/logistics.agent';

export const orderAgents = {
  [AgentRole.INVENTORY]: inventoryAgent,
  [AgentRole.LOGISTICS]: logisticsAgent,
} as const;
