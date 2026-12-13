import {
  BadGatewayException,
  GatewayTimeoutException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import {
  AiToolCallRecord,
  AiToolDefinition,
} from '../interfaces/ai-assistant.interface';

export interface LlmChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCalls?: Array<AiToolCallRecord & { thoughtSignature?: string }>;
  toolCallId?: string;
  toolName?: string;
}

export interface LlmStreamOptions {
  messages: LlmChatMessage[];
  tools?: AiToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  onDelta?: (token: string) => void;
}

export interface LlmStreamResult {
  provider: 'openai' | 'gemini';
  model: string;
  content: string;
  toolCalls: Array<AiToolCallRecord & { thoughtSignature?: string }>;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

@Injectable()
export class LlmClientService {
  private readonly logger = new Logger(LlmClientService.name);

  constructor(private readonly configService: ConfigService) {}

  resolveProviderConfig(): {
    provider: 'gemini' | 'openai';
    apiKey: string;
    model: string;
    baseUrl?: string;
    timeoutMs: number;
    maxTokens: number;
  } {
    const configuredProvider = this.configService.get<'auto' | 'gemini' | 'openai'>(
      'ai.provider',
      'auto',
    );
    const geminiApiKey = this.configService.get<string>('ai.geminiApiKey');
    const geminiModel = this.configService.get<string>(
      'ai.geminiModel',
      'gemini-2.5-flash',
    );
    const openaiApiKey = this.configService.get<string>('ai.openaiApiKey');
    const openaiModel = this.configService.get<string>(
      'ai.openaiModel',
      'gpt-4o-mini',
    );
    const openaiBaseUrl = this.configService.get<string>(
      'ai.openaiBaseUrl',
      'https://api.openai.com/v1',
    );
    const timeoutMs = this.configService.get<number>('ai.timeoutMs', 30000);
    const maxTokens = this.configService.get<number>('ai.maxTokens', 3000);

    if (configuredProvider === 'openai') {
      if (!openaiApiKey) {
        throw new ServiceUnavailableException(
          'AI Assistant is not configured. Set OPENAI_API_KEY in the backend environment.',
        );
      }
      return {
        provider: 'openai',
        apiKey: openaiApiKey,
        model: openaiModel,
        baseUrl: openaiBaseUrl,
        timeoutMs,
        maxTokens,
      };
    }

    if (configuredProvider === 'gemini') {
      if (!geminiApiKey) {
        throw new ServiceUnavailableException(
          'AI Assistant is not configured. Set GEMINI_API_KEY in the backend environment.',
        );
      }
      return {
        provider: 'gemini',
        apiKey: geminiApiKey,
        model: geminiModel,
        timeoutMs,
        maxTokens,
      };
    }

    if (openaiApiKey) {
      return {
        provider: 'openai',
        apiKey: openaiApiKey,
        model: openaiModel,
        baseUrl: openaiBaseUrl,
        timeoutMs,
        maxTokens,
      };
    }

    if (geminiApiKey) {
      return {
        provider: 'gemini',
        apiKey: geminiApiKey,
        model: geminiModel,
        timeoutMs,
        maxTokens,
      };
    }

    throw new ServiceUnavailableException(
      'AI Assistant is not configured. Set OPENAI_API_KEY or GEMINI_API_KEY in the backend environment.',
    );
  }

  async streamChatCompletion(options: LlmStreamOptions): Promise<LlmStreamResult> {
    const config = this.resolveProviderConfig();
    const maxTokens = options.maxTokens ?? config.maxTokens;
    const temperature = options.temperature ?? 0.3;

    let attempt = 0;
    const maxAttempts = 3;

    while (attempt < maxAttempts) {
      attempt += 1;
      let emittedAnyDelta = false;
      const wrappedOnDelta = (token: string) => {
        if (token) {
          emittedAnyDelta = true;
          options.onDelta?.(token);
        }
      };

      try {
        if (config.provider === 'openai') {
          return await this.streamOpenAi(
            {
              apiKey: config.apiKey,
              model: config.model,
              baseUrl: config.baseUrl!,
              timeoutMs: config.timeoutMs,
              maxTokens,
              temperature,
            },
            options.messages,
            options.tools,
            wrappedOnDelta,
            options.signal,
          );
        }

        return await this.streamGemini(
          {
            apiKey: config.apiKey,
            model: config.model,
            timeoutMs: config.timeoutMs,
            maxTokens,
            temperature,
          },
          options.messages,
          options.tools,
          wrappedOnDelta,
          options.signal,
        );
      } catch (err: any) {
        if (options.signal?.aborted) {
          throw err;
        }
        const retryable =
          !emittedAnyDelta &&
          attempt < maxAttempts &&
          this.isRetryableError(err);

        if (!retryable) {
          throw err;
        }

        const backoffMs = 500 * Math.pow(2, attempt - 1);
        this.logger.warn(
          `Transient LLM error on attempt ${attempt}/${maxAttempts}; retrying in ${backoffMs}ms: ${err?.message || err}`,
        );
        await this.delay(backoffMs, options.signal);
      }
    }

    throw new BadGatewayException('AI provider failed after retries.');
  }

