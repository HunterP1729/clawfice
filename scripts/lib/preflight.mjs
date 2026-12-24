// Pre-flight checks shared by setup/start/dev and the service CLI (zero dependencies).
//
// Read-only (except refreshHookCopies) and safe on a fresh clone (no node_modules, no config).
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

/** Packages whose absence means "npm install" was not run (or failed). */
export const REQUIRED_DEPENDENCIES = Object.freeze(['vite', 'three', 'ws', 'esbuild']);

/** Names of required packages missing from <root>/node_modules. */
export function missingDependencies(root, deps = REQUIRED_DEPENDENCIES) {
  return deps.filter((d) => !fs.existsSync(path.join(root, 'node_modules', d, 'package.json')));
}

/**
 * Can we bind `port` on `host` right now? Mirrors what the service will do, so a
 * port taken by any program (on that interface or the wildcard) is detected.
 * @returns {Promise<'free' | 'in-use' | 'denied' | 'error'>}
 */
export function checkPort(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', (err) => {
      const code = err && /** @type {NodeJS.ErrnoException} */ (err).code;
      resolve(code === 'EADDRINUSE' ? 'in-use' : code === 'EACCES' ? 'denied' : 'error');
    });
    try {
      // exclusive: do not share the handle with cluster workers; the probe must really bind.
      srv.listen({ port, host, exclusive: true }, () => srv.close(() => resolve('free')));
    } catch {
      resolve('error');
    }
  });
}

/**
 * Ask whatever listens at `baseUrl` whether it is Clawfice.
 * @returns {Promise<{ kind: 'clawfice', body: Record<string, unknown> } | { kind: 'other', status?: number } | { kind: 'none' }>}
 *   'none' = nothing answered (connection refused / timeout);
 *   'other' = something answered, but not our /api/health.
 */
export async function probeClawfice(baseUrl, timeoutMs = 1000) {
  let res;
  try {
    res = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    // A timeout means something accepted the connection but did not answer like us.
    const name = err && /** @type {Error} */ (err).name;
    return name === 'TimeoutError' || name === 'AbortError' ? { kind: 'other' } : { kind: 'none' };
  }
  try {
    const body = res.ok ? await res.json() : null;
    if (body && typeof body === 'object' && body.name === 'clawfice') return { kind: 'clawfice', body };
  } catch {
    // not JSON -> not us
  }
  return { kind: 'other', status: res.status };
}

/** Friendly multi-line explanation for a port taken by another program. */
export function portBusyMessage(port, { configFile } = {}) {
  return [
    `Port ${port} is already in use by another program (it is not Clawfice).`,
    'Close that program, or move Clawfice to a free port:',
    configFile
      ? `  - permanently: edit "port" in ${configFile} (the service, the hooks and "npm run dev" all read it)`
      : '  - permanently: edit "port" in ~/.clawfice/config.json',
    '  - once: set CLAWFICE_PORT=<n> (also in the environment that launches Claude Code)',
    process.platform === 'win32'
      ? `Find the program: netstat -ano | findstr :${port}   then   tasklist /FI "PID eq <pid>"`
      : `Find the program: lsof -i :${port}`,
  ].join('\n');
}

/** Time of the last change to any of these files and folders (0 when none exist). */
function newest(...targets) {
  let time = 0;
  for (const target of targets) {
    const stat = fs.statSync(target, { throwIfNoEntry: false });
    if (!stat) continue;
    if (stat.isDirectory()) time = Math.max(time, newest(...fs.readdirSync(target).map((f) => path.join(target, f))));
    else time = Math.max(time, stat.mtimeMs);
  }
  return time;
}

/** Is there no build yet, or was the source changed since (a git pull, for example)? */
export function buildIsOutdated(root) {
  const server = path.join(root, 'dist-server', 'server.mjs');
  const ui = path.join(root, 'dist', 'index.html');
  if (!fs.existsSync(server) || !fs.existsSync(ui)) return true;
  const source = ['src', 'server', 'shared', 'public', 'index.html', 'vite.config.ts', 'package.json', 'scripts/lib/paths.mjs'];
  return newest(...source.map((f) => path.join(root, f))) > Math.min(newest(server), newest(ui));
}

/** Hooks run from a copy in the data folder. Bring the copies of an older version up to date. */
export function refreshHookCopies(source, binDir) {
  if (!fs.existsSync(binDir)) return 0;
  const current = fs.readFileSync(source);
  const old = fs.readdirSync(binDir).filter((f) => f.endsWith('-hook.mjs') && !fs.readFileSync(path.join(binDir, f)).equals(current));
  for (const f of old) fs.copyFileSync(source, path.join(binDir, f));
  return old.length;
}
