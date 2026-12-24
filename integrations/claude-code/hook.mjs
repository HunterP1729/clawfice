#!/usr/bin/env node
// Clawfice — Claude Code hook (standalone, zero dependencies).
//
// Claude Code runs this script for each configured hook event and pipes the
// event JSON to stdin. The script builds a WHITELISTED, privacy-safe payload
// and POSTs it to the local Clawfice service on 127.0.0.1.
//
// Guarantees (this script must never interfere with Claude Code):
//   - always exits with code 0 and never writes to stdout
//   - writes to stderr only when AGENT_OFFICE_DEBUG=1
//   - stdin is capped at 1 MiB / 3 s, the HTTP request at 1.5 s
//   - every error is swallowed; if the service is not running nothing happens
//   - prompts, tool inputs/outputs, messages, transcript paths and raw error
//     texts NEVER leave this process
//   - file paths never leave it either: a completed edit sends a hash of the
//     path, keyed with the local token, so the office can tell "same file"
//   - commands and their output are only classified here ("tests passed")
//   - with "shareIdeas": true, lines an agent marks "IDEA:" and the short
//     summary of agent-to-agent messages are sent too (off by default)
//
// Config: $AGENT_OFFICE_HOME/config.json, else <this script dir>/../config.json
// when installed in <data dir>/bin, else ~/.agent-office-3d/config.json.
// Env: AGENT_OFFICE_DISABLED=1 (no-op), AGENT_OFFICE_PORT (port override),
//      AGENT_OFFICE_DEBUG=1 (diagnostics to stderr, never payload contents).
//
// The trailing "--agent-office-3d" argument in the installed command is only an
// ownership marker for the uninstaller; argv is ignored here.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MAX_STDIN_BYTES = 1024 * 1024;
const STDIN_TIMEOUT_MS = 3000;
const POST_TIMEOUT_MS = 1500;
const HARD_EXIT_MS = 5000;
const TOKEN_HEADER = 'x-agent-office-token';
const PROVIDER = 'claude-code';

const SUBAGENT_TOOLS = new Set(['Agent', 'Task']);
const FILE_TOOLS = new Set(['Read', 'Edit', 'Write', 'NotebookEdit', 'MultiEdit']);
const WRITE_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'MultiEdit']);

const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);
/** Tools whose identical calls mean "trying the same thing again". Waiting and polling tools are left out. */
const LOOP_TOOLS = new Set([...FILE_TOOLS, ...SHELL_TOOLS, 'Grep', 'Glob', 'WebFetch', 'WebSearch']);
const MESSAGE_TOOLS = new Set(['SendMessage', 'SubagentHandback']);
const DOC_FILE = /\.(md|mdx|markdown|txt|rst|adoc)$/i;
const MAX_FILE_KEYS = 50;
const MAX_IDEAS = 5;

const RE_EVENT = /^[A-Za-z]{1,64}$/;
const RE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const RE_TOOL = /^[A-Za-z0-9_.:-]{1,128}$/;
const RE_CATEGORY = /^[a-z_]{1,40}$/;
const RE_MODE = /^[A-Za-z_-]{1,40}$/;
// Control characters and bidi overrides are stripped from every free string.
// eslint-disable-next-line no-control-regex
const RE_UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f\u202A-\u202E\u2066-\u2069]/g;

