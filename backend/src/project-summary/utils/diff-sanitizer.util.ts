import * as path from 'path';
import {
  CodebaseApiHint,
  CodebaseDependencyChange,
} from '../interfaces/project-summary.interface';

export const EXCLUDED_DIR_NAMES = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  'out',
  'coverage',
  'postgres_data',
  'redis_data',
  '.turbo',
  '.cache',
  '.nuxt',
  '.svelte-kit',
  '__pycache__',
  '.venv',
  'venv',
  '.idea',
  '.vscode',
  'tmp',
  'temp',
]);

export const EXCLUDED_LOCK_AND_LOG_FILES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lockb',
  'poetry.lock',
  'cargo.lock',
  'composer.lock',
  'gemfile.lock',
  'npm-debug.log',
  'yarn-debug.log',
  'yarn-error.log',
  '.ds_store',
  'thumbs.db',
]);

export const BINARY_OR_MEDIA_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.bmp',
  '.ico',
  '.svg',
  '.pdf',
  '.zip',
  '.tar',
  '.gz',
  '.tgz',
  '.7z',
  '.rar',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.otf',
  '.mp3',
  '.mp4',
  '.wav',
  '.avi',
  '.mov',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.bin',
  '.dat',
  '.db',
  '.sqlite',
  '.sqlite3',
  '.pyc',
  '.class',
  '.jar',
  '.map',
]);

const SENSITIVE_BASENAME_PATTERNS = [
  /^\.env($|\.)/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /\.jks$/i,
  /\.crt$/i,
  /\.cer$/i,
  /^id_rsa/i,
  /^id_ed25519/i,
  /^id_dsa/i,
  /^credentials\.json$/i,
  /^service[-_]?account.*\.json$/i,
  /\.secrets?$/i,
  /^\.npmrc$/i,
  /^\.pypirc$/i,
  /^\.netrc$/i,
];

export function isExcludedDirectory(dirName: string): boolean {
  return EXCLUDED_DIR_NAMES.has(dirName.trim().toLowerCase());
}

export function isSensitiveFile(relativePath: string): boolean {
  const normalized = relativePath.replace(/\\/g, '/');
  const baseName = path.posix.basename(normalized);
  if (baseName.toLowerCase() === '.env.example') {
    return false;
  }
  return SENSITIVE_BASENAME_PATTERNS.some((re) => re.test(baseName));
}

export function isExcludedFile(relativePath: string): boolean {
  const normalized = relativePath.replace(/\\/g, '/');
  const segments = normalized.split('/').filter(Boolean);
  for (let i = 0; i < segments.length - 1; i += 1) {
    if (isExcludedDirectory(segments[i])) {
      return true;
    }
  }

  const baseName = path.posix.basename(normalized).toLowerCase();
  if (!baseName) return true;
  if (EXCLUDED_LOCK_AND_LOG_FILES.has(baseName)) return true;
  if (baseName.endsWith('.min.js') || baseName.endsWith('.min.css')) return true;
  if (isSensitiveFile(normalized)) return true;

  const ext = path.posix.extname(baseName);
  if (ext && BINARY_OR_MEDIA_EXTENSIONS.has(ext)) return true;

  return false;
}

export function isLikelyTextBuffer(buf: Buffer): boolean {
  const sampleLen = Math.min(buf.length, 4096);
  for (let i = 0; i < sampleLen; i += 1) {
    if (buf[i] === 0) return false;
  }
  return true;
}

/**
 * Redacts API keys, tokens, private keys, DB passwords, and secret assignments
 * before sending code snippets to an LLM or persisting analysis outputs.
 */
