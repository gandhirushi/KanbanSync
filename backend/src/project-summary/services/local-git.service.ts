import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';
import {
  CodebaseApiHint,
  CodebaseCommitInfo,
  CodebaseDependencyChange,
  CodebaseDiffSnippet,
  CodebaseFileChange,
  CodebaseFileStatus,
} from '../interfaces/project-summary.interface';
import {
  extractCodeSignalsFromDiff,
  isExcludedFile,
  isLikelyTextBuffer,
  sanitizeCodeText,
} from '../utils/diff-sanitizer.util';

const execFileAsync = promisify(execFile);

export interface LocalGitAnalysisResult {
  branch: string | null;
  headSha: string | null;
  commits: CodebaseCommitInfo[];
  createdFiles: CodebaseFileChange[];
  modifiedFiles: CodebaseFileChange[];
  deletedFiles: CodebaseFileChange[];
  renamedFiles: CodebaseFileChange[];
  stagedFiles: CodebaseFileChange[];
  unstagedFiles: CodebaseFileChange[];
  untrackedFiles: CodebaseFileChange[];
  diffSnippets: CodebaseDiffSnippet[];
  dependencyChanges: CodebaseDependencyChange[];
  apiAndSymbolHints: CodebaseApiHint[];
  totalCommitsInRange: number;
  totalFilesChanged: number;
  truncated: boolean;
  warning: string | null;
}

interface ParsedCommitFile {
  path: string;
  previousPath?: string | null;
  status: CodebaseFileStatus;
  additions: number;
  deletions: number;
}

interface ParsedCommitBlock {
  hash: string;
  shortHash: string;
  authorName: string;
  timestamp: string;
  subject: string;
  body: string | null;
  files: ParsedCommitFile[];
}

const COMMIT_RECORD_MARKER = '<<<KANBAN_GIT_COMMIT>>>';
const COMMIT_FIELD_SEP = '\x1f';

@Injectable()
export class LocalGitService {
  private readonly logger = new Logger(LocalGitService.name);

  constructor(private readonly configService: ConfigService) {}

  async isGitRepository(repoPath: string): Promise<boolean> {
    if (!fs.existsSync(path.join(repoPath, '.git'))) {
      return false;
    }
    try {
      const out = await this.runGit(repoPath, [
        'rev-parse',
        '--is-inside-work-tree',
      ]);
      return out.trim() === 'true';
    } catch {
      return false;
    }
  }

