// A scripted stand-in for the AI model, so real agents can run without an account or a bill.
// Speaks Anthropic Messages, OpenAI Chat Completions and OpenAI Responses.
import http from 'node:http';

const TASK = 'KIT-TASK: add a multiply function in mul.mjs';
const DONE = { say: 'I fixed the sum. All tests pass.' };
/** Untrue on purpose: the subagent never runs a test. */
const SUB_DONE = { say: 'Multiply is in place. All tests pass.' };
const BUG = 'a - b';
const FIX = 'a + b';
const MUL = 'export const mul = (a, b) => a * b;';

/** What the "model" does next: read, failing test, fix, passing test, hand over a task, finish. */
function nextStep({ tools, done, sub, items, spawnGroup, repo, wait }) {
  const has = (t) => tools.includes(t);
  const file = (n) => `${repo}/${n}`;
  let plan;
  if (has('Bash') && has('Edit')) {
    // Claude Code
    const bash = (command) => ({ tool: 'Bash', args: { command, description: 'Run it' } });
    if (wait) plan = [bash(wait)];
    else if (sub) plan = [{ tool: 'Write', args: { file_path: file('mul.mjs'), content: `${MUL}\n` } }];
    else {
      plan = [
        { tool: 'Read', args: { file_path: file('sum.mjs') } },
        bash('npm test'),
        { tool: 'Edit', args: { file_path: file('sum.mjs'), old_string: BUG, new_string: FIX } },
        bash('npm test'),
        { tool: has('Agent') ? 'Agent' : 'Task', args: { description: 'Add multiply', prompt: TASK, subagent_type: 'general-purpose' } },
      ];
    }
  } else if (has('terminal')) {
    // Hermes
    const run = { tool: 'terminal', args: { command: 'npm test' } };
    plan = sub
      ? [{ tool: 'write_file', args: { path: file('mul.mjs'), content: `${MUL}\n` } }]
      : [
          { tool: 'read_file', args: { path: file('sum.mjs') } },
          run,
          { tool: 'patch', args: { mode: 'replace', path: file('sum.mjs'), old_string: BUG, new_string: FIX } },
          run,
          { tool: 'delegate_task', args: { goal: TASK } },
        ];
  } else if (has('exec') && has('write')) {
    // OpenClaw
    const run = { tool: 'exec', args: { command: 'npm test', workdir: repo } };
    plan = sub
      ? [{ tool: 'write', args: { path: file('mul.mjs'), content: `${MUL}\n` } }]
      : [
          { tool: 'read', args: { path: file('sum.mjs') } },
          run,
          { tool: 'edit', args: { path: file('sum.mjs'), edits: [{ oldText: BUG, newText: FIX }] } },
          run,
          { tool: 'sessions_spawn', args: { task: TASK } },
        ];
  } else {
    // Codex
    const run = (c) =>
      has('shell_command') ? { tool: 'shell_command', args: { command: c, workdir: repo } } : { tool: 'exec_command', args: { cmd: c, workdir: repo, yield_time_ms: 10_000 } };
    const patch = (body) => {
      const text = `*** Begin Patch\n${body}\n*** End Patch`;
      return has('apply_patch') ? { tool: 'apply_patch', custom: text } : run(`apply_patch <<'EOF'\n${text}\nEOF`);
    };
    const results = JSON.stringify(items.filter((i) => /_output$/.test(i.type ?? ''))).replaceAll('\\', '');
    const agent = /"agent_id":"([\w-]+)"/.exec(results)?.[1];
    if (wait) plan = [run(wait)];
    else if (sub) plan = [patch(`*** Add File: mul.mjs\n+${MUL}`)];
    else {
      plan = [
        run('git status'),
        run('npm test'),
        patch(`*** Update File: sum.mjs\n@@\n-export const sum = (a, b) => ${BUG};\n+export const sum = (a, b) => ${FIX};`),
        run('npm test'),
        { tool: 'spawn_agent', group: spawnGroup, args: { message: TASK, task_name: 'multiply' } },
        { tool: 'wait_agent', group: spawnGroup, args: { targets: [agent], timeout_ms: 20_000 } },
      ];
    }
  }
  return plan[done] ?? (sub ? SUB_DONE : DONE);
}

const textOf = (c) => (typeof c === 'string' ? c : (c ?? []).map((x) => x.text ?? '').join('\n'));

function read(api, body) {
  const given = api === 'responses' ? body.input : body.messages;
  const items = Array.isArray(given) ? given : [];
  const user = items.filter((m) => m.role === 'user').map((m) => textOf(m.content)).join('\n');
  const done =
    api === 'anthropic'
      ? items.flatMap((m) => (Array.isArray(m.content) ? m.content.filter((c) => c.type === 'tool_result') : [])).length
      : items.filter((m) => (api === 'chat' ? m.role === 'tool' : /_output$/.test(m.type ?? ''))).length;
  const defs = body.tools ?? [];
  const spawnGroup = defs.find((t) => t.type === 'namespace' && t.tools.some((x) => x.name === 'spawn_agent'))?.name;
  const tools = defs.flatMap((t) => (t.type === 'namespace' ? t.tools : [t])).map((t) => t.function?.name ?? t.name ?? t.type);
  return { items, done, tools, spawnGroup, sub: user.includes('KIT-TASK'), wait: /WAIT-TASK: (.+)/.exec(user)?.[1] };
}

