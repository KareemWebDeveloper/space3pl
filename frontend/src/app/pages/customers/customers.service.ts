import { api } from '@/services/api'
import type { Page } from '@/services/business'

export interface Customer {
  id: string
  name: string
  email: string
  createdAt: string
}

export async function getCustomers(page: number, limit: number, signal?: AbortSignal): Promise<Page<Customer>> {
  const { data } = await api.get<Page<Customer>>('/api/v1/customers', { params: { page, limit }, signal })
  return data
}