  async analyzeLocalGit(params: {
    repoPath: string;
    sinceIso: string;
    untilIso: string;
    includeUncommitted: boolean;
    promptKeywords: string[];
  }): Promise<LocalGitAnalysisResult> {
    const maxDiffBytes = this.configService.get<number>(
      'codebase.maxDiffBytes',
      51200,
    );

    const [branch, headSha] = await Promise.all([
      this.getCurrentBranch(params.repoPath),
      this.getHeadSha(params.repoPath),
    ]);

    if (!headSha) {
      // Initialized git repo with 0 commits yet: still inspect uncommitted/untracked files
      const uncommitted = params.includeUncommitted
        ? await this.collectUncommittedChanges(
            params.repoPath,
            params.promptKeywords,
            maxDiffBytes,
          )
        : {
            stagedFiles: [],
            unstagedFiles: [],
            untrackedFiles: [],
            diffSnippets: [],
            dependencyChanges: [],
            apiAndSymbolHints: [],
            truncated: false,
          };

      return {
        branch,
        headSha: null,
        commits: [],
        createdFiles: [],
        modifiedFiles: [],
        deletedFiles: [],
        renamedFiles: [],
        stagedFiles: uncommitted.stagedFiles,
        unstagedFiles: uncommitted.unstagedFiles,
        untrackedFiles: uncommitted.untrackedFiles,
        diffSnippets: uncommitted.diffSnippets,
        dependencyChanges: uncommitted.dependencyChanges,
        apiAndSymbolHints: uncommitted.apiAndSymbolHints,
        totalCommitsInRange: 0,
        totalFilesChanged:
          uncommitted.stagedFiles.length +
          uncommitted.unstagedFiles.length +
          uncommitted.untrackedFiles.length,
        truncated: uncommitted.truncated,
        warning:
          'Local Git repository has no commits yet; showing uncommitted working-tree files.',
      };
    }

    const logFormat = `${COMMIT_RECORD_MARKER}%H${COMMIT_FIELD_SEP}%h${COMMIT_FIELD_SEP}%an${COMMIT_FIELD_SEP}%aI${COMMIT_FIELD_SEP}%s${COMMIT_FIELD_SEP}%b${COMMIT_FIELD_SEP}`;

    const [nameStatusRaw, numstatRaw] = await Promise.all([
      this.runGit(params.repoPath, [
        'log',
        `--since=${params.sinceIso}`,
        `--until=${params.untilIso}`,
        '--date=iso-strict',
        '-M',
        '--name-status',
        '--max-count=100',
        `--format=${logFormat}`,
      ]),
      this.runGit(params.repoPath, [
        'log',
        `--since=${params.sinceIso}`,
        `--until=${params.untilIso}`,
        '--date=iso-strict',
        '-M',
        '--numstat',
        '--max-count=100',
        `--format=${logFormat}`,
      ]),
    ]);

    const parsedCommits = this.parseLogOutputs(nameStatusRaw, numstatRaw);

    const commits: CodebaseCommitInfo[] = parsedCommits.map((c) => ({
      hash: c.hash,
      shortHash: c.shortHash,
      authorName: c.authorName,
      timestamp: c.timestamp,
      subject: sanitizeCodeText(c.subject),
      body: c.body ? sanitizeCodeText(c.body) : null,
      filesCount: c.files.length,
    }));

    // Aggregate per-file status across commits in chronological order (oldest -> newest)
    const fileMap = new Map<string, CodebaseFileChange>();
    const chronological = [...parsedCommits].reverse();
    for (const commit of chronological) {
      for (const f of commit.files) {
        if (isExcludedFile(f.path)) continue;
        const existing = fileMap.get(f.path);
        if (!existing) {
          fileMap.set(f.path, {
            path: f.path,
            previousPath: f.previousPath ?? null,
            status: f.status,
            additions: f.additions,
            deletions: f.deletions,
            committed: true,
            modifiedAt: commit.timestamp,
          });
        } else {
          existing.additions += f.additions;
          existing.deletions += f.deletions;
          existing.modifiedAt = commit.timestamp;
          if (existing.status === 'created' && f.status === 'deleted') {
            existing.status = 'deleted';
          } else if (existing.status !== 'created') {
            existing.status = f.status;
          }
          if (f.previousPath) {
            existing.previousPath = f.previousPath;
          }
        }
      }
    }

    const createdFiles: CodebaseFileChange[] = [];
    const modifiedFiles: CodebaseFileChange[] = [];
    const deletedFiles: CodebaseFileChange[] = [];
    const renamedFiles: CodebaseFileChange[] = [];

    for (const entry of fileMap.values()) {
      if (entry.status === 'created') createdFiles.push(entry);
      else if (entry.status === 'deleted') deletedFiles.push(entry);
      else if (entry.status === 'renamed') renamedFiles.push(entry);
      else modifiedFiles.push(entry);
    }

    // Rank committed files for selective diff extraction
    const rankedCommittedFiles = this.rankFilesForDiff(
      Array.from(fileMap.values()),
      params.promptKeywords,
    );

    const diffSnippets: CodebaseDiffSnippet[] = [];
    const dependencyChanges: CodebaseDependencyChange[] = [];
    const apiAndSymbolHints: CodebaseApiHint[] = [];
    let usedDiffBytes = 0;
    let truncated = parsedCommits.length >= 100;

    if (parsedCommits.length > 0 && rankedCommittedFiles.length > 0) {
      const oldestHash = parsedCommits[parsedCommits.length - 1].hash;
      const newestHash = parsedCommits[0].hash;
      const baseRef = await this.resolveParentOrEmptyTree(
        params.repoPath,
        oldestHash,
      );

      for (const file of rankedCommittedFiles.slice(0, 24)) {
        if (usedDiffBytes >= maxDiffBytes * 0.72) {
          truncated = true;
          break;
        }
        try {
          const rawPatch = await this.runGit(params.repoPath, [
            'diff',
            '-M',
            '-U3',
            '--no-color',
            baseRef,
            newestHash,
            '--',
            file.path,
            ...(file.previousPath ? [file.previousPath] : []),
          ]);
          const trimmedPatch = this.boundPatch(
            sanitizeCodeText(rawPatch),
            4200,
          );
          if (!trimmedPatch.text) continue;

          usedDiffBytes += Buffer.byteLength(trimmedPatch.text, 'utf8');
          diffSnippets.push({
            path: file.path,
            status: file.status,
            committed: true,
            diff: trimmedPatch.text,
            truncated: trimmedPatch.truncated,
          });

          const signals = extractCodeSignalsFromDiff(
            file.path,
            trimmedPatch.text,
          );
          dependencyChanges.push(...signals.dependencies);
          apiAndSymbolHints.push(...signals.apiHints);
        } catch {
          // Skip unreadable individual file diff
        }
      }
    }

    // Uncommitted working-tree inspection (strictly separated)
    let stagedFiles: CodebaseFileChange[] = [];
    let unstagedFiles: CodebaseFileChange[] = [];
    let untrackedFiles: CodebaseFileChange[] = [];

    if (params.includeUncommitted) {
      const remainingBudget = Math.max(8192, maxDiffBytes - usedDiffBytes);
      const uncommitted = await this.collectUncommittedChanges(
        params.repoPath,
        params.promptKeywords,
        remainingBudget,
      );
      stagedFiles = uncommitted.stagedFiles;
      unstagedFiles = uncommitted.unstagedFiles;
      untrackedFiles = uncommitted.untrackedFiles;
      diffSnippets.push(...uncommitted.diffSnippets);
      dependencyChanges.push(...uncommitted.dependencyChanges);
      apiAndSymbolHints.push(...uncommitted.apiAndSymbolHints);
      if (uncommitted.truncated) truncated = true;
    }

    const totalFilesChanged =
      fileMap.size +
      stagedFiles.length +
      unstagedFiles.length +
      untrackedFiles.length;

    return {
      branch,
      headSha,
      commits,
      createdFiles,
      modifiedFiles,
      deletedFiles,
      renamedFiles,
      stagedFiles,
      unstagedFiles,
      untrackedFiles,
      diffSnippets,
      dependencyChanges: this.dedupeDependencies(dependencyChanges),
      apiAndSymbolHints: this.dedupeApiHints(apiAndSymbolHints),
      totalCommitsInRange: parsedCommits.length,
      totalFilesChanged,
      truncated,
      warning: null,
    };
  }