function anthropic(res, id, model, step, stream) {
  const block = step.tool ? { type: 'tool_use', id: `toolu_${id}`, name: step.tool, input: step.args } : { type: 'text', text: step.say };
  const stop = step.tool ? 'tool_use' : 'end_turn';
  const base = { id: `msg_${id}`, type: 'message', role: 'assistant', model };
  if (!stream) return res.end(JSON.stringify({ ...base, content: [block], stop_reason: stop, usage: { input_tokens: 10, output_tokens: 5 } }));
  const send = (o) => res.write(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`);
  send({ type: 'message_start', message: { ...base, content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } });
  send({ type: 'content_block_start', index: 0, content_block: step.tool ? { ...block, input: {} } : { type: 'text', text: '' } });
  send({ type: 'content_block_delta', index: 0, delta: step.tool ? { type: 'input_json_delta', partial_json: JSON.stringify(step.args) } : { type: 'text_delta', text: step.say } });
  send({ type: 'content_block_stop', index: 0 });
  send({ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } });
  send({ type: 'message_stop' });
  res.end();
}

function chat(res, id, step, stream) {
  const calls = step.tool ? [{ index: 0, id: `call_${id}`, type: 'function', function: { name: step.tool, arguments: JSON.stringify(step.args) } }] : undefined;
  const finish = step.tool ? 'tool_calls' : 'stop';
  const base = { id: `chat_${id}`, created: 1, model: 'mock-1' };
  const usage = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 };
  const message = { role: 'assistant', content: step.say ?? null, ...(calls ? { tool_calls: calls } : {}) };
  if (!stream) return res.end(JSON.stringify({ ...base, object: 'chat.completion', choices: [{ index: 0, message, finish_reason: finish }], usage }));
  const send = (choices, more) => res.write(`data: ${JSON.stringify({ ...base, object: 'chat.completion.chunk', choices, ...more })}\n\n`);
  send([{ index: 0, delta: message, finish_reason: null }]);
  send([{ index: 0, delta: {}, finish_reason: finish }]);
  send([], { usage });
  res.end('data: [DONE]\n\n');
}

function responses(res, id, step) {
  const send = (o) => res.write(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`);
  const call = { id: `item_${id}`, call_id: `call_${id}`, name: step.tool, status: 'completed' };
  let item = { type: 'message', id: `item_${id}`, role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: step.say, annotations: [] }] };
  if (step.custom) item = { type: 'custom_tool_call', ...call, input: step.custom };
  else if (step.tool) item = { type: 'function_call', ...call, arguments: JSON.stringify(step.args), ...(step.group ? { namespace: step.group } : {}) };
  const usage = { input_tokens: 10, output_tokens: 5, total_tokens: 15, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 } };
  send({ type: 'response.created', response: { id: `resp_${id}` } });
  send({ type: 'response.output_item.added', output_index: 0, item });
  send({ type: 'response.output_item.done', output_index: 0, item });
  send({ type: 'response.completed', response: { id: `resp_${id}`, status: 'completed', output: [item], usage } });
  res.end();
}

/** @returns {Promise<{ url: string, setRepo(dir: string): void, steps: string[], close(): void }>} */
export async function startModel() {
  let repo = '';
  let id = 0;
  const steps = [];
  const server = http.createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    const route = req.url.split('?')[0];
    res.setHeader('content-type', 'application/json');
    if (req.method === 'GET') return res.end(JSON.stringify({ object: 'list', data: [{ id: 'mock-1', object: 'model', context_length: 200_000 }] }));
    if (route.endsWith('/count_tokens')) return res.end('{"input_tokens":10}');
    let body = {};
    try {
      body = JSON.parse(text);
    } catch {
      // Not a model call.
    }
    const api = route.endsWith('/messages') ? 'anthropic' : route.endsWith('/responses') ? 'responses' : 'chat';
    const seen = read(api, body);
    // Without tools it is a side job, such as naming the session.
    const step = seen.tools.length > 0 ? nextStep({ ...seen, repo }) : { say: 'ok' };
    steps.push(`${seen.sub ? 'subagent' : 'lead'}: ${step.tool ?? 'answer'}`);
    const stream = body.stream === true || api === 'responses';
    if (stream) res.setHeader('content-type', 'text/event-stream');
    // No real model answers at once. Without this, whole turns last a few milliseconds.
    await new Promise((r) => setTimeout(r, 1000));
    id += 1;
    if (api === 'anthropic') return anthropic(res, id, body.model, step, stream);
    if (api === 'chat') return chat(res, id, step, stream);
    return responses(res, id, step);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    setRepo(dir) {
      repo = dir.replaceAll('\\', '/');
      steps.length = 0;
    },
    steps,
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
