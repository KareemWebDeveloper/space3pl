import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { findAlternativeStock, getOrderInventory } from '../../agents/inventory/inventory.functions';
import { getShippingOptions, getTransferRoutes } from '../../agents/logistics/logistics.functions';
import { orderAgents } from '../../agents/order-agent-registry';
import { OrderAnalysisService } from '../../business/orders/services/order-analysis.service';
import { AgentRole, AgentTool } from '../agent-tool.types';

export { AgentRole, AgentTool } from '../agent-tool.types';

const MAX_FACT_ROWS = 200;
const emptyArgumentsSchema = { type: 'object', properties: {}, required: [], additionalProperties: false } as const;

@Injectable()
export class AgentToolsService {
  constructor(private readonly analysis: OrderAnalysisService) {}

  definitions(role: AgentRole) {
    if (!Object.values(AgentRole).some((value) => value === role)) throw new ForbiddenException('Unknown agent role');
    return orderAgents[role].tools.map(({ name, description }) => ({ name, description, parameters: emptyArgumentsSchema }));
  }

  async execute(role: AgentRole, tool: string, rawArguments: string, orderId: string) {
    if (!Object.values(AgentTool).some((name) => name === tool)) throw new BadRequestException('Unknown agent tool');
    if (!Object.values(AgentRole).some((value) => value === role) ||
        !orderAgents[role].tools.some((definition) => definition.name === tool)) {
      throw new ForbiddenException('Agent is not permitted to use this tool');
    }
    if (typeof rawArguments !== 'string' || Buffer.byteLength(rawArguments, 'utf8') > 256) {
      throw new BadRequestException('Invalid or oversized tool arguments');
    }

    let args: unknown;
    try {
      args = JSON.parse(rawArguments);
    } catch (error) {
      if (error instanceof SyntaxError) throw new BadRequestException('Invalid tool arguments');
      throw error;
    }
    if (typeof args !== 'object' || args === null || Array.isArray(args) || Object.keys(args).length !== 0) {
      throw new BadRequestException('This tool accepts no arguments');
    }

    const order = await this.analysis.order(orderId, MAX_FACT_ROWS);
    switch (tool) {
      case AgentTool.GET_ORDER_INVENTORY:
        return getOrderInventory(this.analysis, order, MAX_FACT_ROWS);
      case AgentTool.FIND_ALTERNATIVE_STOCK:
        return findAlternativeStock(this.analysis, order, MAX_FACT_ROWS);
      case AgentTool.GET_TRANSFER_ROUTES:
        return getTransferRoutes(this.analysis, order, MAX_FACT_ROWS);
      case AgentTool.GET_SHIPPING_OPTIONS:
        return getShippingOptions(this.analysis, order, MAX_FACT_ROWS);
      default:
        throw new BadRequestException('Unknown agent tool');
    }
  }
}
