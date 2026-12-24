/**
 * Hermes, Codex and OpenClaw. Their integrations run the same hook script as Claude Code
 * (integrations/claude-code/hook.mjs --provider=<id>), which turns their events into the same
 * whitelisted payload before sending it. So one normalizer validates them all.
 */
import type { ProviderId } from '../../shared/protocol.ts';
import { normalizeClaudeCode } from './claude-code/normalize.ts';
import type { ProviderAdapter } from './types.ts';

const viaHook = (id: ProviderId, displayName: string): ProviderAdapter => ({
  id,
  displayName,
  implemented: true,
  normalize: (body, receivedAt) => normalizeClaudeCode(body, receivedAt, id),
});

export const otherAdapters: readonly ProviderAdapter[] = [
  viaHook('hermes', 'Hermes Agent'),
  viaHook('codex', 'OpenAI Codex CLI'),
  viaHook('openclaw', 'OpenClaw'),
];
