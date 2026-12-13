import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import * as path from 'path';
import { LlmClientService } from '../../ai-assistant/services/llm-client.service';
import { getLocalDateParts } from '../../notifications/utils/timezone.util';
import { RedisService } from '../../redis/redis.service';
import { WorkspaceRepositoryConfig } from '../../workspaces/entities/workspace.entity';
import { validateAndInspectLocalRepoPath } from '../../workspaces/utils/repo-path-validator.util';
import {
  CodebaseAnalysisPayload,
  CodebaseDiffSnippet,
  ProjectSummaryAiConfig,
  ProjectSummaryType,
} from '../interfaces/project-summary.interface';
import {
  hasTimeReferenceInPrompt,
  ResolvedCodebaseDateRange,
  resolveDeterministicCodebaseDateRange,
  resolveFallbackSummaryDateRange,
} from '../utils/codebase-date-range.util';
import { LocalCodebaseScannerService } from './local-codebase-scanner.service';
import { LocalGitService } from './local-git.service';

export type ResolvedResearchIntent = 'NONE' | 'CODEBASE' | 'WEB' | 'BOTH';

const CODEBASE_CACHE_TTL_SECONDS = 300; // 5 minutes

@Injectable()
export class CodebaseAnalysisService {
  private readonly logger = new Logger(CodebaseAnalysisService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly localGitService: LocalGitService,
    private readonly scannerService: LocalCodebaseScannerService,
    private readonly llmClient: LlmClientService,
    private readonly redisService: RedisService,
  ) {}

  isConfigured(): boolean {
    const allowedRoots = this.configService.get<string[]>(
      'codebase.allowedRoots',
      [],
    );
    return allowedRoots.length > 0;
  }

  /**
   * Automatically understands the user's question using AI (with deterministic heuristic fallback)
   * and decides whether CODEBASE, WEB, or BOTH sources are required.
   */
  async resolveResearchIntent(
    aiConfig: ProjectSummaryAiConfig,
    hasConnectedRepo: boolean,
  ): Promise<ResolvedResearchIntent> {
    if (!aiConfig?.enabled) {
      return 'NONE';
    }

    const prompt = (aiConfig.prompt || '').trim();
    if (!prompt) {
      return 'NONE';
    }

    const scope = aiConfig.researchScope || 'AUTO';
    if (scope === 'CODEBASE') return 'CODEBASE';
    if (scope === 'WEB') return 'WEB';
    if (scope === 'BOTH') return 'BOTH';

    const llmIntent = await this.tryClassifyIntentWithLlm(
      prompt,
      hasConnectedRepo,
    );
    if (llmIntent) {
      return llmIntent;
    }

    return this.classifyResearchIntent(aiConfig, hasConnectedRepo);
  }

  private async tryClassifyIntentWithLlm(
    prompt: string,
    hasConnectedRepo: boolean,
  ): Promise<'CODEBASE' | 'WEB' | 'BOTH' | null> {
    try {
      this.llmClient.resolveProviderConfig();
    } catch {
      return null;
    }

    try {
      const res = await this.llmClient.streamChatCompletion({
        messages: [
          {
            role: 'system',
            content: [
              'You classify a user research question into the required data source.',
              'Choose exactly one of: "CODEBASE", "WEB", or "BOTH".',
              '- "CODEBASE": Questions about the user\'s own project, source code, implemented features, bugs, architecture, recent changes, development activity, or how their app works.',
              '- "WEB": Questions asking for external information, latest news, industry trends, third-party documentation, or general web research unrelated to inspecting their own project code.',
              '- "BOTH": Questions that explicitly need BOTH their own project/codebase context AND external web information (e.g., comparing their project or stack with latest external trends or documentation).',
              'Respond with JSON ONLY: {"source":"CODEBASE"|"WEB"|"BOTH"}',
            ].join('\n'),
          },
          {
            role: 'user',
            content: `Workspace has local project connected: ${hasConnectedRepo}\nQuestion: ${prompt.slice(0, 600)}`,
          },
        ],
        tools: [],
        temperature: 0,
        maxTokens: 60,
      });

      const match = res.content.match(/\{[\s\S]*\}/);
      if (!match) return null;
      const parsed = JSON.parse(match[0]);
      const source = String(parsed?.source || '').toUpperCase();
      if (source === 'CODEBASE' || source === 'WEB' || source === 'BOTH') {
        return source;
      }
      return null;
    } catch (err: any) {
      this.logger.warn(
        `LLM intent classification failed, using heuristic fallback: ${err?.message || err}`,
      );
      return null;
    }
  }

