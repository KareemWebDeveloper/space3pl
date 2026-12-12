import { flushPromises, mount } from '@vue/test-utils'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getOrder } from '../../orders.service'
import { createWorkflow, getConsent, grantConsent } from '@/app/pages/workflows/workflows.service'
import OrderView from '../OrderView.vue'

const push = vi.fn()
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: 'order-1' } }), useRouter: () => ({ push }) }))
vi.mock('../../orders.service', () => ({ getOrder: vi.fn() }))
vi.mock('@/app/pages/workflows/workflows.service', () => ({
  getConsent: vi.fn(), grantConsent: vi.fn(), revokeConsent: vi.fn(), createWorkflow: vi.fn(),
  workflowError: () => 'Request failed',
}))

describe('OrderView', () => {
  beforeEach(() => vi.resetAllMocks())
  beforeAll(() => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', '') },
    })
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true, value(this: HTMLDialogElement) {
        this.removeAttribute('open')
        this.dispatchEvent(new Event('close'))
      },
    })
  })

  it('starts directly when consent is active and the order has no workflow history', async () => {
    vi.mocked(getOrder).mockResolvedValue({
      id: 'order-1', customerId: 'customer-1', primaryWarehouseId: 'warehouse-1',
      status: 'PENDING', destinationZone: 'ZONE-A', currency: 'USD',
      placedAt: '2026-01-01T00:00:00Z', promisedDeliveryAt: '2026-01-02T00:00:00Z',
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
      customer: { id: 'customer-1', name: 'Customer' },
      primaryWarehouse: { id: 'warehouse-1', name: 'Warehouse' },
      items: [{
        id: 'item-1', orderId: 'order-1', productId: 'product-1', quantity: 2, unitPriceCents: 500,
        product: { id: 'product-1', name: 'Headphones', sku: 'HEADPHONES' }, inventory: null,
      }],
      workflows: [],
    })
    const wrapper = mount(OrderView, { global: { stubs: ['RouterLink'] } })
    await flushPromises()
    expect(wrapper.text()).toContain('Unknown')
    expect(wrapper.text()).toContain('No workflows for this order yet.')
    vi.mocked(getConsent).mockResolvedValue({
      active: true, provider: 'openai', policyVersion: 1, dataShared: 'stock', exclusions: 'names',
      retentionNotice: 'Review terms', grant: { id: 'grant-1', grantedById: 'owner', grantedAt: '2026-01-01T00:00:00Z' },
    })
    vi.mocked(createWorkflow).mockResolvedValue({
      id: 'workflow-1', name: 'Order fulfillment', status: 'RUNNING', executionMode: 'AI',
      currentStep: null, orderId: 'order-1', createdAt: '2026-01-01T00:00:00Z', steps: [], events: [],
    })
    await wrapper.get('button[aria-expanded]').trigger('click')
    await flushPromises()
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(createWorkflow).toHaveBeenCalledWith('order-1')
    expect(push).toHaveBeenCalledWith({ name: 'workflow-detail', params: { id: 'workflow-1' } })
    wrapper.unmount()
  })

  it('requires an order refresh after a creation failure before retrying', async () => {
    vi.mocked(getOrder).mockResolvedValue({
      id: 'order-1', customerId: 'c1', primaryWarehouseId: 'w1', status: 'PENDING', destinationZone: 'A',
      currency: 'USD', placedAt: '2026-01-01', promisedDeliveryAt: '2026-01-02', createdAt: '2026-01-01', updatedAt: '2026-01-01',
      customer: { id: 'c1', name: 'Customer' }, primaryWarehouse: { id: 'w1', name: 'Primary' }, items: [], workflows: [],
    })
    vi.mocked(getConsent).mockResolvedValue({
      active: true, provider: 'openai', policyVersion: 1, dataShared: 'stock', exclusions: 'names',
      retentionNotice: 'Review terms', grant: { id: 'g1', grantedById: 'owner', grantedAt: '2026-01-01' },
    })
    vi.mocked(createWorkflow).mockReset().mockRejectedValue(new Error('timeout'))
    const wrapper = mount(OrderView, { global: { stubs: ['RouterLink'] } })
    await flushPromises()
    await wrapper.get('button[aria-expanded]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Check workflow history')
    const start = wrapper.get('button[aria-expanded]')
    expect(start.attributes('disabled')).toBeDefined()
    await start.trigger('click')
    expect(createWorkflow).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('keeps the dialog open while a consent change is being saved', async () => {
    vi.mocked(getOrder).mockResolvedValue({
      id: 'order-1', customerId: 'c1', primaryWarehouseId: 'w1', status: 'PENDING', destinationZone: 'A',
      currency: 'USD', placedAt: '2026-01-01', promisedDeliveryAt: '2026-01-02', createdAt: '2026-01-01', updatedAt: '2026-01-01',
      customer: { id: 'c1', name: 'Customer' }, primaryWarehouse: { id: 'w1', name: 'Primary' }, items: [], workflows: [],
    })
    vi.mocked(getConsent).mockResolvedValue({
      active: false, provider: 'openai', policyVersion: 1, dataShared: 'stock', exclusions: 'names',
      retentionNotice: 'Review terms', grant: null,
    })
    let finishGrant!: () => void
    vi.mocked(grantConsent).mockReturnValue(new Promise<void>((resolve) => { finishGrant = resolve }))
    const wrapper = mount(OrderView, { global: { stubs: ['RouterLink'] } })
    await flushPromises()
    await wrapper.get('button[aria-expanded]').trigger('click')
    await flushPromises()
    await wrapper.get('input[type="checkbox"]').setValue(true)
    await wrapper.findAll('button').find((button) => button.text() === 'Grant consent')!.trigger('click')
    await wrapper.get('dialog').trigger('cancel')
    expect(wrapper.get('dialog').attributes('open')).toBeDefined()
    expect(wrapper.get('button[aria-label="Close AI workflow configuration"]').attributes('disabled')).toBeDefined()
    finishGrant()
    await flushPromises()
    wrapper.unmount()
  })

  it.each(['COMPLETED', 'RUNNING'])('asks for confirmation before starting with a prior %s workflow', async (status) => {
    vi.mocked(getOrder).mockResolvedValue({
      id: 'order-1', customerId: 'c1', primaryWarehouseId: 'w1', status: 'PENDING', destinationZone: 'A',
      currency: 'USD', placedAt: '2026-01-01', promisedDeliveryAt: '2026-01-02', createdAt: '2026-01-01', updatedAt: '2026-01-01',
      customer: { id: 'c1', name: 'Customer' }, primaryWarehouse: { id: 'w1', name: 'Primary' }, items: [],
      workflows: [{ id: 'old', name: 'Previous workflow', type: 'ORDER_FULFILLMENT', status, currentStep: null,
        startedAt: null, completedAt: null, createdAt: '2026-01-01' }],
    })
    vi.mocked(getConsent).mockResolvedValue({
      active: true, provider: 'openai', policyVersion: 1, dataShared: 'stock', exclusions: 'names',
      retentionNotice: 'Review terms', grant: { id: 'g1', grantedById: 'owner', grantedAt: '2026-01-01' },
    })
    vi.mocked(createWorkflow).mockResolvedValue({
      id: 'new', name: 'Order fulfillment', status: 'RUNNING', executionMode: 'AI',
      currentStep: null, orderId: 'order-1', createdAt: '2026-01-01', steps: [], events: [],
    })
    const wrapper = mount(OrderView, { global: { stubs: ['RouterLink'] } })
    await flushPromises()
    await wrapper.get('button[aria-expanded]').trigger('click')
    await flushPromises()
    expect(wrapper.get('dialog').text()).toContain('This order already has 1 workflow')
    if (status === 'RUNNING') expect(wrapper.get('dialog').text()).toContain('still active')
    expect(createWorkflow).not.toHaveBeenCalled()
    expect(getConsent).not.toHaveBeenCalled()
    await wrapper.get('dialog').trigger('cancel')
    expect(createWorkflow).not.toHaveBeenCalled()
    await wrapper.get('button[aria-expanded]').trigger('click')
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === 'Run new workflow')!.trigger('click')
    await flushPromises()
    expect(createWorkflow).toHaveBeenCalledOnce()
    expect(wrapper.find('dialog').exists()).toBe(false)
    wrapper.unmount()
  })

  it('checks fresh history and requests consent after confirming a repeat run', async () => {
    const initial = {
      id: 'order-1', customerId: 'c1', primaryWarehouseId: 'w1', status: 'PENDING', destinationZone: 'A',
      currency: 'USD', placedAt: '2026-01-01', promisedDeliveryAt: '2026-01-02', createdAt: '2026-01-01', updatedAt: '2026-01-01',
      customer: { id: 'c1', name: 'Customer' }, primaryWarehouse: { id: 'w1', name: 'Primary' }, items: [], workflows: [],
    }
    vi.mocked(getOrder).mockResolvedValueOnce(initial).mockResolvedValue({
      ...initial, workflows: [{ id: 'old', name: 'Previous workflow', type: 'ORDER_FULFILLMENT', status: 'COMPLETED',
        currentStep: null, startedAt: null, completedAt: null, createdAt: '2026-01-01' }],
    })
    vi.mocked(getConsent).mockResolvedValue({
      active: false, provider: 'openai', policyVersion: 1, dataShared: 'stock', exclusions: 'names',
      retentionNotice: 'Review terms', grant: null,
    })
    const wrapper = mount(OrderView, { global: { stubs: ['RouterLink'] } })
    await flushPromises()
    await wrapper.get('button[aria-expanded]').trigger('click')
    await flushPromises()
    expect(wrapper.get('dialog').text()).toContain('Run a new workflow?')
    await wrapper.findAll('button').find((button) => button.text() === 'Run new workflow')!.trigger('click')
    await flushPromises()
    expect(wrapper.get('dialog').text()).toContain('AI workflow configuration')
    expect(createWorkflow).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('stops and shows an error when the consent status cannot be checked', async () => {
    vi.mocked(getOrder).mockResolvedValue({
      id: 'order-1', customerId: 'c1', primaryWarehouseId: 'w1', status: 'PENDING', destinationZone: 'A',
      currency: 'USD', placedAt: '2026-01-01', promisedDeliveryAt: '2026-01-02', createdAt: '2026-01-01', updatedAt: '2026-01-01',
      customer: { id: 'c1', name: 'Customer' }, primaryWarehouse: { id: 'w1', name: 'Primary' }, items: [], workflows: [],
    })
    vi.mocked(getConsent).mockRejectedValue(new Error('forbidden'))
    const wrapper = mount(OrderView, { global: { stubs: ['RouterLink'] } })
    await flushPromises()
    await wrapper.get('button[aria-expanded]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Request failed')
    expect(createWorkflow).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
