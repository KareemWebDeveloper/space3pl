import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { login } from '../../auth.service'
import { useAuthStore } from '../../auth.store'
import LoginView from '../LoginView.vue'

const replace = vi.fn()
const route = { query: { redirect: '/orders' } }
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ replace }) }))
vi.mock('../../auth.service', () => ({ login: vi.fn() }))

describe('LoginView', () => {
  beforeEach(() => {
    sessionStorage.clear()
    setActivePinia(createPinia())
    vi.resetAllMocks()
    route.query.redirect = '/orders'
  })

  it('signs in and returns to the requested internal page', async () => {
    vi.mocked(login).mockResolvedValue('test-token')
    const wrapper = mount(LoginView)
    await wrapper.get('#email').setValue('owner@example.com')
    await wrapper.get('#password').setValue('test-password')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(login).toHaveBeenCalledWith('owner@example.com', 'test-password')
    expect(useAuthStore().token).toBe('test-token')
    expect(replace).toHaveBeenCalledWith('/orders')
    expect((wrapper.get('#password').element as HTMLInputElement).value).toBe('')
  })

  it('does not redirect to an external URL or sign in on failure', async () => {
    route.query.redirect = '//example.com'
    vi.mocked(login).mockRejectedValueOnce(new Error('failed')).mockResolvedValueOnce('test-token')
    const wrapper = mount(LoginView)
    await wrapper.get('#email').setValue('owner@example.com')
    await wrapper.get('#password').setValue('test-password')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Something went wrong')
    expect(useAuthStore().token).toBeNull()
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(replace).toHaveBeenCalledWith('/')
  })
})
