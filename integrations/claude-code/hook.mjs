#!/usr/bin/env node
// Clawfice — hook (standalone, zero dependencies). Made for Claude Code; other agents use it too.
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
//   - commands and their output are only classified here ("tests passed"), and so is
//     the final message ("says that tests pass": yes or no)
//   - with "shareIdeas": true, lines an agent marks "IDEA:" and the short
//     summary of agent-to-agent messages are sent too (off by default)
//
// Config: $AGENT_OFFICE_HOME/config.json, else <this script dir>/../config.json
// when installed in <data dir>/bin, else ~/.agent-office-3d/config.json.
// Env: AGENT_OFFICE_DISABLED=1 (no-op), AGENT_OFFICE_PORT (port override),
//      AGENT_OFFICE_DEBUG=1 (diagnostics to stderr, never payload contents).
//
// Arguments:
//   --provider=<id>    who sends the events: claude-code (default), codex, hermes, openclaw.
//                      Their events are first turned into the shape Claude Code uses, here,
//                      so the same whitelist decides what leaves this process.
//   --stream           stay open and read one {"ts", "raw"} JSON object per line until the end
//                      of stdin (used by in-process plugins: one Node start instead of many)
//   --agent-office-3d  no effect: marks the command as ours for the uninstaller
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MAX_STDIN_BYTES = 1024 * 1024;
const STDIN_TIMEOUT_MS = 3000;
const POST_TIMEOUT_MS = 1500;
const HARD_EXIT_MS = 5000;
const TOKEN_HEADER = 'x-agent-office-token';

/** Set by the translators below; symbols, so no event read from stdin can carry them. */
const CHANGED_FILES = Symbol('changed files');
const RESULT_UNKNOWN = Symbol('result unknown');
const EXIT_UNKNOWN = Symbol('exit code unknown');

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

/** Absolute path as the system knows it, however it was written (relative, symlink, /c/... in Git Bash). */
function canonicalPath(file, cwd) {
  const native = (p) => (process.platform === 'win32' ? p.replace(/^\/([a-z])(?=\/|$)/i, '$1:/') : p);
  const full = path.resolve(typeof cwd === 'string' && cwd ? native(cwd) : '.', native(file));
  // A deleted file has no real path, but the folder it was in may have one.
  let rest = '';
  for (let dir = full; ; dir = path.dirname(dir)) {
    try {
      return path.join(fs.realpathSync.native(dir), rest);
    } catch {
      if (path.dirname(dir) === dir) return full;
      rest = path.join(path.basename(dir), rest);
    }
  }
}

/** The git working tree around a folder, and the repository its worktrees share. Null outside git. */
function gitTreeOf(folder) {
  for (let dir = folder; ; dir = path.dirname(dir)) {
    const dotGit = path.join(dir, '.git');
    let stat;
    try {
      stat = fs.statSync(dotGit);
    } catch {
      if (path.dirname(dir) === dir) return null;
      continue;
    }
    try {
      if (stat.isDirectory()) return { root: dir, common: dotGit };
      // A linked worktree has a .git file that points to <repository>/.git/worktrees/<name>.
      const target = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotGit, 'utf8'))?.[1].trim();
      if (!target) return null;
      const gitDir = canonicalPath(target, dir);
      const pointer = path.join(gitDir, 'commondir');
      // A submodule has no such file: its git folder is not shared.
      const common = fs.existsSync(pointer) ? canonicalPath(fs.readFileSync(pointer, 'utf8').trim(), gitDir) : gitDir;
      return { root: dir, common };
    } catch {
      return null;
    }
  }
}

function keyOf(text, secret) {
  const same = process.platform === 'win32' || process.platform === 'darwin' ? text.toLowerCase() : text;
  return crypto.createHmac('sha256', secret).update(same).digest('hex').slice(0, 32);
}

/**
 * Opaque key of a file: a keyed hash of where it is. The same file always gives the same key on
 * this machine, and so do its copies in other git worktrees of the same repository.
 */
export function fileKeyOf(file, cwd, secret) {
  if (typeof file !== 'string' || !file || !secret) return undefined;
  const full = canonicalPath(file, cwd);
  const tree = gitTreeOf(path.dirname(full));
  return keyOf(tree ? path.join(tree.common, path.relative(tree.root, full)) : full, secret);
}

