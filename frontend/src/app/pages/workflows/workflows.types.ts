export interface WorkflowAgent {
  id: string
  name: string
  role: string
  status: string
}

export interface WorkflowStep {
  id: string
  stepKey: string
  status: string
  output: unknown
  error: string | null
  startedAt: string | null
  completedAt: string | null
  agent: WorkflowAgent | null
}

export interface WorkflowEvent {
  id: string
  eventType: string
  message: string
  metadata: unknown
  createdAt: string
  agent: WorkflowAgent | null
}

export interface WorkflowSummary {
  id: string
  name: string
  type: string
  status: string
  executionMode: 'AI' | 'DETERMINISTIC'
  currentStep: string | null
  orderId: string
  startedAt: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
  order: { id: string; status: string; primaryWarehouseId: string; destinationZone: string }
}

export interface WorkflowDetail {
  id: string
  name: string
  status: string
  executionMode: 'AI' | 'DETERMINISTIC'
  currentStep: string | null
  orderId: string
  createdAt: string
  steps: WorkflowStep[]
  events: WorkflowEvent[]
  approvals?: import('@/app/pages/dashboard/dashboard.types').Approval[]
  actions?: {
    id: string
    approvalId: string | null
    actionKey: string
    type: string
    parameters: unknown
    status: string
    result: unknown
    createdAt: string
    completedAt: string | null
  }[]
}

export type ApprovalProposalPreview =
  | { status: 'PROPOSAL_PREVIEW'; proposal: import('@/app/pages/dashboard/dashboard.types').Proposal; proposalHash: string }
  | { status: 'REVIEW_REQUIRED'; reason: 'ORDER_NOT_PENDING' | 'RECOMMENDATION_NO_LONGER_VALID' | 'NO_STRATEGY' }

export interface AiConsent {
  active: boolean
  provider: string
  policyVersion: number
  dataShared: string
  exclusions: string
  retentionNotice: string
  grant: { id: string; grantedById: string; grantedAt: string } | null
}

export interface InventoryResult {
  recommendation: {
    version: 1
    explanation: string
    allocations: { productId: string; warehouseId: string; quantity: number }[]
  }
  evidence: {
    primaryWarehouseId: string
    primaryCanFulfill: boolean | null
    items: {
      productId: string
      requiredQuantity: number
      primaryAvailable: number | null
      missingQuantity: number | null
      unallocatedQuantity: number
      alternatives: { warehouseId: string; availableQuantity: number }[]
    }[]
  }
}

export interface RouteEstimate {
  id: string
  originWarehouseId: string
  destinationWarehouseId: string
  durationHours: number
  costCents: number
  currency: string
}

export interface ShippingEstimate {
  id: string
  warehouseId: string
  destinationZone: string
  serviceName: string
  durationHours: number
  costCents: number
  currency: string
}

export interface LogisticsResult {
  recommendation: {
    version: 1
    explanation: string
    strategy: { transferRouteIds: string[]; shippingOptionId: string } | null
  }
  evidence: {
    currency: string
    transferRoutes: RouteEstimate[]
    shippingOptions: ShippingEstimate[]
    selectedTransferRoutes: RouteEstimate[]
    selectedShippingOption: ShippingEstimate | null
  }
}
