import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getProposalPreview, getWorkflow, getWorkflowEvents } from '../../workflows.service'
import { decideApproval, executeApproval } from '@/app/pages/dashboard/dashboard.service'
import type { Approval } from '@/app/pages/dashboard/dashboard.types'
import type { WorkflowDetail } from '../../workflows.types'
import WorkflowView from '../WorkflowView.vue'

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: 'w1' } }) }))
vi.mock('../../workflows.service', () => ({
  getProposalPreview: vi.fn(), getWorkflow: vi.fn(), getWorkflowEvents: vi.fn(), workflowError: () => 'Request failed',
}))
vi.mock('@/app/pages/dashboard/dashboard.service', () => ({
  decideApproval: vi.fn(), executeApproval: vi.fn(),
}))

const pendingApproval: Approval = {
  id: 'a1', workflowId: 'w1', status: 'PENDING', title: 'Review fulfillment proposal', description: 'Saved for review.',
  proposalHash: 'a'.repeat(64), decisionNote: null, decidedBy: null, decidedAt: null, createdAt: '2026-01-01T00:00:00Z',
  proposedActions: {
    version: 1, workflowId: 'w1', orderId: 'o1',
    order: { primaryWarehouseId: 'w1', destinationZone: 'A', currency: 'USD', promisedDeliveryAt: '2026-01-02T00:00:00Z' },
    actions: [{ type: 'RESERVE_STOCK', productId: 'p1', quantity: 2, warehouseId: 'w1' }],
    transferRoutes: [{ id: 'r1', originWarehouseId: 'w2', destinationWarehouseId: 'w1', durationHours: 3, costCents: 500, currency: 'USD' }],
    shippingSelection: { id: 'sh1', warehouseId: 'w1', destinationZone: 'A', serviceName: 'Express', durationHours: 12, costCents: 1200, currency: 'USD' },
  },
}

const workflow: WorkflowDetail = {
  id: 'w1', name: 'Order fulfillment', status: 'RUNNING', executionMode: 'AI', currentStep: 'LOGISTICS_ANALYSIS',
  orderId: 'o1', createdAt: '2026-01-01T00:00:00Z', events: [],
  steps: [
    { id: 's1', stepKey: 'INVENTORY_ANALYSIS', status: 'COMPLETED', error: null, startedAt: null, completedAt: null, agent: null,
      output: { recommendation: { version: 1, explanation: 'Use backup stock', allocations: [{ productId: 'p1', warehouseId: 'w2', quantity: 2 }] },
        evidence: { primaryWarehouseId: 'w1', primaryCanFulfill: false, items: [{ productId: 'p1', requiredQuantity: 2, primaryAvailable: 1, missingQuantity: 1, unallocatedQuantity: 0, alternatives: [{ warehouseId: 'w2', availableQuantity: 3 }] }] } } },
    { id: 's2', stepKey: 'LOGISTICS_ANALYSIS', status: 'RUNNING', error: null, startedAt: null, completedAt: null, agent: null, output: null },
    { id: 's3', stepKey: 'FULFILLMENT_PREPARATION', status: 'PENDING', error: null, startedAt: null, completedAt: null, agent: null, output: null },
  ],
}

afterEach(() => { vi.useRealTimers(); vi.resetAllMocks() })

