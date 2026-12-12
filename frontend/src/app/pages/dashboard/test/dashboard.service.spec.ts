import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/services/api'
import { decideApproval, executeApproval, getApproval, getApprovals, getDashboard } from '../dashboard.service'

vi.mock('@/services/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }))

describe('dashboard API service', () => {
  beforeEach(() => vi.resetAllMocks())

  it('uses the dashboard summary endpoint', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { pendingApprovals: [], activeWorkflows: [], recentOrders: [], atRiskOrders: [] } })
    await expect(getDashboard()).resolves.toEqual({
      pendingApprovals: [], activeWorkflows: [], recentOrders: [], atRiskOrders: [],
    })
    expect(api.get).toHaveBeenCalledWith('/api/v1/dashboard', { signal: undefined })
  })

  it('loads approval details and binds decisions to the persisted proposal hash', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { id: 'approval/1' } })
    await getApproval('approval/1')
    expect(api.get).toHaveBeenCalledWith('/api/v1/approvals/approval%2F1', { signal: undefined })

    vi.mocked(api.post).mockResolvedValue({ data: { id: 'approval/1' } })
    await decideApproval('approval/1', 'REJECTED', 'a'.repeat(64), 'Not viable')
    expect(api.post).toHaveBeenCalledWith('/api/v1/approvals/approval%2F1/decision', {
      decision: 'REJECTED', proposalHash: 'a'.repeat(64), note: 'Not viable',
    })
    await decideApproval('approval/1', 'APPROVED', 'a'.repeat(64), undefined, false)
    expect(api.post).toHaveBeenLastCalledWith('/api/v1/approvals/approval%2F1/decision', {
      decision: 'APPROVED', proposalHash: 'a'.repeat(64), executeApprovedActions: false,
    })
    await decideApproval('approval/1', 'APPROVED', 'a'.repeat(64), undefined, true)
    expect(api.post).toHaveBeenLastCalledWith('/api/v1/approvals/approval%2F1/decision', {
      decision: 'APPROVED', proposalHash: 'a'.repeat(64), executeApprovedActions: true,
    })
  })

  it('loads recent approvals and uses the separate approved-execution endpoint', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { page: 1, limit: 100, total: 0, data: [] } })
    await getApprovals(1, 100)
    expect(api.get).toHaveBeenCalledWith('/api/v1/approvals', {
      params: { page: 1, limit: 100 }, signal: undefined,
    })

    vi.mocked(api.post).mockResolvedValue({ data: { status: 'COMPLETED', approvalId: 'a1', workflowId: 'w1' } })
    await executeApproval('a1')
    expect(api.post).toHaveBeenCalledWith('/api/v1/approvals/a1/execute')
  })
})
