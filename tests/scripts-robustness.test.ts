// Windows/robustness checks for the scripts: paths with spaces, busy ports,
// missing dependencies and the Vite dev proxy port. Everything runs in temp dirs
// (CLAWFICE_HOME / CLAUDE_CONFIG_DIR) and on ephemeral ports.
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import type { ConfigEnv, UserConfig } from 'vite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { makeTempDir } from './helpers/tmp.ts';
import {
  buildIsOutdated,
  refreshHookCopies,
  REQUIRED_DEPENDENCIES,
  checkPort,
  missingDependencies,
  portBusyMessage,
  probeClawfice,
} from '../scripts/lib/preflight.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOKEN = 'cd'.repeat(24);
const SID = 'robustness-session';

let tmp: string;

beforeEach(() => {
  // A parent folder with spaces and parentheses, like "C:\Users\Some One\Clawfice".
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ao3d robust ('));
});

afterEach(() => {
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {
    // best effort (Windows may hold a handle briefly)
  }
});

function cleanEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1', CLAWFICE_SKIP_CLAUDE_CHECK: '1', ...extra };
  delete env.CLAWFICE_PORT;
  delete env.CLAWFICE_DISABLED;
  delete env.CLAWFICE_DEBUG;
  delete env.FORCE_COLOR;
  return env;
}

function listen(server: http.Server | net.Server): Promise<number> {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));
}

