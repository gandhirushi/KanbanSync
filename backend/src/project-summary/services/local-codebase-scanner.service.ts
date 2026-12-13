import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { LessThan, LessThanOrEqual, MoreThanOrEqual, Between, Repository } from 'typeorm';
import * as zlib from 'zlib';
import {
  CodebaseSnapshotEntity,
  CodebaseSnapshotTriggerSource,
} from '../entities/codebase-snapshot.entity';
import { CodebaseSnapshotFileEntity } from '../entities/codebase-snapshot-file.entity';
import {
  CodebaseApiHint,
  CodebaseDependencyChange,
  CodebaseDiffSnippet,
  CodebaseFileChange,
  CodebaseProjectOverview,
} from '../interfaces/project-summary.interface';
import {
  computeUnifiedDiff,
  extractCodeSignalsFromDiff,
  isExcludedDirectory,
  isExcludedFile,
  isLikelyTextBuffer,
  sanitizeCodeText,
} from '../utils/diff-sanitizer.util';

interface ScannedLocalFile {
  relativePath: string;
  sha256: string;
  sizeBytes: number;
  mtimeMs: number;
  isText: boolean;
  textContent: string | null;
}

export interface LocalSnapshotAnalysisResult {
  createdFiles: CodebaseFileChange[];
  modifiedFiles: CodebaseFileChange[];
  deletedFiles: CodebaseFileChange[];
  renamedFiles: CodebaseFileChange[];
  diffSnippets: CodebaseDiffSnippet[];
  dependencyChanges: CodebaseDependencyChange[];
  apiAndSymbolHints: CodebaseApiHint[];
  totalFilesChanged: number;
  snapshotBaselineAt: string | null;
  snapshotTargetAt: string | null;
  snapshotNote: string | null;
  truncated: boolean;
}

@Injectable()
export class LocalCodebaseScannerService {
  private readonly logger = new Logger(LocalCodebaseScannerService.name);

  constructor(
    @InjectRepository(CodebaseSnapshotEntity)
    private readonly snapshotRepo: Repository<CodebaseSnapshotEntity>,
    @InjectRepository(CodebaseSnapshotFileEntity)
    private readonly snapshotFileRepo: Repository<CodebaseSnapshotFileEntity>,
    private readonly configService: ConfigService,
  ) {}

  computeRootPathHash(repoPath: string): string {
    return createHash('sha256').update(path.resolve(repoPath)).digest('hex');
  }

