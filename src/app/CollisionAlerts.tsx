import { useMemo } from 'react';
import type { AgentSnapshot, Collision } from '../../shared/protocol.ts';
import { useT } from '../i18n/index.ts';
import { matchesFilters, useOfficeStore, type Filters } from '../state/store.ts';
import { cx } from './ui.tsx';

/** A merge risk stays after its agents left; then its project decides. */
export function showsCollision(c: Collision, agents: Record<string, AgentSnapshot>, filters: Filters): boolean {
  const here = c.agentKeys.filter((k) => agents[k]);
  if (here.length > 0) return here.some((k) => matchesFilters(agents[k], filters));
  return !!c.merge && !filters.session && (!filters.project || c.projectName === filters.project);
}

/**
 * Sidebar notice: files that several agents changed recently, with a button per agent. Red when
 * they overwrite each other, violet when their changes only meet at a merge.
 */
export function CollisionAlerts({ onPicked }: { onPicked?: () => void }) {
  const t = useT();
  const collisions = useOfficeStore((s) => s.collisions);
  const agents = useOfficeStore((s) => s.agents);
  const filters = useOfficeStore((s) => s.filters);
  const select = useOfficeStore((s) => s.select);
  const shown = useMemo(
    () => collisions.filter((c) => showsCollision(c, agents, filters)).sort((a, b) => Number(!!a.merge) - Number(!!b.merge)),
    [collisions, agents, filters],
  );

  return (
    <div role="status" aria-label={t('app.collision.label')}>
      {shown.length > 0 && (
        <ul className="max-h-48 overflow-y-auto border-b border-ink-700">
          {shown.map((c) => (
            <li
              key={c.id}
              className={cx('border-b px-3 py-2 last:border-b-0', c.merge ? 'border-[#b9a5ff]/25 bg-[#b9a5ff]/10' : 'border-state-error/20 bg-state-error/10')}
            >
              <p className={cx('text-xs font-medium', c.merge ? 'text-[#b9a5ff]' : 'text-state-error')}>
                <span aria-hidden="true">{c.merge ? '⑂ ' : '⚠ '}</span>
                {c.merge ? t('app.collision.merge.title') : t('app.collision.title', { count: c.agentKeys.length })}
              </p>
              {c.merge && <p className="mt-0.5 text-[11px] text-ink-300">{t('app.collision.merge.body', { count: c.agentKeys.length })}</p>}
              <p className="mt-0.5 truncate font-mono text-[11px] text-ink-200">{[c.projectName, c.fileName].filter(Boolean).join(' / ')}</p>
              <p className="mt-1 flex flex-wrap gap-1.5">
                {c.agentKeys.map((k, i) =>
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
                  ) : c.agentNames?.[i] ? (
                    <span key={k} className="px-1 py-0.5 text-[11px] text-ink-400">
                      {t('app.collision.left', { name: c.agentNames[i] })}
                    </span>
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