function close(server: http.Server | net.Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

/** A program that is NOT Clawfice: answers every request with a 404 page. */
function foreignHttpServer(): http.Server {
  return http.createServer((_req, res) => {
    res.writeHead(404, { 'content-type': 'text/html' });
    res.end('<h1>Not Found</h1>');
  });
}

function runNode(args: string[], env: NodeJS.ProcessEnv, timeout = 30_000) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(process.execPath, args, { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    const timer = setTimeout(() => child.kill(), timeout);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

/* --------------------------------- preflight -------------------------------- */

describe('scripts/lib/preflight.mjs', () => {
  it('missingDependencies lists packages absent from node_modules', () => {
    expect(missingDependencies(tmp)).toEqual([...REQUIRED_DEPENDENCIES]);
    fs.mkdirSync(path.join(tmp, 'node_modules', 'ws'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'node_modules', 'ws', 'package.json'), '{}');
    expect(missingDependencies(tmp, ['ws'])).toEqual([]);
    expect(missingDependencies(tmp)).not.toContain('ws');
    // The real repository has its dependencies installed.
    expect(missingDependencies(ROOT)).toEqual([]);
  });

  it('checkPort reports a port held by another program as in-use, then free', async () => {
    const other = net.createServer();
    const port = await listen(other);
    expect(await checkPort(port, '127.0.0.1')).toBe('in-use');
    await close(other);
    expect(await checkPort(port, '127.0.0.1')).toBe('free');
  });

  it('probeClawfice tells Clawfice, another program and nothing apart', async () => {
    const { startServer } = await import('../server/app.ts');
    const running = await startServer({ port: 0, token: TOKEN, staticDir: null, quiet: true });
    const foreign = foreignHttpServer();
    const foreignPort = await listen(foreign);
    const closedProbe = net.createServer();
    const closedPort = await listen(closedProbe);
    await close(closedProbe);
    try {
      const ours = await probeClawfice(`http://127.0.0.1:${running.port}`);
      expect(ours.kind).toBe('clawfice');
      expect(await probeClawfice(`http://127.0.0.1:${foreignPort}`)).toEqual({ kind: 'other', status: 404 });
      expect(await probeClawfice(`http://127.0.0.1:${closedPort}`)).toEqual({ kind: 'none' });
    } finally {
      await running.close();
      await close(foreign);
    }
  });

  it('portBusyMessage explains how to move to another port', () => {
    const msg = portBusyMessage(4327, { configFile: 'C:\\Users\\Some One\\.clawfice\\config.json' });
    expect(msg).toContain('Port 4327 is already in use by another program');
    expect(msg).toContain('Some One');
    expect(msg).toContain('CLAWFICE_PORT');
  });
});

/* ------------------------------- npm start ------------------------------- */

describe('scripts/start.mjs port handling (spawned)', () => {
  it('a port busy with another program -> clear message, exit 1, nothing built or started', async () => {
    const foreign = foreignHttpServer();
    const port = await listen(foreign);
    try {
      const home = path.join(tmp, 'agent home');
      const r = await runNode(['scripts/start.mjs', '--no-open', '--port', String(port)], cleanEnv({ CLAWFICE_HOME: home }));
      expect(r.code, r.stdout + r.stderr).toBe(1);
      expect(r.stderr).toContain(`Port ${port} is already in use by another program`);
      expect(r.stderr).toContain(path.join(home, 'config.json'));
      expect(r.stdout).not.toContain('building');
      expect(r.stdout + r.stderr).not.toContain('Clawfice v');
    } finally {
      await close(foreign);
    }
  });

  it('a port busy with Clawfice itself -> "already running", exit 0', async () => {
    const { startServer } = await import('../server/app.ts');
    const running = await startServer({ port: 0, token: TOKEN, staticDir: null, quiet: true });
    try {
      const r = await runNode(
        ['scripts/start.mjs', '--no-open', '--port', String(running.port)],
        cleanEnv({ CLAWFICE_HOME: path.join(tmp, 'agent home') }),
      );
      expect(r.code, r.stdout + r.stderr).toBe(0);
      expect(r.stdout).toContain('already running');
      expect(r.stdout).toContain(`http://127.0.0.1:${running.port}/#/office`);
    } finally {
      await running.close();
    }
  });
});

/* ------------------------- service CLI: EADDRINUSE ------------------------- */

describe('service CLI (bundled) on a busy port', () => {
  const outDir = path.join(ROOT, 'node_modules', '.cache', 'clawfice-test');
  const outfile = path.join(outDir, `server-${process.pid}.mjs`);

  beforeAll(async () => {
    const esbuild = await import('esbuild');
    const { serverBuildOptions } = await import('../scripts/build-server.mjs');
    // Inside the repo's node_modules so the external "ws" import still resolves.
    const options = serverBuildOptions({ outfile, logLevel: 'silent' }) as unknown as import('esbuild').BuildOptions;
    await esbuild.build(options);
  }, 60_000);

  afterAll(() => {
    fs.rmSync(outfile, { force: true });
  });

  it('says another program holds the port (not "already running")', async () => {
    const foreign = foreignHttpServer();
    const port = await listen(foreign);
    try {
      const r = await runNode([outfile, '--port', String(port), '--quiet'], cleanEnv({ CLAWFICE_HOME: path.join(tmp, 'h o m e') }));
      expect(r.code).toBe(1);
      expect(r.stderr).toContain(`Port ${port} is already in use by another program`);
    } finally {
      await close(foreign);
    }
  });

  it('says Clawfice is already running when it is', async () => {
    const { startServer } = await import('../server/app.ts');
    const running = await startServer({ port: 0, token: TOKEN, staticDir: null, quiet: true });
    try {
      const r = await runNode([outfile, '--port', String(running.port), '--quiet'], cleanEnv({ CLAWFICE_HOME: path.join(tmp, 'h o m e') }));
      expect(r.code).toBe(1);
      expect(r.stderr).toContain(`Clawfice is already running on port ${running.port}`);
    } finally {
      await running.close();
    }
  });
});

/* ------------------- installed hook command with spaces ------------------- */

describe('installed hook command in folders with spaces', () => {
  const received: unknown[] = [];
  let sink: http.Server;
  let sinkPort: number;

  beforeAll(async () => {
    sink = http.createServer((req, res) => {
      let data = '';
      req.on('data', (c) => (data += c));
      req.on('end', () => {
        try {
          received.push(JSON.parse(data));
        } catch {
          received.push(null);
        }
        res.writeHead(202).end('{}');
      });
    });
    sinkPort = await listen(sink);
  });

  afterAll(async () => {
    await close(sink);
  });

  function install() {
    const home = path.join(tmp, 'Clawfice Home');
    const claudeDir = path.join(tmp, 'claude config');
    const projectDir = path.join(tmp, 'My Project (2)');
    fs.mkdirSync(projectDir, { recursive: true });
    const env = cleanEnv({ CLAWFICE_HOME: home, CLAUDE_CONFIG_DIR: claudeDir });
    const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'hooks.mjs'), 'install', '--scope', 'project', '--project', projectDir, '--yes'], {
      cwd: projectDir,
      env,
      encoding: 'utf8',
      input: '',
      timeout: 30_000,
      windowsHide: true,
    });
    expect(r.status, r.stderr + r.stdout).toBe(0);
    const settings = JSON.parse(fs.readFileSync(path.join(projectDir, '.claude', 'settings.local.json'), 'utf8'));
    const command: string = settings.hooks.SessionStart[0].hooks[0].command;
    // Point the temp config at the fake service (the token stays the generated one).
    const cfgFile = path.join(home, 'config.json');
    const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
    fs.writeFileSync(cfgFile, JSON.stringify({ ...cfg, port: sinkPort }));
    return { command, env, projectDir };
  }

  function runThroughShell(command: string, shell: string | true, env: NodeJS.ProcessEnv, cwd: string) {
    return new Promise<{ code: number | null; stdout: string }>((resolve) => {
      const child = spawn(command, { shell, env, cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      let stdout = '';
      child.stdout.on('data', (d) => (stdout += d));
      child.on('close', (code) => resolve({ code, stdout }));
      child.stdin.end(JSON.stringify({ session_id: SID, hook_event_name: 'SessionStart', source: 'startup', cwd }));
    });
  }

  async function expectDelivered(shell: string | true) {
    const { command, env, projectDir } = install();
    expect(command).toContain('Clawfice Home/bin/claude-code-hook.mjs');
    received.length = 0;
    const r = await runThroughShell(command, shell, env, projectDir);
    expect(r.code).toBe(0);
    expect(r.stdout).toBe('');
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ v: 1, source: 'hook', payload: { session_id: SID, hook_event_name: 'SessionStart' } });
  }

  it('runs through the default shell (cmd.exe on Windows, /bin/sh elsewhere)', async () => {
    await expectDelivered(true);
  }, 30_000);

  const gitBash = 'C:\\Program Files\\Git\\bin\\bash.exe';
  it.runIf(process.platform === 'win32' && fs.existsSync(gitBash))('runs through Git Bash (what Claude Code uses on Windows)', async () => {
    await expectDelivered(gitBash);
  }, 30_000);

  it.runIf(process.platform === 'win32')('runs through Windows PowerShell', async () => {
    await expectDelivered('powershell.exe');
  }, 30_000);
});

