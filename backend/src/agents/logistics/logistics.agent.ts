import { AgentRole, AgentTool } from '../../tools/agent-tool.types';
import { readOnlyAgentPrompt } from '../agent-prompt';
import { explanationSchema, idSchema, MAX_ROUTES } from '../recommendation-contracts';

export const logisticsAgent = {
  id: 'agent-logistics',
  name: 'Logistics Agent',
  role: AgentRole.LOGISTICS,
  systemPrompt: readOnlyAgentPrompt,
  instruction: 'Evaluate routes and shipping using the available tools and the inventory allocations supplied as data. For a fully allocated order, consolidate each selected alternative warehouse into the primary warehouse using its matching route, then ship from the primary warehouse using a matching shipping option in the order currency. Stock already allocated at the primary warehouse needs no transfer. When all required routes and a matching shipping option are available, recommend a strategy; otherwise use null and explain the missing requirements without contradicting the tool results. Compare recorded cost and duration without inventing constraints, deadline guarantees, or currency conversions. Never claim an action was executed.',
  tools: [
    { name: AgentTool.GET_TRANSFER_ROUTES, description: 'Read relevant routes to the primary warehouse.' },
    { name: AgentTool.GET_SHIPPING_OPTIONS, description: 'Read primary warehouse shipping options for the order destination.' },
  ],
  schema: {
    type: 'object',
    properties: {
      version: { type: 'integer', enum: [1] },
      strategy: {
        anyOf: [
          {
            type: 'object',
            properties: {
              transferRouteIds: { type: 'array', maxItems: MAX_ROUTES, uniqueItems: true, items: idSchema },
              shippingOptionId: idSchema,
            },
            required: ['transferRouteIds', 'shippingOptionId'], additionalProperties: false,
          },
          { type: 'null' },
        ],
      },
      explanation: explanationSchema,
    },
    required: ['version', 'strategy', 'explanation'], additionalProperties: false,
  },
} as const;
