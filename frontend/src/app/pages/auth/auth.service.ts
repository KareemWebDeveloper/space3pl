import { api } from '@/services/api'

export async function login(email: string, password: string): Promise<string> {
  const { data } = await api.post<{ accessToken: string }>('/api/v1/auth/login', { email, password })
  if (typeof data.accessToken !== 'string' || !data.accessToken) {
    throw new Error('The server returned an invalid login response.')
  }
  return data.accessToken
}