export function sanitizeCodeText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(
      /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
      '[REDACTED_PRIVATE_KEY]',
    )
    .replace(/\b(sk-[a-zA-Z0-9_-]{16,}|sk-proj-[a-zA-Z0-9_-]{16,})\b/g, '[REDACTED_API_KEY]')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[REDACTED_GEMINI_KEY]')
    .replace(/\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, '[REDACTED_GITHUB_TOKEN]')
    .replace(/\btvly-[A-Za-z0-9_-]{16,}\b/g, '[REDACTED_TAVILY_KEY]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_JWT]')
    .replace(/(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{12,}/gi, '$1 [REDACTED_TOKEN]')
    .replace(
      /\b(postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqp):\/\/([^:\s/@]+):([^@\s/]+)@/gi,
      '$1://$2:[REDACTED]@',
    )
    .replace(
      /^([+-]?\s*(?:export\s+)?[A-Z0-9_]*(?:SECRET|PASSWORD|PASSWD|API_KEY|ACCESS_KEY|AUTH_TOKEN|PRIVATE_KEY|JWT_SECRET|CLIENT_SECRET)[A-Z0-9_]*\s*[:=]\s*)(['"]?)[^'"\r\n]{6,}\2/gim,
      '$1$2[REDACTED]$2',
    );
}

/**
 * Computes a bounded unified line diff between oldText and newText in pure TypeScript.
 * Used for non-Git local snapshot comparisons without requiring external diff binaries.
 */
export function computeUnifiedDiff(
  relativePath: string,
  oldText: string,
  newText: string,
  options?: { contextLines?: number; maxDiffLines?: number },
): { diff: string; additions: number; deletions: number; truncated: boolean } {
  const contextLines = options?.contextLines ?? 3;
  const maxDiffLines = options?.maxDiffLines ?? 140;

  const oldLines = oldText.replace(/\r\n/g, '\n').split('\n');
  const newLines = newText.replace(/\r\n/g, '\n').split('\n');

  // Guard huge files from quadratic DP cost: compare bounded line window
  const maxLcsLines = 900;
  const oldBounded = oldLines.slice(0, maxLcsLines);
  const newBounded = newLines.slice(0, maxLcsLines);
  const m = oldBounded.length;
  const n = newBounded.length;

  type Op = { type: 'eq' | 'del' | 'add'; oldIdx: number; newIdx: number; text: string };
  const ops: Op[] = [];

  if (m * n <= 220000) {
    const dp = new Int32Array((m + 1) * (n + 1));
    const stride = n + 1;
    for (let i = m - 1; i >= 0; i -= 1) {
      for (let j = n - 1; j >= 0; j -= 1) {
        if (oldBounded[i] === newBounded[j]) {
          dp[i * stride + j] = dp[(i + 1) * stride + (j + 1)] + 1;
        } else {
          const down = dp[(i + 1) * stride + j];
          const right = dp[i * stride + (j + 1)];
          dp[i * stride + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (oldBounded[i] === newBounded[j]) {
        ops.push({ type: 'eq', oldIdx: i + 1, newIdx: j + 1, text: oldBounded[i] });
        i += 1;
        j += 1;
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)]) {
        ops.push({ type: 'del', oldIdx: i + 1, newIdx: j + 1, text: oldBounded[i] });
        i += 1;
      } else {
        ops.push({ type: 'add', oldIdx: i + 1, newIdx: j + 1, text: newBounded[j] });
        j += 1;
      }
    }
    while (i < m) {
      ops.push({ type: 'del', oldIdx: i + 1, newIdx: j + 1, text: oldBounded[i] });
      i += 1;
    }
    while (j < n) {
      ops.push({ type: 'add', oldIdx: i + 1, newIdx: j + 1, text: newBounded[j] });
      j += 1;
    }
  } else {
    // Fallback line-by-line summary for very large files
    let prefix = 0;
    while (prefix < m && prefix < n && oldBounded[prefix] === newBounded[prefix]) {
      ops.push({ type: 'eq', oldIdx: prefix + 1, newIdx: prefix + 1, text: oldBounded[prefix] });
      prefix += 1;
    }
    for (let i = prefix; i < m; i += 1) {
      ops.push({ type: 'del', oldIdx: i + 1, newIdx: prefix + 1, text: oldBounded[i] });
    }
    for (let j = prefix; j < n; j += 1) {
      ops.push({ type: 'add', oldIdx: prefix + 1, newIdx: j + 1, text: newBounded[j] });
    }
  }

  let additions = 0;
  let deletions = 0;
  const changedIndices: number[] = [];
  ops.forEach((op, idx) => {
    if (op.type === 'add') {
      additions += 1;
      changedIndices.push(idx);
    } else if (op.type === 'del') {
      deletions += 1;
      changedIndices.push(idx);
    }
  });

  if (changedIndices.length === 0) {
    return { diff: '', additions: 0, deletions: 0, truncated: false };
  }

  // Merge changed ranges with contextLines
  const ranges: Array<{ start: number; end: number }> = [];
  for (const idx of changedIndices) {
    const start = Math.max(0, idx - contextLines);
    const end = Math.min(ops.length - 1, idx + contextLines);
    const last = ranges[ranges.length - 1];
    if (last && start <= last.end + 1) {
      last.end = Math.max(last.end, end);
    } else {
      ranges.push({ start, end });
    }
  }

  const outLines: string[] = [
    `--- a/${relativePath}`,
    `+++ b/${relativePath}`,
  ];
  let truncated = oldLines.length > maxLcsLines || newLines.length > maxLcsLines;

  for (const range of ranges) {
    const slice = ops.slice(range.start, range.end + 1);
    const first = slice[0];
    const oldCount = slice.filter((o) => o.type !== 'add').length;
    const newCount = slice.filter((o) => o.type !== 'del').length;
    outLines.push(
      `@@ -${first.oldIdx},${oldCount} +${first.newIdx},${newCount} @@`,
    );

    for (const op of slice) {
      if (outLines.length >= maxDiffLines) {
        truncated = true;
        break;
      }
      const prefix = op.type === 'add' ? '+' : op.type === 'del' ? '-' : ' ';
      outLines.push(`${prefix}${op.text.slice(0, 260)}`);
    }
    if (outLines.length >= maxDiffLines) break;
  }

  if (truncated) {
    outLines.push('... [diff truncated for prompt budget]');
  }

  return {
    diff: sanitizeCodeText(outLines.join('\n')),
    additions,
    deletions,
    truncated,
  };
}

/**
 * Extracts verified dependency updates and API/function/component hints from diff '+'/'-' lines.
 */
export function extractCodeSignalsFromDiff(
  relativePath: string,
  diffText: string,
): {
  dependencies: CodebaseDependencyChange[];
  apiHints: CodebaseApiHint[];
} {
  const dependencies: CodebaseDependencyChange[] = [];
  const apiHints: CodebaseApiHint[] = [];
  const normPath = relativePath.replace(/\\/g, '/');
  const baseName = path.posix.basename(normPath).toLowerCase();
  const lines = diffText.split('\n');

  // 1. Dependency extraction for package.json / requirements.txt
  if (baseName === 'package.json') {
    const removed = new Map<string, string>();
    const added = new Map<string, string>();
    const pkgLineRe = /^[+-]\s*"([^"]+)"\s*:\s*"([^"]+)"/;
    const ignoredKeys = new Set([
      'name',
      'version',
      'description',
      'private',
      'main',
      'license',
      'author',
      'dev',
      'build',
      'start',
      'test',
      'lint',
    ]);

    for (const line of lines) {
      if (line.startsWith('+++') || line.startsWith('---')) continue;
      const m = line.match(pkgLineRe);
      if (!m) continue;
      const pkg = m[1];
      const ver = m[2];
      if (ignoredKeys.has(pkg)) continue;
      // Heuristic: version strings typically contain digits or workspace/git refs
      if (!/[\d^*~>=<]|workspace:|file:|git/i.test(ver)) continue;
      if (line.startsWith('-')) removed.set(pkg, ver);
      if (line.startsWith('+')) added.set(pkg, ver);
    }

    for (const [pkg, newVer] of added.entries()) {
      const prevVer = removed.get(pkg);
      if (prevVer) {
        if (prevVer !== newVer) {
          dependencies.push({
            manifest: normPath,
            packageName: pkg,
            changeType: 'updated',
            previousVersion: prevVer,
            newVersion: newVer,
          });
        }
        removed.delete(pkg);
      } else {
        dependencies.push({
          manifest: normPath,
          packageName: pkg,
          changeType: 'added',
          previousVersion: null,
          newVersion: newVer,
        });
      }
    }
    for (const [pkg, prevVer] of removed.entries()) {
      dependencies.push({
        manifest: normPath,
        packageName: pkg,
        changeType: 'removed',
        previousVersion: prevVer,
        newVersion: null,
      });
    }
  } else if (baseName === 'requirements.txt') {
    const reqLineRe = /^([+-])([A-Za-z0-9_.-]+)\s*(?:([=<>!~]+)\s*([^\s#]+))?/;
    const removed = new Map<string, string | null>();
    const added = new Map<string, string | null>();
    for (const line of lines) {
      if (line.startsWith('+++') || line.startsWith('---')) continue;
      const m = line.match(reqLineRe);
      if (!m) continue;
      const sign = m[1];
      const pkg = m[2];
      const ver = m[4] || null;
      if (sign === '-') removed.set(pkg, ver);
      if (sign === '+') added.set(pkg, ver);
    }
    for (const [pkg, ver] of added.entries()) {
      if (removed.has(pkg)) {
        const prev = removed.get(pkg) ?? null;
        if (prev !== ver) {
          dependencies.push({
            manifest: normPath,
            packageName: pkg,
            changeType: 'updated',
            previousVersion: prev,
            newVersion: ver,
          });
        }
        removed.delete(pkg);
      } else {
        dependencies.push({
          manifest: normPath,
          packageName: pkg,
          changeType: 'added',
          previousVersion: null,
          newVersion: ver,
        });
      }
    }
    for (const [pkg, prev] of removed.entries()) {
      dependencies.push({
        manifest: normPath,
        packageName: pkg,
        changeType: 'removed',
        previousVersion: prev,
        newVersion: null,
      });
    }
  }

  // 2. API & symbol extraction from added lines
  const ext = path.posix.extname(baseName);
  const isCodeFile = [
    '.ts',
    '.tsx',
    '.js',
    '.jsx',
    '.mjs',
    '.cjs',
    '.py',
    '.go',
    '.java',
    '.cs',
  ].includes(ext);

  if (isCodeFile) {
    const seenSymbols = new Set<string>();
    const pushHint = (hint: CodebaseApiHint) => {
      const key = `${hint.kind}:${hint.method || ''}:${hint.routeOrSymbol}`;
      if (!seenSymbols.has(key) && apiHints.length < 25) {
        seenSymbols.add(key);
        apiHints.push(hint);
      }
    };

    // Next.js App Router API route convention
    if (/\/app\/api\/.*\/route\.(ts|js)$/i.test(normPath)) {
      for (const line of lines) {
        if (!line.startsWith('+') || line.startsWith('+++')) continue;
        const m = line.match(
          /^\+\s*export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b/,
        );
        if (m) {
          pushHint({
            file: normPath,
            method: m[1],
            routeOrSymbol: normPath.replace(/^.*\/app\/api/, '/api').replace(/\/route\.(ts|js)$/i, ''),
            kind: 'api',
          });
        }
      }
    }

    for (const line of lines) {
      if (!line.startsWith('+') || line.startsWith('+++')) continue;
      const code = line.slice(1).trim();

      // NestJS / Spring / FastAPI route decorators
      const nestRoute = code.match(
        /^@(Controller|Get|Post|Put|Patch|Delete)\((['"`][^'"`]*['"`])?\)/,
      );
      if (nestRoute) {
        const decorator = nestRoute[1];
        const routeArg = nestRoute[2] ? nestRoute[2].slice(1, -1) : '/';
        pushHint({
          file: normPath,
          method: decorator === 'Controller' ? 'CONTROLLER' : decorator.toUpperCase(),
          routeOrSymbol: routeArg || '/',
          kind: 'api',
        });
        continue;
      }

      // Express / Fastify route handlers
      const expressRoute = code.match(
        /\b(?:app|router)\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]/i,
      );
      if (expressRoute) {
        pushHint({
          file: normPath,
          method: expressRoute[1].toUpperCase(),
          routeOrSymbol: expressRoute[2],
          kind: 'api',
        });
        continue;
      }

      // Exported classes / React components / functions
      const exportClass = code.match(/^export\s+(?:default\s+)?class\s+([A-Za-z0-9_]+)/);
      if (exportClass) {
        pushHint({
          file: normPath,
          routeOrSymbol: exportClass[1],
          kind: 'class',
        });
        continue;
      }

      const exportFunc = code.match(
        /^export\s+(?:default\s+)?(?:async\s+)?function\s+([A-Za-z0-9_]+)/,
      );
      if (exportFunc) {
        const sym = exportFunc[1];
        const isReactComponent = ext.endsWith('x') && /^[A-Z]/.test(sym);
        pushHint({
          file: normPath,
          routeOrSymbol: sym,
          kind: isReactComponent ? 'component' : 'function',
        });
        continue;
      }

      const pyDef = code.match(/^(?:async\s+)?def\s+([A-Za-z0-9_]+)/);
      if (ext === '.py' && pyDef && !pyDef[1].startsWith('_')) {
        pushHint({
          file: normPath,
          routeOrSymbol: pyDef[1],
          kind: 'function',
        });
      }
    }
  }

  return { dependencies, apiHints };
}