/** Opaque key of the git working tree around a folder. Undefined outside git. */
export function treeKeyOf(folder, cwd, secret) {
  if (typeof folder !== 'string' || !folder || !secret) return undefined;
  const tree = gitTreeOf(canonicalPath(folder, cwd));
  return tree ? keyOf(`tree:${tree.root}`, secret) : undefined;
}

/** Folder a shell command works in: `cd ../other && npm test` tests the other folder. */
function commandFolder(command) {
  const m = /^\s*cd\s+(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))\s*(?:&&|;|\n)/.exec(typeof command === 'string' ? command : '');
  return m ? (m[1] ?? m[2] ?? m[3]) : '.';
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
  if (raw[RESULT_UNKNOWN] || raw.tool_input.run_in_background === true || res.backgroundTaskId || res.interrupted === true) return { kind, result: 'unclear' };
  if (raw.hook_event_name === 'PostToolUseFailure') {
    const summary = kind === 'test' ? readTestSummary(raw.error) : null;
    return { kind, result: summary ?? (cmd.last ? 'failed' : 'unclear') };
  }
  if (cmd.trusted && !raw[EXIT_UNKNOWN]) return { kind, result: 'passed' };
  const summary = kind === 'test' ? readTestSummary(`${res.stdout ?? ''}\n${res.stderr ?? ''}`) : null;
  return { kind, result: summary ?? 'unclear' };
}

/** Paths a completed tool call changed, as reported by Claude Code (used here, never sent). */
function changedFiles(toolName, raw) {
  if (raw[CHANGED_FILES]) return raw[CHANGED_FILES];
  if (WRITE_TOOLS.has(toolName)) return [raw.tool_input.file_path ?? raw.tool_input.notebook_path];
  const diff = SHELL_TOOLS.has(toolName) && isPlainObject(raw.tool_response) ? raw.tool_response.bashEditDiff : null;
  if (!isPlainObject(diff)) return [];
  return [diff.changedFiles, diff.createdFiles, diff.deletedFiles].flatMap((l) => (Array.isArray(l) ? l : []));
}

