import { Injectable, Logger } from '@nestjs/common';
import * as acorn from 'acorn';
import * as walk from 'acorn-walk';
import { spawn } from 'child_process';
import * as ts from 'typescript';
import {
  ScriptAstMetadata,
  ScriptLanguage,
} from '../interfaces/project-summary.interface';

const BLOCKED_IDENTIFIERS = new Set([
  'eval',
  'Function',
  'AsyncFunction',
  'GeneratorFunction',
  'require',
  'process',
  'global',
  'globalThis',
  'Buffer',
  'module',
  'exports',
  '__dirname',
  '__filename',
  'child_process',
  'worker_threads',
  'fs',
  'net',
  'http',
  'https',
  'tls',
  'dgram',
  'dns',
  'vm',
  'os',
  'path',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'Proxy',
  'Reflect',
]);

const BLOCKED_MEMBER_PROPERTIES = new Set([
  'constructor',
  '__proto__',
  'prototype',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
  'mainModule',
  'binding',
  '_load',
]);

const PYTHON_AST_CHECK_SCRIPT = `
import ast, json, re, sys

ALLOWED_MODULES = {"math", "json", "statistics", "datetime", "collections", "itertools", "re", "functools"}
BLOCKED_CALLS = {"eval", "exec", "compile", "open", "__import__", "getattr", "setattr", "delattr", "globals", "locals", "vars", "dir", "breakpoint", "input"}
BLOCKED_ATTRS = {"__class__", "__bases__", "__subclasses__", "__globals__", "__builtins__", "__dict__", "__mro__", "__code__", "__closure__"}

def extract_https_host(prefix, require_delimiter=False):
    if not isinstance(prefix, str):
        return None
    stripped = prefix.strip()
    if not stripped.lower().startswith("https://"):
        return None
    rest = stripped[8:]
    if not rest:
        return None
    has_delim = any(ch in rest for ch in ("/", "?", "#"))
    if require_delimiter and not has_delim:
        return None
    authority = re.split(r"[/?#]", rest, maxsplit=1)[0]
    host = authority.split(":", 1)[0].strip().lower()
    if not host or "*" in host or any(ch.isspace() for ch in host):
        return None
    return host

def resolve_static_host(node, host_vars):
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return extract_https_host(node.value, False)
    if isinstance(node, ast.JoinedStr):
        if len(node.values) == 1 and isinstance(node.values[0], ast.Constant) and isinstance(node.values[0].value, str):
            return extract_https_host(node.values[0].value, False)
        if node.values and isinstance(node.values[0], ast.Constant) and isinstance(node.values[0].value, str):
            return extract_https_host(node.values[0].value, True)
        return None
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
        left = node.left
        while isinstance(left, ast.BinOp) and isinstance(left.op, ast.Add):
            left = left.left
        if isinstance(left, ast.Constant) and isinstance(left.value, str):
            return extract_https_host(left.value, True)
        return None
    if isinstance(node, ast.Name):
        return host_vars.get(node.id)
    return None

code = sys.stdin.read()
functions = []
variables = []
imports = []
blocked = []
allowed_domains = set()
uses_external_api = False
host_vars = {}

for line in code.splitlines():
    m = re.match(r"^\\s*(?:#|//)\\s*@allow-domains\\s*:\\s*(.+)$", line, re.IGNORECASE)
    if m:
        for item in re.split(r"[,\\s]+", m.group(1).strip()):
            cleaned = re.sub(r"^https?://", "", item.strip().lower()).split("/", 1)[0].split(":", 1)[0]
            if cleaned and "*" not in cleaned:
                allowed_domains.add(cleaned)

try:
    tree = ast.parse(code)
except SyntaxError as e:
    print(json.dumps({
        "validSyntax": False,
        "safe": False,
        "functions": [],
        "variables": [],
        "imports": [],
        "blockedReasons": [],
        "usesExternalApi": False,
        "allowedDomains": sorted(allowed_domains),
        "syntaxError": f"SyntaxError on line {e.lineno}: {e.msg}"
    }))
    sys.exit(0)

for node in ast.walk(tree):
    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
        functions.append(node.name)
    elif isinstance(node, ast.Assign):
        resolved_host = resolve_static_host(node.value, host_vars)
        for t in node.targets:
            if isinstance(t, ast.Name):
                variables.append(t.id)
                if resolved_host:
                    host_vars[t.id] = resolved_host
                else:
                    host_vars.pop(t.id, None)
    elif isinstance(node, ast.Import):
        for alias in node.names:
            mod = alias.name.split(".")[0]
            imports.append(alias.name)
            if mod not in ALLOWED_MODULES:
                blocked.append(f"Import of module '{alias.name}' is not permitted.")
    elif isinstance(node, ast.ImportFrom):
        mod = (node.module or "").split(".")[0]
        imports.append(node.module or "")
        if mod not in ALLOWED_MODULES:
            blocked.append(f"Import from module '{node.module}' is not permitted.")
    elif isinstance(node, ast.Call):
        if isinstance(node.func, ast.Name) and node.func.id in BLOCKED_CALLS:
            blocked.append(f"Call to '{node.func.id}()' is not permitted.")
        elif (
            isinstance(node.func, ast.Attribute)
            and node.func.attr == "fetchJson"
            and isinstance(node.func.value, ast.Name)
            and node.func.value.id == "helpers"
        ):
            uses_external_api = True
            if node.args:
                detected_host = resolve_static_host(node.args[0], host_vars)
                if detected_host:
                    allowed_domains.add(detected_host)
    elif isinstance(node, ast.Attribute):
        if node.attr in BLOCKED_ATTRS:
            blocked.append(f"Access to attribute '{node.attr}' is not permitted.")
    elif isinstance(node, ast.Name):
        if node.id in ("__builtins__", "__import__"):
            blocked.append(f"Access to '{node.id}' is not permitted.")

print(json.dumps({
    "validSyntax": True,
    "safe": len(blocked) == 0,
    "functions": sorted(set(functions))[:25],
    "variables": sorted(set(variables))[:25],
    "imports": sorted(set(imports))[:25],
    "blockedReasons": list(dict.fromkeys(blocked))[:15],
    "usesExternalApi": uses_external_api,
    "allowedDomains": sorted(allowed_domains)[:20],
    "syntaxError": None
}))
`;

