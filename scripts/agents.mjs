#!/usr/bin/env node
// Clawfice — connect other agents: Hermes, Codex and OpenClaw.
//
//   node scripts/agents.mjs install   <hermes|codex|openclaw> [--yes] [--dry-run]
//   node scripts/agents.mjs uninstall [hermes|codex|openclaw] [--yes]
//   node scripts/agents.mjs status
//
// Safety, as in scripts/hooks.mjs: explains what changes, asks for consent (or --yes), backs up
// the agent's configuration first, and removes only what it added. Plugins are switched on by the
// agent's own command, never by editing its configuration here.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { backupsDir, binDir, dataDir, effectivePort, ensureConfig, readConfig } from './lib/paths.mjs';
import {
  CODEX_EVENTS,
  CODEX_SCOPE,
  OTHER_PROVIDERS,
  SettingsError,
  addAgentOfficeHooks,
  backupFile,
  buildHookCommand,
  countAgentOfficeHooks,
  hookFileName,
  readSettings,
  recordInstallation,
  writeSettingsAtomic,
} from './lib/claude-settings.mjs';
import { HOOK_SOURCE, UserAbort, getConsent, probeService, uninstallHooks } from './hooks.mjs';
import { banner, c, cmd, fail, hint, info, log, ok, warn } from './lib/ui.mjs';

const INTEGRATIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'integrations');
const PLUGIN_ID = 'clawfice';
/** Written next to an installed plugin: where Node and the hook are. Its presence marks the folder as ours. */
const PLUGIN_SETTINGS = 'clawfice.json';

const fromEnv = (name) => (process.env[name]?.trim() ? path.resolve(process.env[name]) : undefined);

export function hermesHome() {
  const local = process.platform === 'win32' && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'hermes') : undefined;
  return fromEnv('HERMES_HOME') ?? local ?? path.join(os.homedir(), '.hermes');
}
export const codexHooksFile = () => path.join(fromEnv('CODEX_HOME') ?? path.join(os.homedir(), '.codex'), 'hooks.json');
const hermesPluginDir = () => path.join(hermesHome(), 'plugins', PLUGIN_ID);
const openclawPluginDir = () => path.join(dataDir(), 'openclaw-plugin');
const hookPath = (id) => path.join(binDir(), hookFileName(id));

/** Full path of a command on PATH, or undefined. */
function which(name) {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat'] : [''];
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    for (const ext of exts) if (dir && fs.existsSync(path.join(dir, name + ext))) return path.join(dir, name + ext);
  }
  return undefined;
}

function hermesCli() {
  const own = path.join(hermesHome(), 'bin', process.platform === 'win32' ? 'hermes.exe' : 'hermes');
  return which('hermes') ?? (fs.existsSync(own) ? own : undefined);
}

/** Run an agent's own command, showing its output. Batch files need a shell on Windows. */
function run(command, args) {
  const batch = /\.(cmd|bat)$/i.test(command);
  const quote = (s) => (/[\s&()^]/.test(s) ? `"${s}"` : s);
  const r = batch
    ? spawnSync([command, ...args].map(quote).join(' '), { shell: true, stdio: 'inherit', windowsHide: true })
    : spawnSync(command, args, { stdio: 'inherit', windowsHide: true });
  return r.status === 0;
}

function copyHook(id) {
  ensureConfig();
  fs.mkdirSync(binDir(), { recursive: true });
  fs.copyFileSync(HOOK_SOURCE, hookPath(id));
}

/** Copy a plugin, and tell it where Node and the hook are. */
function copyPlugin(id, files, target) {
  copyHook(id);
  fs.mkdirSync(target, { recursive: true });
  for (const f of files) fs.copyFileSync(path.join(INTEGRATIONS, id, f), path.join(target, f));
  writeSettingsAtomic(path.join(target, PLUGIN_SETTINGS), { node: process.execPath, hook: hookPath(id) });
}

const isOurs = (dir) => fs.existsSync(path.join(dir, PLUGIN_SETTINGS));

/** Refuse to write into a plugin folder of the same name that we did not create. */
function assertOurs(dir) {
  if (fs.existsSync(dir) && !isOurs(dir)) {
    throw new SettingsError(`${dir} exists and was not created by this installer. Nothing was changed.`, { code: 'NOT_OURS' });
  }
}

const HERMES_FILES = ['plugin.yaml', '__init__.py'];
const OPENCLAW_FILES = ['package.json', 'openclaw.plugin.json', 'index.js'];

