import { useMemo } from 'react';
import { useT } from '../i18n/index.ts';
import { matchesFilters, useOfficeStore } from '../state/store.ts';

/** Sidebar notice: files that several agents changed recently, with a button per agent. */
export function CollisionAlerts({ onPicked }: { onPicked?: () => void }) {
  const t = useT();
  const collisions = useOfficeStore((s) => s.collisions);
  const agents = useOfficeStore((s) => s.agents);
  const filters = useOfficeStore((s) => s.filters);
  const select = useOfficeStore((s) => s.select);
  const shown = useMemo(
    () => collisions.filter((c) => c.agentKeys.some((k) => agents[k] && matchesFilters(agents[k], filters))),
    [collisions, agents, filters],
  );

  return (
    <div role="status" aria-label={t('app.collision.label')}>
      {shown.length > 0 && (
        <ul className="max-h-48 divide-y divide-state-error/20 overflow-y-auto border-b border-state-error/40 bg-state-error/10">
          {shown.map((c) => (
            <li key={c.id} className="px-3 py-2">
              <p className="text-xs font-medium text-state-error">
                <span aria-hidden="true">⚠ </span>
                {t('app.collision.title', { count: c.agentKeys.length })}
              </p>
              <p className="mt-0.5 truncate font-mono text-[11px] text-ink-200">
                {[c.projectName, c.fileName].filter(Boolean).join(' / ')}
              </p>
              <p className="mt-1 flex flex-wrap gap-1.5">
                {c.agentKeys.map((k) =>
                  agents[k] ? (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        select(k);
                        onPicked?.();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-ink-600 bg-ink-900 px-2 py-0.5 text-[11px] text-ink-100 hover:border-ink-400"
                    >
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: agents[k].color }} aria-hidden="true" />
                      {agents[k].name}
                    </button>
                  ) : null,
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
