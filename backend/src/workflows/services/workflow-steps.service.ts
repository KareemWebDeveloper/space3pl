import { Injectable } from '@nestjs/common';
import { OrderAnalysisService } from '../../business/orders/services/order-analysis.service';
import type { Prisma } from '../../generated/prisma/client';
import { WorkflowStepKey } from '../workflow.constants';

@Injectable()
export class WorkflowStepsService {
  constructor(private readonly analysis: OrderAnalysisService) {}

  async execute(key: WorkflowStepKey, orderId: string, previousSteps: Prisma.InputJsonObject): Promise<Prisma.InputJsonObject> {
    const order = await this.analysis.order(orderId);

    switch (key) {
      case WorkflowStepKey.INVENTORY_ANALYSIS:
        return this.analysis.inventory(order);
      case WorkflowStepKey.LOGISTICS_ANALYSIS:
        return this.analysis.logistics(order);
      case WorkflowStepKey.FULFILLMENT_PREPARATION:
        return { orderId, inventoryAnalysis: previousSteps[WorkflowStepKey.INVENTORY_ANALYSIS] ?? null,
          logisticsAnalysis: previousSteps[WorkflowStepKey.LOGISTICS_ANALYSIS] ?? null };
    }
  }
}
