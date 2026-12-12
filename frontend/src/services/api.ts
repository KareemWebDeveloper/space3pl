import axios from 'axios'
import type { Router } from 'vue-router'
import type { Pinia } from 'pinia'
import { useAuthStore } from '@/app/pages/auth/auth.store'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || undefined,
  headers: {
    Accept: 'application/json',
  },
  timeout: 15_000,
})

export function configureApiAuth(pinia: Pinia, router: Router) {
  api.interceptors.request.use((config) => {
    const token = useAuthStore(pinia).token
    if (token && config.url !== '/api/v1/auth/login') {
      config.headers.set('Authorization', `Bearer ${token}`)
    }
    return config
  })

  api.interceptors.response.use(undefined, (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const auth = useAuthStore(pinia)
      const header = error.config?.headers?.get('Authorization')
      if (auth.token && header === `Bearer ${auth.token}`) {
        auth.logout()
        const redirect = router.currentRoute.value.fullPath
        void router.replace({ name: 'login', query: { redirect, expired: '1' } })
      }
    }
    return Promise.reject(error)
  })
}

export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 401) return 'Your email or password is incorrect, or your session has expired.'
    if (error.response?.status === 403) return 'You do not have permission to access this data.'
    if (error.response?.status === 404) return 'This record could not be found.'
    if (error.response?.status === 429) return 'Too many attempts. Please wait a minute and try again.'
    if (!error.response) return 'Unable to reach the server. Check your connection and try again.'
  }
  return 'Something went wrong. Please try again.'
}
