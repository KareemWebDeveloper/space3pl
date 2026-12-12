import axios from 'axios'
import { api, errorMessage } from '@/services/api'
import type { Page } from '@/services/business'
import type { AiConsent, ApprovalProposalPreview, WorkflowDetail, WorkflowEvent, WorkflowSummary } from './workflows.types'

export async function getConsent(signal?: AbortSignal): Promise<AiConsent> {
  const { data } = await api.get<unknown>('/api/v1/ai/consent', { signal })
  if (!isConsent(data)) throw new Error('Invalid consent status')
  return data
}

function isConsent(value: unknown): value is AiConsent {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const data = value as Record<string, unknown>
  if (typeof data.active !== 'boolean' || typeof data.provider !== 'string' ||
      !Number.isSafeInteger(data.policyVersion) || typeof data.dataShared !== 'string' ||
      typeof data.exclusions !== 'string' || typeof data.retentionNotice !== 'string') return false
  if (data.grant === null) return !data.active
  if (typeof data.grant !== 'object' || Array.isArray(data.grant)) return false
  const grant = data.grant as Record<string, unknown>
  return typeof grant.id === 'string' && typeof grant.grantedById === 'string' && typeof grant.grantedAt === 'string'
}

export async function grantConsent(policyVersion: number): Promise<void> {
  await api.post('/api/v1/ai/consent', { confirmed: true, policyVersion })
}

export async function revokeConsent(): Promise<void> {
  await api.post('/api/v1/ai/consent/revoke')
}

export async function createWorkflow(orderId: string, requireApproval = true): Promise<WorkflowDetail> {
  const { data } = await api.post<WorkflowDetail>(`/api/v1/orders/${encodeURIComponent(orderId)}/workflows`, {
    executionMode: 'AI',
    ...(requireApproval ? { requireApproval: true } : {}),
  })
  return data
}

export async function getProposalPreview(workflowId: string, signal?: AbortSignal): Promise<ApprovalProposalPreview> {
  const { data } = await api.get<ApprovalProposalPreview>(
    `/api/v1/workflows/${encodeURIComponent(workflowId)}/approval-proposal`,
    { signal },
  )
  return data
}

export async function getWorkflow(id: string, signal?: AbortSignal): Promise<WorkflowDetail> {
  const { data } = await api.get<WorkflowDetail>(`/api/v1/workflows/${encodeURIComponent(id)}`, { signal })
  return data
}

export async function getWorkflows(page: number, limit: number, signal?: AbortSignal): Promise<Page<WorkflowSummary>> {
  const { data } = await api.get<Page<WorkflowSummary>>('/api/v1/workflows', { params: { page, limit }, signal })
  return data
}

export async function getWorkflowEvents(id: string, page: number, signal?: AbortSignal): Promise<Page<WorkflowEvent>> {
  const { data } = await api.get<Page<WorkflowEvent>>(`/api/v1/workflows/${encodeURIComponent(id)}/events`, {
    params: { page, limit: 20 }, signal,
  })
  return data
}

export function workflowError(error: unknown): string {
  if (axios.isAxiosError(error) && error.response?.status === 409) {
    const message: unknown = error.response.data?.message
    if (message === 'AI workflow execution is disabled') return 'AI workflow execution is disabled on the server. Contact your administrator.'
    if (message === 'AI provider consent is required') return 'AI provider consent is required. Review consent and try again.'
    if (message === 'An active fulfillment workflow already exists for this order') return 'An active workflow already exists for this order. Refresh the order to open it.'
    return 'The workflow or consent changed. Refresh and try again.'
  }
  return errorMessage(error)
}
