import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { AiConsentService } from '../services/ai-consent.service';
import { AgentError } from '../agent-error';
import { OpenAiProviderService } from '../services/openai-provider.service';

const config = {
  AI_ENABLED: true, AI_PROVIDER_CALLS_ENABLED: true, OPENAI_API_KEY: 'test-key-not-real', OPENAI_MODEL: 'test-model',
  AI_REQUEST_TIMEOUT_MS: 1000, AI_PROVIDER_RETRIES: 1,
};
const completion = {
  id: 'response-test', object: 'chat.completion', created: 1, model: 'test-model',
  choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: '{}', refusal: null }, logprobs: null }],
};
const json = (body: unknown, status: number) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json' },
});

describe('OpenAI provider adapter', () => {
  const consent = new AiConsentService(new PrismaService(new ConfigService({ DATABASE_URL: 'file::memory:' })));
  beforeEach(() => jest.spyOn(consent, 'requireActive').mockResolvedValue());
  afterEach(() => jest.restoreAllMocks());

  it('uses the bounded non-stored request and retries a transient response only once', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ error: { message: 'provider detail', type: 'rate_limit' } }, 429))
      .mockResolvedValueOnce(json(completion, 200));
    const provider = new OpenAiProviderService(new ConfigService(config), consent);
    const result = await provider.complete([{ role: 'user', content: 'test' }], [], new AbortController().signal);
    expect(result.id).toBe('response-test');
    expect(fetch).toHaveBeenCalledTimes(2);
    const [url, options] = fetch.mock.calls[0] ?? [];
    expect(String(url)).toBe('https://api.openai.com/v1/chat/completions');
    expect(typeof options?.body).toBe('string');
    const body: unknown = JSON.parse(String(options?.body));
    expect(body).toMatchObject({
      model: 'test-model', store: false, max_completion_tokens: 4096,
      response_format: { type: 'json_object' }, parallel_tool_calls: false,
    });
  });

  it('does not retry or expose provider details for authentication errors', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      json({ error: { message: 'secret-provider-detail', type: 'invalid_request_error' } }, 401),
    );
    const provider = new OpenAiProviderService(new ConfigService(config), consent);
    await expect(provider.complete([{ role: 'user', content: 'test' }], [], new AbortController().signal))
      .rejects.toThrow('Agent execution failed: PROVIDER_ERROR');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('stops after the configured transient retry', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      json({ error: { message: 'provider detail', type: 'server_error' } }, 503));
    const provider = new OpenAiProviderService(new ConfigService(config), consent);
    await expect(provider.complete([{ role: 'user', content: 'test' }], [], new AbortController().signal))
      .rejects.toThrow('PROVIDER_ERROR');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('fails closed when disabled and aborts even if the transport does not settle', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => {}));
    const disabled = new OpenAiProviderService(new ConfigService({ ...config, AI_ENABLED: false }), consent);
    await expect(disabled.complete([], [], new AbortController().signal)).rejects.toThrow('DISABLED');
    expect(fetch).not.toHaveBeenCalled();
    const provider = new OpenAiProviderService(new ConfigService(config), consent);
    const controller = new AbortController();
    const pending = provider.complete([{ role: 'user', content: 'test' }], [], controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow('CANCELLED');
  });

  it('enforces its request deadline even if the transport ignores cancellation', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => {}));
    const provider = new OpenAiProviderService(new ConfigService({
      ...config, AI_REQUEST_TIMEOUT_MS: 25, AI_PROVIDER_RETRIES: 0,
    }), consent);
    await expect(provider.complete([{ role: 'user', content: 'test' }], [], new AbortController().signal))
      .rejects.toThrow('TIMEOUT');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('blocks provider calls when the kill switch is off or consent is absent', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch');
    const disabled = new OpenAiProviderService(new ConfigService({ ...config, AI_PROVIDER_CALLS_ENABLED: false }), consent);
    await expect(disabled.complete([], [], new AbortController().signal)).rejects.toThrow('PROVIDER_CALLS_DISABLED');
    jest.mocked(consent.requireActive).mockRejectedValue(new AgentError('CONSENT_REQUIRED'));
    const provider = new OpenAiProviderService(new ConfigService(config), consent);
    await expect(provider.complete([], [], new AbortController().signal)).rejects.toThrow('CONSENT_REQUIRED');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('checks consent again before retrying', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ error: { type: 'server_error' } }, 503));
    jest.mocked(consent.requireActive).mockResolvedValueOnce().mockRejectedValueOnce(new AgentError('CONSENT_REQUIRED'));
    const provider = new OpenAiProviderService(new ConfigService(config), consent);
    await expect(provider.complete([], [], new AbortController().signal)).rejects.toThrow('CONSENT_REQUIRED');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
