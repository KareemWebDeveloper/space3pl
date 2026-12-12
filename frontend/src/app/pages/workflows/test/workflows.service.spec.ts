import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/services/api'
import { createWorkflow, getConsent, getProposalPreview, getWorkflows } from '../workflows.service'

vi.mock('@/services/api', () => ({ api: { get: vi.fn(), post: vi.fn() }, errorMessage: () => 'Request failed' }))

describe('consent contract', () => {
  beforeEach(() => vi.resetAllMocks())

  it('rejects an active consent response without a grant', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: {
      active: true, provider: 'openai', policyVersion: 1, dataShared: 'stock', exclusions: 'names',
      retentionNotice: 'Review terms', grant: null,
    } })
    await expect(getConsent()).rejects.toThrow('Invalid consent status')
  })

  describe('workflow proposal endpoints', () => {
    beforeEach(() => vi.resetAllMocks())

    it('requests a page of workflow history', async () => {
      vi.mocked(api.get).mockResolvedValue({ data: { data: [], page: 2, limit: 20, total: 21 } })
      await getWorkflows(2, 20)
      expect(api.get).toHaveBeenCalledWith('/api/v1/workflows', { params: { page: 2, limit: 20 }, signal: undefined })
    })

    it('creates approval-enabled AI workflows using the supported request fields', async () => {
      vi.mocked(api.post).mockResolvedValue({ data: { id: 'workflow-1' } })
      await createWorkflow('order/1')
      expect(api.post).toHaveBeenCalledWith('/api/v1/orders/order%2F1/workflows', {
        executionMode: 'AI', requireApproval: true,
      })
    })

    it('gets the current read-only proposal preview for a workflow', async () => {
      vi.mocked(api.get).mockResolvedValue({ data: { status: 'REVIEW_REQUIRED', reason: 'NO_STRATEGY' } })
      await expect(getProposalPreview('workflow-1')).resolves.toEqual({
        status: 'REVIEW_REQUIRED', reason: 'NO_STRATEGY',
      })
      expect(api.get).toHaveBeenCalledWith('/api/v1/workflows/workflow-1/approval-proposal', { signal: undefined })
    })
  })
})
