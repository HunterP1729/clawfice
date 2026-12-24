/**
 * Clawfice plugin for OpenClaw: shows your agents in the 3D office on your own computer.
 *
 * It only watches: every handler picks a few fields, hands them to one long-lived Clawfice hook
 * process (`hook.mjs --provider=openclaw --stream`) and returns nothing, so no tool call is
 * changed, blocked or delayed. The hook keeps prompts, commands, file contents and output to
 * itself. Tool names, the project folder and yes/no facts such as "a test passed" go to 127.0.0.1.
 * If Clawfice is not running, nothing happens.
 *
 * Conversation access is used for one thing: to know that a turn ended, and whether its last
 * message says that tests pass. The message itself is not sent.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const MAX_TEXT = 20_000;
/** A hook that can't keep up loses events instead of filling the Gateway's memory. */
const MAX_BUFFERED = 4 * 1024 * 1024;
const RESTART_MS = 30_000;
const PARAMS = ['command', 'background', 'workdir', 'path', 'file_path', 'input', 'query', 'pattern', 'url', 'offset', 'limit'];

const cut = (v) => (typeof v === 'string' ? v.slice(-MAX_TEXT) : undefined);

/** Text of a message or tool result: a string, or a list of blocks. */
function textOf(content) {
  if (typeof content === 'string') return cut(content);
  if (!Array.isArray(content)) return undefined;
  return cut(content.flatMap((b) => (b?.type === 'text' && typeof b.text === 'string' ? [b.text] : [])).join('\n'));
}

function lastMessage(messages) {
  const list = Array.isArray(messages) ? messages : [];
  for (let i = list.length - 1; i >= 0; i--) if (list[i]?.role === 'assistant') return textOf(list[i].content);
  return undefined;
}

function pickParams(params) {
  if (!params || typeof params !== 'object') return {};
  return Object.fromEntries(PARAMS.flatMap((k) => (['string', 'number', 'boolean'].includes(typeof params[k]) ? [[k, typeof params[k] === 'string' ? params[k].slice(0, MAX_TEXT) : params[k]]] : [])));
}

/** Events we listen to -> the fields the hook needs from (event, ctx). */
export const HANDLERS = {
  session_start: (e) => ({ resumed: !!e.resumedFrom }),
  session_end: (e) => ({ reason: e.reason }),
  model_call_started: (e, ctx) => ({ run_id: e.runId, model: e.model, cwd: ctx.workspaceDir }),
  before_tool_call: (e) => ({ tool_name: e.toolName, tool_call_id: e.toolCallId, params: pickParams(e.params) }),
  after_tool_call: (e) => ({
    tool_name: e.toolName,
    tool_call_id: e.toolCallId,
    params: pickParams(e.params),
    error: cut(e.error),
    status: e.result?.details?.status,
    exit_code: e.result?.details?.exitCode,
    output: textOf(e.result?.content),
  }),
  agent_end: (e, ctx) => ({ success: e.success === true, last_message: lastMessage(e.messages), cwd: ctx.workspaceDir }),
  subagent_spawned: (e, ctx) => ({ session_key: ctx.requesterSessionKey, child_session_key: e.childSessionKey, agent_type: e.agentId }),
  subagent_ended: (e) => ({ session_key: e.targetSessionKey }),
};

/** `clawfice.json`, written by the installer, says where Node and the hook are. */
function hookCommand() {
  try {
    const { node, hook } = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'clawfice.json'), 'utf8'));
    return fs.existsSync(node) && fs.existsSync(hook) ? [node, hook] : null;
  } catch {
    return null;
  }
}

/** Writes events to the hook process. Starts it when needed; drops events when it can't. */
export function createBridge([node, hook]) {
  let child = null;
  let retryAt = 0;
  const start = () => {
    if (Date.now() < retryAt) return null;
    retryAt = Date.now() + RESTART_MS;
    const p = spawn(node, [hook, '--provider=openclaw', '--stream', '--agent-office-3d'], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
    const gone = () => {
      if (child === p) child = null;
    };
    p.on('error', gone);
    p.on('exit', gone);
    p.stdin.on('error', gone);
    // Neither the process nor its pipe may keep the Gateway from closing.
    p.unref();
    p.stdin.unref?.();
    return p;
  };
  return {
    send(raw) {
      child ??= start();
      if (!child || child.stdin.writableLength > MAX_BUFFERED) return;
      child.stdin.write(`${JSON.stringify({ ts: Date.now(), raw })}\n`);
    },
    close() {
      child?.stdin.end();
      child = null;
    },
  };
}

/** Register every handler. They never throw and never return a value. */
export function observe(api, bridge) {
  const send = (event, fields, sessionKey) => bridge.send({ event, session_key: sessionKey, ...fields });
  for (const [name, pick] of Object.entries(HANDLERS)) {
    api.on(name, (event, ctx) => {
      try {
        send(name, pick(event ?? {}, ctx ?? {}), ctx?.sessionKey ?? event?.sessionKey ?? ctx?.sessionId ?? event?.sessionId);
      } catch {
        // Watching must never get in the way of the agent.
      }
    });
  }
  api.on('run_stopped', (event) => {
    try {
      for (const s of event?.sessions ?? []) send('run_stopped', {}, s.sessionKey);
    } catch {}
  });
}

export default {
  id: 'clawfice',
  name: 'Clawfice',
  description: 'Shows your agents in Clawfice, a 3D office on your own computer.',
  register(api) {
    const command = process.env.AGENT_OFFICE_DISABLED === '1' ? null : hookCommand();
    if (command) observe(api, createBridge(command));
  },
};
