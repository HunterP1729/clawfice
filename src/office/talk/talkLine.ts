import type { AgentSnapshot, Talk } from '../../../shared/protocol.ts';

type TFn = (key: string, params?: Record<string, string | number>) => string;

/** What the speaker says: real text when it is shared, otherwise only what kind of talk it was. */
export function talkLine(t: TFn, talk: Talk, from: AgentSnapshot | undefined, to: AgentSnapshot | undefined): string {
  if (talk.text) return talk.text;
  if (talk.kind === 'brief') return to?.currentTask ? t('talk.brief.task', { task: to.currentTask }) : t('talk.brief');
  if (talk.kind === 'message') return t('talk.message', { name: to?.name ?? '?' });
  const status = from?.receipt?.status;
  return status && status !== 'no-changes' ? `${t('talk.report')} ${t(`receipt.${status}`)}.` : t('talk.report');
}