/* ----------------------------- Vite dev proxy ----------------------------- */

describe('vite.config.ts dev proxy port', () => {
  const saved = { home: process.env.CLAWFICE_HOME, port: process.env.CLAWFICE_PORT };

  afterEach(() => {
    if (saved.home === undefined) delete process.env.CLAWFICE_HOME;
    else process.env.CLAWFICE_HOME = saved.home;
    if (saved.port === undefined) delete process.env.CLAWFICE_PORT;
    else process.env.CLAWFICE_PORT = saved.port;
  });

  async function resolveConfig(env: ConfigEnv): Promise<UserConfig> {
    const mod = await import('../vite.config.ts');
    const fn = mod.default as unknown as (e: ConfigEnv) => UserConfig;
    return fn(env);
  }

  function proxyTargets(cfg: UserConfig) {
    const proxy = cfg.server?.proxy as Record<string, string | { target: string }>;
    const api = proxy['/api'];
    const ws = proxy['/ws'];
    return { api: typeof api === 'string' ? api : api.target, ws: typeof ws === 'string' ? ws : ws.target };
  }

  const dev: ConfigEnv = { command: 'serve', mode: 'development' };

  it('falls back to 4327 when no config exists (and does not create one)', async () => {
    const home = path.join(tmp, 'no config here');
    process.env.CLAWFICE_HOME = home;
    delete process.env.CLAWFICE_PORT;
    expect(proxyTargets(await resolveConfig(dev))).toEqual({ api: 'http://127.0.0.1:4327', ws: 'ws://127.0.0.1:4327' });
    expect(fs.existsSync(home)).toBe(false);
  });

  it('follows the port in config.json, and CLAWFICE_PORT over it', async () => {
    const home = path.join(tmp, 'agent home');
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({ version: 1, host: '127.0.0.1', port: 4555, token: TOKEN }));
    process.env.CLAWFICE_HOME = home;
    delete process.env.CLAWFICE_PORT;
    expect(proxyTargets(await resolveConfig(dev))).toEqual({ api: 'http://127.0.0.1:4555', ws: 'ws://127.0.0.1:4555' });
    process.env.CLAWFICE_PORT = '4999';
    expect(proxyTargets(await resolveConfig(dev)).api).toBe('http://127.0.0.1:4999');
  });

  it('an invalid config.json falls back to 4327', async () => {
    const home = path.join(tmp, 'agent home');
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, 'config.json'), '{ not json');
    process.env.CLAWFICE_HOME = home;
    delete process.env.CLAWFICE_PORT;
    expect(proxyTargets(await resolveConfig(dev)).api).toBe('http://127.0.0.1:4327');
  });

  it('builds (local and pages) do not depend on the config', async () => {
    const home = path.join(tmp, 'agent home');
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({ version: 1, port: 4555, token: TOKEN }));
    process.env.CLAWFICE_HOME = home;
    const pages = await resolveConfig({ command: 'build', mode: 'pages' });
    expect(pages.base).toBe('/clawfice/');
    expect(pages.build?.outDir).toBe('dist-pages');
    expect(proxyTargets(pages).api).toBe('http://127.0.0.1:4327');
    const local = await resolveConfig({ command: 'build', mode: 'production' });
    expect(local.base).toBe('/');
    expect(local.build?.outDir).toBe('dist');
  });
});