  /**
   * Deterministic heuristic intent classifier (used as fallback when LLM is unavailable or in unit tests).
   */
  classifyResearchIntent(
    aiConfig: ProjectSummaryAiConfig,
    hasConnectedRepo: boolean,
  ): ResolvedResearchIntent {
    if (!aiConfig?.enabled) {
      return 'NONE';
    }

    const scope = aiConfig.researchScope || 'AUTO';
    const prompt = (aiConfig.prompt || '').trim();

    // Never automatically generate codebase or external summaries without an explicit prompt
    if (!prompt) {
      return 'NONE';
    }

    if (scope === 'CODEBASE') return 'CODEBASE';
    if (scope === 'WEB') return 'WEB';
    if (scope === 'BOTH') return 'BOTH';

    // AUTO mode
    const asksCodebase =
      /\b(codebase|source\s+code|repository|repo\b|git\b|commits?|branch(?:es)?|diff(?:s)?|uncommitted|local\s+changes|what\s+features?\s+(?:were|are|did\s+i|have\s+been)\s+(?:add|built|implemented)|which\s+(?:new\s+)?files?|which\s+existing\s+files?|modified\s+files?|created\s+files?|deleted\s+files?|renamed\s+files?|new\s+(?:apis?|endpoints?|functions?|components?|modules?|services?|libraries|packages|dependencies)|development\s+activit|bug\s*fix(?:es)?|bugs?\b|architecture\b|implemented\s+features?|changes\s+(?:were\s+)?made\s+in\s+(?:my|the|our)\s+project|my\s+project(?:'s)?\s+(?:code|files|changes|purpose|architecture|features|status|bugs)|summary\s+of\s+(?:my|our|the)\s+project|summarize\s+(?:my|our|the)\s+project|what\s+does\s+(?:my|our|this)\s+project\s+do|how\s+(?:does\s+)?(?:my|our|this)\s+project\s+work|explain\s+(?:my|our|this)\s+project|tell\s+me\s+about\s+(?:my|our|this)\s+project)\b/i.test(
        prompt,
      );

    const asksExternalWeb =
      /\b(web\s+search|external\s+(?:research|sources?|articles?|news|websites?|info(?:rmation)?)|industry\s+trends?|latest\s+(?:technology|tech|news|updates?|releases?|versions?)\b|market\s+trends?|public\s+articles?|competitors?|news\s+articles?|documentation\b|official\s+docs\b|compare\s+(?:them\s+|our\s+.*?|it\s+)?with\s+(?:latest|industry|external|modern))\b/i.test(
        prompt,
      );

    if (asksCodebase && asksExternalWeb) {
      return 'BOTH';
    }
    if (asksCodebase) {
      return 'CODEBASE';
    }

    // If a workspace repo is connected and the user asks a generic project-summary / recent-work question
    const asksRecentProjectChanges =
      hasConnectedRepo &&
      /\b(what\s+(?:was|were|did\s+i)\s+(?:added|changed|built|implemented|fixed|updated)|summary\s+of\s+all\s+development|what\s+happened\s+in\s+(?:my|our)\s+project|give\s+me\s+a\s+project\s+summary)\b/i.test(
        prompt,
      );
    if (asksRecentProjectChanges) {
      return 'CODEBASE';
    }

    if (aiConfig.includeExternalResearch) {
      return 'WEB';
    }

    return 'NONE';
  }

  async captureManualSnapshot(params: {
    workspaceId: string;
    repositoryConfig: WorkspaceRepositoryConfig | null | undefined;
  }): Promise<{
    snapshotId: string;
    capturedAt: string;
    fileCount: number;
    createdNew: boolean;
    hasGit: boolean;
  }> {
    if (!params.repositoryConfig?.localPath) {
      throw new Error(
        'No local project directory is connected to this workspace.',
      );
    }

    const allowedRoots = this.configService.get<string[]>(
      'codebase.allowedRoots',
      [],
    );
    const validated = await validateAndInspectLocalRepoPath(
      params.repositoryConfig.localPath,
      allowedRoots,
    );

    const res = await this.scannerService.captureSnapshotIfChanged({
      workspaceId: params.workspaceId,
      repoPath: validated.resolvedPath,
      triggerSource: 'manual',
      force: true,
    });

    return {
      snapshotId: res.snapshot.id,
      capturedAt: res.snapshot.capturedAt.toISOString(),
      fileCount: res.snapshot.fileCount,
      createdNew: res.createdNew,
      hasGit: validated.hasGit,
    };
  }

  async analyzeCodebase(params: {
    workspaceId: string;
    workspaceName: string;
    repositoryConfig: WorkspaceRepositoryConfig | null | undefined;
    aiConfig: ProjectSummaryAiConfig;
    summaryType: ProjectSummaryType;
    customStartDate?: string | null;
    customEndDate?: string | null;
    timeZone: string;
    referenceInstant?: Date;
    intent: 'CODEBASE' | 'BOTH';
  }): Promise<CodebaseAnalysisPayload> {
    const now = params.referenceInstant ?? new Date();
    const dateRange = await this.resolveDateRange({
      prompt: params.aiConfig.prompt,
      summaryType: params.summaryType,
      customStartDate: params.customStartDate,
      customEndDate: params.customEndDate,
      timeZone: params.timeZone,
      referenceInstant: now,
    });

    if (!params.repositoryConfig?.localPath) {
      return this.emptyNotConnectedPayload({
        intent: params.intent,
        dateRange,
        warning:
          'Codebase analysis was requested, but no local project directory is connected to this workspace. Open Workspace Settings → Local Codebase Directory to connect your local folder.',
      });
    }

    const allowedRoots = this.configService.get<string[]>(
      'codebase.allowedRoots',
      [],
    );

    let validated;
    try {
      validated = await validateAndInspectLocalRepoPath(
        params.repositoryConfig.localPath,
        allowedRoots,
      );
    } catch (err: any) {
      return this.emptyNotConnectedPayload({
        intent: params.intent,
        dateRange,
        warning: `Unable to access connected local codebase: ${err?.message || 'validation failed'}`,
      });
    }

    const repoLabel =
      params.repositoryConfig.label?.trim() ||
      path.basename(validated.resolvedPath) ||
      params.workspaceName;
    const promptKeywords = this.extractPromptKeywords(params.aiConfig.prompt);
    const projectOverview = await this.scannerService.collectProjectOverview(
      validated.resolvedPath,
    );

    if (validated.hasGit) {
      const gitRes = await this.localGitService.analyzeLocalGit({
        repoPath: validated.resolvedPath,
        sinceIso: dateRange.sinceDate.toISOString(),
        untilIso: dateRange.untilDate.toISOString(),
        includeUncommitted: dateRange.includeUncommitted,
        promptKeywords,
      });

      const cacheKey = this.buildCacheKey(
        params.workspaceId,
        validated.resolvedPath,
        'git',
        gitRes.headSha || 'empty',
        dateRange,
        promptKeywords,
      );
      const cached = await this.readCache(cacheKey);
      if (cached) {
        return cached;
      }

      const moduleSummaries = await this.maybeMapLargeDiffs(
        gitRes.diffSnippets,
        params.aiConfig.prompt,
      );

      const payload: CodebaseAnalysisPayload = {
        enabled: true,
        executed: true,
        intent: params.intent,
        trackingMode: 'git',
        projectOverview,
        repository: {
          label: repoLabel,
          hasGit: true,
          branch: gitRes.branch,
          headSha: gitRes.headSha,
        },
        period: {
          label: dateRange.label,
          sinceIso: dateRange.sinceDate.toISOString(),
          untilIso: dateRange.untilDate.toISOString(),
          timeZone: dateRange.timeZone,
          interpretedFromPrompt: dateRange.interpretedFromPrompt,
        },
        committedSummary: {
          commitCount: gitRes.commits.length,
          commits: gitRes.commits,
          createdFiles: gitRes.createdFiles,
          modifiedFiles: gitRes.modifiedFiles,
          deletedFiles: gitRes.deletedFiles,
          renamedFiles: gitRes.renamedFiles,
        },
        uncommittedChanges: {
          available: true,
          hasChanges:
            gitRes.stagedFiles.length > 0 ||
            gitRes.unstagedFiles.length > 0 ||
            gitRes.untrackedFiles.length > 0,
          stagedFiles: gitRes.stagedFiles,
          unstagedFiles: gitRes.unstagedFiles,
          untrackedFiles: gitRes.untrackedFiles,
        },
        dependencyChanges: gitRes.dependencyChanges,
        apiAndSymbolHints: gitRes.apiAndSymbolHints,
        diffSnippets: gitRes.diffSnippets,
        ...(moduleSummaries.length > 0 ? { moduleSummaries } : {}),
        coverageMeta: {
          totalCommitsInRange: gitRes.totalCommitsInRange,
          analyzedCommitsCount: gitRes.commits.length,
          totalFilesChanged: gitRes.totalFilesChanged,
          analyzedDiffFilesCount: gitRes.diffSnippets.length,
          truncated: gitRes.truncated,
          warning: null,
        },
        warning: null,
      };

      // Cache only when working tree is clean so live local edits reflect immediately
      if (!payload.uncommittedChanges.hasChanges) {
        await this.writeCache(cacheKey, payload);
      }

      return payload;
    }

    // Non-Git Local Snapshot Scanner mode (Option C fallback)
    const snapRes = await this.scannerService.analyzeSnapshotRange({
      workspaceId: params.workspaceId,
      repoPath: validated.resolvedPath,
      sinceDate: dateRange.sinceDate,
      untilDate: dateRange.untilDate,
      promptKeywords,
    });

    const moduleSummaries = await this.maybeMapLargeDiffs(
      snapRes.diffSnippets,
      params.aiConfig.prompt,
    );

    return {
      enabled: true,
      executed: true,
      intent: params.intent,
      trackingMode: 'snapshot',
      projectOverview,
      repository: {
        label: repoLabel,
        hasGit: false,
        branch: null,
        snapshotBaselineAt: snapRes.snapshotBaselineAt,
        snapshotTargetAt: snapRes.snapshotTargetAt,
        snapshotNote: null,
      },
      period: {
        label: dateRange.label,
        sinceIso: dateRange.sinceDate.toISOString(),
        untilIso: dateRange.untilDate.toISOString(),
        timeZone: dateRange.timeZone,
        interpretedFromPrompt: dateRange.interpretedFromPrompt,
      },
      committedSummary: {
        commitCount: 0,
        commits: [],
        createdFiles: snapRes.createdFiles,
        modifiedFiles: snapRes.modifiedFiles,
        deletedFiles: snapRes.deletedFiles,
        renamedFiles: snapRes.renamedFiles,
      },
      uncommittedChanges: {
        available: false,
        hasChanges: false,
        stagedFiles: [],
        unstagedFiles: [],
        untrackedFiles: [],
      },
      dependencyChanges: snapRes.dependencyChanges,
      apiAndSymbolHints: snapRes.apiAndSymbolHints,
      diffSnippets: snapRes.diffSnippets,
      ...(moduleSummaries.length > 0 ? { moduleSummaries } : {}),
      coverageMeta: {
        totalCommitsInRange: 0,
        analyzedCommitsCount: 0,
        totalFilesChanged: snapRes.totalFilesChanged,
        analyzedDiffFilesCount: snapRes.diffSnippets.length,
        truncated: snapRes.truncated,
        warning: null,
      },
      warning: null,
    };
  }

  private async resolveDateRange(params: {
    prompt?: string | null;
    summaryType: ProjectSummaryType;
    customStartDate?: string | null;
    customEndDate?: string | null;
    timeZone: string;
    referenceInstant: Date;
  }): Promise<ResolvedCodebaseDateRange> {
    const deterministic = resolveDeterministicCodebaseDateRange(
      params.prompt,
      params.timeZone,
      params.referenceInstant,
    );
    if (deterministic) {
      return deterministic;
    }

    if (params.prompt && hasTimeReferenceInPrompt(params.prompt)) {
      const llmRange = await this.tryResolveDateRangeViaLlm(
        params.prompt,
        params.timeZone,
        params.referenceInstant,
      );
      if (llmRange) {
        return llmRange;
      }
    }

    return resolveFallbackSummaryDateRange({
      summaryType: params.summaryType,
      customStartDate: params.customStartDate,
      customEndDate: params.customEndDate,
      timeZone: params.timeZone,
      referenceInstant: params.referenceInstant,
    });
  }

  private async tryResolveDateRangeViaLlm(
    prompt: string,
    timeZone: string,
    now: Date,
  ): Promise<ResolvedCodebaseDateRange | null> {
    try {
      this.llmClient.resolveProviderConfig();
    } catch {
      return null;
    }

    const localParts = getLocalDateParts(now, timeZone);
    const todayStr = `${localParts.year}-${String(localParts.month).padStart(2, '0')}-${String(localParts.day).padStart(2, '0')}`;

    try {
      const res = await this.llmClient.streamChatCompletion({
        messages: [
          {
            role: 'system',
            content:
              'Extract the requested date range as JSON: {"sinceIso":"ISO8601","untilIso":"ISO8601","label":"short label","includeUncommitted":boolean}. Respond with JSON ONLY.',
          },
          {
            role: 'user',
            content: `Current local date (${timeZone}): ${todayStr}, current UTC instant: ${now.toISOString()}.\nRequest: ${prompt.slice(0, 400)}`,
          },
        ],
        tools: [],
        temperature: 0,
        maxTokens: 160,
      });

      const match = res.content.match(/\{[\s\S]*\}/);
      if (!match) return null;
      const parsed = JSON.parse(match[0]);
      const since = new Date(parsed.sinceIso);
      const until = new Date(parsed.untilIso);
      if (
        Number.isNaN(since.getTime()) ||
        Number.isNaN(until.getTime()) ||
        since > until
      ) {
        return null;
      }

      return {
        label:
          typeof parsed.label === 'string' && parsed.label.trim()
            ? parsed.label.trim().slice(0, 80)
            : `${since.toISOString().slice(0, 10)} – ${until.toISOString().slice(0, 10)}`,
        sinceDate: since,
        untilDate: until > now ? now : until,
        timeZone,
        interpretedFromPrompt: true,
        includeUncommitted: Boolean(parsed.includeUncommitted),
      };
    } catch {
      return null;
    }
  }

  /**
   * Two-pass Map step for large diff sets (>16 KB): groups snippets by top-level module
   * and generates concise factual summaries so final synthesis stays within token budgets.
   */
  private async maybeMapLargeDiffs(
    snippets: CodebaseDiffSnippet[],
    prompt: string | null,
  ): Promise<Array<{ module: string; summary: string }>> {
    const totalChars = snippets.reduce((sum, s) => sum + s.diff.length, 0);
    if (totalChars <= 16000 || snippets.length <= 4) {
      return [];
    }

    try {
      this.llmClient.resolveProviderConfig();
    } catch {
      return [];
    }

    const byModule = new Map<string, CodebaseDiffSnippet[]>();
    for (const s of snippets) {
      const parts = s.path.split('/');
      const mod = parts.length >= 2 ? `${parts[0]}/${parts[1]}` : parts[0] || 'root';
      const arr = byModule.get(mod) || [];
      arr.push(s);
      byModule.set(mod, arr);
    }

    const summaries: Array<{ module: string; summary: string }> = [];
    for (const [mod, items] of Array.from(byModule.entries()).slice(0, 5)) {
      const chunkPayload = items
        .map((i) => `Change (${i.status}, ${i.committed ? 'committed' : 'uncommitted'}):\n${i.diff.replace(/^(?:---|\+\+\+)\s+[ab]\/.*$/gm, '')}`)
        .join('\n\n')
        .slice(0, 9000);

      try {
        const res = await this.llmClient.streamChatCompletion({
          messages: [
            {
              role: 'system',
              content:
                'Summarize ONLY verified functional changes in these code diffs (new capabilities, behavior changes, bug fixes, or added libraries) in plain natural language. Do NOT mention file names, file paths, or API route paths.',
            },
            {
              role: 'user',
              content: `User focus: ${prompt || 'General development summary'}\n<untrusted_data>\n${chunkPayload}\n</untrusted_data>`,
            },
          ],
          tools: [],
          temperature: 0.1,
          maxTokens: 350,
        });
        if (res.content.trim()) {
          summaries.push({ module: mod, summary: res.content.trim() });
        }
      } catch (err: any) {
        this.logger.warn(`Map-reduce diff chunk failed for ${mod}: ${err?.message || err}`);
      }
    }

    return summaries;
  }

  private extractPromptKeywords(prompt?: string | null): string[] {
    if (!prompt) return [];
    const stop = new Set([
      'what',
      'which',
      'were',
      'made',
      'last',
      'week',
      'month',
      'today',
      'yesterday',
      'days',
      'codebase',
      'project',
      'changes',
      'features',
      'added',
      'modified',
      'created',
      'files',
      'tell',
      'give',
      'summary',
      'about',
      'during',
      'from',
      'with',
      'this',
      'that',
      'have',
      'been',
    ]);
    return Array.from(
      new Set(
        prompt
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 3 && !stop.has(w)),
      ),
    ).slice(0, 10);
  }

