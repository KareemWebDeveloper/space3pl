import { api } from '@/services/api'
import type { Page } from '@/services/business'
import type { Order, OrderDetail } from './orders.types'

export async function getOrders(page: number, limit: number, signal?: AbortSignal): Promise<Page<Order>> {
  const { data } = await api.get<Page<Order>>('/api/v1/orders', { params: { page, limit }, signal })
  return data
}

export async function getOrder(id: string, signal?: AbortSignal): Promise<OrderDetail> {
  const { data } = await api.get<OrderDetail>(`/api/v1/orders/${encodeURIComponent(id)}`, { signal })
  return data
}
