import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { RedisService } from '../../redis/redis.service';
import { AiCitation } from '../interfaces/ai-assistant.interface';

export interface WebSearchResultPayload {
  available: boolean;
  cached?: boolean;
  query: string;
  results: AiCitation[];
  message?: string;
}

const WEB_SEARCH_CACHE_TTL_SECONDS = 900; // 15 minutes
const WEB_SEARCH_TIMEOUT_MS = 8000;

@Injectable()
export class WebSearchService {
  private readonly logger = new Logger(WebSearchService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
  ) {}

  isConfigured(): boolean {
    const enabled = this.configService.get<boolean>('ai.webSearchEnabled', true);
    const apiKey = this.configService.get<string>('ai.tavilyApiKey');
    return Boolean(enabled && apiKey);
  }

  async search(params: {
    query: string;
    topic?: 'general' | 'news';
    maxResults?: number;
  }): Promise<WebSearchResultPayload> {
    const enabled = this.configService.get<boolean>('ai.webSearchEnabled', true);
    const apiKey = this.configService.get<string>('ai.tavilyApiKey');

    if (!enabled || !apiKey) {
      return {
        available: false,
        query: params.query,
        results: [],
        message:
          'External web search is not enabled on the server. Set TAVILY_API_KEY in backend/.env to enable live website search.',
      };
    }

    const query = params.query.trim();
    const topic = params.topic === 'news' ? 'news' : 'general';
    const maxResults = Math.min(Math.max(params.maxResults ?? 5, 1), 20);

    const cacheHash = createHash('sha256')
      .update(`${topic}:${maxResults}:${query.toLowerCase()}`)
      .digest('hex');
    const cacheKey = `ai:websearch:v1:${cacheHash}`;

    const cachedRaw = await this.redisService.get(cacheKey);
    if (cachedRaw) {
      try {
        const cached = JSON.parse(cachedRaw) as WebSearchResultPayload;
        if (Array.isArray(cached?.results)) {
          return { ...cached, cached: true };
        }
      } catch {
        // Ignore corrupt cache entry
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), WEB_SEARCH_TIMEOUT_MS);

    try {
      const response = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          api_key: apiKey,
          query,
          topic,
          search_depth: 'basic',
          max_results: maxResults,
          include_answer: false,
          include_raw_content: false,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        this.logger.warn(
          `Tavily search API returned ${response.status}: ${errBody.slice(0, 200)}`,
        );
        return {
          available: false,
          query,
          results: [],
          message: `External web search returned HTTP ${response.status}.`,
        };
      }

      const data: any = await response.json();
      const rawResults: any[] = Array.isArray(data?.results) ? data.results : [];

      const results: AiCitation[] = rawResults
        .filter((r) => typeof r?.url === 'string' && typeof r?.title === 'string')
        .slice(0, maxResults)
        .map((r) => ({
          title: String(r.title).trim().slice(0, 200),
          url: String(r.url).trim(),
          sourceName: this.extractSourceDomain(String(r.url)),
          publishedDate:
            typeof r.published_date === 'string' && r.published_date.trim()
              ? r.published_date.trim()
              : null,
          snippet:
            typeof r.content === 'string'
              ? r.content.replace(/\s+/g, ' ').trim().slice(0, 420)
              : '',
        }));

      const payload: WebSearchResultPayload = {
        available: true,
        cached: false,
        query,
        results,
      };

      await this.redisService.set(
        cacheKey,
        JSON.stringify(payload),
        WEB_SEARCH_CACHE_TTL_SECONDS,
      );

      return payload;
    } catch (err: any) {
      const msg =
        err?.name === 'AbortError'
          ? 'External web search timed out.'
          : `External web search failed: ${err?.message || 'Network error'}`;
      this.logger.warn(msg);
      return {
        available: false,
        query,
        results: [],
        message: msg,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private extractSourceDomain(rawUrl: string): string {
    try {
      const hostname = new URL(rawUrl).hostname;
      return hostname.replace(/^www\./i, '');
    } catch {
      return 'web';
    }
  }
}