const AGENTS = {
  hermes: {
    name: 'Hermes',
    connected: () => isOurs(hermesPluginDir()),
    where: hermesPluginDir,
    missing: () => (hermesCli() ? undefined : 'Hermes was not found: no "hermes" command on PATH.'),
    plan: () => [
      ['Adds:', `a plugin in ${hermesPluginDir()}`],
      ['Runs:', 'hermes plugins enable clawfice --no-allow-tool-override'],
      ['Changes:', `the plugin list in ${path.join(hermesHome(), 'config.yaml')}, by Hermes itself`],
    ],
    install() {
      assertOurs(hermesPluginDir());
      const config = path.join(hermesHome(), 'config.yaml');
      const backup = backupFile(config);
      ok(`Backup saved: ${backup}`);
      copyPlugin('hermes', HERMES_FILES, hermesPluginDir());
      ok(`Plugin copied to ${hermesPluginDir()}`);
      if (!run(hermesCli(), ['plugins', 'enable', PLUGIN_ID, '--no-allow-tool-override'])) {
        throw new SettingsError('Hermes did not enable the plugin (see above). The files were copied; the plugin is off.', { code: 'CLI' });
      }
      return { backup, next: 'Start a NEW Hermes session. A running gateway may need a restart.' };
    },
    uninstall() {
      ok(`Backup saved: ${backupFile(path.join(hermesHome(), 'config.yaml'))}`);
      const cli = hermesCli();
      if (cli && !run(cli, ['plugins', 'remove', PLUGIN_ID])) throw new SettingsError('Hermes could not remove the plugin (see above).', { code: 'CLI' });
      if (!cli) warn('The "hermes" command is gone, so only the plugin files were removed.');
      if (isOurs(hermesPluginDir())) fs.rmSync(hermesPluginDir(), { recursive: true, force: true });
    },
  },
  codex: {
    name: 'Codex',
    connected() {
      try {
        return countAgentOfficeHooks(readSettings(codexHooksFile())) > 0;
      } catch {
        return false;
      }
    },
    where: codexHooksFile,
    missing: () => (which('codex') || fs.existsSync(path.dirname(codexHooksFile())) ? undefined : 'Codex was not found: no "codex" command and no Codex folder.'),
    plan: () => [
      ['File:', codexHooksFile()],
      ['Adds:', `one background hook for each of ${CODEX_EVENTS.length} events: ${CODEX_EVENTS.join(', ')}`],
      ['Runs:', buildHookCommand(hookPath('codex'), 'codex')],
    ],
    install() {
      const file = codexHooksFile();
      const existed = fs.existsSync(file);
      const next = addAgentOfficeHooks(readSettings(file), buildHookCommand(hookPath('codex'), 'codex'), CODEX_EVENTS);
      copyHook('codex');
      const backup = backupFile(file);
      ok(`Backup saved: ${backup}`);
      writeSettingsAtomic(file, next);
      recordInstallation({ settingsFile: file, scope: CODEX_SCOPE, createdFile: !existed });
      ok(`Hooks added to ${file}`);
      return { backup, next: 'Start Codex, open /hooks and trust the Clawfice hooks. Codex ignores them until you do.' };
    },
    async uninstall() {
      // Same file format and marker as Claude Code; consent was already given.
      const r = await uninstallHooks({ settingsFile: codexHooksFile(), yes: true });
      if (r.errors.length > 0) throw new SettingsError(r.errors[0].message, { code: 'CODEX' });
    },
  },
  openclaw: {
    name: 'OpenClaw',
    connected: () => isOurs(openclawPluginDir()),
    where: openclawPluginDir,
    missing: () => (which('openclaw') ? undefined : 'OpenClaw was not found: no "openclaw" command on PATH.'),
    plan: () => [
      ['Adds:', `a plugin in ${openclawPluginDir()}`],
      ['Runs:', `openclaw plugins install --link "${openclawPluginDir()}" --force`],
      ['Asks:', 'OpenClaw will ask you to allow conversation access (--yes allows it). It is used to see when a turn ends and'],
      ['', 'whether the last message says that tests pass. The message itself is not sent.'],
    ],
    install({ yes }) {
      assertOurs(openclawPluginDir());
      const config = path.join(fromEnv('OPENCLAW_STATE_DIR') ?? path.join(os.homedir(), '.openclaw'), 'openclaw.json');
      const backup = fs.existsSync(config) ? backupFile(config) : undefined;
      if (backup) ok(`Backup saved: ${backup}`);
      copyPlugin('openclaw', OPENCLAW_FILES, openclawPluginDir());
      ok(`Plugin copied to ${openclawPluginDir()}`);
      if (!run(which('openclaw'), ['plugins', 'install', '--link', openclawPluginDir(), '--force', ...(yes ? ['--accept-capabilities'] : [])])) {
        throw new SettingsError('OpenClaw did not install the plugin (see above). The files were copied; the plugin is off.', { code: 'CLI' });
      }
      return { backup, next: 'If OpenClaw did not ask about conversation access, run: openclaw plugins enable clawfice' };
    },
    uninstall() {
      const cli = which('openclaw');
      if (cli && !run(cli, ['plugins', 'uninstall', PLUGIN_ID, '--force'])) throw new SettingsError('OpenClaw could not remove the plugin (see above).', { code: 'CLI' });
      if (!cli) warn('The "openclaw" command is gone, so only the plugin files were removed.');
      if (isOurs(openclawPluginDir())) fs.rmSync(openclawPluginDir(), { recursive: true, force: true });
    },
  },
};