const CLAIM = [
  /\btests?(?:\s+suites?)?\b[^.!?\n]{0,40}?\b(?:pass(?:es|ed|ing)?|green|succeed(?:s|ed)?)\b/i,
  /\b(?:pass(?:es|ed|ing)?|green)\b[^.!?\n]{0,20}?\btests?\b/i,
  /\b[1-9]\d*(?:\s*\/\s*\d+)?\s+pass(?:ed|ing)\b/i,
  /\btestes?\b[^.!?\n]{0,40}?\b(?:pass(?:a|am|ou|aram|ando)|verdes?)\b/i,
];
/** Words that make it a plan, a condition or the opposite. A missed claim is better than a wrong one. */
const NOT_A_CLAIM =
  /\b(?:not|never|cannot|without|unable|no (?:tests?|longer|passing)|should|would|could|will|might|may|must|until|once|if|when|whether|before|to make|make sure|ensure|verify that|fail(?:s|ed|ing|ures?)?|except|skipped|unverified|sem|deve(?:m|ria|riam)?|quando|se|falh\w*)\b|n['’]t\b|(?:^|\s)n[ãa]o\s/i;

/** Does a final message say that tests pass? Read here only; just the yes or no is sent. */
export function claimsTestsPass(text) {
  if (typeof text !== 'string') return false;
  return text
    .slice(-20_000)
    .replace(/[*_`]/g, '')
    .replace(/\b(?:0|no|zero)\s+(?:tests?\s+)?(?:failed|failing|failures?|skipped|errors?)\b/gi, '')
    .split(/(?<=[.!?])\s+|\n+|;\s+/)
    .some((s) => CLAIM.some((re) => re.test(s)) && !NOT_A_CLAIM.test(s));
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
    const tree = treeKeyOf(path.dirname(files[0]), raw.cwd, options.fileKeySecret);
    if (tree) detail.tree_key = tree;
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
      if (check) {
        detail.check = check;
        const tree = treeKeyOf(commandFolder(input.command), raw.cwd, options.fileKeySecret);
        if (tree) detail.tree_key = tree;
      }
    }
    if (event === 'PostToolUse' || event === 'PostToolUseFailure') {
      const callKey = callKeyOf(toolName, input, options.callKeySecret);
      if (callKey) detail.call_key = callKey;
    }
    if (Object.keys(detail).length > 0) out.tool_detail = detail;
  }

  let text;
  if (event === 'Stop' || event === 'SubagentStop') text = raw.last_assistant_message;
  else if (event === 'PostToolUse' && MESSAGE_TOOLS.has(toolName)) text = raw.tool_input?.message;
  if (claimsTestsPass(text)) out.claims_tested = true;
  if (options.shareIdeas === true) {
    const ideas = extractIdeas(text);
    if (ideas.length > 0) out.ideas = ideas;
  }

  return out;
}

/* ------------------------------ other providers ------------------------------ */

// Each translator turns one event of its agent into zero or more events shaped like Claude
// Code's. Nothing is sent from here: the results still go through sanitizePayload.

const text = (v) => (typeof v === 'string' ? v : '');
const parseObject = (v) => {
  if (isPlainObject(v)) return v;
  try {
    const parsed = JSON.parse(text(v));
    return isPlainObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

/** Files named in the headers of a "*** Begin Patch" patch. */
export function filesInPatch(patch) {
  return [...text(patch).matchAll(/^\*\*\* (?:(?:Add|Update|Delete) File|Move to): (.+?)\s*$/gm)].map((m) => m[1]);
}

/** A finished shell command as Claude Code reports it: by its exit code, or failed. */
function shellResult(base, { exitCode, output, background, failed }) {
  if (background) return { ...base, hook_event_name: 'PostToolUse', tool_response: {}, [RESULT_UNKNOWN]: true };
  if (failed || (Number.isInteger(exitCode) && exitCode !== 0)) return { ...base, hook_event_name: 'PostToolUseFailure', error: output };
  return { ...base, hook_event_name: 'PostToolUse', tool_response: { stdout: output }, [EXIT_UNKNOWN]: exitCode !== 0 };
}

/** The user stopped the turn. Claude Code reports it on the tool call it cut short. */
const interrupted = (base) => ({ ...base, hook_event_name: 'PostToolUseFailure', tool_name: 'Turn', is_interrupt: true });

/** Codex hooks (https://developers.openai.com/codex/hooks): almost Claude Code's, with other tools. */
function codexTranslator() {
  return (raw) => {
    const e = raw.hook_event_name;
    if (e === 'Interrupt') return [interrupted({ session_id: raw.session_id, cwd: raw.cwd })];
    if (!isPlainObject(raw.tool_input)) return [raw];
    const input = raw.tool_input;
    const out = { ...raw };
    // Codex puts the tool group in front of the name: multi_agent_v1wait_agent.
    if (typeof raw.tool_name === 'string') out.tool_name = raw.tool_name.replace(/^multi_agent_v\d+_*(?=[a-z])/, '');
    const response = parseObject(raw.tool_response);
    const output = text(raw.tool_response) || text(response.output) || text(response.stdout);
    if (raw.tool_name === 'apply_patch') {
      const files = filesInPatch(input.command ?? input.input);
      out.tool_name = 'Edit';
      out.tool_input = { patch: input.command ?? input.input, ...(files.length === 1 ? { file_path: files[0] } : {}) };
      out[CHANGED_FILES] = files;
    } else if (raw.tool_name === 'spawn_agent') {
      out.tool_name = 'Agent';
      out.tool_input = { subagent_type: input.agent_type };
      out.tool_response = {};
    }
    if (e !== 'PostToolUse') return [out];
    const code = response.exit_code ?? response.metadata?.exit_code ?? /^\s*(?:process exited with code|exit code:?)\s*(-?\d+)/im.exec(output)?.[1];
    const exitCode = code === undefined || code === null ? undefined : Number(code);
    if (raw.tool_name === 'Bash') return [shellResult(out, { exitCode, output })];
    if (raw.tool_name === 'apply_patch' && (exitCode || /^\s*(?:apply_patch verification failed|error|failed)\b/i.test(output))) {
      return [{ ...out, hook_event_name: 'PostToolUseFailure', error: output }];
    }
    return [out];
  };
}

const HERMES_TOOLS = {
  terminal: 'Bash',
  patch: 'Edit',
  write_file: 'Write',
  read_file: 'Read',
  search_files: 'Grep',
  delegate_task: 'Agent',
  web_search: 'WebSearch',
  web_extract: 'WebFetch',
};

/**
 * Hermes plugin events: { event, session_id, cwd, ...fields picked by integrations/hermes/__init__.py }.
 * A delegated agent has a session of its own; here it becomes a subagent of the session that asked.
 */
function hermesTranslator() {
  /** Hermes session id -> who that is in the office. */
  const people = new Map();
  /** Session -> 'working', or the final message once there is one. Absent after the turn. */
  const turns = new Map();
  const whois = (id) => people.get(id) ?? { session_id: id };

  return (raw) => {
    const id = raw.session_id;
    const who = whois(id);
    const base = { ...who, cwd: raw.cwd, model: raw.model };
    switch (raw.event) {
      case 'on_session_start':
        return who.agent_id ? [] : [{ ...base, hook_event_name: 'SessionStart', source: 'startup' }];
      case 'pre_llm_call':
        turns.set(id, { message: undefined });
        return who.agent_id ? [] : [{ ...base, hook_event_name: 'UserPromptSubmit' }];
      case 'post_llm_call':
        turns.set(id, { message: text(raw.assistant_response) });
        return [];
      case 'on_session_end': {
        // Despite its name, the end of a turn. Closing Hermes sends another one: nothing is running then.
        const turn = turns.get(id);
        turns.delete(id);
        if (!turn || who.agent_id) return [];
        if (raw.interrupted === true) return [interrupted(base)];
        if (raw.failed === true) return [{ ...base, hook_event_name: 'StopFailure', error: 'unknown' }];
        return [{ ...base, hook_event_name: 'Stop', last_assistant_message: turn.message }];
      }
      case 'on_session_finalize':
        turns.delete(id);
        if (who.agent_id) return [];
        people.delete(id);
        return [{ ...base, hook_event_name: 'SessionEnd', reason: 'other' }];
      case 'post_compaction': {
        // The conversation goes on under a new id. It is still the same agent.
        const before = raw.old_session_id;
        if (typeof before !== 'string' || before === id) return [{ ...base, hook_event_name: 'PreCompact' }];
        people.set(id, whois(before));
        if (turns.has(before)) turns.set(id, turns.get(before));
        return [{ ...base, ...whois(before), hook_event_name: 'PreCompact' }];
      }
      case 'subagent_start': {
        const lead = whois(raw.parent_session_id);
        const agent = { session_id: lead.session_id, agent_id: matching(raw.child_subagent_id, RE_ID) ?? raw.child_session_id, agent_type: raw.child_role || undefined };
        people.set(raw.child_session_id, agent);
        return [{ ...agent, cwd: raw.cwd, hook_event_name: 'SubagentStart' }];
      }
      case 'subagent_stop': {
        const agent = people.get(raw.child_session_id);
        people.delete(raw.child_session_id);
        turns.delete(raw.child_session_id);
        if (!agent) return [];
        const claim = raw.child_status === 'completed' ? raw.child_summary : undefined;
        return [{ ...agent, cwd: raw.cwd, hook_event_name: 'SubagentStop', last_assistant_message: claim }];
      }
      case 'on_human_input_request':
        if (raw.kind === 'clarify') return [{ ...base, hook_event_name: 'Notification', notification_type: 'elicitation_dialog' }];
        return [{ ...base, hook_event_name: 'PermissionRequest', tool_name: 'Bash' }];
      case 'pre_tool_call':
      case 'post_tool_call':
        return hermesTool(raw, base);
      default:
        return [];
    }
  };
}

function hermesTool(raw, base) {
  const args = isPlainObject(raw.args) ? raw.args : {};
  const name = Object.hasOwn(HERMES_TOOLS, raw.tool_name) ? HERMES_TOOLS[raw.tool_name] : raw.tool_name;
  const { path: file, ...rest } = args;
  const out = { ...base, tool_name: name, tool_use_id: raw.tool_call_id, tool_input: { ...rest, ...(file ? { file_path: file } : {}) } };
  if (name === 'Agent') out.tool_input = {};
  if (typeof args.workdir === 'string' && args.workdir) out.cwd = path.resolve(text(raw.cwd) || '.', args.workdir);
  if (raw.event === 'pre_tool_call') return [{ ...out, hook_event_name: 'PreToolUse' }];

  const result = parseObject(raw.result);
  const failed = raw.status === 'error';
  if (name === 'Bash') {
    const output = `${text(result.output)}\n${text(result.error) || text(raw.error_message)}`;
    // Moved to the background, refused by a guard or timed out: whatever ran did not get to its end.
    const ended = Number.isInteger(result.exit_code) && result.exit_code >= 0 && result.exit_code !== 124 && !result.status;
    if (args.background === true || (!ended && !failed)) return [shellResult(out, { background: true })];
    return [{ ...shellResult(out, { exitCode: result.exit_code, output, failed }), ...(ended ? {} : { [RESULT_UNKNOWN]: true }) }];
  }
  if (failed) return [{ ...out, hook_event_name: 'PostToolUseFailure', error: text(result.error) || text(raw.error_message) }];
  if (name === 'Edit') {
    const lists = [result.files_modified, result.files_created, result.files_deleted].flatMap((l) => (Array.isArray(l) ? l : []));
    out[CHANGED_FILES] = lists.length > 0 ? lists : file ? [file] : filesInPatch(args.patch);
    if (!file && out[CHANGED_FILES].length === 1) out.tool_input.file_path = out[CHANGED_FILES][0];
  }
  return [{ ...out, hook_event_name: 'PostToolUse', tool_response: {} }];
}

const OPENCLAW_TOOLS = {
  exec: 'Bash',
  apply_patch: 'Edit',
  edit: 'Edit',
  write: 'Write',
  read: 'Read',
  grep: 'Grep',
  find: 'Glob',
  sessions_spawn: 'Agent',
  web_search: 'WebSearch',
  web_fetch: 'WebFetch',
};

/**
 * OpenClaw plugin events: { event, session_key, cwd, ...fields picked by integrations/openclaw/index.js }.
 * Session keys can hold a phone number or chat name, so only a hash of them is used as an id.
 */
function openclawTranslator() {
  const idOf = (key) => crypto.createHash('sha256').update(`openclaw:${key}`).digest('hex').slice(0, 32);
  const people = new Map();
  const folders = new Map();
  /** Session key -> run it is busy with. */
  const runs = new Map();
  const compacting = new Set();
  const whois = (key) => people.get(key) ?? { session_id: idOf(key) };

  return (raw) => {
    const key = raw.session_key;
    if (raw.event === 'subagent_spawned') {
      if (typeof raw.child_session_key !== 'string' || typeof key !== 'string') return [];
      const agent = { session_id: whois(key).session_id, agent_id: idOf(raw.child_session_key), agent_type: raw.agent_type };
      people.set(raw.child_session_key, agent);
      return [{ ...agent, cwd: folders.get(key), hook_event_name: 'SubagentStart' }];
    }
    if (typeof key !== 'string' || !key) return [];
    if (raw.cwd) folders.set(key, raw.cwd);
    const who = whois(key);
    const base = { ...who, cwd: raw.cwd ?? folders.get(key), model: raw.model };
    const leave = (message) => {
      runs.delete(key);
      if (!people.delete(key)) return [];
      return [{ ...base, hook_event_name: 'SubagentStop', last_assistant_message: message }];
    };
    switch (raw.event) {
      case 'session_start':
        return who.agent_id ? [] : [{ ...base, hook_event_name: 'SessionStart', source: compacting.delete(key) ? 'compact' : raw.resumed ? 'resume' : 'startup' }];
      case 'session_end':
        if (who.agent_id) return leave();
        if (raw.reason === 'compaction') {
          // A new session takes over at once, in the middle of the turn.
          compacting.add(key);
          return [{ ...base, hook_event_name: 'PreCompact' }];
        }
        runs.delete(key);
        return [{ ...base, hook_event_name: 'SessionEnd', reason: matching(raw.reason, RE_CATEGORY) ?? 'other' }];
      case 'model_call_started':
        if (runs.get(key) === raw.run_id) return [];
        runs.set(key, raw.run_id);
        return who.agent_id ? [] : [{ ...base, hook_event_name: 'UserPromptSubmit' }];
      case 'run_stopped':
        runs.delete(key);
        return who.agent_id ? [] : [interrupted(base)];
      case 'agent_end':
        if (who.agent_id) return leave(raw.success === true ? raw.last_message : undefined);
        // Stopped by the user a moment ago: already shown.
        if (!runs.delete(key)) return [];
        if (raw.success !== true) return [{ ...base, hook_event_name: 'StopFailure', error: 'unknown' }];
        return [{ ...base, hook_event_name: 'Stop', last_assistant_message: raw.last_message }];
      case 'subagent_ended':
        return who.agent_id ? leave() : [];
      case 'before_tool_call':
      case 'after_tool_call':
        return openclawTool(raw, base);
      default:
        return [];
    }
  };
}

function openclawTool(raw, base) {
  const params = isPlainObject(raw.params) ? raw.params : {};
  const name = Object.hasOwn(OPENCLAW_TOOLS, raw.tool_name) ? OPENCLAW_TOOLS[raw.tool_name] : raw.tool_name;
  const file = params.path ?? params.file_path;
  const files = raw.tool_name === 'apply_patch' ? filesInPatch(params.input) : file ? [file] : [];
  const out = { ...base, tool_name: name, tool_use_id: raw.tool_call_id, tool_input: { ...params, ...(files.length === 1 ? { file_path: files[0] } : {}) } };
  if (name === 'Agent') out.tool_input = {};
  if (typeof params.workdir === 'string' && params.workdir) out.cwd = path.resolve(text(out.cwd) || '.', params.workdir);
  if (raw.event === 'before_tool_call') return [{ ...out, hook_event_name: 'PreToolUse' }];
  if (name === 'Bash') {
    const background = params.background === true || raw.status === 'running';
    const failed = !!raw.error || raw.status === 'failed';
    return [shellResult(out, { exitCode: raw.exit_code, output: `${text(raw.output)}\n${text(raw.error)}`, background, failed })];
  }
  if (raw.error) return [{ ...out, hook_event_name: 'PostToolUseFailure', error: raw.error }];
  if (name === 'Edit') out[CHANGED_FILES] = files;
  return [{ ...out, hook_event_name: 'PostToolUse', tool_response: {} }];
}

const TRANSLATORS = { 'claude-code': () => (raw) => [raw], codex: codexTranslator, hermes: hermesTranslator, openclaw: openclawTranslator };

/**
 * Turns events of a provider into events shaped like Claude Code's. Never throws.
 * Keep one per stream: it remembers which session belongs to which lead.
 * @param {string} provider
 * @returns {((raw: unknown) => Record<string, unknown>[]) | null} null for an unknown provider
 */
export function createTranslator(provider) {
  if (!Object.hasOwn(TRANSLATORS, provider)) return null;
  const translate = TRANSLATORS[provider]();
  return (raw) => {
    if (!isPlainObject(raw)) return [];
    try {
      return translate(raw);
    } catch {
      return [];
    }
  };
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
function post(port, token, provider, envelope) {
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
          path: `/api/events/${provider}`,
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

/** Send one event of the provider, whitelisted. */
async function forward(provider, translate, raw, ts) {
  const cfg = loadConfig();
  if (!cfg) return debug('no valid config.json found (run "npm run setup")');
  const options = {
    shareFileNames: cfg.shareFileNames,
    fileKeySecret: cfg.collisionRadar ? cfg.token : undefined,
    callKeySecret: cfg.stuckDetector ? cfg.token : undefined,
    shareIdeas: cfg.shareIdeas,
    testCommands: cfg.testCommands,
  };
  for (const event of translate(raw)) {
    const payload = sanitizePayload(event, options);
    if (payload) await post(cfg.port, cfg.token, provider, { v: 1, source: 'hook', ts, payload });
    else debug('not a recognizable hook event');
  }
}

/** One event per line until the other side closes. Reading waits for sending, so order is kept. */
async function stream(provider, translate) {
  const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  // After the end there is little left to send. Don't outlive the agent for long.
  process.stdin.on('end', () => setTimeout(() => process.exit(0), HARD_EXIT_MS).unref());
  for await (const line of lines) {
    if (!line.trim() || line.length > MAX_STDIN_BYTES) continue;
    try {
      const { ts, raw } = JSON.parse(line);
      await forward(provider, translate, raw, Number.isFinite(ts) ? ts : Date.now());
    } catch (err) {
      debug(`skipped a line (${err && err.name})`);
    }
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const provider = argv.find((a) => a.startsWith('--provider='))?.slice('--provider='.length) ?? 'claude-code';
  const translate = createTranslator(provider);
  if (!translate) return debug('unknown provider');
  if (process.env.AGENT_OFFICE_DISABLED === '1') return debug('disabled via AGENT_OFFICE_DISABLED=1');
  if (argv.includes('--stream')) return stream(provider, translate);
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
  await forward(provider, translate, raw, ts);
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
  if (!process.argv.includes('--stream')) setTimeout(() => process.exit(0), HARD_EXIT_MS).unref();
  process.on('uncaughtException', (err) => {
    debug(`uncaught: ${err && err.name}`);
    process.exit(0);
  });
  process.on('unhandledRejection', () => process.exit(0));
  main()
    .catch((err) => debug(`failed: ${err && err.name}`))
    .finally(() => process.exit(0));
}
