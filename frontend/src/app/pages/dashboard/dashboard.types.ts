export interface DashboardOrder {
  id: string
  status: string
  placedAt: string
  promisedDeliveryAt: string
  createdAt: string
  customer: { id: string; name: string }
  primaryWarehouse: { id: string; name: string }
  itemCount: number
}

export interface DashboardRisk {
  type: 'STOCK_SHORTAGE' | 'INVENTORY_UNVERIFIED' | 'OVERDUE_DELIVERY'
  description: string
  productId: string | null
  productName: string | null
  requestedQuantity: number | null
  availableQuantity: number | null
}

export interface AtRiskOrder extends DashboardOrder {
  risks: DashboardRisk[]
}

export interface DashboardApproval {
  id: string
  workflowId: string
  orderId: string
  status: string
  title: string
  description: string
  createdAt: string
}

export interface DashboardWorkflow {
  id: string
  name: string
  type: string
  status: string
  executionMode: string
  currentStep: string | null
  orderId: string
  orderStatus: string
  customerName: string
  createdAt: string
  updatedAt: string
}

export interface DashboardData {
  pendingApprovals: DashboardApproval[]
  activeWorkflows: DashboardWorkflow[]
  recentOrders: DashboardOrder[]
  atRiskOrders: AtRiskOrder[]
}

export interface Proposal {
  version: 1
  workflowId: string
  orderId: string
  order: {
    primaryWarehouseId: string
    destinationZone: string
    currency: string
    promisedDeliveryAt: string
  }
  actions: (
    | { type: 'TRANSFER_STOCK'; productId: string; quantity: number; originWarehouseId: string; destinationWarehouseId: string; routeId: string }
    | { type: 'RESERVE_STOCK'; productId: string; quantity: number; warehouseId: string }
  )[]
  transferRoutes: {
    id: string
    originWarehouseId: string
    destinationWarehouseId: string
    durationHours: number
    costCents: number
    currency: string
  }[]
  shippingSelection: {
    id: string
    warehouseId: string
    destinationZone: string
    serviceName: string
    durationHours: number
    costCents: number
    currency: string
  }
}

export interface Approval {
  id: string
  workflowId: string
  status: string
  title: string
  description: string
  proposedActions: Proposal
  proposalHash: string
  decisionNote: string | null
  decidedBy: string | null
  decidedAt: string | null
  createdAt: string
}

export interface ApprovedExecution {
  status: 'COMPLETED'
  approvalId: string
  workflowId: string
}

export type ApprovalDecision = 'APPROVED' | 'REJECTED'