function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Strip unsafe characters and truncate to `max` code points. Returns undefined for non-strings/empty. */
function cleanString(v, max) {
  if (typeof v !== 'string') return undefined;
  const s = v.replace(RE_UNSAFE_CHARS, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return undefined;
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : s;
}

function matching(v, re) {
  return typeof v === 'string' && re.test(v) ? v : undefined;
}

function fileBasename(p) {
  if (typeof p !== 'string') return undefined;
  const parts = p.replace(/[\\/]+$/, '').split(/[\\/]/);
  return cleanString(parts[parts.length - 1], 120);
}

/**
 * Opaque key of a file: HMAC of its canonical path. The same file always gives the same
 * key on this machine, however the path was written (relative, symlink, letter case).
 */
export function fileKeyOf(file, cwd, secret) {
  if (typeof file !== 'string' || !file || !secret) return undefined;
  let full = path.resolve(typeof cwd === 'string' && cwd ? cwd : '.', file);
  try {
    full = fs.realpathSync.native(full);
  } catch {
    // Deleted or unreadable since the edit: the resolved path is good enough.
  }
  if (process.platform === 'win32' || process.platform === 'darwin') full = full.toLowerCase();
  return crypto.createHmac('sha256', secret).update(full).digest('hex').slice(0, 32);
}

/** Opaque key of a tool call: the same tool with the same input gives the same key. The input is not sent. */
export function callKeyOf(toolName, input, secret) {
  if (!secret || !LOOP_TOOLS.has(toolName) || !isPlainObject(input)) return undefined;
  // Claude words the description of the same command differently each time.
  const { description: _description, ...rest } = input;
  return crypto.createHmac('sha256', secret).update(`call:${toolName}:${JSON.stringify(rest)}`).digest('hex').slice(0, 32);
}

/* ------------------------- checks (tests, build...) ------------------------- */

/** Optional launcher before a tool: "npx ", "uv run ", "pnpm exec "... */
const LAUNCHER = '(?:(?:npx|bunx|pnpm|yarn|bun|uv|poetry|pipenv|bundle)\\s+(?:(?:exec|run|dlx|x)\\s+)?(?:-\\S+\\s+)*)?';
/** "npm run ", "pnpm ", "yarn -s "... */
const SCRIPT = '(?:npm|pnpm|yarn|bun)(?:\\.cmd)?\\s+(?:-\\S+\\s+)*(?:run\\s+|run-script\\s+)?';
const END = '(?=\\s|$)';
const anyOf = (...sources) => new RegExp(`^(?:${sources.join('|')})`);
const CHECKS = [
  [
    'test',
    anyOf(
      `${SCRIPT}(?:test|t)(?::[\\w:-]+)?${END}`,
      `${LAUNCHER}(?:vitest|jest|mocha|ava|pytest|rspec|phpunit|ctest|tox|nox|playwright test|cypress run)${END}`,
      `(?:cargo|go|dotnet|deno|swift|mix|flutter|dart)\\s+test${END}`,
      'cargo\\s+nextest',
      `node\\s+(?:\\S+\\s+)*--test${END}`,
      '(?:python3?|py)\\s+(?:-\\S+\\s+)*-m\\s+(?:pytest|unittest)',
      `make\\s+(?:test|check)${END}`,
      `(?:\\./)?(?:mvnw?|gradlew?)(?:\\.bat|\\.cmd)?\\s+(?:\\S+\\s+)*(?:\\S+:)?(?:test|verify|check)${END}`,
    ),
  ],
  ['typecheck', anyOf(`${SCRIPT}(?:typecheck|type-check|tsc)${END}`, `${LAUNCHER}(?:tsc|vue-tsc|mypy|pyright)${END}`, `cargo\\s+check${END}`)],
  ['lint', anyOf(`${SCRIPT}lint(?::[\\w:-]+)?${END}`, `${LAUNCHER}(?:eslint|ruff|flake8|biome|golangci-lint|rubocop)${END}`, 'cargo\\s+clippy')],
  ['build', anyOf(`${SCRIPT}build(?::[\\w:-]+)?${END}`, `(?:cargo|go|dotnet|swift|flutter)\\s+build${END}`, 'make(?:\\s+(?:all|build))?$')],
];
/** Lists or describes tests instead of running them. */
const NOT_A_RUN = /\s(?:--help|-h|--version|--list(?:-?tests)?|--collect-only|--no-run)(?=[\s=]|$)/i;

/**
 * Which check a shell command runs, and whether its exit code reflects that check:
 * `npm test | tail` and `npm test; echo ok` run tests but always look successful.
 *
 * @param {unknown} command
 * @param {string[]} [testCommands] extra commands the user counts as tests
 */
export function classifyCommand(command, testCommands = []) {
  if (typeof command !== 'string') return null;
  const text = command
    .slice(0, 20_000)
    .replace(/<<-?\s*(['"]?)(\w+)\1[\s\S]*?\n\s*\2(?=\s|$)/g, ' ') // heredoc bodies
    .replace(/\\\r?\n/g, ' ') // line continuations
    .replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, (q) => (/[\s;|&]/.test(q) ? 'QUOTED' : q.slice(1, -1)))
    .replace(/\d?>&\d|&?\d?>>?\s*[^\s;|&]+/g, ' '); // redirections
  const pipefail = /set\s+-\w*o\s+pipefail/.test(text);
  const parts = text.split(/(&&|\|\||[;|&\n])/);
  let found = null;
  for (let i = 0; i < parts.length; i += 2) {
    const segment = parts[i].trim().replace(/^(?:(?:\w+=\S*|time|env|command|sudo|cross-env)\s+)*/, '');
    if (!segment || NOT_A_RUN.test(segment)) continue;
    const custom = testCommands.some((c) => typeof c === 'string' && c.trim() !== '' && `${segment} `.startsWith(`${c.trim()} `));
    const kind = custom ? 'test' : CHECKS.find(([, re]) => re.test(segment))?.[0];
    // Tests win over the lint/build that often runs in the same line.
    if (!kind || (found && (kind !== 'test' || found.kind === 'test'))) continue;
    const operators = [];
    for (let j = i + 1; j < parts.length; j += 2) if (parts[j] === '&' || parts[j + 1].trim()) operators.push(parts[j]);
    found = {
      kind,
      trusted: operators.every((op) => op === '&&' || (pipefail && op === '|')),
      last: operators.length === 0,
    };
  }
  return found;
}

/** Outcome according to a test runner's own summary, or null when there is none. */
export function readTestSummary(output) {
  if (typeof output !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const tail = output.slice(-20_000).replace(/\u001b\[[0-9;]*m/g, '');
  const failed = [
    /\b[1-9]\d*\s+(?:failed|failing|failures?)\b/i,
    /\b(?:failures?|failed|errors?)\s*[:=]\s*[1-9]/i,
    /^\S?\s*fail\s+[1-9]/im,
    /^\s*(?:---\s+)?FAIL(?:ED)?\b/m,
    /test result: FAILED/,
  ];
  if (failed.some((re) => re.test(tail))) return 'failed';
  const passed = [
    /\b[1-9]\d*\s+(?:passed|passing)\b/i,
    /\bpass(?:ed)?\s*[:=]\s*[1-9]/i,
    /^\S?\s*pass\s+[1-9]/im,
    /test result: ok/,
    /^ok\s+\S+/m,
    /^OK\b/m,
  ];
  return passed.some((re) => re.test(tail)) ? 'passed' : null;
}

/** {kind, result} of a finished shell call, or null when it checked nothing. */
function classifyCheck(raw, testCommands) {
  const cmd = classifyCommand(raw.tool_input.command, testCommands);
  if (!cmd || raw.is_interrupt === true) return null;
  const { kind } = cmd;
  const res = isPlainObject(raw.tool_response) ? raw.tool_response : {};
  if (raw.tool_input.run_in_background === true || res.backgroundTaskId || res.interrupted === true) return { kind, result: 'unclear' };
  if (raw.hook_event_name === 'PostToolUseFailure') {
    const summary = kind === 'test' ? readTestSummary(raw.error) : null;
    return { kind, result: summary ?? (cmd.last ? 'failed' : 'unclear') };
  }
  if (cmd.trusted) return { kind, result: 'passed' };
  const summary = kind === 'test' ? readTestSummary(`${res.stdout ?? ''}\n${res.stderr ?? ''}`) : null;
  return { kind, result: summary ?? 'unclear' };
}

/** Paths a completed tool call changed, as reported by Claude Code (used here, never sent). */
function changedFiles(toolName, raw) {
  if (WRITE_TOOLS.has(toolName)) return [raw.tool_input.file_path ?? raw.tool_input.notebook_path];
  const diff = SHELL_TOOLS.has(toolName) && isPlainObject(raw.tool_response) ? raw.tool_response.bashEditDiff : null;
  if (!isPlainObject(diff)) return [];
  return [diff.changedFiles, diff.createdFiles, diff.deletedFiles].flatMap((l) => (Array.isArray(l) ? l : []));
}

/** Lines the agent deliberately marked as ideas: "IDEA: cache the price list". */
export function extractIdeas(text) {
  if (typeof text !== 'string') return [];
  const ideas = [];
  for (const m of text.slice(-100_000).matchAll(/^[ \t]*(?:[-*>][ \t]+)?\*{0,2}IDEA\*{0,2}:\*{0,2}[ \t]*(\S.*)$/gm)) {
    const idea = cleanString(m[1].replaceAll('**', ''), 140);
    if (idea) ideas.push(idea);
    if (ideas.length >= MAX_IDEAS) break;
  }
  return ideas;
}

/** Fields of a completed tool call: changed files, launched agent, message recipient. */
function completedToolDetail(toolName, raw, options) {
  const input = raw.tool_input;
  /** @type {Record<string, unknown>} */
  const detail = {};
  const files = changedFiles(toolName, raw).filter((f) => typeof f === 'string' && f);
  if (files.length > 0) {
    detail.edited = files.every((f) => DOC_FILE.test(f)) ? 'docs' : 'code';
    const keys = files.slice(0, MAX_FILE_KEYS).flatMap((f) => fileKeyOf(f, raw.cwd, options.fileKeySecret) ?? []);
    if (keys.length > 0) detail.file_keys = [...new Set(keys)];
  }
  if (SUBAGENT_TOOLS.has(toolName) && isPlainObject(raw.tool_response)) {
    const launched = matching(raw.tool_response.agentId, RE_ID);
    const name = matching(input.name, RE_ID);
    if (launched && name) Object.assign(detail, { launched_id: launched, agent_name: name });
  }
  if (toolName === 'SubagentHandback') detail.to = 'main';
  if (toolName === 'SendMessage') {
    const to = matching(input.to, RE_ID);
    const summary = options.shareIdeas === true ? cleanString(input.summary, 100) : undefined;
    if (to) detail.to = to;
    if (to && summary) detail.summary = summary;
  }
  return detail;
}

/**
 * Coarse, local classification of a tool failure. The raw error text is only
 * inspected here and never forwarded.
 */
export function classifyToolError(error, isInterrupt) {
  if (isInterrupt === true) return 'interrupted';
  if (typeof error !== 'string') return 'other';
  const e = error.slice(0, 4000);
  if (/interrupt|aborted|cancell?ed by (the )?user/i.test(e)) return 'interrupted';
  if (/timed? ?out|timeout|ETIMEDOUT|deadline exceeded/i.test(e)) return 'timeout';
  if (/does not exist|not found|no such file|ENOENT|cannot find|could not find|unknown file/i.test(e)) return 'not_found';
  if (/permission|EACCES|EPERM|access is denied|not permitted|not allowed|forbidden|unauthori[sz]ed|denied/i.test(e)) {
    return 'permission';
  }
  if (/invalid|validation|malformed|must be|is required|required parameter|expected|unexpected|parse error|InputValidationError/i.test(e)) {
    return 'invalid_input';
  }
  return 'other';
}

/**
 * Build the whitelisted payload sent to the local service.
 * Anything not explicitly listed here is dropped.
 *
 * @param {unknown} raw  hook event JSON from Claude Code
 * @param {{ shareFileNames?: boolean, fileKeySecret?: string, callKeySecret?: string, shareIdeas?: boolean, testCommands?: string[] }} [options]
 * @returns {Record<string, unknown> | null} null when the input is not a usable hook event
 */
export function sanitizePayload(raw, options = {}) {
  if (!isPlainObject(raw)) return null;
  const event = matching(raw.hook_event_name, RE_EVENT);
  const sessionId = matching(raw.session_id, RE_ID);
  if (!event || !sessionId) return null;

  /** @type {Record<string, unknown>} */
  const out = { hook_event_name: event, session_id: sessionId };
  const put = (key, value) => {
    if (value !== undefined) out[key] = value;
  };

  put('cwd', cleanString(raw.cwd, 1024));
  put('agent_id', matching(raw.agent_id, RE_ID));
  put('agent_type', cleanString(raw.agent_type, 64));
  const toolName = matching(raw.tool_name, RE_TOOL);
  put('tool_name', toolName);
  put('tool_use_id', matching(raw.tool_use_id, RE_ID));
  put('source', matching(raw.source, RE_CATEGORY));
  // `reason` is a category for SessionEnd; PermissionDenied may carry free text, which the regex rejects.
  put('reason', matching(raw.reason, RE_CATEGORY));
  put('notification_type', matching(raw.notification_type, /^[a-z_]{1,64}$/));
  put('permission_mode', matching(raw.permission_mode, RE_MODE));
  if (typeof raw.is_interrupt === 'boolean') out.is_interrupt = raw.is_interrupt;
  put('model', cleanString(raw.model, 100));
  put('session_title', cleanString(raw.session_title, 80));

  if (event === 'StopFailure') {
    put('error_kind', matching(raw.error, RE_CATEGORY));
  } else if (event === 'PostToolUseFailure') {
    out.error_kind = classifyToolError(raw.error, raw.is_interrupt);
  }

  if (toolName && isPlainObject(raw.tool_input)) {
    const input = raw.tool_input;
    /** @type {Record<string, unknown>} */
    const detail = event === 'PostToolUse' ? completedToolDetail(toolName, raw, options) : {};
    if (SUBAGENT_TOOLS.has(toolName)) {
      const description = cleanString(input.description, 100);
      const subagentType = cleanString(input.subagent_type, 64);
      if (description) detail.description = description;
      if (subagentType) detail.subagent_type = subagentType;
    } else if (options.shareFileNames === true && FILE_TOOLS.has(toolName)) {
      const file = fileBasename(input.file_path ?? input.notebook_path);
      if (file) detail.file = file;
    }
    if ((event === 'PostToolUse' || event === 'PostToolUseFailure') && SHELL_TOOLS.has(toolName)) {
      const check = classifyCheck(raw, options.testCommands);
      if (check) detail.check = check;
    }
    if (event === 'PostToolUse' || event === 'PostToolUseFailure') {
      const callKey = callKeyOf(toolName, input, options.callKeySecret);
      if (callKey) detail.call_key = callKey;
    }
    if (Object.keys(detail).length > 0) out.tool_detail = detail;
  }

  if (options.shareIdeas === true) {
    let text;
    if (event === 'Stop' || event === 'SubagentStop') text = raw.last_assistant_message;
    else if (event === 'PostToolUse' && MESSAGE_TOOLS.has(toolName)) text = raw.tool_input?.message;
    const ideas = extractIdeas(text);
    if (ideas.length > 0) out.ideas = ideas;
  }

  return out;
}

/* --------------------------------- runtime --------------------------------- */

function debug(message) {
  if (process.env.AGENT_OFFICE_DEBUG === '1') {
    try {
      process.stderr.write(`[agent-office-3d hook] ${message}\n`);
    } catch {}
  }
}

function readJsonFile(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

function loadConfig() {
  const candidates = [];
  const home = process.env.AGENT_OFFICE_HOME;
  if (home && home.trim()) {
    candidates.push(path.join(path.resolve(home), 'config.json'));
  } else {
    const scriptDir = path.dirname(fileURLToPath(import.meta.url));
    if (path.basename(scriptDir) === 'bin') candidates.push(path.join(scriptDir, '..', 'config.json'));
    candidates.push(path.join(os.homedir(), '.agent-office-3d', 'config.json'));
  }
  for (const file of candidates) {
    const cfg = readJsonFile(file);
    if (!isPlainObject(cfg) || typeof cfg.token !== 'string' || !/^[a-f0-9]{32,128}$/.test(cfg.token)) continue;
    let port = Number.isInteger(cfg.port) && cfg.port > 0 && cfg.port < 65536 ? cfg.port : 4317;
    const envPort = Number(process.env.AGENT_OFFICE_PORT);
    if (Number.isInteger(envPort) && envPort > 0 && envPort < 65536) port = envPort;
    return {
      port,
      token: cfg.token,
      shareFileNames: cfg.shareFileNames === true,
      collisionRadar: cfg.collisionRadar !== false,
      stuckDetector: cfg.stuckDetector !== false,
      shareIdeas: cfg.shareIdeas === true,
      testCommands: Array.isArray(cfg.testCommands) ? cfg.testCommands : [],
    };
  }
  return null;
}

function readStdin() {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        process.stdin.removeAllListeners('data');
        process.stdin.pause();
        process.stdin.destroy();
      } catch {}
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), STDIN_TIMEOUT_MS);
    try {
      process.stdin.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_STDIN_BYTES) return finish(null);
        chunks.push(chunk);
      });
      process.stdin.on('end', () => finish(Buffer.concat(chunks).toString('utf8')));
      process.stdin.on('error', () => finish(null));
    } catch {
      finish(null);
    }
  });
}