export function connectedAgents() {
  return OTHER_PROVIDERS.filter((id) => AGENTS[id].connected());
}

export async function installAgent(id, { yes = false, dryRun = false } = {}) {
  const agent = AGENTS[id];
  const missing = agent.missing();
  if (missing && !dryRun) throw new SettingsError(`${missing} Nothing was changed.`, { code: 'NOT_FOUND' });
  log();
  log(c.bold(`Connect ${agent.name}`));
  for (const [label, line] of agent.plan()) info(`${label.padEnd(9)}${line}`);
  hint('Sends tool names, the project folder and facts such as "a test passed" to 127.0.0.1 only.');
  hint(`Never prompts, commands, file contents or output. ${agent.name} does not wait for it.`);
  info(`Backup:  ${agent.name}'s configuration is copied to ${backupsDir()} first.`);
  log();
  if (dryRun) {
    info('Dry run: nothing was written.');
    return { status: 'dry-run' };
  }
  if (!(await getConsent({ yes, question: `Connect ${agent.name}?` }))) {
    info('Cancelled. Nothing was changed.');
    return { status: 'cancelled' };
  }
  const { backup, next } = agent.install({ yes });
  log();
  ok(c.bold(`${agent.name} is connected.`));
  hint(next);
  return { status: 'installed', backup };
}

/** @returns {Promise<{ removed: string[], errors: string[] }>} */
export async function uninstallAgents({ ids = connectedAgents(), yes = false } = {}) {
  const removed = [];
  const errors = [];
  const found = ids.filter((id) => AGENTS[id].connected());
  if (found.length === 0) {
    info('No other agents are connected.');
    return { removed, errors };
  }
  for (const id of found) info(`${c.bold(AGENTS[id].name)}: ${AGENTS[id].where()}`);
  if (!(await getConsent({ yes, question: `Disconnect ${found.map((id) => AGENTS[id].name).join(', ')}?` }))) {
    info('Cancelled. Nothing was changed.');
    return { removed, errors };
  }
  for (const id of found) {
    try {
      await AGENTS[id].uninstall();
      fs.rmSync(hookPath(id), { force: true });
      removed.push(id);
      ok(`${AGENTS[id].name} is disconnected.`);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
      fail(errors.at(-1));
    }
  }
  return { removed, errors };
}

export async function showAgents() {
  log();
  log(c.bold('Clawfice — other agents'));
  for (const id of OTHER_PROVIDERS) {
    const agent = AGENTS[id];
    if (agent.connected()) ok(`${agent.name}: connected ${c.dim(`(${agent.where()})`)}`);
    else info(`${agent.name}: ${agent.missing() ? 'not found on this computer' : `not connected. ${cmd(`npm run agents:install -- ${id}`)}`}`);
  }
  const port = effectivePort(readConfig());
  const { up } = await probeService(port);
  if (up) ok(`Clawfice is running at http://127.0.0.1:${port}`);
  else info(`Clawfice is not running on port ${port}. Start it with ${cmd('npm start')}`);
}

const USAGE = `Usage:
  npm run agents:install   -- <hermes|codex|openclaw> [--yes] [--dry-run]
  npm run agents:uninstall -- [hermes|codex|openclaw] [--yes]
  npm run agents:status

  --yes, -y    do not ask for confirmation
  --dry-run    show what would change, write nothing

Claude Code has its own command: npm run hooks:install`;

async function main(argv) {
  let args;
  try {
    args = parseArgs({
      args: argv,
      allowPositionals: true,
      options: { yes: { type: 'boolean', short: 'y', default: false }, 'dry-run': { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h', default: false } },
    });
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
    log(USAGE);
    return 1;
  }
  const { values, positionals } = args;
  const [command, id] = positionals;
  const known = id === undefined || OTHER_PROVIDERS.includes(id);
  if (values.help || !known || !['install', 'uninstall', 'status'].includes(command) || (command === 'install' && !id)) {
    if (!known) fail(`Unknown agent "${id}".`);
    log(USAGE);
    return values.help ? 0 : 1;
  }
  try {
    if (command === 'status') await showAgents();
    else if (command === 'install') {
      banner('Connect an agent', 'Shows it in your local Clawfice.');
      await installAgent(id, { yes: values.yes, dryRun: values['dry-run'] });
    } else {
      banner('Disconnect agents');
      const r = await uninstallAgents({ ids: id ? [id] : undefined, yes: values.yes });
      return r.errors.length > 0 ? 1 : 0;
    }
    return 0;
  } catch (err) {
    const expected = err instanceof UserAbort || err instanceof SettingsError;
    fail(expected ? err.message : `Unexpected error: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
