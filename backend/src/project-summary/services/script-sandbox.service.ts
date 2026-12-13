import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { spawn, spawnSync } from 'child_process';
import * as dns from 'dns/promises';
import * as fs from 'fs';
import * as net from 'net';
import * as os from 'os';
import * as path from 'path';
import { z } from 'zod';
import {
  ScriptExecutionOutcome,
  ScriptLanguage,
} from '../interfaces/project-summary.interface';
import { ScriptAstService } from './script-ast.service';

export const MAX_SCRIPT_LENGTH = 12000;
export const MAX_EXECUTION_TIMEOUT_MS = 5000;
export const MAX_MEMORY_MB = 64;
export const MAX_INPUT_BYTES = 256 * 1024;
export const MAX_OUTPUT_BYTES = 64 * 1024;

const JsonPrimitiveSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const ScriptOutputSchema: z.ZodType<any> = z.lazy(() =>
  z.union([
    JsonPrimitiveSchema,
    z.array(ScriptOutputSchema).max(500),
    z.record(z.string(), ScriptOutputSchema),
  ]),
);

@Injectable()
export class ScriptSandboxService implements OnModuleInit {
  private readonly logger = new Logger(ScriptSandboxService.name);
  private pythonExecutable: string | null = null;
  private pythonVersion: string | null = null;
  private supportsNodePermissionFlag = false;

  constructor(private readonly astService: ScriptAstService) {}

  onModuleInit(): void {
    this.detectCapabilities();
  }

  detectCapabilities(): void {
    // Check Node --permission support (Node 20+ experimental / Node 22+ stable)
    try {
      const probe = spawnSync(
        process.execPath,
        ['--permission', '-e', 'process.exit(0)'],
        { timeout: 2000, env: {} },
      );
      this.supportsNodePermissionFlag = probe.status === 0;
    } catch {
      this.supportsNodePermissionFlag = false;
    }

    // Check Python 3 availability dynamically
    for (const candidate of ['python3', 'python']) {
      try {
        const res = spawnSync(candidate, ['--version'], {
          timeout: 2000,
          encoding: 'utf8',
        });
        if (res.status === 0) {
          const versionText = (res.stdout || res.stderr || '').trim();
          if (/Python\s+3\./i.test(versionText)) {
            this.pythonExecutable = candidate;
            this.pythonVersion = versionText.replace(/^Python\s+/i, '');
            break;
          }
        }
      } catch {
        // Candidate unavailable
      }
    }

    this.logger.log(
      `ScriptSandbox capabilities: node=${process.version}, nodePermissionFlag=${this.supportsNodePermissionFlag}, python=${this.pythonExecutable ? this.pythonVersion : 'unavailable'}`,
    );
  }

  getSupportedLanguages() {
    const languages: Array<{
      id: ScriptLanguage;
      label: string;
      version: string;
      available: boolean;
    }> = [
      {
        id: 'javascript',
        label: 'JavaScript (Node.js Sandbox)',
        version: process.version,
        available: true,
      },
      {
        id: 'typescript',
        label: 'TypeScript (Transpiled Sandbox)',
        version: 'TS 5.x',
        available: true,
      },
    ];

    if (this.pythonExecutable && this.pythonVersion) {
      languages.push({
        id: 'python',
        label: 'Python 3 (Isolated Mode)',
        version: this.pythonVersion,
        available: true,
      });
    }

    return languages;
  }

  isLanguageSupported(language: ScriptLanguage): boolean {
    return this.getSupportedLanguages().some(
      (l) => l.id === language && l.available,
    );
  }

  analyzeScript(language: ScriptLanguage, code: string) {
    return this.astService.analyzeScript(language, code, this.pythonExecutable);
  }

