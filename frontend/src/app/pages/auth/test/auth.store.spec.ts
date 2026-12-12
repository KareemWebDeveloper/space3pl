import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { useAuthStore } from '../auth.store'

describe('authentication session', () => {
  beforeEach(() => sessionStorage.clear())

  it('restores a token in a new store after a page reload', () => {
    useAuthStore(createPinia()).setToken('test-token')
    expect(useAuthStore(createPinia()).token).toBe('test-token')
  })

  it('does not restore a signed-out session', () => {
    const auth = useAuthStore(createPinia())
    auth.setToken('test-token')
    auth.logout()
    expect(useAuthStore(createPinia()).token).toBeNull()
  })
})
