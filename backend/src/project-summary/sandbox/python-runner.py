import collections
import datetime
import functools
import itertools
import json
import math
import re
import statistics
import sys

try:
    import resource
    # 64 MB address space / CPU time guard on POSIX systems
    resource.setrlimit(resource.RLIMIT_CPU, (4, 5))
    resource.setrlimit(resource.RLIMIT_AS, (96 * 1024 * 1024, 96 * 1024 * 1024))
except Exception:
    pass

SAFE_BUILTINS = {
    "abs": abs,
    "all": all,
    "any": any,
    "bool": bool,
    "dict": dict,
    "enumerate": enumerate,
    "filter": filter,
    "float": float,
    "int": int,
    "isinstance": isinstance,
    "len": len,
    "list": list,
    "map": map,
    "max": max,
    "min": min,
    "pow": pow,
    "range": range,
    "reversed": reversed,
    "round": round,
    "set": set,
    "sorted": sorted,
    "str": str,
    "sum": sum,
    "tuple": tuple,
    "zip": zip,
    "True": True,
    "False": False,
    "None": None,
}

ALLOWED_MODULES = {
    "math": math,
    "json": json,
    "statistics": statistics,
    "datetime": datetime,
    "collections": collections,
    "itertools": itertools,
    "re": re,
    "functools": functools,
}

def safe_import(name, globals=None, locals=None, fromlist=(), level=0):
    root = name.split(".")[0]
    if root not in ALLOWED_MODULES:
        raise ImportError(f"Module '{name}' is not permitted in sandbox")
    return ALLOWED_MODULES[root]

SAFE_BUILTINS["__import__"] = safe_import

logs = []

def safe_print(*args, **kwargs):
    if len(logs) >= 25:
        return
    line = " ".join(str(a) for a in args)[:300]
    logs.append(line)

SAFE_BUILTINS["print"] = safe_print

class SafeHelpers:
    def __init__(self, allow_external_api):
        self._allow_external_api = bool(allow_external_api)
        self._call_count = 0
        self._req_seq = 0

    def round(self, value, decimals=2):
        return round(float(value), int(decimals))

    def sum(self, values):
        if not isinstance(values, (list, tuple)):
            return 0
        return sum(float(v) for v in values if isinstance(v, (int, float)) and not isinstance(v, bool))

    def avg(self, values):
        if not isinstance(values, (list, tuple)):
            return 0
        nums = [float(v) for v in values if isinstance(v, (int, float)) and not isinstance(v, bool)]
        return (sum(nums) / len(nums)) if nums else 0

    def fetchJson(self, url):
        if not self._allow_external_api:
            raise RuntimeError("External API access is disabled or unconfigured. Use a literal https:// URL or add '# @allow-domains: example.com'.")
        if not isinstance(url, str) or not url.strip():
            raise ValueError("helpers.fetchJson(url) requires a non-empty URL string.")
        if self._call_count >= 3:
            raise RuntimeError("External API call limit exceeded (maximum 3 calls per script run).")
        self._call_count += 1
        self._req_seq += 1
        req_id = f"py-{self._req_seq}"
        sys.stdout.write(json.dumps({"type": "http_get", "id": req_id, "url": url}) + "\n")
        sys.stdout.flush()
        response_line = sys.stdin.readline()
        if not response_line:
            raise RuntimeError("Host closed IPC channel during external API request.")
        resp = json.loads(response_line)
        if not resp.get("ok"):
            raise RuntimeError(resp.get("error") or "External API request failed.")
        return resp.get("data")

def main():
    raw_payload = sys.stdin.readline()
    if not raw_payload:
        sys.stdout.write(json.dumps({"type": "result", "ok": False, "data": None, "logs": logs, "error": "Empty sandbox input payload."}) + "\n")
        sys.stdout.flush()
        return

    payload = json.loads(raw_payload)
    code = payload.get("code", "")
    user_input = payload.get("input", {})
    allow_external_api = bool(payload.get("allowExternalApi", False))

    env = {
        "__builtins__": SAFE_BUILTINS,
        "input": user_input,
        "helpers": SafeHelpers(allow_external_api),
        "result": None,
    }

    try:
        exec(compile(code, "<user_script>", "exec"), env, env)
        output = env.get("result")
        if output is None and callable(env.get("run")):
            fn = env["run"]
            output = fn(user_input, env["helpers"]) if getattr(getattr(fn, "__code__", None), "co_argcount", 1) >= 2 else fn(user_input)
        elif output is None and callable(env.get("summarize")):
            fn = env["summarize"]
            output = fn(user_input, env["helpers"]) if getattr(getattr(fn, "__code__", None), "co_argcount", 1) >= 2 else fn(user_input)

        serialized = json.dumps({"type": "result", "ok": True, "data": output, "logs": logs, "error": None})
        sys.stdout.write(serialized + "\n")
        sys.stdout.flush()
    except Exception as exc:
        sys.stdout.write(json.dumps({
            "type": "result",
            "ok": False,
            "data": None,
            "logs": logs,
            "error": f"{type(exc).__name__}: {str(exc)}"
        }) + "\n")
        sys.stdout.flush()

if __name__ == "__main__":
    main()
