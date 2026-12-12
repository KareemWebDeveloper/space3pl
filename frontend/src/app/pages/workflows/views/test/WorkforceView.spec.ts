import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDashboard } from '@/app/pages/dashboard/dashboard.service'
import { getWorkflows } from '../../workflows.service'
import { getAgentInstructions } from '../../agent-instructions.service'
import WorkforceView from '../WorkforceView.vue'

vi.mock('@/app/pages/dashboard/dashboard.service', () => ({ getDashboard: vi.fn() }))
vi.mock('../../workflows.service', () => ({ getWorkflows: vi.fn() }))
vi.mock('../../agent-instructions.service', () => ({
  getAgentInstructions: vi.fn(),
  saveAgentInstructions: vi.fn(),
}))

const active = {
  id: 'active', name: 'Active investigation', type: 'ORDER_FULFILLMENT', status: 'RUNNING',
  executionMode: 'AI', currentStep: 'INVENTORY_ANALYSIS', orderId: 'order-1', orderStatus: 'PENDING',
  customerName: 'Customer', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
}
const history = {
  id: 'history', name: 'Past investigation', type: 'ORDER_FULFILLMENT', status: 'COMPLETED',
  executionMode: 'AI' as const, currentStep: null, orderId: 'order-3', startedAt: null, completedAt: null,
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
  order: { id: 'order-3', status: 'PENDING', primaryWarehouseId: 'w-1', destinationZone: 'A' },
}

describe('WorkforceView', () => {
  afterEach(() => vi.useRealTimers())
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(getAgentInstructions).mockResolvedValue({
      canEdit: true, agents: [
        { id: 'agent-inventory', name: 'Inventory Agent', role: 'INVENTORY', instruction: 'Inventory', defaultInstruction: 'Inventory', version: 0 },
        { id: 'agent-logistics', name: 'Logistics Agent', role: 'LOGISTICS', instruction: 'Logistics', defaultInstruction: 'Logistics', version: 0 },
      ],
    })
    vi.mocked(getDashboard).mockResolvedValue({
      activeWorkflows: [active, { ...active, id: 'review', orderId: 'order-2', status: 'WAITING_FOR_APPROVAL' }],
      pendingApprovals: [{ id: 'approval', workflowId: 'review', orderId: 'order-2', status: 'PENDING', title: 'Review proposal', description: '', createdAt: '2026-01-01T00:00:00Z' }],
      recentOrders: [], atRiskOrders: [],
    })
    vi.mocked(getWorkflows).mockResolvedValue({ page: 1, limit: 20, total: 21, data: [history] })
  })

  it('separates active work and reviews and links to workflow details', async () => {
    const wrapper = mount(WorkforceView, { global: { stubs: { RouterLink: RouterLinkStub } } })
    await flushPromises()
    expect(wrapper.text()).toContain('Inventory Agent')
    expect(wrapper.text()).toContain('Logistics Agent')
    const sections = wrapper.findAll('.queue-card')
    expect(sections[0]!.text()).toContain('order-1')
    expect(sections[0]!.text()).not.toContain('order-2')
    expect(sections[1]!.text()).toContain('Review proposal')
    expect(sections[1]!.findComponent(RouterLinkStub).props('to')).toEqual({ name: 'workflow-detail', params: { id: 'review' } })
    expect(wrapper.text()).toContain('Past investigation')
    await wrapper.findAll('button').find((button) => button.text() === 'Next')!.trigger('click')
    await flushPromises()
    expect(getWorkflows).toHaveBeenLastCalledWith(2, 20, expect.any(AbortSignal))
    wrapper.unmount()
  })

  it('reports overview and history errors independently and retries', async () => {
    vi.mocked(getDashboard).mockRejectedValueOnce(new Error('Overview unavailable'))
    vi.mocked(getWorkflows).mockRejectedValueOnce(new Error('History unavailable'))
    const wrapper = mount(WorkforceView, { global: { stubs: { RouterLink: RouterLinkStub } } })
    await flushPromises()
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(2)
    const retries = wrapper.findAll('button').filter((button) => button.text() === 'Try again')
    await retries[0]!.trigger('click')
    await retries[1]!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Review proposal')
    expect(wrapper.text()).toContain('Past investigation')
    wrapper.unmount()
  })

  it('refreshes after 20 seconds while running and stops once finished', async () => {
    vi.useFakeTimers()
    const wrapper = mount(WorkforceView, { global: { stubs: { RouterLink: RouterLinkStub } } })
    await flushPromises()
    await vi.advanceTimersByTimeAsync(19_999)
    expect(getDashboard).toHaveBeenCalledTimes(1)
    expect(getWorkflows).toHaveBeenCalledTimes(1)

    vi.mocked(getDashboard).mockResolvedValue({ activeWorkflows: [], pendingApprovals: [], recentOrders: [], atRiskOrders: [] })
    await vi.advanceTimersByTimeAsync(1)
    await flushPromises()
    expect(getDashboard).toHaveBeenCalledTimes(2)
    expect(getWorkflows).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(40_000)
    expect(getDashboard).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('polls for a running workflow in history and stops on unmount', async () => {
    vi.useFakeTimers()
    vi.mocked(getDashboard).mockResolvedValue({ activeWorkflows: [], pendingApprovals: [], recentOrders: [], atRiskOrders: [] })
    vi.mocked(getWorkflows).mockResolvedValue({ page: 1, limit: 20, total: 1, data: [{ ...history, status: 'RUNNING' }] })
    const wrapper = mount(WorkforceView, { global: { stubs: { RouterLink: RouterLinkStub } } })
    await flushPromises()
    await vi.advanceTimersByTimeAsync(20_000)
    await flushPromises()
    expect(getDashboard).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(20_000)
    await flushPromises()
    expect(getDashboard).toHaveBeenCalledTimes(3)
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(40_000)
    expect(getDashboard).toHaveBeenCalledTimes(3)
  })

  it('does not poll for paused or completed workflows', async () => {
    vi.useFakeTimers()
    vi.mocked(getDashboard).mockResolvedValue({ activeWorkflows: [{ ...active, status: 'PAUSED' }], pendingApprovals: [], recentOrders: [], atRiskOrders: [] })
    const wrapper = mount(WorkforceView, { global: { stubs: { RouterLink: RouterLinkStub } } })
    await flushPromises()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(getDashboard).toHaveBeenCalledTimes(1)
    expect(getWorkflows).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