  private async streamOpenAi(
    cfg: {
      apiKey: string;
      model: string;
      baseUrl: string;
      timeoutMs: number;
      maxTokens: number;
      temperature: number;
    },
    messages: LlmChatMessage[],
    tools: AiToolDefinition[] | undefined,
    onDelta: (token: string) => void,
    externalSignal?: AbortSignal,
  ): Promise<LlmStreamResult> {
    const client = new OpenAI({
      apiKey: cfg.apiKey,
      baseURL: cfg.baseUrl,
      timeout: cfg.timeoutMs,
      maxRetries: 0,
    });

    const formattedMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] =
      messages.map((m) => {
        if (m.role === 'system') {
          return { role: 'system', content: m.content };
        }
        if (m.role === 'user') {
          return { role: 'user', content: m.content };
        }
        if (m.role === 'tool') {
          return {
            role: 'tool',
            tool_call_id: m.toolCallId || 'unknown_call',
            content: m.content,
          };
        }
        return {
          role: 'assistant',
          content: m.content || null,
          ...(m.toolCalls && m.toolCalls.length > 0
            ? {
                tool_calls: m.toolCalls.map((tc) => ({
                  id: tc.id,
                  type: 'function' as const,
                  function: {
                    name: tc.name,
                    arguments: JSON.stringify(tc.arguments || {}),
                  },
                })),
              }
            : {}),
        };
      });

    const formattedTools: OpenAI.Chat.Completions.ChatCompletionTool[] | undefined =
      tools && tools.length > 0
        ? tools.map((t) => ({
            type: 'function',
            function: {
              name: t.name,
              description: t.description,
              parameters: this.sanitizeOpenAiSchema(t.parametersJsonSchema),
            },
          }))
        : undefined;

    const controller = new AbortController();
    const onAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);

