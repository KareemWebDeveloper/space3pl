export interface OrderItem {
  id: string
  orderId: string
  productId: string
  quantity: number
  unitPriceCents: number
}

export interface Order {
  id: string
  customerId: string
  primaryWarehouseId: string
  status: string
  destinationZone: string
  currency: string
  placedAt: string
  promisedDeliveryAt: string
  createdAt: string
  updatedAt: string
  items: OrderItem[]
}

export interface OrderDetail extends Omit<Order, 'items'> {
  customer: { id: string; name: string }
  primaryWarehouse: { id: string; name: string }
  items: (OrderItem & {
    product: { id: string; name: string; sku: string }
    inventory: { quantityOnHand: number; reservedQuantity: number; availableQuantity: number } | null
  })[]
  workflows: {
    id: string
    name: string
    type: string
    status: string
    currentStep: string | null
    startedAt: string | null
    completedAt: string | null
    createdAt: string
  }[]
}