  async executeScript(params: {
    language: ScriptLanguage;
    code: string;
    input: Record<string, any>;
    allowExternalApi?: boolean;
    allowedDomains?: string[];
  }): Promise<ScriptExecutionOutcome> {
    const startedAt = Date.now();
    const { language, code, input } = params;

    if (!this.isLanguageSupported(language)) {
      return {
        ok: false,
        language,
        durationMs: Date.now() - startedAt,
        data: null,
        logs: [],
        error: `Language "${language}" is not supported by the current execution environment.`,
      };
    }

    if (!code || code.length > MAX_SCRIPT_LENGTH) {
      return {
        ok: false,
        language,
        durationMs: Date.now() - startedAt,
        data: null,
        logs: [],
        error: `Script length must be between 1 and ${MAX_SCRIPT_LENGTH} characters.`,
      };
    }

    const inputSerialized = JSON.stringify(input ?? {});
    if (Buffer.byteLength(inputSerialized, 'utf8') > MAX_INPUT_BYTES) {
      return {
        ok: false,
        language,
        durationMs: Date.now() - startedAt,
        data: null,
        logs: [],
        error: 'Script input payload exceeds maximum size limit (256 KB).',
      };
    }

    // 1. AST Syntax & Static Security Gate
    const astCheck = await this.astService.analyzeScript(
      language,
      code,
      this.pythonExecutable,
    );

    if (!astCheck.metadata.validSyntax) {
      return {
        ok: false,
        language,
        durationMs: Date.now() - startedAt,
        data: null,
        logs: [],
        error: astCheck.metadata.syntaxError || 'Script contains syntax errors.',
        astMetadata: astCheck.metadata,
      };
    }

    if (!astCheck.metadata.safe) {
      return {
        ok: false,
        language,
        durationMs: Date.now() - startedAt,
        data: null,
        logs: [],
        error: `Security check blocked script: ${astCheck.metadata.blockedReasons.join(' ')}`,
        astMetadata: astCheck.metadata,
      };
    }

    const astDomains = astCheck.metadata.allowedDomains || [];
    const mergedAllowedDomains = Array.from(
      new Set([...(params.allowedDomains || []), ...astDomains]),
    );
    const explicitDisabled = params.allowExternalApi === false;
    const effectiveAllowExternalApi = explicitDisabled
      ? false
      : Boolean(params.allowExternalApi) || Boolean(astCheck.metadata.usesExternalApi);

    if (
      !explicitDisabled &&
      astCheck.metadata.usesExternalApi &&
      mergedAllowedDomains.length === 0
    ) {
      return {
        ok: false,
        language,
        durationMs: Date.now() - startedAt,
        data: null,
        logs: [],
        error:
          language === 'python'
            ? "External API calls require a literal https:// URL or a '# @allow-domains: example.com' comment directive."
            : "External API calls require a literal https:// URL or a '// @allow-domains: example.com' comment directive.",
        astMetadata: astCheck.metadata,
      };
    }

    // 2. Execute inside an isolated child OS process
    const rawResult =
      language === 'python'
        ? await this.runPythonIsolated({
            code,
            input,
            allowExternalApi: effectiveAllowExternalApi,
            allowedDomains: mergedAllowedDomains,
          })
        : await this.runNodeIsolated({
            code: astCheck.transpiledJs ?? code,
            input,
            allowExternalApi: effectiveAllowExternalApi,
            allowedDomains: mergedAllowedDomains,
          });

    const durationMs = Date.now() - startedAt;
    if (!rawResult.ok) {
      return {
        ok: false,
        language,
        durationMs,
        data: null,
        logs: rawResult.logs,
        error: rawResult.error || 'Script execution failed.',
        astMetadata: astCheck.metadata,
      };
    }

    // 3. Validate & bound output JSON
    const outputCheck = this.validateScriptOutput(rawResult.data);
    if (!outputCheck.ok) {
      return {
        ok: false,
        language,
        durationMs,
        data: null,
        logs: rawResult.logs,
        error: outputCheck.error,
        astMetadata: astCheck.metadata,
      };
    }

    return {
      ok: true,
      language,
      durationMs,
      data: outputCheck.data,
      logs: rawResult.logs,
      error: null,
      astMetadata: astCheck.metadata,
    };
  }