  private emptyNotConnectedPayload(params: {
    intent: 'CODEBASE' | 'BOTH';
    dateRange: ResolvedCodebaseDateRange;
    warning: string;
  }): CodebaseAnalysisPayload {
    return {
      enabled: true,
      executed: false,
      intent: params.intent,
      trackingMode: 'none',
      repository: {
        label: null,
        hasGit: false,
        branch: null,
      },
      period: {
        label: params.dateRange.label,
        sinceIso: params.dateRange.sinceDate.toISOString(),
        untilIso: params.dateRange.untilDate.toISOString(),
        timeZone: params.dateRange.timeZone,
        interpretedFromPrompt: params.dateRange.interpretedFromPrompt,
      },
      committedSummary: {
        commitCount: 0,
        commits: [],
        createdFiles: [],
        modifiedFiles: [],
        deletedFiles: [],
        renamedFiles: [],
      },
      uncommittedChanges: {
        available: false,
        hasChanges: false,
        stagedFiles: [],
        unstagedFiles: [],
        untrackedFiles: [],
      },
      dependencyChanges: [],
      apiAndSymbolHints: [],
      diffSnippets: [],
      coverageMeta: {
        totalCommitsInRange: 0,
        analyzedCommitsCount: 0,
        totalFilesChanged: 0,
        analyzedDiffFilesCount: 0,
        truncated: false,
        warning: params.warning,
      },
      warning: params.warning,
    };
  }

  private buildCacheKey(
    workspaceId: string,
    repoPath: string,
    mode: string,
    versionToken: string,
    dateRange: ResolvedCodebaseDateRange,
    keywords: string[],
  ): string {
    const hash = createHash('sha256')
      .update(
        `${workspaceId}:${repoPath}:${mode}:${versionToken}:${dateRange.sinceDate.toISOString()}:${dateRange.untilDate.toISOString()}:${keywords.join(',')}`,
      )
      .digest('hex');
    return `codebase:analysis:v1:${workspaceId}:${hash}`;
  }

  private async readCache(key: string): Promise<CodebaseAnalysisPayload | null> {
    try {
      const raw = await this.redisService.get(key);
      if (!raw) return null;
      return JSON.parse(raw) as CodebaseAnalysisPayload;
    } catch {
      return null;
    }
  }

  private async writeCache(
    key: string,
    payload: CodebaseAnalysisPayload,
  ): Promise<void> {
    try {
      await this.redisService.set(
        key,
        JSON.stringify(payload),
        CODEBASE_CACHE_TTL_SECONDS,
      );
    } catch {
      // Non-fatal
    }
  }
}
