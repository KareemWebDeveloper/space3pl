import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getOrder } from '@/app/pages/orders/orders.service'
import { createWorkflow, getConsent } from '@/app/pages/workflows/workflows.service'
import { decideApproval, executeApproval, getApproval, getApprovals, getDashboard } from '@/app/pages/dashboard/dashboard.service'
import DashboardView from '../DashboardView.vue'

const push = vi.fn()

vi.mock('vue-router', () => ({ useRouter: () => ({ push: (...args: unknown[]) => push(...args) }) }))
vi.mock('@/app/pages/auth/auth.store', () => ({ useAuthStore: () => ({ token: 'test-token' }) }))
vi.mock('@/app/pages/orders/orders.service', () => ({ getOrder: vi.fn() }))
vi.mock('@/app/pages/workflows/workflows.service', () => ({
  createWorkflow: vi.fn(), getConsent: vi.fn(), workflowError: () => 'Request failed',
}))
vi.mock('@/app/pages/dashboard/dashboard.service', () => ({
  decideApproval: vi.fn(), executeApproval: vi.fn(), getApproval: vi.fn(), getApprovals: vi.fn(), getDashboard: vi.fn(),
}))

const proposal = {
  version: 1 as const,
  workflowId: 'wf-1',
  orderId: 'order-1',
  order: { primaryWarehouseId: 'central', destinationZone: 'A', currency: 'USD', promisedDeliveryAt: '2026-01-02T00:00:00Z' },
  actions: [{ type: 'RESERVE_STOCK' as const, productId: 'p-1', quantity: 2, warehouseId: 'central' }],
  transferRoutes: [],
  shippingSelection: { id: 'ship-1', warehouseId: 'central', destinationZone: 'A', serviceName: 'Express', durationHours: 8, costCents: 500, currency: 'USD' },
}
const dashboard = {
  pendingApprovals: [{ id: 'approval-1', workflowId: 'wf-1', orderId: 'order-1', status: 'PENDING', title: 'Review fulfillment proposal', description: 'Review proposed stock actions.', createdAt: '2026-01-01T00:00:00Z' }],
  activeWorkflows: [{ id: 'wf-1', name: 'Order fulfillment', type: 'ORDER_FULFILLMENT', status: 'WAITING_FOR_APPROVAL', executionMode: 'AI', currentStep: null, orderId: 'order-1', orderStatus: 'PENDING', customerName: 'Ada', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }],
  recentOrders: [{ id: 'order-1', status: 'PENDING', placedAt: '2026-01-01T00:00:00Z', promisedDeliveryAt: '2026-01-02T00:00:00Z', createdAt: '2026-01-01T00:00:00Z', customer: { id: 'c-1', name: 'Ada' }, primaryWarehouse: { id: 'central', name: 'Central' }, itemCount: 1 }],
  atRiskOrders: [{ id: 'order-1', status: 'PENDING', placedAt: '2026-01-01T00:00:00Z', promisedDeliveryAt: '2026-01-02T00:00:00Z', createdAt: '2026-01-01T00:00:00Z', customer: { id: 'c-1', name: 'Ada' }, primaryWarehouse: { id: 'central', name: 'Central' }, itemCount: 1, risks: [{ type: 'STOCK_SHORTAGE' as const, description: 'Insufficient stock.', productId: 'p-1', productName: 'Headphones', requestedQuantity: 2, availableQuantity: 1 }] }],
}

function mountDashboard() {
  return mount(DashboardView, { global: { stubs: ['RouterLink'] } })
}

