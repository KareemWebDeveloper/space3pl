import { defineComponent, nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { lookupNames, type Page } from '../business'
import { usePagedResource } from '../usePagedResource'

vi.mock('../business', () => ({ lookupNames: vi.fn() }))

interface Item { id: string; productId: string }

describe('usePagedResource', () => {
  it('keeps records visible and reports lookup failures', async () => {
    const fetchPage = vi.fn().mockResolvedValue({
      data: [{ id: 'stock-1', productId: 'product-1' }], page: 1, limit: 20, total: 1,
    } satisfies Page<Item>)
    vi.mocked(lookupNames).mockRejectedValueOnce(new Error('lookup unavailable'))
    let state: ReturnType<typeof usePagedResource<Item>>
    const component = defineComponent({
      setup() {
        state = usePagedResource(fetchPage, (items) => [{ path: 'products', ids: items.map((item) => item.productId) }])
        return () => null
      },
    })
    const wrapper = mount(component)
    await flushPromises()
    expect(state!.result.value?.data[0]?.id).toBe('stock-1')
    expect(state!.lookupWarning.value).toContain('IDs are shown instead')
    expect(state!.error.value).toBe('')
    wrapper.unmount()
  })

  it('ignores a stale page response after navigation', async () => {
    let resolveFirst: (page: Page<Item>) => void = () => {}
    const first = new Promise<Page<Item>>((resolve) => { resolveFirst = resolve })
    const fetchPage = vi.fn()
      .mockReturnValueOnce(first)
      .mockResolvedValueOnce({ data: [{ id: 'new', productId: 'p' }], page: 2, limit: 20, total: 21 })
    let state: ReturnType<typeof usePagedResource<Item>>
    const component = defineComponent({
      setup() {
        state = usePagedResource(fetchPage, () => [])
        return () => null
      },
    })
    const wrapper = mount(component)
    state!.page.value = 2
    await nextTick()
    await flushPromises()
    resolveFirst({ data: [{ id: 'old', productId: 'p' }], page: 1, limit: 20, total: 21 })
    await flushPromises()
    expect(state!.result.value?.data[0]?.id).toBe('new')
    wrapper.unmount()
  })
})
