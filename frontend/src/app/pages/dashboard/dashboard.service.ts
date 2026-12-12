import { api } from '@/services/api'
import type { Approval, ApprovalDecision, DashboardData, ApprovedExecution } from './dashboard.types'
import type { Page } from '@/services/business'

export async function getDashboard(signal?: AbortSignal): Promise<DashboardData> {
  const { data } = await api.get<DashboardData>('/api/v1/dashboard', { signal })
  return data
}

export async function getApproval(id: string, signal?: AbortSignal): Promise<Approval> {
  const { data } = await api.get<Approval>(`/api/v1/approvals/${encodeURIComponent(id)}`, { signal })
  return data
}

export async function getApprovals(page: number, limit: number, signal?: AbortSignal): Promise<Page<Approval>> {
  const { data } = await api.get<Page<Approval>>('/api/v1/approvals', { params: { page, limit }, signal })
  return data
}

export async function decideApproval(
  id: string,
  decision: ApprovalDecision,
  proposalHash: string,
  note?: string,
  executeApprovedActions?: boolean,
): Promise<Approval> {
  const { data } = await api.post<Approval>(`/api/v1/approvals/${encodeURIComponent(id)}/decision`, {
    decision,
    proposalHash,
    ...(note ? { note } : {}),
    ...(executeApprovedActions !== undefined ? { executeApprovedActions } : {}),
  })
  return data
}

export async function executeApproval(id: string): Promise<ApprovedExecution> {
  const { data } = await api.post<ApprovedExecution>(`/api/v1/approvals/${encodeURIComponent(id)}/execute`)
  return data
}