describe('WorkflowView', () => {
  it('polls running workflows and displays findings, estimates, and timeline', async () => {
    vi.useFakeTimers()
    const finished: WorkflowDetail = { ...workflow, status: 'COMPLETED', steps: [
      workflow.steps[0]!,
      { ...workflow.steps[1]!, status: 'COMPLETED', output: {
        recommendation: { version: 1, explanation: 'Ship via express', strategy: { transferRouteIds: ['r1'], shippingOptionId: 'sh1' } },
        evidence: { currency: 'USD', transferRoutes: [{ id: 'r1', originWarehouseId: 'w2', destinationWarehouseId: 'w1', durationHours: 3, costCents: 500, currency: 'USD' }],
          shippingOptions: [{ id: 'sh1', warehouseId: 'w1', destinationZone: 'A', serviceName: 'Express', durationHours: 12, costCents: 1200, currency: 'USD' }],
          selectedTransferRoutes: [], selectedShippingOption: null },
      } },
      { ...workflow.steps[2]!, status: 'COMPLETED' },
    ] }
    vi.mocked(getWorkflow).mockResolvedValueOnce(workflow).mockResolvedValue(finished)
    vi.mocked(getWorkflowEvents).mockResolvedValue({ page: 1, limit: 20, total: 1, data: [{
      id: 'e1', eventType: 'AGENT_TOOL_COMPLETED', message: 'Agent tool call finished', createdAt: '2026-01-01T00:00:00Z',
      agent: null, metadata: { tool: 'read_stock', status: 'COMPLETED' },
    }] })
    vi.mocked(getProposalPreview).mockResolvedValue({
      status: 'PROPOSAL_PREVIEW',
      proposal: {
        version: 1, workflowId: 'w1', orderId: 'o1',
        order: { primaryWarehouseId: 'w1', destinationZone: 'A', currency: 'USD', promisedDeliveryAt: '2026-01-02T00:00:00Z' },
        actions: [{ type: 'RESERVE_STOCK', productId: 'p1', quantity: 2, warehouseId: 'w1' }],
        transferRoutes: [],
        shippingSelection: { id: 'sh1', warehouseId: 'w1', destinationZone: 'A', serviceName: 'Express', durationHours: 12, costCents: 1200, currency: 'USD' },
      },
      proposalHash: 'a'.repeat(64),
    })
    const wrapper = mount(WorkflowView, { global: { stubs: ['RouterLink'] } })
    await flushPromises()
    expect(wrapper.text()).toContain('Use backup stock')
    expect(wrapper.text()).toContain('read stock')
    expect(wrapper.text()).toContain('Analysis in progress')
    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()
    expect(wrapper.text()).toContain('Ship via express')
    expect(wrapper.text()).toContain('This was an analysis-only workflow.')
    expect(wrapper.text()).toContain('No approval was requested and no simulated actions were executed by this workflow.')
    expect(wrapper.text()).toContain('USD 12.00')
    expect(wrapper.text()).toContain('12 hours')
    expect(wrapper.text()).toContain('not a guaranteed delivery date')
    await wrapper.get('button[aria-label="Preview proposed actions"]').trigger('click')
    await flushPromises()
    expect(getProposalPreview).toHaveBeenCalledWith('w1', expect.any(AbortSignal))
    expect(wrapper.text()).toContain('Reserve 2 × p1 at w1')
    expect(wrapper.text()).toContain('This is a proposal, not a reservation')
    expect(getWorkflow).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(6000)
    expect(getWorkflow).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('shows failed steps and rejects malformed agent outputs', async () => {
    vi.mocked(getWorkflow).mockResolvedValue({ ...workflow, status: 'FAILED', steps: [
      { ...workflow.steps[0]!, output: { recommendation: 'bad' } },
      { ...workflow.steps[1]!, status: 'FAILED', error: 'TIMEOUT' },
    ] })
    vi.mocked(getWorkflowEvents).mockResolvedValue({ page: 1, limit: 20, total: 0, data: [] })
    const wrapper = mount(WorkflowView, { global: { stubs: ['RouterLink'] } })
    await flushPromises()
    expect(wrapper.text()).toContain('unrecognized agent result')
    expect(wrapper.text()).toContain('Review the findings and timeline before starting a new workflow.')
    expect(wrapper.text()).toContain('Analysis failed: TIMEOUT')
    expect(wrapper.text()).toContain('No events recorded.')
    wrapper.unmount()
  })

  it('displays the persisted approval snapshot while waiting for a decision', async () => {
    vi.mocked(getWorkflow).mockResolvedValue({ ...workflow, status: 'WAITING_FOR_APPROVAL', approvals: [pendingApproval] })
    vi.mocked(getWorkflowEvents).mockResolvedValue({ page: 1, limit: 20, total: 0, data: [] })
    const wrapper = mount(WorkflowView, { global: { stubs: ['RouterLink'] } })
    await flushPromises()
    expect(wrapper.text()).toContain('SAVED APPROVAL PROPOSAL')
    expect(wrapper.text()).toContain('Reserve 2 × p1 at w1')
    expect(wrapper.text()).toContain('USD 17.00')
    expect(wrapper.text()).toContain('15 hours')
    expect(wrapper.text()).toContain('not an arrival date')
    const sections = wrapper.findAll('.detail-main > section')
    expect(sections[0]!.text()).toContain('EXECUTION PROGRESS')
    expect(sections[1]!.text()).toContain('Review fulfillment proposal')
    expect(getProposalPreview).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each(['APPROVED', 'REJECTED'] as const)('records %s with the saved hash and refreshes the workflow', async (decision) => {
    const decided = { ...pendingApproval, status: decision }
    vi.mocked(getWorkflow).mockResolvedValueOnce({ ...workflow, status: 'WAITING_FOR_APPROVAL', approvals: [pendingApproval] })
      .mockResolvedValue({ ...workflow, status: decision === 'APPROVED' ? 'PAUSED' : 'CANCELLED', approvals: [decided] })
    vi.mocked(getWorkflowEvents).mockResolvedValue({ page: 1, limit: 20, total: 0, data: [] })
    vi.mocked(decideApproval).mockResolvedValue(decided)
    const wrapper = mount(WorkflowView, { global: { stubs: ['RouterLink'] } })
    await flushPromises()
    await wrapper.get('#workflow-decision-note').setValue('  reviewed  ')
    const label = decision === 'APPROVED' ? 'Approve proposal' : 'Reject proposal'
    await wrapper.findAll('button').find((button) => button.text() === label)!.trigger('click')
    await flushPromises()
    expect(decideApproval).toHaveBeenCalledWith('a1', decision, 'a'.repeat(64), 'reviewed', decision === 'APPROVED' ? false : undefined)
    expect(executeApproval).not.toHaveBeenCalled()
    expect(getWorkflowEvents).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain(decision === 'APPROVED' ? 'Execute approved simulated actions' : 'Proposal rejected.')
    wrapper.unmount()
  })

  it('approves and executes in one server request and refreshes the result', async () => {
    const approved = { ...pendingApproval, status: 'APPROVED' }
    vi.mocked(getWorkflow).mockResolvedValueOnce({ ...workflow, status: 'WAITING_FOR_APPROVAL', approvals: [pendingApproval] })
      .mockResolvedValue({ ...workflow, status: 'COMPLETED', approvals: [approved] })
    vi.mocked(getWorkflowEvents).mockResolvedValue({ page: 1, limit: 20, total: 0, data: [] })
    vi.mocked(decideApproval).mockResolvedValue(approved)
    const wrapper = mount(WorkflowView, { global: { stubs: ['RouterLink'] } })
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === 'Approve and execute simulated actions')!.trigger('click')
    await flushPromises()
    expect(decideApproval).toHaveBeenCalledWith('a1', 'APPROVED', 'a'.repeat(64), undefined, true)
    expect(executeApproval).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Approval recorded and simulated actions completed.')
    wrapper.unmount()
  })

  it('does not retry an uncertain approve-and-execute without refreshing', async () => {
    vi.mocked(getWorkflow).mockResolvedValue({ ...workflow, status: 'WAITING_FOR_APPROVAL', approvals: [pendingApproval] })
    vi.mocked(getWorkflowEvents).mockResolvedValue({ page: 1, limit: 20, total: 0, data: [] })
    vi.mocked(decideApproval).mockRejectedValue(new Error('execution failed'))
    const wrapper = mount(WorkflowView, { global: { stubs: ['RouterLink'] } })
    await flushPromises()
    const button = wrapper.findAll('button').find((item) => item.text() === 'Approve and execute simulated actions')!
    await button.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('decision or execution may have been recorded')
    expect(button.attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('executes only after explicit action and refreshes status', async () => {
    const approved = { ...pendingApproval, status: 'APPROVED' }
    vi.mocked(getWorkflow).mockResolvedValueOnce({ ...workflow, status: 'PAUSED', approvals: [approved] })
      .mockResolvedValue({ ...workflow, status: 'COMPLETED', approvals: [approved] })
    vi.mocked(getWorkflowEvents).mockResolvedValue({ page: 1, limit: 20, total: 0, data: [] })
    vi.mocked(executeApproval).mockResolvedValue({ status: 'COMPLETED', approvalId: 'a1', workflowId: 'w1' })
    const wrapper = mount(WorkflowView, { global: { stubs: ['RouterLink'] } })
    await flushPromises()
    expect(executeApproval).not.toHaveBeenCalled()
    await wrapper.findAll('button').find((button) => button.text() === 'Execute approved simulated actions')!.trigger('click')
    await flushPromises()
    expect(executeApproval).toHaveBeenCalledWith('a1')
    expect(wrapper.text()).toContain('Approved simulated actions completed.')
    expect(wrapper.text()).not.toContain('Execute approved simulated actions')
    wrapper.unmount()
  })

  it('requires a successful refresh after an uncertain decision', async () => {
    vi.mocked(getWorkflow).mockResolvedValue({ ...workflow, status: 'WAITING_FOR_APPROVAL', approvals: [pendingApproval] })
    vi.mocked(getWorkflowEvents).mockResolvedValue({ page: 1, limit: 20, total: 0, data: [] })
    vi.mocked(decideApproval).mockRejectedValue(new Error('conflict'))
    const wrapper = mount(WorkflowView, { global: { stubs: ['RouterLink'] } })
    await flushPromises()
    const approve = wrapper.findAll('button').find((button) => button.text() === 'Approve proposal')!
    await approve.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Refresh the workflow before retrying')
    expect(approve.attributes('disabled')).toBeDefined()
    await wrapper.findAll('button').find((button) => button.text() === 'Refresh workflow status')!.trigger('click')
    await flushPromises()
    expect(approve.attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })
})
