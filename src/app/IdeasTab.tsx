import { useMemo } from 'react';
import { useT } from '../i18n/index.ts';
import { useOfficeStore, type DataMode } from '../state/store.ts';
import { formatClock } from './format.ts';

/** Every idea on the board, newest first (the hologram only fits the latest few). */
export function IdeasTab({ mode, onPicked }: { mode: DataMode; onPicked?: () => void }) {
  const t = useT();
  const all = useOfficeStore((s) => s.ideas);
  const agents = useOfficeStore((s) => s.agents);
  const project = useOfficeStore((s) => s.filters.project);
  const select = useOfficeStore((s) => s.select);
  const ideas = useMemo(() => (project ? all.filter((i) => i.projectName === project) : all), [all, project]);

  if (ideas.length === 0) {
    return (
      <div className="space-y-2 p-4 text-sm text-ink-300">
        <p>{t('ideas.empty')}</p>
        {mode === 'live' && (
          <>
            <p className="text-xs text-ink-400">{t('ideas.howto')}</p>
            <code className="block rounded border border-ink-700 bg-ink-850 px-2 py-1.5 font-mono text-xs text-ink-100">&quot;shareIdeas&quot;: true</code>
          </>
        )}
      </div>
    );
  }
  return (
    <ol className="divide-y divide-ink-800" aria-label={t('app.tabs.ideas')}>
      {ideas.map((i) => (
        <li key={i.id} className="border-l-2 px-3 py-2.5" style={{ borderLeftColor: i.color }}>
          <p className="text-sm leading-snug break-words text-ink-100">{i.text}</p>
          <p className="mt-1 flex items-center gap-2 font-mono text-[11px] text-ink-400">
            {agents[i.agentKey] ? (
              <button
                type="button"
                className="truncate hover:underline"
                style={{ color: i.color }}
                onClick={() => {
                  select(i.agentKey);
                  onPicked?.();
                }}
              >
                {i.agentName}
              </button>
            ) : (
              <span className="truncate">{i.agentName}</span>
            )}
            <time dateTime={new Date(i.ts).toISOString()}>{formatClock(i.ts)}</time>
          </p>
        </li>
      ))}
    </ol>
  );
}
