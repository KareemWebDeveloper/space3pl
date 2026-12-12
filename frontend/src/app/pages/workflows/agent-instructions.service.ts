import { api } from '@/services/api'

export interface AgentInstructions {
  id: string
  name: string
  role: 'INVENTORY' | 'LOGISTICS'
  instruction: string
  defaultInstruction: string
  version: number
}

function isAgent(value: unknown): value is AgentInstructions {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const agent = value as Record<string, unknown>
  return typeof agent.id === 'string' && typeof agent.name === 'string' &&
    (agent.role === 'INVENTORY' || agent.role === 'LOGISTICS') &&
    typeof agent.instruction === 'string' && agent.instruction.trim().length > 0 && agent.instruction.length <= 4000 &&
    typeof agent.defaultInstruction === 'string' && agent.defaultInstruction.trim().length > 0 &&
    Number.isSafeInteger(agent.version) && typeof agent.version === 'number' && agent.version >= 0
}

export async function getAgentInstructions(signal?: AbortSignal): Promise<{ canEdit: boolean; agents: AgentInstructions[] }> {
  const { data } = await api.get<unknown>('/api/v1/agents', { signal })
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error('Invalid agent configuration')
  const response = data as Record<string, unknown>
  if (typeof response.canEdit !== 'boolean' || !Array.isArray(response.agents) ||
      response.agents.length !== 2 || !response.agents.every(isAgent) ||
      new Set(response.agents.map((agent) => agent.role)).size !== 2) throw new Error('Invalid agent configuration')
  return { canEdit: response.canEdit, agents: response.agents }
}

export async function saveAgentInstructions(agent: AgentInstructions, instruction: string): Promise<AgentInstructions> {
  const { data } = await api.put<unknown>(`/api/v1/agents/${encodeURIComponent(agent.id)}/instructions`, {
    instruction, version: agent.version,
  })
  if (!isAgent(data) || data.id !== agent.id || data.role !== agent.role || data.version !== agent.version + 1) {
    throw new Error('Invalid saved agent configuration')
  }
  return data
}