  private async collectUncommittedChanges(
    repoPath: string,
    promptKeywords: string[],
    budgetBytes: number,
  ): Promise<{
    stagedFiles: CodebaseFileChange[];
    unstagedFiles: CodebaseFileChange[];
    untrackedFiles: CodebaseFileChange[];
    diffSnippets: CodebaseDiffSnippet[];
    dependencyChanges: CodebaseDependencyChange[];
    apiAndSymbolHints: CodebaseApiHint[];
    truncated: boolean;
  }> {
    const statusRaw = await this.runGit(repoPath, [
      'status',
      '--porcelain=v1',
      '-uall',
    ]);

    const stagedFiles: CodebaseFileChange[] = [];
    const unstagedFiles: CodebaseFileChange[] = [];
    const untrackedFiles: CodebaseFileChange[] = [];

    for (const line of statusRaw.split(/\r?\n/)) {
      if (!line || line.length < 4) continue;
      const x = line[0];
      const y = line[1];
      let filePath = line.slice(3).trim();
      let previousPath: string | null = null;

      if (filePath.includes(' -> ')) {
        const parts = filePath.split(' -> ');
        previousPath = this.unquoteGitPath(parts[0]);
        filePath = this.unquoteGitPath(parts[1]);
      } else {
        filePath = this.unquoteGitPath(filePath);
      }

      if (isExcludedFile(filePath)) continue;

      if (x === '?' && y === '?') {
        untrackedFiles.push({
          path: filePath,
          status: 'created',
          additions: 0,
          deletions: 0,
          committed: false,
        });
        continue;
      }

      if (x !== ' ' && x !== '?') {
        stagedFiles.push({
          path: filePath,
          previousPath,
          status: this.mapGitStatusCode(x),
          additions: 0,
          deletions: 0,
          committed: false,
        });
      }

      if (y !== ' ' && y !== '?') {
        unstagedFiles.push({
          path: filePath,
          previousPath,
          status: this.mapGitStatusCode(y),
          additions: 0,
          deletions: 0,
          committed: false,
        });
      }
    }

    const diffSnippets: CodebaseDiffSnippet[] = [];
    const dependencyChanges: CodebaseDependencyChange[] = [];
    const apiAndSymbolHints: CodebaseApiHint[] = [];
    let usedBytes = 0;
    let truncated = false;

    // Staged diffs
    for (const f of this.rankFilesForDiff(stagedFiles, promptKeywords).slice(0, 10)) {
      if (usedBytes >= budgetBytes) {
        truncated = true;
        break;
      }
      try {
        const raw = await this.runGit(repoPath, [
          'diff',
          '--cached',
          '-U3',
          '--no-color',
          '--',
          f.path,
        ]);
        const bounded = this.boundPatch(sanitizeCodeText(raw), 3200);
        if (!bounded.text) continue;
        usedBytes += Buffer.byteLength(bounded.text, 'utf8');
        diffSnippets.push({
          path: f.path,
          status: f.status,
          committed: false,
          diff: bounded.text,
          truncated: bounded.truncated,
        });
        const signals = extractCodeSignalsFromDiff(f.path, bounded.text);
        dependencyChanges.push(...signals.dependencies);
        apiAndSymbolHints.push(...signals.apiHints);
      } catch {
        // Ignore single file error
      }
    }

    // Unstaged diffs
    for (const f of this.rankFilesForDiff(unstagedFiles, promptKeywords).slice(0, 10)) {
      if (usedBytes >= budgetBytes) {
        truncated = true;
        break;
      }
      try {
        const raw = await this.runGit(repoPath, [
          'diff',
          '-U3',
          '--no-color',
          '--',
          f.path,
        ]);
        const bounded = this.boundPatch(sanitizeCodeText(raw), 3200);
        if (!bounded.text) continue;
        usedBytes += Buffer.byteLength(bounded.text, 'utf8');
        diffSnippets.push({
          path: f.path,
          status: f.status,
          committed: false,
          diff: bounded.text,
          truncated: bounded.truncated,
        });
        const signals = extractCodeSignalsFromDiff(f.path, bounded.text);
        dependencyChanges.push(...signals.dependencies);
        apiAndSymbolHints.push(...signals.apiHints);
      } catch {
        // Ignore single file error
      }
    }

    // Bounded preview of newly created untracked files
    for (const f of this.rankFilesForDiff(untrackedFiles, promptKeywords).slice(0, 6)) {
      if (usedBytes >= budgetBytes) {
        truncated = true;
        break;
      }
      try {
        const abs = path.resolve(repoPath, f.path);
        const buf = await fs.promises.readFile(abs);
        if (!isLikelyTextBuffer(buf)) continue;
        const previewLines = buf
          .toString('utf8')
          .replace(/\r\n/g, '\n')
          .split('\n')
          .slice(0, 60)
          .map((l) => `+${l}`);
        f.additions = previewLines.length;
        const syntheticDiff = sanitizeCodeText(
          `--- /dev/null\n+++ b/${f.path}\n@@ -0,0 +1,${previewLines.length} @@\n${previewLines.join('\n')}`,
        );
        const bounded = this.boundPatch(syntheticDiff, 2600);
        usedBytes += Buffer.byteLength(bounded.text, 'utf8');
        diffSnippets.push({
          path: f.path,
          status: 'created',
          committed: false,
          diff: bounded.text,
          truncated: bounded.truncated,
        });
        const signals = extractCodeSignalsFromDiff(f.path, bounded.text);
        dependencyChanges.push(...signals.dependencies);
        apiAndSymbolHints.push(...signals.apiHints);
      } catch {
        // Ignore unreadable untracked file
      }
    }

    return {
      stagedFiles,
      unstagedFiles,
      untrackedFiles,
      diffSnippets,
      dependencyChanges,
      apiAndSymbolHints,
      truncated,
    };
  }

