import { api } from '@/services/api'
import type { Page } from '@/services/business'

export interface Product {
  id: string
  name: string
  sku: string
  createdAt: string
}

export async function getProducts(page: number, limit: number, signal?: AbortSignal): Promise<Page<Product>> {
  const { data } = await api.get<Page<Product>>('/api/v1/products', { params: { page, limit }, signal })
  return data
}
