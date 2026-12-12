import { api } from './api'

export interface Page<T> {
  data: T[]
  page: number
  limit: number
  total: number
}

export interface NamedRecord {
  id: string
  name: string
}

export async function lookupNames(path: 'customers' | 'warehouses' | 'products', ids: string[], signal: AbortSignal) {
  const needed = new Set(ids)
  const names = new Map<string, string>()
  for (let page = 1; page <= 5 && names.size < needed.size; page++) {
    const response = await api.get<Page<NamedRecord>>(`/api/v1/${path}`, { params: { page, limit: 100 }, signal })
    for (const record of response.data.data) {
      if (needed.has(record.id)) names.set(record.id, record.name)
    }
    if (page * response.data.limit >= response.data.total || response.data.data.length === 0) break
  }
  return names
}