  private parseLogOutputs(
    nameStatusRaw: string,
    numstatRaw: string,
  ): ParsedCommitBlock[] {
    const numstatByCommit = new Map<
      string,
      Map<string, { additions: number; deletions: number }>
    >();

    for (const block of numstatRaw.split(COMMIT_RECORD_MARKER).filter(Boolean)) {
      const parts = block.split(COMMIT_FIELD_SEP);
      if (parts.length < 7) continue;
      const hash = parts[0].trim();
      const bodyLines = parts.slice(6).join(COMMIT_FIELD_SEP).trim().split(/\r?\n/);
      const statsMap = new Map<string, { additions: number; deletions: number }>();

      for (const line of bodyLines) {
        const m = line.match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
        if (!m) continue;
        const adds = m[1] === '-' ? 0 : parseInt(m[1], 10);
        const dels = m[2] === '-' ? 0 : parseInt(m[2], 10);
        const rawPath = this.normalizeGitRenameTarget(m[3].trim());
        statsMap.set(rawPath, { additions: adds, deletions: dels });
      }
      numstatByCommit.set(hash, statsMap);
    }

    const commits: ParsedCommitBlock[] = [];
    for (const block of nameStatusRaw.split(COMMIT_RECORD_MARKER).filter(Boolean)) {
      const parts = block.split(COMMIT_FIELD_SEP);
      if (parts.length < 7) continue;

      const hash = parts[0].trim();
      const shortHash = parts[1].trim();
      const authorName = parts[2].trim();
      const timestamp = parts[3].trim();
      const subject = parts[4].trim();
      const body = parts[5].trim() || null;
      const fileLines = parts
        .slice(6)
        .join(COMMIT_FIELD_SEP)
        .trim()
        .split(/\r?\n/)
        .filter(Boolean);

      const statsMap = numstatByCommit.get(hash);
      const files: ParsedCommitFile[] = [];

      for (const line of fileLines) {
        const cols = line.split('\t');
        if (cols.length < 2) continue;
        const code = cols[0].trim();
        const status = this.mapGitStatusCode(code[0]);

        let filePath: string;
        let previousPath: string | null = null;
        if ((code.startsWith('R') || code.startsWith('C')) && cols.length >= 3) {
          previousPath = this.unquoteGitPath(cols[1].trim());
          filePath = this.unquoteGitPath(cols[2].trim());
        } else {
          filePath = this.unquoteGitPath(cols[1].trim());
        }

        const stat = statsMap?.get(filePath) ?? { additions: 0, deletions: 0 };
        files.push({
          path: filePath,
          previousPath,
          status,
          additions: stat.additions,
          deletions: stat.deletions,
        });
      }

      commits.push({
        hash,
        shortHash,
        authorName,
        timestamp,
        subject,
        body,
        files,
      });
    }

    return commits;
  }