  private validateScriptOutput(raw: unknown): {
    ok: boolean;
    data?: any;
    error?: string;
  } {
    if (raw === undefined) {
      return { ok: true, data: null };
    }

    let serialized: string;
    try {
      serialized = JSON.stringify(raw);
    } catch {
      return {
        ok: false,
        error: 'Script output must be JSON-serializable.',
      };
    }

    if (Buffer.byteLength(serialized, 'utf8') > MAX_OUTPUT_BYTES) {
      return {
        ok: false,
        error: `Script output exceeded maximum allowed size (${MAX_OUTPUT_BYTES / 1024} KB).`,
      };
    }

    const parsed = ScriptOutputSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          'Script returned an unsupported structure. Return a plain JSON object, array, string, or number.',
      };
    }

    return { ok: true, data: parsed.data };
  }

  private resolveSandboxAsset(filename: string): string {
    const candidates = [
      path.resolve(__dirname, '../sandbox', filename),
      path.resolve(
        process.cwd(),
        'src/project-summary/sandbox',
        filename,
      ),
      path.resolve(
        process.cwd(),
        'dist/src/project-summary/sandbox',
        filename,
      ),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    throw new Error(`Sandbox worker file "${filename}" not found.`);
  }

  private runNodeIsolated(params: {
    code: string;
    input: Record<string, any>;
    allowExternalApi: boolean;
    allowedDomains: string[];
  }): Promise<{ ok: boolean; data: any; logs: string[]; error?: string }> {
    return new Promise((resolve) => {
      const workerPath = this.resolveSandboxAsset('script-runner.worker.js');
      const nodeArgs = [`--max-old-space-size=${MAX_MEMORY_MB}`];
      if (this.supportsNodePermissionFlag) {
        nodeArgs.push(
          '--permission',
          `--allow-fs-read=${workerPath}`,
        );
      }
      nodeArgs.push(workerPath);

      const child = spawn(process.execPath, nodeArgs, {
        env: {},
        cwd: os.tmpdir(),
        stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      });

      let settled = false;
      let stderrText = '';

      const finish = (result: {
        ok: boolean;
        data: any;
        logs: string[];
        error?: string;
      }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!child.killed) {
          try {
            child.kill('SIGKILL');
          } catch {
            // ignore
          }
        }
        resolve(result);
      };

      const timer = setTimeout(() => {
        finish({
          ok: false,
          data: null,
          logs: [],
          error: `Script execution timed out after ${MAX_EXECUTION_TIMEOUT_MS / 1000} seconds.`,
        });
      }, MAX_EXECUTION_TIMEOUT_MS);

      child.stderr?.on('data', (chunk) => {
        if (stderrText.length < 1000) {
          stderrText += chunk.toString('utf8');
        }
      });

      child.on('message', async (msg: any) => {
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'http_get' && msg.id) {
          const response = await this.performSafeHostHttpGet(
            String(msg.url || ''),
            params.allowExternalApi,
            params.allowedDomains,
          );
          if (!settled && child.connected) {
            child.send({
              type: 'http_response',
              id: msg.id,
              ...response,
            });
          }
          return;
        }

        if (msg.type === 'result') {
          finish({
            ok: Boolean(msg.ok),
            data: msg.data ?? null,
            logs: Array.isArray(msg.logs) ? msg.logs : [],
            error: msg.error || undefined,
          });
        }
      });

      child.on('error', (err) => {
        finish({
          ok: false,
          data: null,
          logs: [],
          error: `Sandbox process failed to start: ${err.message}`,
        });
      });

      child.on('exit', (code, signal) => {
        if (settled) return;
        if (signal === 'SIGKILL' || /Allocation failed|heap out of memory/i.test(stderrText)) {
          finish({
            ok: false,
            data: null,
            logs: [],
            error: `Script terminated: exceeded memory (${MAX_MEMORY_MB} MB) or execution limit.`,
          });
          return;
        }
        finish({
          ok: false,
          data: null,
          logs: [],
          error:
            stderrText.trim().slice(0, 300) ||
            `Sandbox exited unexpectedly (code ${code ?? 'unknown'}).`,
        });
      });

      child.send({
        type: 'run',
        code: params.code,
        input: params.input,
        allowExternalApi: params.allowExternalApi,
        timeoutMs: MAX_EXECUTION_TIMEOUT_MS - 300,
      });
    });
  }

  private runPythonIsolated(params: {
    code: string;
    input: Record<string, any>;
    allowExternalApi: boolean;
    allowedDomains: string[];
  }): Promise<{ ok: boolean; data: any; logs: string[]; error?: string }> {
    return new Promise((resolve) => {
      if (!this.pythonExecutable) {
        resolve({
          ok: false,
          data: null,
          logs: [],
          error: 'Python runtime is unavailable.',
        });
        return;
      }

      const runnerPath = this.resolveSandboxAsset('python-runner.py');
      const child = spawn(this.pythonExecutable, ['-I', '-S', '-u', runnerPath], {
        env: {},
        cwd: os.tmpdir(),
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      let settled = false;
      let stdoutBuffer = '';
      let stderrText = '';

      const finish = (res: {
        ok: boolean;
        data: any;
        logs: string[];
        error?: string;
      }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          if (child.stdin.writable) {
            child.stdin.end();
          }
        } catch {
          // ignore
        }
        if (!child.killed) {
          try {
            child.kill('SIGKILL');
          } catch {
            // ignore
          }
        }
        resolve(res);
      };

      const timer = setTimeout(() => {
        finish({
          ok: false,
          data: null,
          logs: [],
          error: `Python script execution timed out after ${MAX_EXECUTION_TIMEOUT_MS / 1000} seconds.`,
        });
      }, MAX_EXECUTION_TIMEOUT_MS);

      const handleStdoutLine = async (rawLine: string) => {
        const line = rawLine.trim();
        if (!line || settled) return;
        let msg: any;
        try {
          msg = JSON.parse(line);
        } catch {
          return;
        }

        if (msg.type === 'http_get' && msg.id) {
          const response = await this.performSafeHostHttpGet(
            String(msg.url || ''),
            params.allowExternalApi,
            params.allowedDomains,
          );
          if (!settled && child.stdin.writable) {
            try {
              child.stdin.write(
                JSON.stringify({
                  type: 'http_response',
                  id: msg.id,
                  ...response,
                }) + '\n',
              );
            } catch {
              // ignore broken pipe
            }
          }
          return;
        }

        if (msg.type === 'result' || typeof msg.ok === 'boolean') {
          finish({
            ok: Boolean(msg.ok),
            data: msg.data ?? null,
            logs: Array.isArray(msg.logs) ? msg.logs : [],
            error: msg.error || undefined,
          });
        }
      };

      child.stdout?.on('data', (chunk) => {
        if (settled) return;
        if (stdoutBuffer.length < MAX_OUTPUT_BYTES * 2) {
          stdoutBuffer += chunk.toString('utf8');
        }
        let newlineIdx = stdoutBuffer.indexOf('\n');
        while (newlineIdx !== -1) {
          const line = stdoutBuffer.slice(0, newlineIdx);
          stdoutBuffer = stdoutBuffer.slice(newlineIdx + 1);
          void handleStdoutLine(line);
          newlineIdx = stdoutBuffer.indexOf('\n');
        }
      });
      child.stderr?.on('data', (chunk) => {
        if (stderrText.length < 1000) {
          stderrText += chunk.toString('utf8');
        }
      });
      child.on('error', (err) => {
        finish({
          ok: false,
          data: null,
          logs: [],
          error: `Python sandbox failed: ${err.message}`,
        });
      });
      child.on('close', () => {
        if (settled) return;
        const remainder = stdoutBuffer.trim();
        if (remainder) {
          try {
            const parsed = JSON.parse(remainder);
            if (parsed.type === 'result' || typeof parsed.ok === 'boolean') {
              finish({
                ok: Boolean(parsed.ok),
                data: parsed.data ?? null,
                logs: Array.isArray(parsed.logs) ? parsed.logs : [],
                error: parsed.error || undefined,
              });
              return;
            }
          } catch {
            // fall through to error
          }
        }
        finish({
          ok: false,
          data: null,
          logs: [],
          error:
            stderrText.trim().slice(0, 300) ||
            'Python script did not produce valid JSON output.',
        });
      });

      child.stdin.write(
        JSON.stringify({
          code: params.code,
          input: params.input,
          allowExternalApi: params.allowExternalApi,
        }) + '\n',
      );
    });
  }

  /**
   * Host-mediated HTTPS GET helper with strict SSRF IP/domain protections.
   */
  private async performSafeHostHttpGet(
    rawUrl: string,
    allowExternalApi: boolean,
    allowedDomains: string[],
  ): Promise<{ ok: boolean; data?: any; error?: string }> {
    if (!allowExternalApi) {
      return {
        ok: false,
        error: 'External API access is disabled for this script.',
      };
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      return { ok: false, error: 'Invalid external API URL.' };
    }

    if (parsedUrl.protocol !== 'https:') {
      return {
        ok: false,
        error: 'Only HTTPS external API URLs are permitted.',
      };
    }

    const hostname = parsedUrl.hostname.toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal')
    ) {
      return { ok: false, error: 'Internal hostnames are blocked.' };
    }

    const normalizedAllowed = (allowedDomains || [])
      .map((d) => d.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0])
      .filter(Boolean);

    if (normalizedAllowed.length === 0) {
      return {
        ok: false,
        error: 'At least one allowed domain must be configured to call external APIs.',
      };
    }

    const domainMatched = normalizedAllowed.some(
      (allowed) => hostname === allowed || hostname.endsWith(`.${allowed}`),
    );
    if (!domainMatched) {
      return {
        ok: false,
        error: `Domain "${hostname}" is not in the configured allowedDomains list.`,
      };
    }

    // DNS-resolved SSRF IP check
    try {
      const addresses = await dns.lookup(hostname, { all: true });
      for (const addr of addresses) {
        if (this.isPrivateOrLoopbackIp(addr.address)) {
          return {
            ok: false,
            error: 'Target resolved to a private or loopback IP address (blocked by SSRF guard).',
          };
        }
      }
    } catch {
      return { ok: false, error: `Unable to resolve host "${hostname}".` };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(parsedUrl.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: controller.signal,
      });
      if (!response.ok) {
        return {
          ok: false,
          error: `External API returned HTTP ${response.status}.`,
        };
      }
      const text = await response.text();
      if (Buffer.byteLength(text, 'utf8') > MAX_OUTPUT_BYTES) {
        return {
          ok: false,
          error: 'External API response exceeded 64 KB size limit.',
        };
      }
      try {
        return { ok: true, data: JSON.parse(text) };
      } catch {
        return { ok: true, data: { text: text.slice(0, 4000) } };
      }
    } catch (err: any) {
      return {
        ok: false,
        error:
          err?.name === 'AbortError'
            ? 'External API request timed out.'
            : `External API request failed: ${err?.message || 'Network error'}`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private isPrivateOrLoopbackIp(ip: string): boolean {
    if (net.isIPv4(ip)) {
      const parts = ip.split('.').map(Number);
      const [a, b] = parts;
      if (a === 10 || a === 127 || a === 0) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
      return false;
    }
    const lower = ip.toLowerCase();
    return (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd')
    );
  }
}