describe('updating', () => {
  const root = makeTempDir();
  afterAll(root.cleanup);
  const write = (file: string, text: string, seconds: number) => {
    const full = path.join(root.dir, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
    fs.utimesSync(full, seconds, seconds);
  };

  it('builds again when the source is newer than the build', () => {
    write('src/deep/app.ts', '', 1000);
    expect(buildIsOutdated(root.dir)).toBe(true); // never built
    write('dist/index.html', '', 2000);
    write('dist-server/server.mjs', '', 2000);
    expect(buildIsOutdated(root.dir)).toBe(false);
    write('src/deep/app.ts', '', 3000);
    expect(buildIsOutdated(root.dir)).toBe(true);
  });

  it('updates the copied hooks and nothing else in that folder', () => {
    write('hook.mjs', 'new', 1);
    write('bin/codex-hook.mjs', 'old', 1);
    write('bin/mine.txt', 'mine', 1);
    expect(refreshHookCopies(path.join(root.dir, 'hook.mjs'), path.join(root.dir, 'bin'))).toBe(1);
    expect(fs.readFileSync(path.join(root.dir, 'bin/codex-hook.mjs'), 'utf8')).toBe('new');
    expect(fs.readFileSync(path.join(root.dir, 'bin/mine.txt'), 'utf8')).toBe('mine');
    expect(refreshHookCopies(path.join(root.dir, 'hook.mjs'), path.join(root.dir, 'missing'))).toBe(0);
  });
});
