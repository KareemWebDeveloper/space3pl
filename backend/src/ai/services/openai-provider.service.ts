import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import { AgentError, abortable, abortError } from '../agent-error';
import { AiConsentService } from './ai-consent.service';

@Injectable()
export class OpenAiProviderService {
  private client?: OpenAI;

  constructor(private readonly config: ConfigService, private readonly consent: AiConsentService) {}

  async complete(
    messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[],
    tools: OpenAI.Chat.Completions.ChatCompletionTool[],
    signal: AbortSignal,
  ): Promise<OpenAI.Chat.Completions.ChatCompletion> {
    if (this.config.get<boolean>('AI_ENABLED') !== true) throw new AgentError('DISABLED');
    if (this.config.get<boolean>('AI_PROVIDER_CALLS_ENABLED') !== true) throw new AgentError('PROVIDER_CALLS_DISABLED');
    if (signal.aborted) throw abortError(signal);
    const client = this.client ??= new OpenAI({
      apiKey: this.config.getOrThrow<string>('OPENAI_API_KEY'),
      baseURL: 'https://api.openai.com/v1',
      timeout: this.config.getOrThrow<number>('AI_REQUEST_TIMEOUT_MS'),
      maxRetries: 0,
    });
    const retries = this.config.getOrThrow<number>('AI_PROVIDER_RETRIES');
    for (let attempt = 0; ; attempt++) {
      const deadline = new AbortController();
      const timer = setTimeout(
        () => deadline.abort(new AgentError('TIMEOUT')),
        this.config.getOrThrow<number>('AI_REQUEST_TIMEOUT_MS'),
      );
      const requestSignal = AbortSignal.any([signal, deadline.signal]);
      try {
        const { pending } = await abortable(this.consent.startCall((consentSignal) => {
          if (this.config.get<boolean>('AI_ENABLED') !== true) throw new AgentError('DISABLED');
          if (this.config.get<boolean>('AI_PROVIDER_CALLS_ENABLED') !== true) throw new AgentError('PROVIDER_CALLS_DISABLED');
          return client.chat.completions.create({
            model: this.config.getOrThrow<string>('OPENAI_MODEL'),
            messages, tools, tool_choice: 'auto', parallel_tool_calls: false,
            response_format: { type: 'json_object' }, max_completion_tokens: 4096, store: false,
          }, { signal: consentSignal });
        }, requestSignal), requestSignal);
        return await abortable(pending, requestSignal);
      } catch (error) {
        if (signal.aborted) throw abortError(signal);
        if (error instanceof AgentError && error.code !== 'TIMEOUT') throw error;
        const timeout = deadline.signal.aborted || error instanceof OpenAI.APIConnectionTimeoutError;
        const transient = timeout || error instanceof OpenAI.APIConnectionError ||
          (error instanceof OpenAI.APIError && (error.status === 429 || (typeof error.status === 'number' && error.status >= 500)));
        if (!transient || attempt >= retries) throw new AgentError(timeout ? 'TIMEOUT' : 'PROVIDER_ERROR');
        await abortable(new Promise<void>((resolve) => setTimeout(resolve, 250)), signal);
      } finally {
        clearTimeout(timer);
      }
    }
  }
}
