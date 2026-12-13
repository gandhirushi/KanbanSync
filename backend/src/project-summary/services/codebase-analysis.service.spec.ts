import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { validateAndInspectLocalRepoPath } from '../../workspaces/utils/repo-path-validator.util';
import { resolveDeterministicCodebaseDateRange } from '../utils/codebase-date-range.util';
import {
  computeUnifiedDiff,
  extractCodeSignalsFromDiff,
  isExcludedFile,
  sanitizeCodeText,
} from '../utils/diff-sanitizer.util';
import { CodebaseAnalysisService } from './codebase-analysis.service';
import { LocalCodebaseScannerService } from './local-codebase-scanner.service';
import { LocalGitService } from './local-git.service';
import { ProjectSummaryAiService } from './project-summary-ai.service';
import { ProjectSummaryType } from '../interfaces/project-summary.interface';

describe('Local Codebase Analysis Suite', () => {
  describe('codebase-date-range.util', () => {
    const ref = new Date('2026-12-10T10:00:00.000Z');

    it('resolves "today", "yesterday", "last 7 days", "last week", "last month", and custom ranges', () => {
      const today = resolveDeterministicCodebaseDateRange(
        'What development activities happened in my codebase today?',
        'UTC',
        ref,
      );
      expect(today).not.toBeNull();
      expect(today!.sinceDate.toISOString()).toBe('2026-12-10T00:00:00.000Z');
      expect(today!.includeUncommitted).toBe(true);

      const yesterday = resolveDeterministicCodebaseDateRange(
        'What changed yesterday?',
        'UTC',
        ref,
      );
      expect(yesterday).not.toBeNull();
      expect(yesterday!.sinceDate.toISOString()).toBe('2026-12-09T00:00:00.000Z');
      expect(yesterday!.untilDate.toISOString()).toBe('2026-12-10T00:00:00.000Z');
      expect(yesterday!.includeUncommitted).toBe(false);

      const last7 = resolveDeterministicCodebaseDateRange(
        'What changes were made during the last 7 days?',
        'UTC',
        ref,
      );
      expect(last7).not.toBeNull();
      expect(last7!.sinceDate.toISOString()).toBe('2026-12-04T00:00:00.000Z');

      const lastWeek = resolveDeterministicCodebaseDateRange(
        'Check my codebase and tell me what features were added last week.',
        'UTC',
        ref,
      );
      expect(lastWeek).not.toBeNull();
      // Dec 10, 2026 is Thursday -> last week Mon..Sun is Nov 30..Dec 6 (until Dec 7 00:00Z)
      expect(lastWeek!.sinceDate.toISOString()).toBe('2026-11-30T00:00:00.000Z');
      expect(lastWeek!.untilDate.toISOString()).toBe('2026-12-07T00:00:00.000Z');

      const lastMonth = resolveDeterministicCodebaseDateRange(
        'Summary of all development activities during the last month.',
        'UTC',
        ref,
      );
      expect(lastMonth).not.toBeNull();
      expect(lastMonth!.sinceDate.toISOString()).toBe('2026-11-11T00:00:00.000Z');

      const custom = resolveDeterministicCodebaseDateRange(
        'Changes from 2026-12-01 to 2026-12-05',
        'UTC',
        ref,
      );
      expect(custom).not.toBeNull();
      expect(custom!.sinceDate.toISOString()).toBe('2026-12-01T00:00:00.000Z');
      expect(custom!.untilDate.toISOString()).toBe('2026-12-06T00:00:00.000Z');
    });
  });

  describe('diff-sanitizer.util', () => {
    it('excludes node_modules, build dirs, lockfiles, binaries, and .env secrets', () => {
      expect(isExcludedFile('node_modules/lodash/index.js')).toBe(true);
      expect(isExcludedFile('backend/dist/main.js')).toBe(true);
      expect(isExcludedFile('frontend/.next/cache/data.bin')).toBe(true);
      expect(isExcludedFile('package-lock.json')).toBe(true);
      expect(isExcludedFile('.env')).toBe(true);
      expect(isExcludedFile('backend/.env.production')).toBe(true);
      expect(isExcludedFile('certs/private.pem')).toBe(true);
      expect(isExcludedFile('.env.example')).toBe(false);
      expect(isExcludedFile('backend/src/project-summary/project-summary.service.ts')).toBe(
        false,
      );
    });

    it('scrubs API keys, JWTs, DB passwords, and private keys', () => {
      const dirty = [
        'OPENAI_API_KEY=sk-proj-1234567890abcdefghijklmnop',
        'GEMINI_API_KEY=AIzaSyDummyKey1234567890abcdef',
        'DATABASE_URL=postgres://kanban_user:supersecretpass@localhost:5433/kanban_db',
        'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.signature12345',
      ].join('\n');

      const cleaned = sanitizeCodeText(dirty);
      expect(cleaned).not.toContain('sk-proj-1234567890');
      expect(cleaned).not.toContain('AIzaSyDummyKey');
      expect(cleaned).not.toContain('supersecretpass');
      expect(cleaned).not.toContain('eyJhbGciOiJIUzI1NiI');
    });

    it('computes unified diffs and extracts dependency and API signals', () => {
      const pkgDiff = computeUnifiedDiff(
        'backend/package.json',
        '{\n  "dependencies": {\n    "zod": "^4.0.0"\n  }\n}',
        '{\n  "dependencies": {\n    "zod": "^4.6.7",\n    "pdfkit": "^0.15.2"\n  }\n}',
      );
      expect(pkgDiff.additions).toBeGreaterThan(0);
      const pkgSignals = extractCodeSignalsFromDiff(
        'backend/package.json',
        pkgDiff.diff,
      );
      expect(pkgSignals.dependencies).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            packageName: 'zod',
            changeType: 'updated',
          }),
          expect.objectContaining({
            packageName: 'pdfkit',
            changeType: 'added',
          }),
        ]),
      );

      const ctrlDiff = computeUnifiedDiff(
        'backend/src/tasks/tasks.controller.ts',
        'export class TasksController {}',
        "@Controller('tasks')\nexport class TasksController {\n  @Get('recent')\n  findRecent() {}\n}",
      );
      const apiSignals = extractCodeSignalsFromDiff(
        'backend/src/tasks/tasks.controller.ts',
        ctrlDiff.diff,
      );
      expect(apiSignals.apiHints).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ method: 'GET', routeOrSymbol: 'recent', kind: 'api' }),
          expect.objectContaining({ routeOrSymbol: 'TasksController', kind: 'class' }),
        ]),
      );
    });
  });

  describe('CodebaseAnalysisService.classifyResearchIntent', () => {
    const configMock = {
      get: jest.fn((key: string, def?: any) =>
        key === 'codebase.allowedRoots' ? [os.tmpdir()] : def,
      ),
    } as any;

    const svc = new CodebaseAnalysisService(
      configMock,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    it('routes codebase questions to CODEBASE without mixing web search', () => {
      expect(
        svc.classifyResearchIntent(
          {
            enabled: true,
            includeExternalResearch: true,
            researchScope: 'AUTO',
            prompt: 'Check my codebase and tell me what features were added last week.',
          },
          true,
        ),
      ).toBe('CODEBASE');
    });

    it('routes external industry trend questions to WEB without codebase analysis', () => {
      expect(
        svc.classifyResearchIntent(
          {
            enabled: true,
            includeExternalResearch: true,
            researchScope: 'AUTO',
            prompt: 'Find the latest NestJS and React industry trends.',
          },
          true,
        ),
      ).toBe('WEB');
    });

    it('routes "Give me a summary of my project" to CODEBASE and skips when prompt is empty', () => {
      expect(
        svc.classifyResearchIntent(
          {
            enabled: true,
            includeExternalResearch: true,
            researchScope: 'AUTO',
            prompt: 'Give me a summary of my project.',
          },
          true,
        ),
      ).toBe('CODEBASE');

      expect(
        svc.classifyResearchIntent(
          {
            enabled: true,
            includeExternalResearch: false,
            researchScope: 'CODEBASE',
            prompt: '',
          },
          true,
        ),
      ).toBe('NONE');
    });

    it('routes to BOTH only when explicitly requested', () => {
      expect(
        svc.classifyResearchIntent(
          {
            enabled: true,
            includeExternalResearch: true,
            researchScope: 'AUTO',
            prompt:
              'Check my codebase changes last week and compare them with latest industry trends.',
          },
          true,
        ),
      ).toBe('BOTH');
    });

    it('uses AI intent classifier in resolveResearchIntent and falls back to heuristics if AI is unavailable', async () => {
      const llmMock = {
        resolveProviderConfig: jest.fn().mockReturnValue({ provider: 'openai' }),
        streamChatCompletion: jest
          .fn()
          .mockResolvedValueOnce({ content: '{"source":"CODEBASE"}' })
          .mockResolvedValueOnce({ content: '{"source":"WEB"}' })
          .mockResolvedValueOnce({ content: '{"source":"BOTH"}' }),
      };

      const aiRouterSvc = new CodebaseAnalysisService(
        configMock,
        {} as any,
        {} as any,
        llmMock as any,
        {} as any,
      );

      await expect(
        aiRouterSvc.resolveResearchIntent(
          {
            enabled: true,
            includeExternalResearch: true,
            prompt: 'Are there any bugs in our authentication logic?',
          },
          true,
        ),
      ).resolves.toBe('CODEBASE');

      await expect(
        aiRouterSvc.resolveResearchIntent(
          {
            enabled: true,
            includeExternalResearch: true,
            prompt: 'What is new in TypeScript 5.8 release notes?',
          },
          true,
        ),
      ).resolves.toBe('WEB');

      await expect(
        aiRouterSvc.resolveResearchIntent(
          {
            enabled: true,
            includeExternalResearch: true,
            prompt: 'Compare our current stack with latest Next.js best practices.',
          },
          true,
        ),
      ).resolves.toBe('BOTH');

      // Fallback when LLM is unconfigured
      const unconfiguredSvc = new CodebaseAnalysisService(
        configMock,
        {} as any,
        {} as any,
        {
          resolveProviderConfig: jest.fn(() => {
            throw new Error('no key');
          }),
        } as any,
        {} as any,
      );
      await expect(
        unconfiguredSvc.resolveResearchIntent(
          {
            enabled: true,
            includeExternalResearch: true,
            prompt: 'Explain the architecture and bugs in my project.',
          },
          true,
        ),
      ).resolves.toBe('CODEBASE');
    });
  });

  describe('Repo Path Validation & Local Git + Snapshot Engines', () => {
    let tempDir: string;

    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kanban-codebase-test-'));
    });

    afterEach(() => {
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('enforces CODEBASE_ALLOWED_ROOTS allowlist', async () => {
      await expect(
        validateAndInspectLocalRepoPath(tempDir, [path.join(os.tmpdir(), 'nonexistent-root')]),
      ).rejects.toThrow();

      const ok = await validateAndInspectLocalRepoPath(tempDir, [os.tmpdir()]);
      expect(ok.hasGit).toBe(false);
      expect(ok.trackingMode).toBe('snapshot');
    });

    it('detects created, modified, deleted, renamed files in non-Git snapshot mode', async () => {
      // Seed initial files (including an excluded .env that must be ignored)
      fs.writeFileSync(path.join(tempDir, '.env'), 'JWT_SECRET=supersecretvalue123');
      fs.writeFileSync(path.join(tempDir, 'alpha.ts'), 'export function alpha() { return 1; }\n');
      fs.writeFileSync(path.join(tempDir, 'renameMe.ts'), 'export const stableToken = 42;\n');
      fs.writeFileSync(path.join(tempDir, 'deleteMe.ts'), 'export const old = true;\n');

      // In-memory mock TypeORM repositories for snapshots
      const snapshots: any[] = [];
      const snapshotFiles: any[] = [];
      let idCounter = 1;

      const makeRepoManager = () => ({
        create: (_entity: any, data: any) => ({ ...data }),
        save: async (_entity: any, data: any) => {
          if (Array.isArray(data)) {
            const saved = data.map((d) => ({ ...d, id: `f-${idCounter++}` }));
            snapshotFiles.push(...saved);
            return saved;
          }
          const saved = {
            ...data,
            id: `s-${idCounter++}`,
            capturedAt: data.capturedAt || new Date(),
          };
          snapshots.push(saved);
          return saved;
        },
      });

      const snapshotRepo = {
        manager: { transaction: async (cb: any) => cb(makeRepoManager()) },
        findOne: jest.fn(async ({ where, order }: any) => {
          let list = snapshots.filter(
            (s) =>
              s.workspaceId === where.workspaceId &&
              s.rootPathHash === where.rootPathHash,
          );
          if (where.capturedAt) {
            const op = where.capturedAt;
            if (op._type === 'lessThanOrEqual') {
              list = list.filter((s) => s.capturedAt <= op._value);
            } else if (op._type === 'between') {
              list = list.filter(
                (s) => s.capturedAt >= op._value[0] && s.capturedAt <= op._value[1],
              );
            }
          }
          list.sort((a, b) =>
            order?.capturedAt === 'DESC'
              ? b.capturedAt.getTime() - a.capturedAt.getTime()
              : a.capturedAt.getTime() - b.capturedAt.getTime(),
          );
          return list[0] ?? null;
        }),
        count: jest.fn(async () => snapshots.length),
        find: jest.fn(async () => []),
        remove: jest.fn(),
      } as any;

      const snapshotFileRepo = {
        find: jest.fn(async ({ where }: any) =>
          snapshotFiles.filter((f) => f.snapshotId === where.snapshotId),
        ),
      } as any;

      const configMock = {
        get: jest.fn((_k: string, def?: any) => def),
      } as any;

      const scanner = new LocalCodebaseScannerService(
        snapshotRepo,
        snapshotFileRepo,
        configMock,
      );

      const t1 = new Date('2026-12-03T10:00:00.000Z');
      const snap1 = await scanner.captureSnapshotIfChanged({
        workspaceId: 'ws-1',
        repoPath: tempDir,
        triggerSource: 'manual',
      });
      snap1.snapshot.capturedAt = t1;
      expect(snap1.createdNew).toBe(true);
      // .env must never be stored in snapshot
      expect(
        snapshotFiles.some((f) => f.relativePath === '.env'),
      ).toBe(false);

      // Mutate project files: modify alpha.ts, create beta.ts, rename renameMe.ts -> moved.ts, delete deleteMe.ts
      fs.writeFileSync(
        path.join(tempDir, 'alpha.ts'),
        'export function alpha() { return 2; }\nexport function addedFn() { return 3; }\n',
      );
      fs.writeFileSync(path.join(tempDir, 'beta.ts'), 'export function beta() { return true; }\n');
      fs.renameSync(
        path.join(tempDir, 'renameMe.ts'),
        path.join(tempDir, 'moved.ts'),
      );
      fs.unlinkSync(path.join(tempDir, 'deleteMe.ts'));

      const analysis = await scanner.analyzeSnapshotRange({
        workspaceId: 'ws-1',
        repoPath: tempDir,
        sinceDate: new Date('2026-12-04T00:00:00.000Z'),
        untilDate: new Date(Date.now() + 60000),
        promptKeywords: ['alpha', 'beta'],
      });

      expect(analysis.createdFiles.map((f) => f.path)).toEqual(['beta.ts']);
      expect(analysis.modifiedFiles.map((f) => f.path)).toEqual(['alpha.ts']);
      expect(analysis.deletedFiles.map((f) => f.path)).toEqual(['deleteMe.ts']);
      expect(analysis.renamedFiles).toEqual([
        expect.objectContaining({
          previousPath: 'renameMe.ts',
          path: 'moved.ts',
          status: 'renamed',
        }),
      ]);
      expect(
        analysis.diffSnippets.some(
          (d) => d.path === 'alpha.ts' && d.diff.includes('+export function addedFn()'),
        ),
      ).toBe(true);
    });

    it('reads local Git commits, diffs, and distinguishes uncommitted local changes', async () => {
      execFileSync('git', ['init'], { cwd: tempDir });
      execFileSync('git', ['config', 'user.email', 'dev@local.test'], { cwd: tempDir });
      execFileSync('git', ['config', 'user.name', 'Local Dev'], { cwd: tempDir });

      fs.writeFileSync(path.join(tempDir, 'app.ts'), 'export const v = 1;\n');
      execFileSync('git', ['add', 'app.ts'], { cwd: tempDir });
      execFileSync('git', ['commit', '-m', 'feat: initial app'], { cwd: tempDir });

      fs.writeFileSync(path.join(tempDir, 'app.ts'), 'export const v = 2;\n');
      fs.writeFileSync(path.join(tempDir, 'newFeature.ts'), 'export function hello() {}\n');

      const gitService = new LocalGitService({
        get: jest.fn((_k: string, def?: any) => def),
      } as any);

      expect(await gitService.isGitRepository(tempDir)).toBe(true);

      const res = await gitService.analyzeLocalGit({
        repoPath: tempDir,
        sinceIso: new Date(Date.now() - 86400000).toISOString(),
        untilIso: new Date(Date.now() + 60000).toISOString(),
        includeUncommitted: true,
        promptKeywords: ['app'],
      });

      expect(res.commits.length).toBe(1);
      expect(res.commits[0].subject).toBe('feat: initial app');
      expect(res.createdFiles.map((f) => f.path)).toEqual(['app.ts']);
      expect(res.unstagedFiles.map((f) => f.path)).toEqual(['app.ts']);
      expect(res.untrackedFiles.map((f) => f.path)).toEqual(['newFeature.ts']);
    });

    it('collects high-level project overview and omits file names/API routes from user-facing output', async () => {
      fs.writeFileSync(
        path.join(tempDir, 'README.md'),
        '# Team Tracker\nHelps teams organize tasks and track progress.\n',
      );
      fs.writeFileSync(
        path.join(tempDir, 'package.json'),
        JSON.stringify({
          name: 'team-tracker',
          description: 'Collaborative task management platform',
          dependencies: { '@nestjs/core': '^10.0.0', next: '^14.0.0', typeorm: '^0.3.20' },
        }),
      );
      fs.mkdirSync(path.join(tempDir, 'backend', 'src', 'auth'), { recursive: true });
      fs.mkdirSync(path.join(tempDir, 'frontend', 'src', 'boards'), { recursive: true });
      fs.writeFileSync(
        path.join(tempDir, 'backend', 'src', 'auth', 'auth.controller.ts'),
        "@Controller('auth')\nexport class AuthController {}\n",
      );

      const scanner = new LocalCodebaseScannerService(
        {} as any,
        {} as any,
        { get: jest.fn((_k: string, def?: any) => def) } as any,
      );
      const overview = await scanner.collectProjectOverview(tempDir);
      expect(overview.projectName).toBe('team-tracker');
      expect(overview.technologies).toEqual(
        expect.arrayContaining(['NestJS', 'Next.js', 'TypeORM']),
      );
      expect(overview.functionalAreas).toEqual(
        expect.arrayContaining([
          expect.stringContaining('authentication'),
          expect.stringContaining('Kanban boards'),
        ]),
      );

      let capturedPrompt = '';
      const llmMock = {
        resolveProviderConfig: jest.fn().mockReturnValue({ provider: 'openai' }),
        streamChatCompletion: jest.fn(async (opts: any) => {
          capturedPrompt = opts.messages.map((m: any) => m.content).join('\n');
          return {
            provider: 'openai',
            model: 'gpt-4o-mini',
            content: 'Team Tracker is a collaborative task management platform.',
            toolCalls: [],
            usage: { promptTokens: 100, completionTokens: 40, totalTokens: 140 },
          };
        }),
      };

      const aiSvc = new ProjectSummaryAiService(
        llmMock as any,
        { isConfigured: () => false } as any,
        { get: jest.fn().mockResolvedValue(null), getClient: jest.fn() } as any,
        { get: jest.fn().mockReturnValue(150000) } as any,
      );

      const synth = await aiSvc.synthesizeSummary({
        userId: 'u-1',
        title: 'Project Overview',
        internalData: {
          summaryType: ProjectSummaryType.WORKSPACE_OVERVIEW,
          hasInternalData: false,
          workspace: { id: 'ws-1', name: 'WS', slug: 'ws', description: null },
          board: null,
          period: {
            type: 'WEEKLY',
            label: 'This Week',
            startDate: '2026-12-07T00:00:00Z',
            endDate: '2026-12-11T00:00:00Z',
            timeZone: 'UTC',
          },
          counts: {},
          completedTasks: [],
          pendingTasks: [],
          overdueTasks: [],
          memberProductivity: [],
          observations: [],
        },
        scriptResult: null,
        externalResearch: null,
        aiConfig: {
          enabled: true,
          includeExternalResearch: false,
          researchScope: 'CODEBASE',
          prompt: 'Give me a summary of my project.',
        },
        codebaseAnalysis: {
          enabled: true,
          executed: true,
          intent: 'CODEBASE',
          trackingMode: 'snapshot',
          projectOverview: overview,
          repository: { label: 'team-tracker', hasGit: false, branch: null },
          period: {
            label: 'This Week',
            sinceIso: '2026-12-07T00:00:00Z',
            untilIso: '2026-12-11T00:00:00Z',
            timeZone: 'UTC',
            interpretedFromPrompt: false,
          },
          committedSummary: {
            commitCount: 0,
            commits: [],
            createdFiles: [
              {
                path: 'backend/src/auth/auth.controller.ts',
                status: 'created',
                additions: 10,
                deletions: 0,
                committed: false,
              },
            ],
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
          apiAndSymbolHints: [
            {
              file: 'backend/src/auth/auth.controller.ts',
              method: 'POST',
              routeOrSymbol: '/auth/login',
              kind: 'api',
            },
          ],
          diffSnippets: [],
          coverageMeta: {
            totalCommitsInRange: 0,
            analyzedCommitsCount: 0,
            totalFilesChanged: 1,
            analyzedDiffFilesCount: 0,
            truncated: false,
          },
        },
      });

      expect(synth.aiUsed).toBe(true);
      expect(capturedPrompt).not.toContain('backend/src/auth/auth.controller.ts');
      expect(capturedPrompt).not.toContain('/auth/login');
    });
  });
});
