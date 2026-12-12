import { api } from '@/services/api'
import type { Page } from '@/services/business'

export interface Inventory {
  id: string
  warehouseId: string
  productId: string
  quantityOnHand: number
  reservedQuantity: number
  availableQuantity: number
  updatedAt: string
}

export async function getInventory(page: number, limit: number, signal?: AbortSignal): Promise<Page<Inventory>> {
  const { data } = await api.get<Page<Inventory>>('/api/v1/inventory', { params: { page, limit }, signal })
  return data
}
