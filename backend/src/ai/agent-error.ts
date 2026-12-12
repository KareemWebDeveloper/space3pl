export type AgentErrorCode = 'DISABLED' | 'PROVIDER_CALLS_DISABLED' | 'CONSENT_REQUIRED' | 'CANCELLED' | 'TIMEOUT' | 'PROVIDER_ERROR' | 'LIMIT_EXCEEDED' | 'INVALID_OUTPUT' | 'TOOL_ERROR';

export class AgentError extends Error {
  constructor(readonly code: AgentErrorCode, readonly usage?: { inputTokens: number; outputTokens: number }) {
    super(`Agent execution failed: ${code}`);
    this.name = 'AgentError';
  }
}

export function abortError(signal: AbortSignal): AgentError {
  return signal.reason instanceof AgentError ? signal.reason : new AgentError('CANCELLED');
}

export async function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) throw abortError(signal);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError(signal));
    signal.addEventListener('abort', onAbort, { once: true });
    operation.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}
