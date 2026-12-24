import { useMemo } from 'react';
import type { Stuck } from '../../shared/protocol.ts';
import { useT } from '../i18n/index.ts';
import { matchesFilters, useOfficeStore } from '../state/store.ts';
import { formatElapsed } from './format.ts';
import { useNow } from './hooks.ts';

/** Why an agent looks stuck, in words. */
export function StuckReasonText({ stuck, now }: { stuck: Stuck; now: number }) {
  const t = useT();
  return (
    <>
      {t(`stuck.${stuck.reason}`, {
        count: stuck.count ?? 0,
        tool: stuck.tool ?? t('activity.someTool'),
        check: stuck.check ? t(`check.${stuck.check}`) : '',
        time: formatElapsed(now - stuck.since),
      })}
    </>
  );
}

/** Sidebar notice: agents that seem to be going round in circles. */
export function StuckAlerts({ onPicked }: { onPicked?: () => void }) {
  const t = useT();
  const agents = useOfficeStore((s) => s.agents);
  const filters = useOfficeStore((s) => s.filters);
  const select = useOfficeStore((s) => s.select);
  const now = useNow(1000);
  const shown = useMemo(() => Object.values(agents).filter((a) => a.stuck && matchesFilters(a, filters)), [agents, filters]);

  return (
    <div>
      {/* Only the names are announced: counts and times change all the time. */}
      <p role="status" aria-label={t('app.stuck.label')} className="sr-only">
        {shown.map((a) => t('app.stuck.title', { name: a.name })).join('. ')}
      </p>
      {shown.length > 0 && (
        <ul aria-label={t('app.stuck.label')} className="max-h-48 divide-y divide-state-waiting/20 overflow-y-auto border-b border-state-waiting/40 bg-state-waiting/10">
          {shown.map((a) => (
            <li key={a.key}>
              <button
                type="button"
                onClick={() => {
                  select(a.key);
                  onPicked?.();
                }}
                className="block w-full px-3 py-2 text-left hover:bg-state-waiting/10"
              >
                <span className="flex items-center gap-1.5 text-xs font-medium text-state-waiting">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: a.color }} aria-hidden="true" />
                  {t('app.stuck.title', { name: a.name })}
                </span>
                <span className="mt-0.5 block text-[11px] text-ink-200">
                  <StuckReasonText stuck={a.stuck!} now={now} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
