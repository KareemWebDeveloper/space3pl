import { AxiosError, AxiosHeaders } from 'axios'
import { createPinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { describe, expect, it } from 'vitest'
import { useAuthStore } from '@/app/pages/auth/auth.store'
import { api, configureApiAuth, errorMessage } from '../api'

describe('API errors', () => {
  function responseError(status: number) {
    return new AxiosError('Request failed', undefined, undefined, undefined, {
      status,
      statusText: '',
      data: {},
      headers: {},
      config: { headers: new AxiosHeaders() },
    })
  }

  it('distinguishes permission and login throttling errors', () => {
    expect(errorMessage(responseError(403))).toContain('permission')
    expect(errorMessage(responseError(429))).toContain('wait')
    expect(errorMessage(new AxiosError('Network error'))).toContain('reach the server')
  })

  it('clears an expired session and preserves the requested route on a protected 401', async () => {
    const pinia = createPinia()
    const auth = useAuthStore(pinia)
    auth.setToken('expired-token')
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/login', name: 'login', component: {} },
        { path: '/orders', name: 'orders', component: {} },
      ],
    })
    await router.push('/orders')
    configureApiAuth(pinia, router)
    const originalAdapter = api.defaults.adapter
    api.defaults.adapter = async (config) => {
      expect(config.headers.get('Authorization')).toBe('Bearer expired-token')
      throw new AxiosError('Unauthorized', undefined, config, undefined, {
        status: 401, statusText: '', data: {}, headers: {}, config,
      })
    }
    try {
      await expect(api.get('/api/v1/orders')).rejects.toThrow()
      await flushPromises()
      expect(auth.token).toBeNull()
      expect(useAuthStore(createPinia()).token).toBeNull()
      expect(router.currentRoute.value.name).toBe('login')
      expect(router.currentRoute.value.query).toEqual({ redirect: '/orders', expired: '1' })
    } finally {
      api.defaults.adapter = originalAdapter
    }
  })
})
