import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Create a unique temp directory (removed by the returned cleanup function). */
export function makeTempDir(prefix = 'clawfice-test-'): { dir: string; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  return {
    dir,
    cleanup: () => {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // best effort (Windows may hold a handle briefly)
      }
    },
  };
}

/**
 * Point CLAWFICE_HOME and CLAUDE_CONFIG_DIR at temp dirs so tests never
 * touch the real ~/.clawfice or ~/.claude. Returns a restore function.
 */
export function isolateHome(): { home: string; claudeDir: string; restore: () => void } {
  const prev = { home: process.env.CLAWFICE_HOME, claude: process.env.CLAUDE_CONFIG_DIR };
  const home = makeTempDir('clawfice-home-');
  const claude = makeTempDir('clawfice-claude-');
  process.env.CLAWFICE_HOME = home.dir;
  process.env.CLAUDE_CONFIG_DIR = claude.dir;
  return {
    home: home.dir,
    claudeDir: claude.dir,
    restore: () => {
      if (prev.home === undefined) delete process.env.CLAWFICE_HOME;
      else process.env.CLAWFICE_HOME = prev.home;
      if (prev.claude === undefined) delete process.env.CLAUDE_CONFIG_DIR;
      else process.env.CLAUDE_CONFIG_DIR = prev.claude;
      home.cleanup();
      claude.cleanup();
    },
  };
}