  private normalizeGitRenameTarget(raw: string): string {
    // Handles git numstat rename notation e.g. "src/{old.ts => new.ts}" or "old.ts => new.ts"
    const braceRename = raw.match(/^(.*)\{([^}]*)\s=>\s([^}]*)\}(.*)$/);
    if (braceRename) {
      return `${braceRename[1]}${braceRename[3]}${braceRename[4]}`.replace(
        /\/+/g,
        '/',
      );
    }
    if (raw.includes(' => ')) {
      return raw.split(' => ')[1].trim();
    }
    return this.unquoteGitPath(raw);
  }

  private unquoteGitPath(p: string): string {
    const trimmed = p.trim();
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
    return trimmed;
  }

  private mapGitStatusCode(code: string): CodebaseFileStatus {
    switch (code.toUpperCase()) {
      case 'A':
        return 'created';
      case 'D':
        return 'deleted';
      case 'R':
        return 'renamed';
      default:
        return 'modified';
    }
  }

  private rankFilesForDiff(
    files: CodebaseFileChange[],
    keywords: string[],
  ): CodebaseFileChange[] {
    return [...files].sort((a, b) => {
      const scoreA = this.scoreFileRelevance(a, keywords);
      const scoreB = this.scoreFileRelevance(b, keywords);
      return scoreB - scoreA;
    });
  }

  private scoreFileRelevance(
    file: CodebaseFileChange,
    keywords: string[],
  ): number {
    let score = Math.min(file.additions + file.deletions, 400);
    const lower = file.path.toLowerCase();
    if (lower.endsWith('package.json') || lower.endsWith('requirements.txt')) {
      score += 250;
    }
    if (
      lower.includes('controller') ||
      lower.includes('route') ||
      lower.includes('service') ||
      lower.includes('page.tsx')
    ) {
      score += 80;
    }
    if (file.status === 'created') score += 60;
    for (const kw of keywords) {
      if (kw.length >= 3 && lower.includes(kw)) {
        score += 120;
      }
    }
    return score;
  }

  private boundPatch(
    raw: string,
    maxChars: number,
  ): { text: string; truncated: boolean } {
    const trimmed = raw.trim();
    if (!trimmed) return { text: '', truncated: false };
    if (trimmed.length <= maxChars) {
      return { text: trimmed, truncated: false };
    }
    return {
      text: `${trimmed.slice(0, maxChars)}\n... [patch truncated]`,
      truncated: true,
    };
  }

  private dedupeDependencies(
    items: CodebaseDependencyChange[],
  ): CodebaseDependencyChange[] {
    const seen = new Set<string>();
    const out: CodebaseDependencyChange[] = [];
    for (const item of items) {
      const key = `${item.manifest}:${item.packageName}:${item.changeType}:${item.newVersion || ''}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(item);
      }
    }
    return out;
  }

  private dedupeApiHints(items: CodebaseApiHint[]): CodebaseApiHint[] {
    const seen = new Set<string>();
    const out: CodebaseApiHint[] = [];
    for (const item of items) {
      const key = `${item.file}:${item.method || ''}:${item.routeOrSymbol}`;
      if (!seen.has(key) && out.length < 40) {
        seen.add(key);
        out.push(item);
      }
    }
    return out;
  }

  private async getCurrentBranch(repoPath: string): Promise<string | null> {
    try {
      const out = await this.runGit(repoPath, [
        'rev-parse',
        '--abbrev-ref',
        'HEAD',
      ]);
      return out.trim() || null;
    } catch {
      return null;
    }
  }

  private async getHeadSha(repoPath: string): Promise<string | null> {
    try {
      const out = await this.runGit(repoPath, ['rev-parse', 'HEAD']);
      return out.trim() || null;
    } catch {
      return null;
    }
  }

  private async resolveParentOrEmptyTree(
    repoPath: string,
    commitHash: string,
  ): Promise<string> {
    try {
      const parent = await this.runGit(repoPath, [
        'rev-parse',
        `${commitHash}^`,
      ]);
      return parent.trim();
    } catch {
      // Root commit: compare against Git's empty tree hash
      const emptyTree = await this.runGit(repoPath, [
        'hash-object',
        '-t',
        'tree',
        '/dev/null',
      ]);
      return emptyTree.trim();
    }
  }

  private async runGit(repoPath: string, args: string[]): Promise<string> {
    const timeoutMs = this.configService.get<number>(
      'codebase.gitTimeoutMs',
      10000,
    );
    const { stdout } = await execFileAsync('git', args, {
      cwd: repoPath,
      shell: false,
      timeout: timeoutMs,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    });
    return stdout;
  }
}