// node:http instead of global fetch: same semantics (AbortController timeout),
// but avoids loading undici, which costs ~30-40 ms per hook call on Windows.
function post(port, token, envelope) {
  return new Promise((resolve) => {
    const body = Buffer.from(JSON.stringify(envelope), 'utf8');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), POST_TIMEOUT_MS);
    const done = (msg) => {
      clearTimeout(timer);
      debug(msg);
      resolve();
    };
    try {
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          path: `/api/events/${PROVIDER}`,
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'content-length': body.length,
            [TOKEN_HEADER]: token,
          },
          signal: controller.signal,
          agent: false,
        },
        (res) => {
          res.resume();
          res.on('end', () => done(`POST -> HTTP ${res.statusCode}`));
          res.on('error', () => done('response error'));
        },
      );
      req.on('error', (err) => done(`service unreachable (${err && (err.code || err.name)})`));
      req.end(body);
    } catch (err) {
      done(`request failed (${err && err.name})`);
    }
  });
}

async function main() {
  if (process.env.AGENT_OFFICE_DISABLED === '1') return debug('disabled via AGENT_OFFICE_DISABLED=1');
  // Taken first: the order of edits and tests matters, and reading stdin takes time.
  const ts = Date.now();
  const text = await readStdin();
  if (!text || !text.trim()) return debug('empty or oversized stdin');
  let raw;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return debug('stdin is not valid JSON');
  }
  const cfg = loadConfig();
  if (!cfg) return debug('no valid config.json found (run "npm run setup")');
  const payload = sanitizePayload(raw, {
    shareFileNames: cfg.shareFileNames,
    fileKeySecret: cfg.collisionRadar ? cfg.token : undefined,
    callKeySecret: cfg.stuckDetector ? cfg.token : undefined,
    shareIdeas: cfg.shareIdeas,
    testCommands: cfg.testCommands,
  });
  if (!payload) return debug('not a recognizable hook event');
  await post(cfg.port, cfg.token, { v: 1, source: 'hook', ts, payload });
}

function isMainModule() {
  try {
    if (!process.argv[1]) return false;
    const self = fs.realpathSync(fileURLToPath(import.meta.url));
    const entry = fs.realpathSync(path.resolve(process.argv[1]));
    if (self === entry) return true;
    if (process.platform === 'win32' && self.toLowerCase() === entry.toLowerCase()) return true;
    return pathToFileURL(entry).href === import.meta.url;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  // Safety net: never keep Claude Code waiting, whatever happens.
  setTimeout(() => process.exit(0), HARD_EXIT_MS).unref();
  process.on('uncaughtException', (err) => {
    debug(`uncaught: ${err && err.name}`);
    process.exit(0);
  });
  process.on('unhandledRejection', () => process.exit(0));
  main()
    .catch((err) => debug(`failed: ${err && err.name}`))
    .finally(() => process.exit(0));
}