    try {
      const stream = await client.chat.completions.create(
        {
          model: cfg.model,
          messages: formattedMessages,
          ...(formattedTools ? { tools: formattedTools, tool_choice: 'auto' } : {}),
          temperature: cfg.temperature,
          max_tokens: cfg.maxTokens,
          stream: true,
          stream_options: { include_usage: true },
        },
        { signal: controller.signal },
      );

      let content = '';
      const toolCallBuffers = new Map<
        number,
        { id: string; name: string; argumentsRaw: string }
      >();
      let promptTokens = 0;
      let completionTokens = 0;
      let totalTokens = 0;

      for await (const chunk of stream) {
        if (chunk.usage) {
          promptTokens = chunk.usage.prompt_tokens || 0;
          completionTokens = chunk.usage.completion_tokens || 0;
          totalTokens = chunk.usage.total_tokens || promptTokens + completionTokens;
        }

        const choice = chunk.choices?.[0];
        if (!choice) continue;

        const deltaText = choice.delta?.content;
        if (typeof deltaText === 'string' && deltaText.length > 0) {
          content += deltaText;
          onDelta(deltaText);
        }

        const deltaToolCalls = choice.delta?.tool_calls;
        if (Array.isArray(deltaToolCalls)) {
          for (const dtc of deltaToolCalls) {
            const idx = dtc.index ?? 0;
            const existing = toolCallBuffers.get(idx) || {
              id: dtc.id || `call_${idx}_${Date.now()}`,
              name: '',
              argumentsRaw: '',
            };
            if (dtc.id) existing.id = dtc.id;
            if (dtc.function?.name) existing.name += dtc.function.name;
            if (dtc.function?.arguments) {
              existing.argumentsRaw += dtc.function.arguments;
            }
            toolCallBuffers.set(idx, existing);
          }
        }
      }

      const toolCalls: AiToolCallRecord[] = Array.from(toolCallBuffers.entries())
        .sort(([a], [b]) => a - b)
        .map(([, buf]) => ({
          id: buf.id,
          name: buf.name,
          arguments: this.safeParseJsonObject(buf.argumentsRaw),
        }))
        .filter((tc) => Boolean(tc.name));

      return {
        provider: 'openai',
        model: cfg.model,
        content,
        toolCalls,
        usage: {
          promptTokens,
          completionTokens,
          totalTokens: totalTokens || promptTokens + completionTokens,
        },
      };
    } catch (err: any) {
      if (externalSignal?.aborted) {
        throw err;
      }
      if (err?.name === 'AbortError') {
        throw new GatewayTimeoutException(
          'AI response timed out. Please try again.',
        );
      }
      const status = err?.status;
      if (status === 401 || status === 403) {
        throw new BadGatewayException(
          'OpenAI authentication failed. Verify OPENAI_API_KEY.',
        );
      }
      if (status === 429) {
        throw new ServiceUnavailableException(
          'OpenAI rate limit reached. Please wait a moment and try again.',
        );
      }
      throw new BadGatewayException(
        `OpenAI request failed: ${err?.message || 'Unknown error'}`,
      );
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onAbort);
    }
  }

  private async streamGemini(
    cfg: {
      apiKey: string;
      model: string;
      timeoutMs: number;
      maxTokens: number;
      temperature: number;
    },
    messages: LlmChatMessage[],
    tools: AiToolDefinition[] | undefined,
    onDelta: (token: string) => void,
    externalSignal?: AbortSignal,
  ): Promise<LlmStreamResult> {
    const cleanModel = cfg.model.replace(/^models\//, '');
    const systemText = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');

    const contents: any[] = [];
    for (const m of messages) {
      if (m.role === 'system') continue;
      if (m.role === 'user') {
        const last = contents[contents.length - 1];
        if (last && last.role === 'user' && !last.parts?.some((p: any) => p.functionResponse)) {
          last.parts.push({ text: m.content });
        } else {
          contents.push({
            role: 'user',
            parts: [{ text: m.content }],
          });
        }
      } else if (m.role === 'assistant') {
        const parts: any[] = [];
        if (m.content) {
          parts.push({ text: m.content });
        }
        if (m.toolCalls && m.toolCalls.length > 0) {
          for (const tc of m.toolCalls) {
            parts.push({
              functionCall: {
                name: tc.name,
                args: tc.arguments || {},
              },
              ...(tc.thoughtSignature
                ? { thoughtSignature: tc.thoughtSignature }
                : {}),
            });
          }
        }
        if (parts.length > 0) {
          contents.push({ role: 'model', parts });
        }
      } else if (m.role === 'tool') {
        const parsedResponse = this.safeParseJsonValue(m.content);
        const fnPart = {
          functionResponse: {
            name: m.toolName || 'tool',
            response: {
              result: parsedResponse,
            },
          },
        };
        const last = contents[contents.length - 1];
        if (last && last.role === 'user' && last.parts?.some((p: any) => p.functionResponse)) {
          last.parts.push(fnPart);
        } else {
          contents.push({
            role: 'user',
            parts: [fnPart],
          });
        }
      }
    }

    const body: Record<string, any> = {
      ...(systemText
        ? { systemInstruction: { parts: [{ text: systemText }] } }
        : {}),
      contents,
      generationConfig: {
        temperature: cfg.temperature,
        maxOutputTokens: cfg.maxTokens,
      },
      ...(tools && tools.length > 0
        ? {
            tools: [
              {
                functionDeclarations: tools.map((t) => {
                  const params = this.sanitizeGeminiSchema(t.parametersJsonSchema);
                  const hasProps =
                    params?.properties && Object.keys(params.properties).length > 0;
                  return {
                    name: t.name,
                    description: t.description,
                    ...(hasProps ? { parameters: params } : {}),
                  };
                }),
              },
            ],
          }
        : {}),
    };

    const invokeStream = async (targetModel: string) => {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:streamGenerateContent?alt=sse`;
      return this.executeGeminiSse(
        url,
        cfg.apiKey,
        body,
        cfg.timeoutMs,
        onDelta,
        externalSignal,
        targetModel === cleanModel,
      );
    };

    let activeModel = cleanModel;
    let res = await invokeStream(activeModel);

    if (res.notFound) {
      const fallback = await this.discoverFallbackGeminiModel(
        cfg.apiKey,
        cleanModel,
        cfg.timeoutMs,
      );
      if (!fallback) {
        throw new BadGatewayException(
          `Gemini model "${cleanModel}" was not found (404). Update GEMINI_MODEL in backend/.env.`,
        );
      }
      this.logger.warn(
        `Configured GEMINI_MODEL "${cleanModel}" returned 404; retrying with "${fallback}"`,
      );
      activeModel = fallback;
      res = await invokeStream(activeModel);
    }

    return {
      provider: 'gemini',
      model: activeModel,
      content: res.content,
      toolCalls: res.toolCalls,
      usage: res.usage,
    };
  }

  private async executeGeminiSse(
    url: string,
    apiKey: string,
    body: Record<string, any>,
    timeoutMs: number,
    onDelta: (token: string) => void,
    externalSignal?: AbortSignal,
    allowNotFoundFallback = false,
  ): Promise<{
    notFound?: boolean;
    content: string;
    toolCalls: Array<AiToolCallRecord & { thoughtSignature?: string }>;
    usage: { promptTokens: number; completionTokens: number; totalTokens: number };
  }> {
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        if (response.status === 404 && allowNotFoundFallback) {
          return {
            notFound: true,
            content: '',
            toolCalls: [],
            usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
          };
        }
        if (response.status === 401 || response.status === 403) {
          throw new BadGatewayException(
            'Gemini authentication failed. Verify GEMINI_API_KEY.',
          );
        }
        if (response.status === 429) {
          throw new ServiceUnavailableException(
            'Gemini rate limit reached. Please wait a moment and try again.',
          );
        }
        throw new BadGatewayException(
          `Gemini API error (${response.status}): ${errText.slice(0, 240)}`,
        );
      }

      if (!response.body) {
        throw new BadGatewayException('Gemini returned an empty stream.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let content = '';
      const toolCalls: Array<AiToolCallRecord & { thoughtSignature?: string }> = [];
      let promptTokens = 0;
      let completionTokens = 0;
      let totalTokens = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr || payloadStr === '[DONE]') continue;

          let parsed: any;
          try {
            parsed = JSON.parse(payloadStr);
          } catch {
            continue;
          }

          if (parsed.usageMetadata) {
            promptTokens = parsed.usageMetadata.promptTokenCount || promptTokens;
            completionTokens =
              parsed.usageMetadata.candidatesTokenCount || completionTokens;
            totalTokens =
              parsed.usageMetadata.totalTokenCount ||
              promptTokens + completionTokens;
          }

          const parts = parsed?.candidates?.[0]?.content?.parts;
          if (!Array.isArray(parts)) continue;

          for (const part of parts) {
            if (typeof part?.text === 'string' && part.text.length > 0 && !part.thought) {
              content += part.text;
              onDelta(part.text);
            }
            if (part?.functionCall?.name) {
              toolCalls.push({
                id: `gemini_${toolCalls.length}_${Date.now()}`,
                name: part.functionCall.name,
                arguments:
                  part.functionCall.args &&
                  typeof part.functionCall.args === 'object'
                    ? part.functionCall.args
                    : {},
                ...(part.thoughtSignature
                  ? { thoughtSignature: part.thoughtSignature }
                  : {}),
              });
            }
          }
        }
      }

      return {
        content,
        toolCalls,
        usage: {
          promptTokens,
          completionTokens,
          totalTokens: totalTokens || promptTokens + completionTokens,
        },
      };
    } catch (err: any) {
      if (externalSignal?.aborted) {
        throw err;
      }
      if (err?.name === 'AbortError') {
        throw new GatewayTimeoutException(
          'AI response timed out. Please try again.',
        );
      }
      if (
        err instanceof BadGatewayException ||
        err instanceof ServiceUnavailableException ||
        err instanceof GatewayTimeoutException
      ) {
        throw err;
      }
      throw new BadGatewayException(
        `Gemini stream failed: ${err?.message || 'Unknown error'}`,
      );
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onAbort);
    }
  }

  private async discoverFallbackGeminiModel(
    apiKey: string,
    failedModel: string,
    timeoutMs: number,
  ): Promise<string | null> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, 8000));
      try {
        const res = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models',
          {
            method: 'GET',
            headers: { 'x-goog-api-key': apiKey },
            signal: controller.signal,
          },
        );
        if (!res.ok) return null;
        const data: any = await res.json();
        const models: any[] = Array.isArray(data?.models) ? data.models : [];
        const candidates = models
          .filter(
            (m) =>
              typeof m?.name === 'string' &&
              Array.isArray(m.supportedGenerationMethods) &&
              m.supportedGenerationMethods.includes('generateContent'),
          )
          .map((m) => m.name.replace(/^models\//, ''))
          .filter(
            (name) =>
              name !== failedModel &&
              name.includes('gemini') &&
              !/embedding|imagen|veo|aqa|tts|audio|robotics|computer-use|deep-research/i.test(
                name,
              ),
          );
        const preferred = [
          'gemini-2.5-flash',
          'gemini-2.5-flash-lite',
          'gemini-2.0-flash',
          'gemini-3-flash',
        ];
        for (const p of preferred) {
          if (candidates.includes(p)) return p;
        }
        return candidates.find((c) => c.includes('flash')) || candidates[0] || null;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return null;
    }
  }

  private sanitizeOpenAiSchema(schema: Record<string, any>): Record<string, any> {
    if (!schema || typeof schema !== 'object') return { type: 'object', properties: {} };
    const clone = { ...schema };
    delete clone.$schema;
    return clone;
  }

  sanitizeGeminiSchema(schema: Record<string, any>): Record<string, any> {
    if (!schema || typeof schema !== 'object') {
      return { type: 'OBJECT', properties: {} };
    }

    const out: Record<string, any> = {};

    // Handle anyOf / oneOf (e.g. nullable union schemas)
    const unionBranches = Array.isArray(schema.anyOf)
      ? schema.anyOf
      : Array.isArray(schema.oneOf)
        ? schema.oneOf
        : null;
    if (unionBranches) {
      const hasNull = unionBranches.some((v: any) => v?.type === 'null');
      const nonNull = unionBranches.find((v: any) => v && v.type !== 'null');
      if (nonNull && typeof nonNull === 'object') {
        Object.assign(out, this.sanitizeGeminiSchema(nonNull));
      }
      if (hasNull) {
        out.nullable = true;
      }
      if (typeof schema.description === 'string' && !out.description) {
        out.description = schema.description;
      }
      return out;
    }

    // Handle type: "string" OR type: ["string", "null"]
    if (Array.isArray(schema.type)) {
      const hasNull = schema.type.includes('null');
      const primary = schema.type.find((t: unknown) => typeof t === 'string' && t !== 'null');
      if (primary) {
        out.type = String(primary).toUpperCase();
      }
      if (hasNull) {
        out.nullable = true;
      }
    } else if (typeof schema.type === 'string') {
      out.type = schema.type.toUpperCase();
    }

    if (typeof schema.description === 'string') {
      out.description = schema.description;
    }

    if (typeof schema.nullable === 'boolean') {
      out.nullable = schema.nullable;
    }

    if (Array.isArray(schema.enum)) {
      out.enum = schema.enum.map((v: unknown) => String(v));
    }

    if (typeof schema.format === 'string') {
      const allowedFormats = new Set([
        'enum',
        'date-time',
        'int32',
        'int64',
        'float',
        'double',
      ]);
      if (allowedFormats.has(schema.format)) {
        out.format = schema.format;
      }
    }

    if (typeof schema.minItems === 'number') {
      out.minItems = String(schema.minItems);
    }
    if (typeof schema.maxItems === 'number') {
      out.maxItems = String(schema.maxItems);
    }

    if (schema.properties && typeof schema.properties === 'object') {
      const props: Record<string, any> = {};
      for (const [propKey, propVal] of Object.entries(schema.properties)) {
        if (propVal && typeof propVal === 'object') {
          props[propKey] = this.sanitizeGeminiSchema(propVal as Record<string, any>);
        }
      }
      out.properties = props;
    }

    if (Array.isArray(schema.required) && schema.required.length > 0) {
      out.required = schema.required;
    }

    if (schema.items && typeof schema.items === 'object') {
      out.items = this.sanitizeGeminiSchema(schema.items as Record<string, any>);
    }

    return out;
  }

  private safeParseJsonObject(raw: string): Record<string, any> {
    if (!raw || !raw.trim()) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed
        : {};
    } catch {
      return {};
    }
  }

  private safeParseJsonValue(raw: string): any {
    try {
      return JSON.parse(raw);
    } catch {
      return { text: raw };
    }
  }

  private isRetryableError(err: any): boolean {
    if (err instanceof ServiceUnavailableException) return true;
    const status = err?.status;
    return status === 429 || status === 502 || status === 503 || status === 504;
  }

  private delay(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(t);
        reject(new Error('Aborted'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }
}
