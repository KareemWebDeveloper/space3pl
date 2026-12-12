import { ConflictException } from '@nestjs/common';
import { WorkflowStatus } from '../common/statuses';

export const WORKFLOW_TYPE = 'ORDER_FULFILLMENT';
export enum WorkflowExecutionMode {
  AI = 'AI',
  DETERMINISTIC = 'DETERMINISTIC',
}
export enum WorkflowStepKey {
  INVENTORY_ANALYSIS = 'INVENTORY_ANALYSIS',
  LOGISTICS_ANALYSIS = 'LOGISTICS_ANALYSIS',
  FULFILLMENT_PREPARATION = 'FULFILLMENT_PREPARATION',
}
export const STEP_ORDER: readonly WorkflowStepKey[] = [
  WorkflowStepKey.INVENTORY_ANALYSIS,
  WorkflowStepKey.LOGISTICS_ANALYSIS,
  WorkflowStepKey.FULFILLMENT_PREPARATION,
];
export const ACTIVE_STATUSES = [
  WorkflowStatus.PENDING, WorkflowStatus.RUNNING, WorkflowStatus.PAUSED,
  WorkflowStatus.WAITING_FOR_APPROVAL, WorkflowStatus.AWAITING_APPROVAL,
];

const transitions: Partial<Record<WorkflowStatus, readonly WorkflowStatus[]>> = {
  [WorkflowStatus.PENDING]: [WorkflowStatus.RUNNING],
  [WorkflowStatus.RUNNING]: [WorkflowStatus.COMPLETED, WorkflowStatus.FAILED, WorkflowStatus.PAUSED, WorkflowStatus.CANCELLED, WorkflowStatus.WAITING_FOR_APPROVAL],
  [WorkflowStatus.WAITING_FOR_APPROVAL]: [WorkflowStatus.PAUSED, WorkflowStatus.CANCELLED],
  // An in-flight step may fail after a pause has been requested.
  [WorkflowStatus.PAUSED]: [WorkflowStatus.RUNNING, WorkflowStatus.COMPLETED, WorkflowStatus.CANCELLED, WorkflowStatus.FAILED],
};

export function assertTransition(from: string, to: WorkflowStatus): void {
  if (!Object.values(WorkflowStatus).some((status) => status === from) ||
      !transitions[from as WorkflowStatus]?.includes(to)) {
    throw new ConflictException(`Cannot transition workflow from ${from} to ${to}`);
  }
}