@Injectable()
export class ScriptAstService {
  private readonly logger = new Logger(ScriptAstService.name);

  async analyzeScript(
    language: ScriptLanguage,
    code: string,
    pythonExecutable: string | null = null,
  ): Promise<{
    metadata: ScriptAstMetadata;
    transpiledJs?: string;
  }> {
    const trimmed = (code || '').trim();
    if (!trimmed) {
      return {
        metadata: {
          language,
          validSyntax: false,
          safe: false,
          functions: [],
          variables: [],
          imports: [],
          blockedReasons: ['Script code cannot be empty.'],
          syntaxError: 'Script code cannot be empty.',
        },
      };
    }

    if (language === 'python') {
      if (!pythonExecutable) {
        return {
          metadata: {
            language,
            validSyntax: false,
            safe: false,
            functions: [],
            variables: [],
            imports: [],
            blockedReasons: [
              'Python runtime is not available in this execution environment.',
            ],
            syntaxError: null,
          },
        };
      }
      const metadata = await this.analyzePythonAst(trimmed, pythonExecutable);
      return { metadata };
    }

    return this.analyzeJsOrTsAst(language, trimmed);
  }

  private analyzeJsOrTsAst(
    language: 'javascript' | 'typescript',
    code: string,
  ): {
    metadata: ScriptAstMetadata;
    transpiledJs?: string;
  } {
    let jsToParse = code;

    if (language === 'typescript') {
      const tsModuleCheck = this.detectTopLevelModuleStatements('typescript', code);
      if (tsModuleCheck) {
        return { metadata: tsModuleCheck };
      }

      const wrappedTs = `async function __kanbanUserScript(input: any, helpers: any): Promise<any> {\n${code}\n}`;
      const transpiled = ts.transpileModule(wrappedTs, {
        reportDiagnostics: true,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.CommonJS,
          strict: false,
          removeComments: false,
        },
      });

      const errors = (transpiled.diagnostics || []).filter(
        (d) => d.category === ts.DiagnosticCategory.Error,
      );
      if (errors.length > 0) {
        const first = errors[0];
        const msg = ts.flattenDiagnosticMessageText(first.messageText, ' ');
        let lineSuffix = '';
        if (first.file && first.start !== undefined) {
          const pos = first.file.getLineAndCharacterOfPosition(first.start);
          const adjustedLine = Math.max(1, pos.line); // wrapped line 0 is header
          lineSuffix = ` on line ${adjustedLine}`;
        }
        return {
          metadata: {
            language,
            validSyntax: false,
            safe: false,
            functions: [],
            variables: [],
            imports: [],
            blockedReasons: [],
            syntaxError: `TypeScript syntax error${lineSuffix}: ${msg}`,
          },
        };
      }

      // Also transpile raw body cleanly without outer wrapper for worker wrapping
      const bodyTranspiled = ts.transpileModule(code, {
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.None,
          strict: false,
        },
      });
      jsToParse = bodyTranspiled.outputText;
    }

    const wrappedJs = `async function __kanbanUserScript(input, helpers) {\n${jsToParse}\n}`;

    let ast: acorn.Node;
    try {
      ast = acorn.parse(wrappedJs, {
        ecmaVersion: 'latest',
        sourceType: 'script',
        locations: true,
      });
    } catch (err: any) {
      const jsModuleCheck = this.detectTopLevelModuleStatements(language, jsToParse);
      if (jsModuleCheck) {
        return { metadata: jsModuleCheck };
      }

      const line =
        typeof err?.loc?.line === 'number'
          ? Math.max(1, err.loc.line - 1)
          : null;
      const col = typeof err?.loc?.column === 'number' ? err.loc.column + 1 : null;
      const cleanMessage = String(err?.message || 'Invalid JavaScript syntax').replace(
        /\s*\(\d+:\d+\)$/,
        '',
      );
      const locInfo = line ? ` on line ${line}${col ? `:${col}` : ''}` : '';
      return {
        metadata: {
          language,
          validSyntax: false,
          safe: false,
          functions: [],
          variables: [],
          imports: [],
          blockedReasons: [],
          syntaxError: `SyntaxError${locInfo}: ${cleanMessage}`,
        },
      };
    }

    const functions = new Set<string>();
    const variables = new Set<string>();
    const imports = new Set<string>();
    const blockedReasons = new Set<string>();
    const allowedDomains = new Set<string>(this.extractAllowedDomainDirectives(code));
    const staticHostVars = new Map<string, string>();
    let usesExternalApi = false;

    const resolveStaticHost = (expr: any): string | null =>
      this.extractStaticHttpsHostFromJsExpr(expr, staticHostVars);

    walk.simple(ast, {
      FunctionDeclaration(node: any) {
        if (node.id?.name && node.id.name !== '__kanbanUserScript') {
          functions.add(node.id.name);
        }
      },
      VariableDeclarator(node: any) {
        if (node.id?.type === 'Identifier' && node.id.name) {
          variables.add(node.id.name);
          const host = node.init ? resolveStaticHost(node.init) : null;
          if (host) {
            staticHostVars.set(node.id.name, host);
          } else {
            staticHostVars.delete(node.id.name);
          }
        }
      },
      AssignmentExpression(node: any) {
        if (node.left?.type === 'Identifier' && node.left.name) {
          const host = resolveStaticHost(node.right);
          if (host) {
            staticHostVars.set(node.left.name, host);
          } else {
            staticHostVars.delete(node.left.name);
          }
        }
      },
      ImportDeclaration(node: any) {
        if (node.source?.value) {
          imports.add(String(node.source.value));
        }
        blockedReasons.add('ES module import declarations are not permitted.');
      },
      ImportExpression(node: any) {
        if (node.source?.value) {
          imports.add(String(node.source.value));
        }
        blockedReasons.add('Dynamic import() expressions are not permitted.');
      },
      CallExpression(node: any) {
        if (
          node.callee?.type === 'Identifier' &&
          node.callee.name === 'require'
        ) {
          const arg = node.arguments?.[0]?.value;
          if (arg) imports.add(String(arg));
          blockedReasons.add('require() module loading is not permitted.');
        }

        const isHelpersFetchJson =
          node.callee?.type === 'MemberExpression' &&
          node.callee.object?.type === 'Identifier' &&
          node.callee.object.name === 'helpers' &&
          ((!node.callee.computed &&
            node.callee.property?.type === 'Identifier' &&
            node.callee.property.name === 'fetchJson') ||
            (node.callee.computed &&
              node.callee.property?.type === 'Literal' &&
              node.callee.property.value === 'fetchJson'));

        if (isHelpersFetchJson) {
          usesExternalApi = true;
          const host = node.arguments?.[0]
            ? resolveStaticHost(node.arguments[0])
            : null;
          if (host) {
            allowedDomains.add(host);
          }
        }
      },
      Identifier(node: any) {
        if (BLOCKED_IDENTIFIERS.has(node.name)) {
          blockedReasons.add(
            `Access to restricted identifier '${node.name}' is not permitted.`,
          );
        }
      },
      MemberExpression(node: any) {
        if (!node.computed && node.property?.type === 'Identifier') {
          if (BLOCKED_MEMBER_PROPERTIES.has(node.property.name)) {
            blockedReasons.add(
              `Access to property '.${node.property.name}' is not permitted.`,
            );
          }
        } else if (node.computed) {
          if (
            node.property?.type === 'Literal' &&
            typeof node.property.value === 'string' &&
            BLOCKED_MEMBER_PROPERTIES.has(node.property.value)
          ) {
            blockedReasons.add(
              `Access to property ['${node.property.value}'] is not permitted.`,
            );
          }
          if (
            node.object?.type === 'Identifier' &&
            BLOCKED_IDENTIFIERS.has(node.object.name)
          ) {
            blockedReasons.add(
              `Computed property access on '${node.object.name}' is not permitted.`,
            );
          }
        }
      },
    });

    const finalJs = this.rewriteTrailingExpressionAsReturn(wrappedJs, ast, jsToParse);
    const reasonsList = Array.from(blockedReasons).slice(0, 15);
    return {
      metadata: {
        language,
        validSyntax: true,
        safe: reasonsList.length === 0,
        functions: Array.from(functions).slice(0, 25),
        variables: Array.from(variables).slice(0, 25),
        imports: Array.from(imports).slice(0, 25),
        blockedReasons: reasonsList,
        syntaxError: null,
        usesExternalApi,
        allowedDomains: Array.from(allowedDomains).slice(0, 20),
      },
      transpiledJs: finalJs,
    };
  }

  /**
   * Rewrites a trailing top-level ExpressionStatement (e.g. `({ city: 'Ahmedabad' });`)
   * into an explicit `return (...);` so scripts work with or without `return`.
   */
  private rewriteTrailingExpressionAsReturn(
    wrappedJs: string,
    ast: acorn.Node,
    fallbackBody: string,
  ): string {
    const fnNode = (ast as any)?.body?.[0];
    const fnBody =
      fnNode?.type === 'FunctionDeclaration' ? fnNode.body?.body : null;
    if (!Array.isArray(fnBody) || fnBody.length === 0) {
      return fallbackBody;
    }

    let idx = fnBody.length - 1;
    while (idx >= 0 && fnBody[idx]?.type === 'EmptyStatement') {
      idx--;
    }
    if (idx < 0) {
      return fallbackBody;
    }

    const lastStmt = fnBody[idx];
    if (lastStmt?.type !== 'ExpressionStatement' || !lastStmt.expression) {
      return fallbackBody;
    }

    const header = 'async function __kanbanUserScript(input, helpers) {\n';
    const footer = '\n}';
    if (
      lastStmt.start < header.length ||
      lastStmt.end > wrappedJs.length - footer.length
    ) {
      return fallbackBody;
    }

    const exprSource = wrappedJs.slice(
      lastStmt.expression.start,
      lastStmt.expression.end,
    );
    const rewrittenWrapped =
      wrappedJs.slice(0, lastStmt.start) +
      `return (${exprSource});` +
      wrappedJs.slice(lastStmt.end);

    return rewrittenWrapped.slice(
      header.length,
      rewrittenWrapped.length - footer.length,
    );
  }

  private detectTopLevelModuleStatements(
    language: 'javascript' | 'typescript',
    code: string,
  ): ScriptAstMetadata | null {
    const imports = new Set<string>();
    const blockedReasons = new Set<string>();

    if (language === 'typescript') {
      const sourceFile = ts.createSourceFile(
        'user-script.ts',
        code,
        ts.ScriptTarget.ES2022,
        true,
      );
      for (const stmt of sourceFile.statements) {
        if (ts.isImportDeclaration(stmt) || ts.isImportEqualsDeclaration(stmt)) {
          if (
            ts.isImportDeclaration(stmt) &&
            ts.isStringLiteral(stmt.moduleSpecifier)
          ) {
            imports.add(stmt.moduleSpecifier.text);
          }
          blockedReasons.add(
            "ES module 'import' declarations are not permitted in the sandbox. Use built-in 'input.*' data and 'helpers.fetchJson(\"https://...\")' instead.",
          );
        } else if (
          ts.isExportDeclaration(stmt) ||
          ts.isExportAssignment(stmt) ||
          (ts.canHaveModifiers(stmt) &&
            ts.getModifiers(stmt)?.some(
              (m) => m.kind === ts.SyntaxKind.ExportKeyword,
            ))
        ) {
          blockedReasons.add(
            "ES module 'export' statements are not supported in the sandbox. Return a JSON object directly with 'return { ... };' or define 'run(input, helpers)'.",
          );
        }
      }
    } else {
      try {
        const modAst = acorn.parse(code, {
          ecmaVersion: 'latest',
          sourceType: 'module',
          allowReturnOutsideFunction: true,
        }) as any;
        for (const node of modAst.body || []) {
          if (node.type === 'ImportDeclaration') {
            if (node.source?.value) imports.add(String(node.source.value));
            blockedReasons.add(
              "ES module 'import' declarations are not permitted in the sandbox. Use built-in 'input.*' data and 'helpers.fetchJson(\"https://...\")' instead.",
            );
          } else if (
            node.type === 'ExportNamedDeclaration' ||
            node.type === 'ExportDefaultDeclaration' ||
            node.type === 'ExportAllDeclaration'
          ) {
            blockedReasons.add(
              "ES module 'export' statements are not supported in the sandbox. Return a JSON object directly with 'return { ... };' or define 'run(input, helpers)'.",
            );
          }
        }
      } catch {
        return null;
      }
    }

    if (blockedReasons.size === 0) {
      return null;
    }

    return {
      language,
      validSyntax: true,
      safe: false,
      functions: [],
      variables: [],
      imports: Array.from(imports).slice(0, 25),
      blockedReasons: Array.from(blockedReasons),
      syntaxError: null,
    };
  }

  private extractAllowedDomainDirectives(code: string): string[] {
    const domains = new Set<string>();
    const regex = /(?:^|\r?\n)\s*(?:\/\/|#)\s*@allow-domains\s*:\s*([^\r\n]+)/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(code)) !== null) {
      const tokens = match[1].split(/[\s,;]+/).filter(Boolean);
      for (const raw of tokens) {
        const cleaned = raw
          .trim()
          .toLowerCase()
          .replace(/^https?:\/\//, '')
          .split('/')[0]
          .split(':')[0];
        if (cleaned && !cleaned.includes('*')) {
          domains.add(cleaned);
        }
      }
    }
    return Array.from(domains);
  }

  private extractStaticHttpsHostFromPrefix(
    prefix: string,
    requireDelimiterAfterHost: boolean,
  ): string | null {
    const trimmed = prefix.trim();
    if (!/^https:\/\//i.test(trimmed)) {
      return null;
    }
    const rest = trimmed.slice(8);
    if (!rest) return null;
    const hasDelimiter = /[/?#]/.test(rest);
    if (requireDelimiterAfterHost && !hasDelimiter) {
      return null;
    }
    const authority = rest.split(/[/?#]/, 1)[0];
    const host = authority.split(':', 1)[0].trim().toLowerCase();
    if (!host || host.includes('*') || /\s/.test(host)) {
      return null;
    }
    return host;
  }

  private extractStaticHttpsHostFromJsExpr(
    expr: any,
    staticHostVars: Map<string, string>,
  ): string | null {
    if (!expr) return null;
    if (expr.type === 'Literal' && typeof expr.value === 'string') {
      return this.extractStaticHttpsHostFromPrefix(expr.value, false);
    }
    if (expr.type === 'TemplateLiteral') {
      const firstQuasi =
        expr.quasis?.[0]?.value?.cooked ?? expr.quasis?.[0]?.value?.raw ?? '';
      const hasExpressions = Array.isArray(expr.expressions) && expr.expressions.length > 0;
      return this.extractStaticHttpsHostFromPrefix(firstQuasi, hasExpressions);
    }
    if (expr.type === 'BinaryExpression' && expr.operator === '+') {
      let left = expr.left;
      while (left?.type === 'BinaryExpression' && left.operator === '+') {
        left = left.left;
      }
      if (left?.type === 'Literal' && typeof left.value === 'string') {
        return this.extractStaticHttpsHostFromPrefix(left.value, true);
      }
      return null;
    }
    if (expr.type === 'Identifier' && expr.name) {
      return staticHostVars.get(expr.name) ?? null;
    }
    return null;
  }

  private analyzePythonAst(
    code: string,
    pythonExecutable: string,
  ): Promise<ScriptAstMetadata> {
    return new Promise((resolve) => {
      const child = spawn(
        pythonExecutable,
        ['-I', '-S', '-c', PYTHON_AST_CHECK_SCRIPT],
        {
          env: {},
          stdio: ['pipe', 'pipe', 'pipe'],
        },
      );

      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        resolve({
          language: 'python',
          validSyntax: false,
          safe: false,
          functions: [],
          variables: [],
          imports: [],
          blockedReasons: ['Python AST analysis timed out.'],
          syntaxError: 'Python AST analysis timed out.',
        });
      }, 2500);

      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString('utf8');
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        this.logger.warn(`Python AST checker error: ${err.message}`);
        resolve({
          language: 'python',
          validSyntax: false,
          safe: false,
          functions: [],
          variables: [],
          imports: [],
          blockedReasons: ['Unable to execute Python AST analyzer.'],
          syntaxError: 'Unable to execute Python AST analyzer.',
        });
      });
      child.on('close', () => {
        clearTimeout(timer);
        try {
          const parsed = JSON.parse(stdout.trim());
          resolve({
            language: 'python',
            validSyntax: Boolean(parsed.validSyntax),
            safe: Boolean(parsed.safe),
            functions: Array.isArray(parsed.functions) ? parsed.functions : [],
            variables: Array.isArray(parsed.variables) ? parsed.variables : [],
            imports: Array.isArray(parsed.imports) ? parsed.imports : [],
            blockedReasons: Array.isArray(parsed.blockedReasons)
              ? parsed.blockedReasons
              : [],
            syntaxError: parsed.syntaxError || null,
            usesExternalApi: Boolean(parsed.usesExternalApi),
            allowedDomains: Array.isArray(parsed.allowedDomains)
              ? parsed.allowedDomains
              : [],
          });
        } catch {
          resolve({
            language: 'python',
            validSyntax: false,
            safe: false,
            functions: [],
            variables: [],
            imports: [],
            blockedReasons: [],
            syntaxError: stderr.trim() || 'Failed to parse Python AST output.',
          });
        }
      });

      child.stdin.write(code);
      child.stdin.end();
    });
  }
}
