import * as dns from 'dns/promises';
import { ScriptAstService } from './script-ast.service';
import { ScriptSandboxService } from './script-sandbox.service';

describe('ScriptAstService & ScriptSandboxService', () => {
  let astService: ScriptAstService;
  let sandboxService: ScriptSandboxService;

  beforeAll(() => {
    astService = new ScriptAstService();
    sandboxService = new ScriptSandboxService(astService);
    sandboxService.onModuleInit();
  });

  it('analyzes and extracts metadata from valid JavaScript', async () => {
    const res = await astService.analyzeScript(
      'javascript',
      `
        const multiplier = 2;
        function calculate(val) {
          return val * multiplier;
        }
        return { score: calculate(input.counts.completedTasks) };
      `,
    );

    expect(res.metadata.validSyntax).toBe(true);
    expect(res.metadata.safe).toBe(true);
    expect(res.metadata.functions).toContain('calculate');
    expect(res.metadata.variables).toContain('multiplier');
  });

  it('blocks dangerous identifiers, require, eval, and constructor escapes', async () => {
    const dangerousSnippets = [
      `const cp = require('child_process'); return cp;`,
      `import axios from 'axios'; return axios;`,
      `export default function run() { return {}; }`,
      `return eval('1+1');`,
      `return process.env.JWT_SECRET;`,
      `return ({})['constructor']['constructor']('return process')();`,
    ];

    for (const code of dangerousSnippets) {
      const res = await astService.analyzeScript('javascript', code);
      expect(res.metadata.safe).toBe(false);
      expect(res.metadata.blockedReasons.length).toBeGreaterThan(0);
    }

    const tsImport = await astService.analyzeScript(
      'typescript',
      `import axios from 'axios';\nreturn { ok: true };`,
    );
    expect(tsImport.metadata.safe).toBe(false);
    expect(tsImport.metadata.blockedReasons[0]).toMatch(/import/i);
  });

  it('reports line-aware syntax errors cleanly', async () => {
    const res = await astService.analyzeScript(
      'javascript',
      `const a = 1;\nconst b = ;`,
    );
    expect(res.metadata.validSyntax).toBe(false);
    expect(res.metadata.syntaxError).toMatch(/line 2/i);
  });

  it('executes safe JavaScript in an isolated child process and returns structured JSON', async () => {
    const outcome = await sandboxService.executeScript({
      language: 'javascript',
      code: `
        const completed = input.counts.completedTasks || 0;
        const total = input.counts.totalTasks || 1;
        const rate = helpers.round((completed / total) * 100, 1);
        console.log('Computed completion rate:', rate);
        return { completionRate: rate, customLabel: input.config.label || 'default' };
      `,
      input: {
        counts: { completedTasks: 7, totalTasks: 10 },
        config: { label: 'sprint-4' },
      },
    });

    expect(outcome.ok).toBe(true);
    expect(outcome.data).toEqual({
      completionRate: 70,
      customLabel: 'sprint-4',
    });
    expect(outcome.logs).toContain('Computed completion rate: 70');
  });

  it('transpiles and executes TypeScript in the isolated sandbox', async () => {
    const outcome = await sandboxService.executeScript({
      language: 'typescript',
      code: `
        interface MetricResult { total: number; status: string }
        const result: MetricResult = {
          total: (input.counts.totalTasks as number) * 2,
          status: 'ok'
        };
        return result;
      `,
      input: {
        counts: { totalTasks: 5 },
      },
    });

    expect(outcome.ok).toBe(true);
    expect(outcome.data).toEqual({ total: 10, status: 'ok' });
  });

  it('terminates infinite loops with a timeout error', async () => {
    const outcome = await sandboxService.executeScript({
      language: 'javascript',
      code: `while (true) {}`,
      input: {},
    });

    expect(outcome.ok).toBe(false);
    expect(outcome.error).toMatch(/timed out/i);
  }, 10000);

  it('blocks unauthorized external API calls and localhost SSRF targets', async () => {
    const disabledRes = await sandboxService.executeScript({
      language: 'javascript',
      code: `return await helpers.fetchJson('https://api.github.com/zen');`,
      input: {},
      allowExternalApi: false,
    });
    expect(disabledRes.ok).toBe(false);
    expect(disabledRes.error).toMatch(/disabled/i);

    const ssrfRes = await sandboxService.executeScript({
      language: 'javascript',
      code: `return await helpers.fetchJson('http://127.0.0.1:4000/api/v1/health');`,
      input: {},
      allowExternalApi: true,
      allowedDomains: ['127.0.0.1'],
    });
    expect(ssrfRes.ok).toBe(false);
    expect(ssrfRes.error).toMatch(/HTTPS/i);
  });

  it('auto-extracts static HTTPS domains and directives from AST and blocks unannotated dynamic URLs', async () => {
    const templateAst = await astService.analyzeScript(
      'javascript',
      `
        const lat = 23.02;
        const url = \`https://api.open-meteo.com/v1/forecast?latitude=\${lat}\`;
        return await helpers.fetchJson(url);
      `,
    );
    expect(templateAst.metadata.usesExternalApi).toBe(true);
    expect(templateAst.metadata.allowedDomains).toEqual(['api.open-meteo.com']);

    const directiveAst = await astService.analyzeScript(
      'typescript',
      `
        // @allow-domains: api.github.com
        const target = input.workspace.slug;
        return await helpers.fetchJson('https://' + target);
      `,
    );
    expect(directiveAst.metadata.usesExternalApi).toBe(true);
    expect(directiveAst.metadata.allowedDomains).toEqual(['api.github.com']);

    const unannotatedDynamic = await sandboxService.executeScript({
      language: 'javascript',
      code: `
        const host = input.workspace.slug;
        return await helpers.fetchJson('https://' + host + '/data');
      `,
      input: { workspace: { slug: 'evil.example' } },
    });
    expect(unannotatedDynamic.ok).toBe(false);
    expect(unannotatedDynamic.error).toMatch(/@allow-domains/i);
  });

  it('supports inline variables, helpers, and domain directives in Python scripts', async () => {
    const pyOutcome = await sandboxService.executeScript({
      language: 'python',
      code: `
# @allow-domains: api.open-meteo.com
target_pct = 75
completed = input.get("counts", {}).get("completedTasks", 0)
total = input.get("counts", {}).get("totalTasks", 1)
ratio = helpers.round((completed / total) * 100, 1)
result = {"ratio": ratio, "meetsTarget": ratio >= target_pct}
`,
      input: { counts: { completedTasks: 8, totalTasks: 10 } },
    });
    expect(pyOutcome.ok).toBe(true);
    expect(pyOutcome.data).toEqual({ ratio: 80, meetsTarget: true });
    expect(pyOutcome.astMetadata?.allowedDomains).toContain('api.open-meteo.com');

    const pyUnannotated = await sandboxService.executeScript({
      language: 'python',
      code: `
host = input.get("host", "example.com")
result = helpers.fetchJson("https://" + host + "/data")
`,
      input: { host: 'evil.example' },
    });
    expect(pyUnannotated.ok).toBe(false);
    expect(pyUnannotated.error).toMatch(/@allow-domains/i);
  });

  it('captures trailing expression objects in sync and async JavaScript/TypeScript scripts without explicit return', async () => {
    const syncOutcome = await sandboxService.executeScript({
      language: 'javascript',
      code: `
        const completed = input.counts.completedTasks;
        ({
          city: "Ahmedabad",
          completed
        });
      `,
      input: { counts: { completedTasks: 12 } },
    });
    expect(syncOutcome.ok).toBe(true);
    expect(syncOutcome.data).toEqual({ city: 'Ahmedabad', completed: 12 });

    const asyncOutcome = await sandboxService.executeScript({
      language: 'typescript',
      code: `
        const label = await Promise.resolve('ready');
        ({ status: label, total: input.counts.totalTasks as number });
      `,
      input: { counts: { totalTasks: 5 } },
    });
    expect(asyncOutcome.ok).toBe(true);
    expect(asyncOutcome.data).toEqual({ status: 'ready', total: 5 });

    const noOutput = await sandboxService.executeScript({
      language: 'javascript',
      code: `const onlyDeclaration = 42;`,
      input: {},
    });
    expect(noOutput.ok).toBe(false);
    expect(noOutput.error).toMatch(/without returning a value/i);
  });

  it('awaits helpers.fetchJson with @allow-domains and captures trailing object expression output and API errors', async () => {
    const dnsSpy = jest
      .spyOn(dns, 'lookup')
      .mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          current: {
            temperature_2m: 31.4,
            relative_humidity_2m: 44,
          },
        }),
    } as any);

    try {
      const successOutcome = await sandboxService.executeScript({
        language: 'javascript',
        code: `
          // @allow-domains: api.open-meteo.com
          const url = "https://api.open-meteo.com/v1/forecast?latitude=23.0225&longitude=72.5714&current=temperature_2m,relative_humidity_2m&timezone=Asia%2FKolkata";
          const data = await helpers.fetchJson(url);
          ({
            city: "Ahmedabad",
            temperature: \`\${data.current.temperature_2m}°C\`,
            humidity: data.current.relative_humidity_2m
          });
        `,
        input: {},
      });

      expect(successOutcome.ok).toBe(true);
      expect(successOutcome.data).toEqual({
        city: 'Ahmedabad',
        temperature: '31.4°C',
        humidity: 44,
      });

      fetchSpy.mockResolvedValueOnce({
        ok: false,
        status: 503,
        text: async () => 'Service Unavailable',
      } as any);

      const failedApiOutcome = await sandboxService.executeScript({
        language: 'javascript',
        code: `
          // @allow-domains: api.open-meteo.com
          const data = await helpers.fetchJson("https://api.open-meteo.com/v1/forecast");
          ({ data });
        `,
        input: {},
      });

      expect(failedApiOutcome.ok).toBe(false);
      expect(failedApiOutcome.error).toMatch(/HTTP 503/);
    } finally {
      dnsSpy.mockRestore();
      fetchSpy.mockRestore();
    }
  });
});
