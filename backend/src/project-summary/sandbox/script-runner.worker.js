'use strict';

const vm = require('vm');
const crypto = require('crypto');

const MAX_LOGS = 25;
const MAX_LOG_LINE_LEN = 300;
const MAX_EXTERNAL_CALLS = 3;

function deepFreeze(obj, seen = new WeakSet()) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (seen.has(obj)) return obj;
  seen.add(obj);
  Object.freeze(obj);
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key], seen);
  }
  return obj;
}

const pendingHttpRequests = new Map();
let httpCallCount = 0;

process.on('message', (msg) => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'http_response' && msg.id) {
    const resolver = pendingHttpRequests.get(msg.id);
    if (resolver) {
      pendingHttpRequests.delete(msg.id);
      if (msg.ok) {
        resolver.resolve(msg.data);
      } else {
        resolver.reject(new Error(msg.error || 'External API request rejected'));
      }
    }
    return;
  }

  if (msg.type === 'run') {
    runUserCode(msg).catch((err) => {
      process.send({
        type: 'result',
        ok: false,
        logs: [],
        error: err && err.message ? String(err.message) : 'Script execution failed',
      });
      process.exit(0);
    });
  }
});

function requestHostHttpGet(url) {
  httpCallCount += 1;
  if (httpCallCount > MAX_EXTERNAL_CALLS) {
    return Promise.reject(
      new Error(`Maximum of ${MAX_EXTERNAL_CALLS} external API calls per script run exceeded.`),
    );
  }
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingHttpRequests.delete(id);
      reject(new Error('External API request timed out.'));
    }, 3500);
    pendingHttpRequests.set(id, {
      resolve: (data) => {
        clearTimeout(timer);
        resolve(data);
      },
      reject: (err) => {
        clearTimeout(timer);
        reject(err);
      },
    });
    process.send({ type: 'http_get', id, url: String(url || '') });
  });
}

async function runUserCode(payload) {
  const logs = [];
  const appendLog = (...args) => {
    if (logs.length >= MAX_LOGS) return;
    const text = args
      .map((a) => {
        if (typeof a === 'string') return a;
        try {
          return JSON.stringify(a);
        } catch {
          return String(a);
        }
      })
      .join(' ')
      .slice(0, MAX_LOG_LINE_LEN);
    logs.push(text);
  };

  const frozenInput = deepFreeze(payload.input || {});
  const helpers = Object.freeze({
    fetchJson: payload.allowExternalApi
      ? (url) => requestHostHttpGet(url)
      : () =>
          Promise.reject(
            new Error(
              'External API access is disabled for this script. Use a literal https:// URL or add // @allow-domains: example.com.',
            ),
          ),
    sum: (arr) =>
      Array.isArray(arr)
        ? arr.reduce((acc, v) => acc + (Number.isFinite(Number(v)) ? Number(v) : 0), 0)
        : 0,
    avg: (arr) => {
      if (!Array.isArray(arr) || arr.length === 0) return 0;
      const nums = arr.map((v) => Number(v)).filter((v) => Number.isFinite(v));
      return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
    },
    round: (val, decimals = 2) => {
      const n = Number(val);
      if (!Number.isFinite(n)) return 0;
      const factor = Math.pow(10, Math.min(6, Math.max(0, Number(decimals) || 0)));
      return Math.round(n * factor) / factor;
    },
  });

  const sandbox = {
    input: frozenInput,
    helpers,
    console: Object.freeze({
      log: appendLog,
      info: appendLog,
      warn: appendLog,
      error: appendLog,
    }),
    JSON,
    Math,
    Date,
    Array,
    Object,
    Map,
    Set,
    Number,
    String,
    Boolean,
    RegExp,
    Promise,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
  };

  const context = vm.createContext(sandbox, {
    name: 'kanban-script-sandbox',
    codeGeneration: { strings: false, wasm: false },
  });

  const wrappedCode = `
    (async function __kanbanEntry(input, helpers) {
      "use strict";
      ${payload.code}
      if (typeof run === "function") {
        return await run(input, helpers);
      }
      if (typeof main === "function") {
        return await main(input, helpers);
      }
      if (typeof summarize === "function") {
        return await summarize(input, helpers);
      }
      return undefined;
    })(input, helpers)
  `;

  try {
    const compiled = new vm.Script(wrappedCode, {
      filename: 'user-script.js',
    });
    const resultPromise = compiled.runInContext(context, {
      timeout: Math.min(payload.timeoutMs || 4500, 4500),
      breakOnSigint: true,
    });
    const rawOutput = await resultPromise;
    if (rawOutput === undefined) {
      process.send({
        type: 'result',
        ok: false,
        data: null,
        logs,
        error:
          "Script finished without returning a value. End with an expression like '({ ... });', add a 'return { ... };' statement, or define 'run(input, helpers)'.",
      });
      return;
    }

    const serialized = JSON.stringify(rawOutput);
    if (serialized === undefined) {
      throw new Error(
        'Script returned a non-JSON-serializable value. Return a plain object, array, string, number, boolean, or null.',
      );
    }
    const normalized = JSON.parse(serialized);

    process.send({
      type: 'result',
      ok: true,
      data: normalized,
      logs,
    });
  } catch (err) {
    const msg =
      err && err.message
        ? String(err.message).replace(/user-script\.js:\d+/g, 'script')
        : 'Script execution failed';
    process.send({
      type: 'result',
      ok: false,
      data: null,
      logs,
      error: msg,
    });
  } finally {
    setTimeout(() => process.exit(0), 20);
  }
}
