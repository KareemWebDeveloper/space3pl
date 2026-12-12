import { describe, expect, it, vi } from 'vitest'
import { createWorkflow } from '../workflows.service'
import { batchResults, startBatch, syncBatchSession } from '../workflow-batch'

vi.mock('../workflows.service', () => ({
  createWorkflow: vi.fn(),
  workflowError: () => 'Request failed',
}))

describe('background batch', () => {
  it('stops submitting and hides results when the authenticated session changes', async () => {
    let token: string | null = 'first-session'
    syncBatchSession(token)
    let finish!: (value: never) => void
    vi.mocked(createWorkflow).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    const batch = startBatch(['one', 'two'], () => token)
    token = 'second-session'
    syncBatchSession(token)
    finish({ id: 'workflow-one' } as never)
    await batch
    expect(createWorkflow).toHaveBeenCalledTimes(1)
    expect(batchResults.value).toEqual([])
  })
})
