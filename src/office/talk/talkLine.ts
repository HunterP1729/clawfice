import type { AgentSnapshot, Talk } from '../../../shared/protocol.ts';

type TFn = (key: string, params?: Record<string, string | number>) => string;

/** What the speaker says: real text when it is shared, otherwise only what kind of talk it was. */
export function talkLine(t: TFn, talk: Talk, to: AgentSnapshot | undefined): string {
  if (talk.text) return talk.text;
  if (talk.kind === 'brief') return to?.currentTask ? t('talk.brief.task', { task: to.currentTask }) : t('talk.brief');
  if (talk.kind === 'message') return t('talk.message', { name: to?.name ?? '?' });
  // Whether tests back it up is our finding, not the agent's words: the bubble shows it below.
  return t('talk.report');
}
