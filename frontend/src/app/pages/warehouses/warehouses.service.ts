import { api } from '@/services/api'
import type { Page } from '@/services/business'

export interface Warehouse {
  id: string
  name: string
  location: string
  createdAt: string
}

export async function getWarehouses(page: number, limit: number, signal?: AbortSignal): Promise<Page<Warehouse>> {
  const { data } = await api.get<Page<Warehouse>>('/api/v1/warehouses', { params: { page, limit }, signal })
  return data
}
