import { AgentRole, AgentTool } from '../../tools/agent-tool.types';
import { readOnlyAgentPrompt } from '../agent-prompt';
import { explanationSchema, idSchema, MAX_ALLOCATIONS } from '../recommendation-contracts';

export const inventoryAgent = {
  id: 'agent-inventory',
  name: 'Inventory Agent',
  role: AgentRole.INVENTORY,
  systemPrompt: readOnlyAgentPrompt,
  instruction: 'Investigate the order inventory using the available tools. Recommend allocations from recorded available stock only; partial allocation is allowed when stock is insufficient. Never claim that stock was reserved or transferred.',
  tools: [
    { name: AgentTool.GET_ORDER_INVENTORY, description: 'Read order items and primary warehouse inventory.' },
    { name: AgentTool.FIND_ALTERNATIVE_STOCK, description: 'Find available stock for order items in alternative warehouses.' },
  ],
  schema: {
    type: 'object',
    properties: {
      version: { type: 'integer', enum: [1] },
      allocations: {
        type: 'array', maxItems: MAX_ALLOCATIONS,
        items: {
          type: 'object',
          properties: { productId: idSchema, warehouseId: idSchema, quantity: { type: 'integer', minimum: 1 } },
          required: ['productId', 'warehouseId', 'quantity'], additionalProperties: false,
        },
      },
      explanation: explanationSchema,
    },
    required: ['version', 'allocations', 'explanation'], additionalProperties: false,
  },
} as const;