  /**
   * Builds a high-level, human-readable overview of a local project (purpose, tech stack,
   * functional areas, and architecture) without exposing raw file trees or endpoint lists.
   */
  async collectProjectOverview(repoPath: string): Promise<CodebaseProjectOverview> {
    const maxFiles = this.configService.get<number>('codebase.maxFiles', 4000);
    let projectName: string | null = null;
    let projectDescription: string | null = null;
    let readmeExcerpt: string | null = null;
    const techSet = new Set<string>();
    const areaSet = new Set<string>();
    let hasBackend = false;
    let hasFrontend = false;
    let hasDocker = false;
    let totalSourceFiles = 0;

    // 1. Inspect README.md (bounded & sanitized, stripping directory-tree code blocks)
    for (const readmeName of ['README.md', 'readme.md', 'Readme.md']) {
      const readmePath = path.join(repoPath, readmeName);
      if (fs.existsSync(readmePath)) {
        try {
          const raw = await fs.promises.readFile(readmePath, 'utf8');
          const withoutTrees = raw
            .replace(/```[\s\S]*?```/g, ' ')
            .replace(/\s+\n/g, '\n')
            .trim();
          readmeExcerpt = sanitizeCodeText(withoutTrees).slice(0, 2400) || null;
        } catch {
          // Ignore unreadable README
        }
        break;
      }
    }

    // 2. Inspect manifests for project name, description, and technologies
    const manifestCandidates = [
      path.join(repoPath, 'package.json'),
      path.join(repoPath, 'backend', 'package.json'),
      path.join(repoPath, 'frontend', 'package.json'),
      path.join(repoPath, 'client', 'package.json'),
      path.join(repoPath, 'server', 'package.json'),
    ];

    const depToTech: Array<[RegExp, string]> = [
      [/^@nestjs\/core$/, 'NestJS'],
      [/^next$/, 'Next.js'],
      [/^react$/, 'React'],
      [/^typeorm$/, 'TypeORM'],
      [/^prisma$|^@prisma\/client$/, 'Prisma'],
      [/^pg$/, 'PostgreSQL'],
      [/^mongoose$|^mongodb$/, 'MongoDB'],
      [/^ioredis$|^redis$/, 'Redis'],
      [/^bullmq$/, 'BullMQ'],
      [/^socket\.io/, 'Socket.IO'],
      [/^tailwindcss$/, 'Tailwind CSS'],
      [/^typescript$/, 'TypeScript'],
      [/^express$/, 'Express'],
      [/^fastify$/, 'Fastify'],
      [/^openai$/, 'OpenAI / LLM SDK'],
      [/^@tanstack\/react-query$/, 'TanStack Query'],
      [/^@dnd-kit\//, 'Drag-and-Drop UI (dnd-kit)'],
      [/^recharts$/, 'Charts & Analytics (Recharts)'],
      [/^pdfkit$/, 'PDF Report Generation'],
      [/^nodemailer$/, 'Email Delivery (Nodemailer)'],
      [/^zod$/, 'Zod Schema Validation'],
    ];

    for (const manifestPath of manifestCandidates) {
      if (!fs.existsSync(manifestPath)) continue;
      try {
        const raw = await fs.promises.readFile(manifestPath, 'utf8');
        const pkg = JSON.parse(raw);
        if (!projectName && typeof pkg.name === 'string' && pkg.name.trim()) {
          projectName = pkg.name.trim();
        }
        if (
          !projectDescription &&
          typeof pkg.description === 'string' &&
          pkg.description.trim()
        ) {
          projectDescription = sanitizeCodeText(pkg.description.trim());
        }
        const allDeps = {
          ...(pkg.dependencies || {}),
          ...(pkg.devDependencies || {}),
        };
        for (const depName of Object.keys(allDeps)) {
          for (const [pattern, label] of depToTech) {
            if (pattern.test(depName)) {
              techSet.add(label);
            }
          }
        }
      } catch {
        // Ignore invalid manifest
      }
    }

    if (fs.existsSync(path.join(repoPath, 'requirements.txt')) || fs.existsSync(path.join(repoPath, 'pyproject.toml'))) {
      techSet.add('Python');
    }
    if (fs.existsSync(path.join(repoPath, 'docker-compose.yml')) || fs.existsSync(path.join(repoPath, 'Dockerfile'))) {
      hasDocker = true;
      techSet.add('Docker');
    }

    // 3. Walk top-level structure (max depth 4) to identify high-level functional domains
    const domainMatchers: Array<[RegExp, string]> = [
      [/^(auth|login|register|jwt)$/i, 'User authentication, registration, and role-based access control'],
      [/^(users?|profile)$/i, 'User profile and account management'],
      [/^(workspaces?)$/i, 'Multi-tenant team workspaces and membership roles'],
      [/^(boards?|columns?|tasks?|kanban)$/i, 'Collaborative Kanban boards, columns, and task workflows (including list, table, and calendar views)'],
      [/^(comments?)$/i, 'Task comments and team @mention discussions'],
      [/^(activity[-_]?logs?|audit)$/i, 'Activity logging and audit trails'],
      [/^(notifications?)$/i, 'Due-date reminders and real-time notifications'],
      [/^(reports?)$/i, 'Productivity analytics, reports, snapshots, and PDF/email sharing'],
      [/^(automations?)$/i, 'Scheduled workflow automations and background job execution'],
      [/^(ai[-_]?assistant)$/i, 'Conversational AI assistant with workspace context and actions'],
      [/^(project[-_]?summary)$/i, 'AI-driven project summaries, custom analytics scripts, and research'],
      [/^(websocket|presence|realtime)$/i, 'Real-time multi-user synchronization and live presence'],
      [/^(health)$/i, 'Service health monitoring'],
    ];

    const walkDomains = async (dir: string, depth: number): Promise<void> => {
      if (depth > 4 || totalSourceFiles >= maxFiles) return;
      let entries: fs.Dirent[];
      try {
        entries = await fs.promises.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }

      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) {
          if (isExcludedDirectory(entry.name)) continue;
          const lower = entry.name.toLowerCase();
          if (lower === 'backend' || lower === 'server' || lower === 'api') hasBackend = true;
          if (lower === 'frontend' || lower === 'client' || lower === 'web') hasFrontend = true;
          for (const [re, desc] of domainMatchers) {
            if (re.test(entry.name)) {
              areaSet.add(desc);
            }
          }
          await walkDomains(path.join(dir, entry.name), depth + 1);
        } else if (entry.isFile()) {
          const rel = path.relative(repoPath, path.join(dir, entry.name)).replace(/\\/g, '/');
          if (!isExcludedFile(rel)) {
            totalSourceFiles += 1;
          }
        }
      }
    };

