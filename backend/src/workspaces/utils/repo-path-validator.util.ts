import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface ValidatedLocalRepoResult {
  resolvedPath: string;
  hasGit: boolean;
  branch: string | null;
  trackingMode: 'git' | 'snapshot';
}

function normalizeForComparison(targetPath: string): string {
  const normalized = path.resolve(targetPath);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

function isPathWithinRoot(candidateRealPath: string, rootPath: string): boolean {
  let realRoot: string;
  try {
    realRoot = fs.realpathSync(rootPath);
  } catch {
    realRoot = path.resolve(rootPath);
  }

  const candidateNorm = normalizeForComparison(candidateRealPath);
  const rootNorm = normalizeForComparison(realRoot);

  if (candidateNorm === rootNorm) {
    return true;
  }

  const rootWithSep = rootNorm.endsWith(path.sep)
    ? rootNorm
    : `${rootNorm}${path.sep}`;
  return candidateNorm.startsWith(rootWithSep);
}

/**
 * Resolves and validates a local project path against server-configured CODEBASE_ALLOWED_ROOTS.
 * Prevents path traversal, symlink escapes, and reading system/sensitive directories.
 */
export async function validateAndInspectLocalRepoPath(
  rawPath: string,
  allowedRoots: string[],
): Promise<ValidatedLocalRepoResult> {
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    throw new BadRequestException('Local repository path is required.');
  }
  if (rawPath.includes('\0')) {
    throw new BadRequestException('Invalid repository path.');
  }

  const trimmed = rawPath.trim();
  const candidate = path.resolve(trimmed);

  // Block filesystem roots directly
  const parsedRoot = path.parse(candidate).root;
  if (normalizeForComparison(candidate) === normalizeForComparison(parsedRoot)) {
    throw new ForbiddenException('Connecting a filesystem root directory is not permitted.');
  }

  if (!allowedRoots || allowedRoots.length === 0) {
    throw new ForbiddenException(
      'Local codebase analysis is disabled on this server because CODEBASE_ALLOWED_ROOTS is empty.',
    );
  }

  if (!fs.existsSync(candidate)) {
    throw new BadRequestException(
      'The specified local project directory does not exist on the backend host.',
    );
  }

  let realPath: string;
  try {
    realPath = fs.realpathSync(candidate);
  } catch {
    throw new BadRequestException('Unable to resolve the specified local project path.');
  }

  let stats: fs.Stats;
  try {
    stats = fs.statSync(realPath);
  } catch {
    throw new BadRequestException('Unable to access the specified local project directory.');
  }
  if (!stats.isDirectory()) {
    throw new BadRequestException('The repository path must be a directory.');
  }

  const baseName = path.basename(realPath).toLowerCase();
  if (baseName === '.git' || baseName === 'node_modules') {
    throw new BadRequestException(
      'Point to the project root directory rather than .git or node_modules.',
    );
  }

  const allowed = allowedRoots.some((root) => isPathWithinRoot(realPath, root));
  if (!allowed) {
    throw new ForbiddenException(
      'The specified path is outside the server CODEBASE_ALLOWED_ROOTS allowlist.',
    );
  }

  let hasGit = false;
  let branch: string | null = null;
  const gitEntry = path.join(realPath, '.git');
  if (fs.existsSync(gitEntry)) {
    try {
      const { stdout } = await execFileAsync(
        'git',
        ['rev-parse', '--is-inside-work-tree'],
        { cwd: realPath, shell: false, timeout: 3000 },
      );
      if (stdout.trim() === 'true') {
        hasGit = true;
        try {
          const branchRes = await execFileAsync(
            'git',
            ['rev-parse', '--abbrev-ref', 'HEAD'],
            { cwd: realPath, shell: false, timeout: 3000 },
          );
          branch = branchRes.stdout.trim() || null;
        } catch {
          // Empty repo with no commits yet
          branch = null;
        }
      }
    } catch {
      hasGit = false;
    }
  }

  return {
    resolvedPath: realPath,
    hasGit,
    branch,
    trackingMode: hasGit ? 'git' : 'snapshot',
  };
}