describe('DashboardView', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', '') },
    })
    vi.mocked(getDashboard).mockResolvedValue(dashboard)
    vi.mocked(getApprovals).mockResolvedValue({ page: 1, limit: 100, total: 0, data: [] })
    push.mockReset()
  })

  it('loads the dashboard collections and supports owner proposal decisions', async () => {
    vi.mocked(getApproval).mockResolvedValue({
      id: 'approval-1', workflowId: 'wf-1', status: 'PENDING', title: 'Review fulfillment proposal',
      description: 'Review proposed stock actions.', proposedActions: proposal, proposalHash: 'a'.repeat(64),
      decisionNote: null, decidedBy: null, decidedAt: null, createdAt: '2026-01-01T00:00:00Z',
    })
    const wrapper = mountDashboard()
    await flushPromises()

    expect(getDashboard).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('Orders at risk')
    expect(wrapper.text()).toContain('Insufficient stock.')
    await wrapper.get('button[aria-expanded="false"]').trigger('click')
    await flushPromises()
    expect(getApproval).toHaveBeenCalledWith('approval-1', expect.any(AbortSignal))
    expect(wrapper.text()).toContain('Reserve 2 × p-1 at central')

    await wrapper.findAll('button').find((button) => button.text() === 'Approve proposal')!.trigger('click')
    await flushPromises()
    expect(decideApproval).toHaveBeenCalledWith('approval-1', 'APPROVED', 'a'.repeat(64), undefined, false)
    expect(getDashboard).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('approves and executes from the dashboard', async () => {
    vi.mocked(getApproval).mockResolvedValue({
      id: 'approval-1', workflowId: 'wf-1', status: 'PENDING', title: 'Review fulfillment proposal',
      description: 'Review proposed stock actions.', proposedActions: proposal, proposalHash: 'a'.repeat(64),
      decisionNote: null, decidedBy: null, decidedAt: null, createdAt: '2026-01-01T00:00:00Z',
    })
    const wrapper = mountDashboard()
    await flushPromises()
    await wrapper.get('button[aria-expanded="false"]').trigger('click')
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === 'Approve and execute simulated actions')!.trigger('click')
    await flushPromises()
    expect(decideApproval).toHaveBeenCalledWith('approval-1', 'APPROVED', 'a'.repeat(64), undefined, true)
    expect(executeApproval).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Approval recorded and simulated actions completed.')
    wrapper.unmount()
  })

  it('requires refreshing an uncertain approval before another decision', async () => {
    const pending = {
      id: 'approval-1', workflowId: 'wf-1', status: 'PENDING', title: 'Review fulfillment proposal',
      description: 'Review proposed stock actions.', proposedActions: proposal, proposalHash: 'a'.repeat(64),
      decisionNote: null, decidedBy: null, decidedAt: null, createdAt: '2026-01-01T00:00:00Z',
    }
    vi.mocked(getApproval).mockResolvedValueOnce(pending).mockResolvedValue({ ...pending, status: 'APPROVED' })
    vi.mocked(decideApproval).mockRejectedValue(new Error('execution failed'))
    const wrapper = mountDashboard()
    await flushPromises()
    await wrapper.get('button[aria-expanded="false"]').trigger('click')
    await flushPromises()
    const button = wrapper.findAll('button').find((item) => item.text() === 'Approve and execute simulated actions')!
    await button.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('decision or execution may have been recorded')
    expect(button.attributes('disabled')).toBeDefined()
    await wrapper.findAll('button').find((item) => item.text() === 'Refresh approval status')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('This approval is now approved.')
    expect(wrapper.findAll('button').some((item) => item.text() === 'Approve proposal')).toBe(false)
    wrapper.unmount()
  })

  it('confirms prior history and launches selected orders in the background with per-order outcomes', async () => {
    const second = { ...dashboard.atRiskOrders[0]!, id: 'order-2' }
    vi.mocked(getDashboard).mockResolvedValue({ ...dashboard, activeWorkflows: [], atRiskOrders: [dashboard.atRiskOrders[0]!, second] })
    vi.mocked(getOrder).mockImplementation(async (id) => ({
      id, workflows: id === 'order-1' ? [{ id: 'old', status: 'COMPLETED' }] : [],
    }) as never)
    vi.mocked(getConsent).mockResolvedValue({
      active: true, provider: 'openai', policyVersion: 1, dataShared: 'stock', exclusions: 'names',
      retentionNotice: 'Review terms', grant: { id: 'g-1', grantedById: 'owner', grantedAt: '2026-01-01T00:00:00Z' },
    })
    vi.mocked(createWorkflow).mockResolvedValueOnce({ id: 'wf-new' } as never).mockRejectedValueOnce(new Error('network'))
    const wrapper = mountDashboard()
    await flushPromises()
    await wrapper.get('input[value="order-1"]').setValue(true)
    await wrapper.get('input[value="order-2"]').setValue(true)
    await wrapper.findAll('button').find((button) => button.text().includes('Run 2 selected'))!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('1 selected order has previous workflow history.')
    expect(createWorkflow).not.toHaveBeenCalled()
    await wrapper.findAll('button').find((button) => button.text() === 'Run new workflow')!.trigger('click')
    await flushPromises()
    expect(vi.mocked(createWorkflow).mock.calls).toEqual([['order-1', true], ['order-2', true]])
    expect(push).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('order-1 · Started in the background.')
    expect(wrapper.text()).toContain('order-2 · Request failed Check workflow history before retrying')
    wrapper.unmount()
  })

  it('reflects partial selection and selects or clears all eligible orders', async () => {
    const second = { ...dashboard.atRiskOrders[0]!, id: 'order-2' }
    const active = { ...dashboard.atRiskOrders[0]!, id: 'order-3' }
    vi.mocked(getDashboard).mockResolvedValue({
      ...dashboard, atRiskOrders: [dashboard.atRiskOrders[0]!, second, active],
      activeWorkflows: [{ ...dashboard.activeWorkflows[0]!, orderId: 'order-3' }],
    })
    const wrapper = mountDashboard()
    await flushPromises()
    const selectAll = wrapper.get('.batch-select-all input')
    await wrapper.get('input[value="order-1"]').setValue(true)
    expect((selectAll.element as HTMLInputElement).indeterminate).toBe(true)
    expect(wrapper.text()).toContain('1 of 2 selected')
    expect(wrapper.find('input[value="order-3"]').exists()).toBe(false)
    await selectAll.setValue(true)
    expect(wrapper.text()).toContain('2 of 2 selected')
    expect(wrapper.findAll('.risk-order-selected')).toHaveLength(2)
    await selectAll.setValue(false)
    expect(wrapper.text()).toContain('0 of 2 selected')
    wrapper.unmount()
  })

  it('never displays a late approval response under a different proposal', async () => {
    vi.mocked(getDashboard).mockResolvedValue({
      ...dashboard,
      pendingApprovals: [dashboard.pendingApprovals[0]!, { ...dashboard.pendingApprovals[0]!, id: 'approval-2', orderId: 'order-2' }],
    })
    let finishFirst!: (value: never) => void
    vi.mocked(getApproval).mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve }))
      .mockResolvedValueOnce({
        id: 'approval-2', workflowId: 'wf-2', status: 'PENDING', title: 'Second', description: 'Second proposal',
        proposedActions: { ...proposal, orderId: 'order-2' }, proposalHash: 'b'.repeat(64),
        decisionNote: null, decidedBy: null, decidedAt: null, createdAt: '2026-01-01T00:00:00Z',
      })
    const wrapper = mountDashboard()
    await flushPromises()
    const buttons = wrapper.findAll('.approval-toggle')
    await buttons[0]!.trigger('click')
    await buttons[1]!.trigger('click')
    await flushPromises()
    finishFirst({
      id: 'approval-1', workflowId: 'wf-1', proposedActions: proposal, proposalHash: 'a'.repeat(64),
    } as never)
    await flushPromises()
    expect(buttons[0]!.attributes('aria-expanded')).toBe('false')
    expect(buttons[1]!.attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('#approval-review-approval-2').text()).toContain('Order order-2')
    await wrapper.findAll('button').find((button) => button.text() === 'Approve proposal')!.trigger('click')
    await flushPromises()
    expect(decideApproval).toHaveBeenCalledWith('approval-2', 'APPROVED', 'b'.repeat(64), undefined, false)
    wrapper.unmount()
  })

  it('does not launch orders that became active or whose history cannot be checked', async () => {
    const second = { ...dashboard.atRiskOrders[0]!, id: 'order-2' }
    vi.mocked(getDashboard).mockResolvedValue({ ...dashboard, activeWorkflows: [], atRiskOrders: [dashboard.atRiskOrders[0]!, second] })
    vi.mocked(getOrder).mockImplementation(async (id) => {
      if (id === 'order-2') throw new Error('network')
      return { id, workflows: [{ id: 'active', status: 'RUNNING' }] } as never
    })
    const wrapper = mountDashboard()
    await flushPromises()
    await wrapper.get('input[value="order-1"]').setValue(true)
    await wrapper.get('input[value="order-2"]').setValue(true)
    await wrapper.findAll('button').find((button) => button.text().includes('Run 2 selected'))!.trigger('click')
    await flushPromises()
    expect(createWorkflow).not.toHaveBeenCalled()
    expect(getConsent).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Skipped: an active workflow already exists.')
    expect(wrapper.text()).toContain('Could not check workflow history')
    wrapper.unmount()
  })

  it('requires provider consent before launching a selected batch', async () => {
    vi.mocked(getDashboard).mockResolvedValue({ ...dashboard, activeWorkflows: [] })
    vi.mocked(getOrder).mockResolvedValue({ id: 'order-1', workflows: [] } as never)
    vi.mocked(getConsent).mockResolvedValue({
      active: false, provider: 'openai', policyVersion: 1, dataShared: 'stock', exclusions: 'names',
      retentionNotice: 'Review terms', grant: null,
    })
    const wrapper = mount(DashboardView, { global: { stubs: ['RouterLink', 'ConsentPanel'] } })
    await flushPromises()
    await wrapper.get('input[value="order-1"]').setValue(true)
    await wrapper.findAll('button').find((button) => button.text().includes('Run 1 selected'))!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Provider consent is required')
    expect(createWorkflow).not.toHaveBeenCalled()
    expect(wrapper.findAll('button').find((button) => button.text() === 'Start AI analysis')!.attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('continues submitting the selected batch after navigating away', async () => {
    const second = { ...dashboard.atRiskOrders[0]!, id: 'order-2' }
    vi.mocked(getDashboard).mockResolvedValue({ ...dashboard, activeWorkflows: [], atRiskOrders: [dashboard.atRiskOrders[0]!, second] })
    vi.mocked(getOrder).mockImplementation(async (id) => ({ id, workflows: [] }) as never)
    vi.mocked(getConsent).mockResolvedValue({
      active: true, provider: 'openai', policyVersion: 1, dataShared: 'stock', exclusions: 'names',
      retentionNotice: 'Review terms', grant: { id: 'g-1', grantedById: 'owner', grantedAt: '2026-01-01T00:00:00Z' },
    })
    let finishFirst!: (value: never) => void
    vi.mocked(createWorkflow).mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve }))
      .mockResolvedValueOnce({ id: 'wf-2' } as never)
    const wrapper = mountDashboard()
    await flushPromises()
    await wrapper.get('input[value="order-1"]').setValue(true)
    await wrapper.get('input[value="order-2"]').setValue(true)
    await wrapper.findAll('button').find((button) => button.text().includes('Run 2 selected'))!.trigger('click')
    await flushPromises()
    expect(createWorkflow).toHaveBeenCalledTimes(1)
    wrapper.unmount()
    const returned = mountDashboard()
    await flushPromises()
    expect(returned.text()).toContain('Starting selected orders')
    finishFirst({ id: 'wf-1' } as never)
    await flushPromises()
    expect(createWorkflow).toHaveBeenCalledWith('order-2', true)
    expect(returned.text()).toContain('order-1 · Started in the background.')
    expect(returned.text()).toContain('order-2 · Started in the background.')
    returned.unmount()
  })

  it('starts an approval-enabled AI workflow from an at-risk order after confirming consent', async () => {
    vi.mocked(getDashboard).mockResolvedValue({ ...dashboard, activeWorkflows: [] })
    vi.mocked(getOrder).mockResolvedValue({ id: 'order-1', workflows: [] } as never)
    vi.mocked(getConsent).mockResolvedValue({
      active: true, provider: 'openai', policyVersion: 1, dataShared: 'stock',
      exclusions: 'names', retentionNotice: 'Review terms',
      grant: { id: 'g-1', grantedById: 'owner', grantedAt: '2026-01-01T00:00:00Z' },
    })
    vi.mocked(createWorkflow).mockResolvedValue({ id: 'wf-new' } as never)
    const wrapper = mountDashboard()
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text().includes('Run AI analysis'))!.trigger('click')
    await flushPromises()

    expect(getOrder).toHaveBeenCalledWith('order-1', expect.any(AbortSignal))
    expect(getConsent).toHaveBeenCalledOnce()
    expect(createWorkflow).toHaveBeenCalledWith('order-1', true)
    expect(push).toHaveBeenCalledWith({ name: 'workflow-detail', params: { id: 'wf-new' } })
    wrapper.unmount()
  })

  it('shows a compact pending execution notice linking to the workflow', async () => {
    vi.mocked(getDashboard).mockResolvedValueOnce({
      ...dashboard,
      activeWorkflows: [{ ...dashboard.activeWorkflows[0]!, status: 'PAUSED' }],
    }).mockResolvedValueOnce(dashboard)
    vi.mocked(getApprovals).mockResolvedValueOnce({
      page: 1, limit: 100, total: 1,
      data: [{
        id: 'approval-1', workflowId: 'wf-1', status: 'APPROVED', title: 'Review fulfillment proposal',
        description: 'Approval recorded.', proposedActions: proposal, proposalHash: 'a'.repeat(64),
        decisionNote: null, decidedBy: 'owner', decidedAt: '2026-01-01T00:00:00Z', createdAt: '2026-01-01T00:00:00Z',
      }],
    })
    const wrapper = mount(DashboardView, { global: { stubs: { RouterLink: RouterLinkStub } } })
    await flushPromises()
    const notice = wrapper.get('.execution-notice')
    expect(notice.text()).toContain('Order order-1')
    expect(notice.text()).toContain('awaiting execution')
    expect(notice.text()).not.toContain('Reserve 2')
    expect(notice.find('button').exists()).toBe(false)
    expect(notice.getComponent(RouterLinkStub).props('to'))
      .toEqual({ name: 'workflow-detail', params: { id: 'wf-1' } })
    expect(executeApproval).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('shows a retryable failure instead of rendering fabricated dashboard data', async () => {
    vi.mocked(getDashboard).mockRejectedValue(new Error('failed'))
    const wrapper = mountDashboard()
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Something went wrong')
    expect(wrapper.text()).toContain('Try again')
  })
})