    await walkDomains(repoPath, 0);

    const archParts: string[] = [];
    if (hasBackend && hasFrontend) {
      archParts.push('Full-stack web application separated into a backend API service and a frontend web interface');
    } else if (hasBackend) {
      archParts.push('Backend service architecture');
    } else if (hasFrontend) {
      archParts.push('Frontend web application architecture');
    } else {
      archParts.push('Modular software application');
    }
    if (techSet.has('PostgreSQL') || techSet.has('Redis')) {
      archParts.push(
        `backed by ${[techSet.has('PostgreSQL') ? 'PostgreSQL' : null, techSet.has('Redis') ? 'Redis' : null].filter(Boolean).join(' and ')}`,
      );
    }
    if (techSet.has('Socket.IO')) {
      archParts.push('with real-time WebSocket communication');
    }
    if (hasDocker) {
      archParts.push('and Docker container orchestration');
    }

    return {
      projectName,
      projectDescription,
      readmeExcerpt,
      technologies: Array.from(techSet),
      functionalAreas: Array.from(areaSet),
      architectureSummary: `${archParts.join(' ')}.`,
      totalSourceFiles,
    };
  }

  /**
   * Scans the local directory tree (excluding node_modules, dist, .next, .env*, secrets, binaries)
   * and captures a new snapshot in PostgreSQL if the file tree changed since the latest snapshot.
   */
  async captureSnapshotIfChanged(params: {
    workspaceId: string;
    repoPath: string;
    triggerSource: CodebaseSnapshotTriggerSource;
    force?: boolean;
  }): Promise<{
    snapshot: CodebaseSnapshotEntity;
    createdNew: boolean;
    scannedFiles: ScannedLocalFile[];
    truncatedScan: boolean;
  }> {
    const rootPathHash = this.computeRootPathHash(params.repoPath);
    const { files, treeHash, totalBytes, truncatedScan } =
      await this.scanDirectory(params.repoPath);

    const latest = await this.snapshotRepo.findOne({
      where: { workspaceId: params.workspaceId, rootPathHash },
      order: { capturedAt: 'DESC' },
    });

    if (latest && latest.treeHash === treeHash && !params.force) {
      return {
        snapshot: latest,
        createdNew: false,
        scannedFiles: files,
        truncatedScan,
      };
    }

    const snapshot = await this.snapshotRepo.manager.transaction(
      async (manager) => {
        const created = manager.create(CodebaseSnapshotEntity, {
          workspaceId: params.workspaceId,
          rootPathHash,
          triggerSource: params.triggerSource,
          treeHash,
          fileCount: files.length,
          totalBytes: String(totalBytes),
          meta: {
            truncatedScan,
            textFilesStored: files.filter((f) => f.textContent !== null).length,
          },
        });
        const savedSnapshot = await manager.save(CodebaseSnapshotEntity, created);

        const batchSize = 200;
        for (let i = 0; i < files.length; i += batchSize) {
          const chunk = files.slice(i, i + batchSize).map((f) =>
            manager.create(CodebaseSnapshotFileEntity, {
              snapshotId: savedSnapshot.id,
              relativePath: f.relativePath,
              sha256: f.sha256,
              sizeBytes: f.sizeBytes,
              mtimeMs: String(Math.floor(f.mtimeMs)),
              isText: f.isText,
              compressedContent:
                f.textContent !== null
                  ? zlib
                      .gzipSync(Buffer.from(f.textContent, 'utf8'))
                      .toString('base64')
                  : null,
            }),
          );
          await manager.save(CodebaseSnapshotFileEntity, chunk);
        }

        return savedSnapshot;
      },
    );

    await this.pruneOldSnapshots(params.workspaceId, rootPathHash);

    return {
      snapshot,
      createdNew: true,
      scannedFiles: files,
      truncatedScan,
    };
  }

  /**
   * Compares snapshots across [sinceDate, untilDate] to detect created, modified,
   * deleted, and renamed files plus unified line diffs.
   * Falls back cleanly to mtime-based inspection on the initial baseline scan.
   */
  async analyzeSnapshotRange(params: {
    workspaceId: string;
    repoPath: string;
    sinceDate: Date;
    untilDate: Date;
    promptKeywords: string[];
  }): Promise<LocalSnapshotAnalysisResult> {
    const rootPathHash = this.computeRootPathHash(params.repoPath);
    const maxDiffBytes = this.configService.get<number>(
      'codebase.maxDiffBytes',
      51200,
    );

    // Ensure current state is captured as a snapshot
    const currentCapture = await this.captureSnapshotIfChanged({
      workspaceId: params.workspaceId,
      repoPath: params.repoPath,
      triggerSource: 'summary',
    });

    // Find target snapshot (latest <= untilDate, or current)
    const targetSnapshot =
      (await this.snapshotRepo.findOne({
        where: {
          workspaceId: params.workspaceId,
          rootPathHash,
          capturedAt: LessThanOrEqual(params.untilDate),
        },
        order: { capturedAt: 'DESC' },
      })) ?? currentCapture.snapshot;

    // Find baseline snapshot: prefer latest snapshot <= sinceDate;
    // otherwise earliest snapshot within [sinceDate, untilDate] older than target
    let baselineSnapshot = await this.snapshotRepo.findOne({
      where: {
        workspaceId: params.workspaceId,
        rootPathHash,
        capturedAt: LessThanOrEqual(params.sinceDate),
      },
      order: { capturedAt: 'DESC' },
    });

    if (!baselineSnapshot) {
      baselineSnapshot = await this.snapshotRepo.findOne({
        where: {
          workspaceId: params.workspaceId,
          rootPathHash,
          capturedAt: Between(params.sinceDate, targetSnapshot.capturedAt),
        },
        order: { capturedAt: 'ASC' },
      });
    }

    // Cold start: only 1 snapshot exists (just created now or unchanged baseline)
    if (!baselineSnapshot || baselineSnapshot.id === targetSnapshot.id) {
      return this.buildColdStartMtimeAnalysis({
        scannedFiles: currentCapture.scannedFiles,
        sinceDate: params.sinceDate,
        untilDate: params.untilDate,
        promptKeywords: params.promptKeywords,
        maxDiffBytes,
        snapshotAt: targetSnapshot.capturedAt.toISOString(),
        truncatedScan: currentCapture.truncatedScan,
      });
    }

    const [baselineFiles, targetFiles] = await Promise.all([
      this.snapshotFileRepo.find({ where: { snapshotId: baselineSnapshot.id } }),
      this.snapshotFileRepo.find({ where: { snapshotId: targetSnapshot.id } }),
    ]);

    const baselineByPath = new Map(
      baselineFiles.map((f) => [f.relativePath, f]),
    );
    const targetByPath = new Map(targetFiles.map((f) => [f.relativePath, f]));

    const unmatchedRemoved: CodebaseSnapshotFileEntity[] = [];
    const unmatchedAdded: CodebaseSnapshotFileEntity[] = [];
    const modifiedPairs: Array<{
      oldFile: CodebaseSnapshotFileEntity;
      newFile: CodebaseSnapshotFileEntity;
    }> = [];

    for (const [relPath, newFile] of targetByPath.entries()) {
      const oldFile = baselineByPath.get(relPath);
      if (!oldFile) {
        unmatchedAdded.push(newFile);
      } else if (oldFile.sha256 !== newFile.sha256) {
        modifiedPairs.push({ oldFile, newFile });
      }
    }

    for (const [relPath, oldFile] of baselineByPath.entries()) {
      if (!targetByPath.has(relPath)) {
        unmatchedRemoved.push(oldFile);
      }
    }

    // Rename detection via identical SHA-256 content hash
    const removedByHash = new Map<string, CodebaseSnapshotFileEntity[]>();
    for (const r of unmatchedRemoved) {
      const list = removedByHash.get(r.sha256) || [];
      list.push(r);
      removedByHash.set(r.sha256, list);
    }

    const renamedFiles: CodebaseFileChange[] = [];
    const createdFiles: CodebaseFileChange[] = [];
    const deletedFiles: CodebaseFileChange[] = [];
    const renamedOldPaths = new Set<string>();

    for (const added of unmatchedAdded) {
      const candidates = removedByHash.get(added.sha256);
      if (candidates && candidates.length > 0) {
        const old = candidates.shift()!;
        renamedOldPaths.add(old.relativePath);
        renamedFiles.push({
          path: added.relativePath,
          previousPath: old.relativePath,
          status: 'renamed',
          additions: 0,
          deletions: 0,
          committed: false,
          modifiedAt: new Date(Number(added.mtimeMs)).toISOString(),
        });
      } else {
        createdFiles.push({
          path: added.relativePath,
          status: 'created',
          additions: 0,
          deletions: 0,
          committed: false,
          modifiedAt: new Date(Number(added.mtimeMs)).toISOString(),
        });
      }
    }

    for (const r of unmatchedRemoved) {
      if (!renamedOldPaths.has(r.relativePath)) {
        deletedFiles.push({
          path: r.relativePath,
          status: 'deleted',
          additions: 0,
          deletions: 0,
          committed: false,
          modifiedAt: new Date(Number(r.mtimeMs)).toISOString(),
        });
      }
    }

    const modifiedFiles: CodebaseFileChange[] = modifiedPairs.map(
      ({ newFile }) => ({
        path: newFile.relativePath,
        status: 'modified',
        additions: 0,
        deletions: 0,
        committed: false,
        modifiedAt: new Date(Number(newFile.mtimeMs)).toISOString(),
      }),
    );

    const diffSnippets: CodebaseDiffSnippet[] = [];
    const dependencyChanges: CodebaseDependencyChange[] = [];
    const apiAndSymbolHints: CodebaseApiHint[] = [];
    let usedBytes = 0;
    let truncated = currentCapture.truncatedScan;

    // Diff modified files (prioritized by relevance)
    const pairByPath = new Map(
      modifiedPairs.map((p) => [p.newFile.relativePath, p]),
    );
    const rankedModified = this.rankByKeywords(
      modifiedFiles,
      params.promptKeywords,
    );

    for (const mod of rankedModified.slice(0, 18)) {
      if (usedBytes >= maxDiffBytes * 0.7) {
        truncated = true;
        break;
      }
      const pair = pairByPath.get(mod.path);
      if (!pair) continue;
      const oldText = this.decompressContent(pair.oldFile.compressedContent);
      const newText = this.decompressContent(pair.newFile.compressedContent);
      if (oldText === null || newText === null) continue;

      const diffRes = computeUnifiedDiff(mod.path, oldText, newText);
      if (!diffRes.diff) continue;

      mod.additions = diffRes.additions;
      mod.deletions = diffRes.deletions;
      usedBytes += Buffer.byteLength(diffRes.diff, 'utf8');
      if (diffRes.truncated) truncated = true;

      diffSnippets.push({
        path: mod.path,
        status: 'modified',
        committed: false,
        diff: diffRes.diff,
        truncated: diffRes.truncated,
      });

      const signals = extractCodeSignalsFromDiff(mod.path, diffRes.diff);
      dependencyChanges.push(...signals.dependencies);
      apiAndSymbolHints.push(...signals.apiHints);
    }

    // Preview newly created files
    const rankedCreated = this.rankByKeywords(createdFiles, params.promptKeywords);
    for (const created of rankedCreated.slice(0, 10)) {
      if (usedBytes >= maxDiffBytes) {
        truncated = true;
        break;
      }
      const fileEntity = targetByPath.get(created.path);
      const text = fileEntity
        ? this.decompressContent(fileEntity.compressedContent)
        : null;
      if (!text) continue;

      const lines = text.replace(/\r\n/g, '\n').split('\n');
      const preview = lines.slice(0, 70).map((l) => `+${l}`);
      created.additions = lines.length;
      const diffText = sanitizeCodeText(
        `--- /dev/null\n+++ b/${created.path}\n@@ -0,0 +1,${preview.length} @@\n${preview.join('\n')}${lines.length > 70 ? '\n... [file preview truncated]' : ''}`,
      );
      usedBytes += Buffer.byteLength(diffText, 'utf8');

      diffSnippets.push({
        path: created.path,
        status: 'created',
        committed: false,
        diff: diffText,
        truncated: lines.length > 70,
      });

      const signals = extractCodeSignalsFromDiff(created.path, diffText);
      dependencyChanges.push(...signals.dependencies);
      apiAndSymbolHints.push(...signals.apiHints);
    }

    return {
      createdFiles,
      modifiedFiles,
      deletedFiles,
      renamedFiles,
      diffSnippets,
      dependencyChanges,
      apiAndSymbolHints,
      totalFilesChanged:
        createdFiles.length +
        modifiedFiles.length +
        deletedFiles.length +
        renamedFiles.length,
      snapshotBaselineAt: baselineSnapshot.capturedAt.toISOString(),
      snapshotTargetAt: targetSnapshot.capturedAt.toISOString(),
      snapshotNote: `Compared local snapshot from ${baselineSnapshot.capturedAt.toISOString()} against ${targetSnapshot.capturedAt.toISOString()} (non-Git snapshot mode).`,
      truncated,
    };
  }

  private buildColdStartMtimeAnalysis(params: {
    scannedFiles: ScannedLocalFile[];
    sinceDate: Date;
    untilDate: Date;
    promptKeywords: string[];
    maxDiffBytes: number;
    snapshotAt: string;
    truncatedScan: boolean;
  }): LocalSnapshotAnalysisResult {
    const sinceMs = params.sinceDate.getTime();
    const untilMs = params.untilDate.getTime();

    const recentlyModified = params.scannedFiles.filter(
      (f) => f.mtimeMs >= sinceMs && f.mtimeMs <= untilMs,
    );

    const modifiedFiles: CodebaseFileChange[] = recentlyModified.map((f) => ({
      path: f.relativePath,
      status: 'modified',
      additions: 0,
      deletions: 0,
      committed: false,
      modifiedAt: new Date(f.mtimeMs).toISOString(),
    }));

    const diffSnippets: CodebaseDiffSnippet[] = [];
    const dependencyChanges: CodebaseDependencyChange[] = [];
    const apiAndSymbolHints: CodebaseApiHint[] = [];
    let usedBytes = 0;
    let truncated = params.truncatedScan;

    const fileByPath = new Map(
      recentlyModified.map((f) => [f.relativePath, f]),
    );
    const ranked = this.rankByKeywords(modifiedFiles, params.promptKeywords);

    for (const item of ranked.slice(0, 14)) {
      if (usedBytes >= params.maxDiffBytes) {
        truncated = true;
        break;
      }
      const scanned = fileByPath.get(item.path);
      if (!scanned?.textContent) continue;

      const lines = scanned.textContent.replace(/\r\n/g, '\n').split('\n');
      const preview = lines.slice(0, 65).map((l) => `+${l}`);
      const snippet = sanitizeCodeText(
        `// Current file snapshot (modified ${item.modifiedAt}) — ${item.path}\n${preview.join('\n')}${lines.length > 65 ? '\n... [preview truncated]' : ''}`,
      );
      usedBytes += Buffer.byteLength(snippet, 'utf8');

      diffSnippets.push({
        path: item.path,
        status: 'modified',
        committed: false,
        diff: snippet,
        truncated: lines.length > 65,
      });

      const syntheticDiff = preview.join('\n');
      const signals = extractCodeSignalsFromDiff(item.path, syntheticDiff);
      apiAndSymbolHints.push(...signals.apiHints);
    }

    return {
      createdFiles: [],
      modifiedFiles,
      deletedFiles: [],
      renamedFiles: [],
      diffSnippets,
      dependencyChanges,
      apiAndSymbolHints,
      totalFilesChanged: modifiedFiles.length,
      snapshotBaselineAt: params.snapshotAt,
      snapshotTargetAt: params.snapshotAt,
      snapshotNote:
        'Initial baseline snapshot captured (no prior Git history or earlier snapshot existed yet). Detected recently touched files via filesystem timestamps; subsequent snapshots will provide exact line-level diffs, creations, deletions, and renames.',
      truncated,
    };
  }

  private async scanDirectory(repoPath: string): Promise<{
    files: ScannedLocalFile[];
    treeHash: string;
    totalBytes: number;
    truncatedScan: boolean;
  }> {
    const maxFiles = this.configService.get<number>('codebase.maxFiles', 4000);
    const maxSnapshotFileBytes = this.configService.get<number>(
      'codebase.maxSnapshotFileBytes',
      204800,
    );

    const files: ScannedLocalFile[] = [];
    let totalBytes = 0;
    let truncatedScan = false;

    const walk = async (currentDir: string): Promise<void> => {
      if (files.length >= maxFiles) {
        truncatedScan = true;
        return;
      }

      let entries: fs.Dirent[];
      try {
        entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
      } catch {
        return;
      }

      entries.sort((a, b) => a.name.localeCompare(b.name));

      for (const entry of entries) {
        if (files.length >= maxFiles) {
          truncatedScan = true;
          return;
        }
        if (entry.isSymbolicLink()) continue;

        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          if (isExcludedDirectory(entry.name)) continue;
          await walk(fullPath);
          continue;
        }

        if (!entry.isFile()) continue;

        const relativePath = path
          .relative(repoPath, fullPath)
          .replace(/\\/g, '/');
        if (!relativePath || isExcludedFile(relativePath)) continue;

        try {
          const stat = await fs.promises.stat(fullPath);
          totalBytes += stat.size;

          if (stat.size <= maxSnapshotFileBytes) {
            const buf = await fs.promises.readFile(fullPath);
            const sha256 = createHash('sha256').update(buf).digest('hex');
            const isText = isLikelyTextBuffer(buf);
            files.push({
              relativePath,
              sha256,
              sizeBytes: stat.size,
              mtimeMs: stat.mtimeMs,
              isText,
              textContent: isText ? sanitizeCodeText(buf.toString('utf8')) : null,
            });
          } else {
            // Large file: hash metadata only without storing full content
            const sha256 = createHash('sha256')
              .update(`${relativePath}:${stat.size}:${Math.floor(stat.mtimeMs)}`)
              .digest('hex');
            files.push({
              relativePath,
              sha256,
              sizeBytes: stat.size,
              mtimeMs: stat.mtimeMs,
              isText: false,
              textContent: null,
            });
          }
        } catch {
          // Skip unreadable file
        }
      }
    };

    await walk(repoPath);

    const treeHasher = createHash('sha256');
    for (const f of files) {
      treeHasher.update(`${f.relativePath}:${f.sha256}\n`);
    }

    return {
      files,
      treeHash: treeHasher.digest('hex'),
      totalBytes,
      truncatedScan,
    };
  }

  private decompressContent(compressedBase64: string | null): string | null {
    if (!compressedBase64) return null;
    try {
      const buf = zlib.gunzipSync(Buffer.from(compressedBase64, 'base64'));
      return buf.toString('utf8');
    } catch {
      return null;
    }
  }

  private rankByKeywords(
    files: CodebaseFileChange[],
    keywords: string[],
  ): CodebaseFileChange[] {
    return [...files].sort((a, b) => {
      const score = (f: CodebaseFileChange) => {
        let s = 0;
        const lower = f.path.toLowerCase();
        if (lower.endsWith('package.json') || lower.endsWith('requirements.txt')) {
          s += 200;
        }
        if (
          lower.includes('controller') ||
          lower.includes('route') ||
          lower.includes('service') ||
          lower.includes('page.tsx')
        ) {
          s += 70;
        }
        for (const kw of keywords) {
          if (kw.length >= 3 && lower.includes(kw)) s += 110;
        }
        return s;
      };
      return score(b) - score(a);
    });
  }

  private async pruneOldSnapshots(
    workspaceId: string,
    rootPathHash: string,
  ): Promise<void> {
    try {
      const retentionDays = this.configService.get<number>(
        'codebase.snapshotRetentionDays',
        60,
      );
      const cutoff = new Date(Date.now() - retentionDays * 86400 * 1000);
      const count = await this.snapshotRepo.count({
        where: { workspaceId, rootPathHash },
      });
      if (count <= 5) return;

      const old = await this.snapshotRepo.find({
        where: {
          workspaceId,
          rootPathHash,
          capturedAt: LessThan(cutoff),
        },
        order: { capturedAt: 'ASC' },
        take: Math.max(0, count - 5),
      });
      if (old.length > 0) {
        await this.snapshotRepo.remove(old);
      }
    } catch (err: any) {
      this.logger.warn(`Failed pruning old codebase snapshots: ${err?.message || err}`);
    }
  }
}

