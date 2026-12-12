import { ref } from 'vue'
import { createWorkflow, workflowError } from './workflows.service'

export interface BatchResult {
  orderId: string
  workflowId?: string
  message: string
}

export const batchRunning = ref(false)
export const batchResults = ref<BatchResult[]>([])
let sessionToken: string | null = null

export function syncBatchSession(token: string | null) {
  if (sessionToken !== token) batchResults.value = []
  sessionToken = token
}

export async function startBatch(ids: string[], getToken: () => string | null) {
  if (batchRunning.value) return
  const token = getToken()
  batchRunning.value = true
  try {
    for (const orderId of ids) {
      if (!token || getToken() !== token) break
      try {
        const workflow = await createWorkflow(orderId, true)
        if (getToken() !== token) break
        batchResults.value.push({ orderId, workflowId: workflow.id, message: 'Started in the background.' })
      } catch (error) {
        if (getToken() !== token) break
        batchResults.value.push({
          orderId,
          message: `${workflowError(error)} Check workflow history before retrying; the request may have started a workflow.`,
        })
      }
    }
  } finally {
    batchRunning.value = false
  }
}
