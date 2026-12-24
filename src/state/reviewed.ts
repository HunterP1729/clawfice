/**
 * Review desk state of this browser: which finished work the user has looked at, and which
 * sidebar tab is open (the 3D desk opens the review tab). Nothing here is sent anywhere.
 */
import { useMemo } from 'react';
import { create } from 'zustand';
import type { ReviewItem } from '../../shared/protocol.ts';
import { byRisk, riskOf } from '../../shared/review.ts';
import { useOfficeStore, type Filters } from './store.ts';

export type SidebarTab = 'agents' | 'activity' | 'ideas' | 'review';

const KEY = 'agent-office-3d:reviewed:v1';
export const MAX_REVIEWED = 500;

interface ReviewedStore {
  /** Review id -> risk score when it was marked, oldest first. */
  reviewed: Record<string, number>;
  tab: SidebarTab;
  /** The 3D desk asked for the drawer (small screens). */
  drawer: boolean;
  mark: (item: ReviewItem) => void;
  unmark: (id: string) => void;
  setTab: (tab: SidebarTab) => void;
  setDrawer: (open: boolean) => void;
  /** Show the review tab, opening the sidebar if needed. */
  openReview: () => void;
}

/** Accept only what we would have written ourselves. */
export function parseReviewed(raw: string | null): Record<string, number> {
  try {
    const list: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(list)) return {};
    const ok = list.filter((e): e is [string, number] => Array.isArray(e) && typeof e[0] === 'string' && Number.isFinite(e[1]));
    return Object.fromEntries(ok.slice(-MAX_REVIEWED));
  } catch {
    return {};
  }
}

function save(reviewed: Record<string, number>): Record<string, number> {
  const list = Object.entries(reviewed).slice(-MAX_REVIEWED);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage unavailable (private mode): remembered until the page closes.
  }
  return Object.fromEntries(list);
}

function load(): Record<string, number> {
  try {
    return parseReviewed(localStorage.getItem(KEY));
  } catch {
    return {};
  }
}

function without(reviewed: Record<string, number>, id: string): Record<string, number> {
  const rest = { ...reviewed };
  delete rest[id];
  return rest;
}

export const useReviewed = create<ReviewedStore>()((set) => ({
  reviewed: load(),
  tab: 'agents',
  drawer: false,
  mark: (item) => set((s) => ({ reviewed: save({ ...without(s.reviewed, item.id), [item.id]: riskOf(item).score }) })),
  unmark: (id) => set((s) => ({ reviewed: save(without(s.reviewed, id)) })),
  setTab: (tab) => set({ tab }),
  setDrawer: (drawer) => set({ drawer }),
  openReview: () => {
    const { settings, updateSettings } = useOfficeStore.getState();
    if (!settings.sidebarOpen) updateSettings({ sidebarOpen: true });
    set({ tab: 'review', drawer: true });
  },
}));

/** Marked work comes back when it got riskier since: a new clash, or a test run that failed. */
export function isReviewed(item: ReviewItem, reviewed: Record<string, number>): boolean {
  const score = Object.hasOwn(reviewed, item.id) ? reviewed[item.id] : undefined;
  return score !== undefined && riskOf(item).score <= score;
}

export function matchesReview(item: ReviewItem, filters: Filters): boolean {
  return (!filters.project || item.projectName === filters.project) && (!filters.session || item.sessionId === filters.session);
}

/** Work on the review desk under the current filters, riskiest first. */
export function useReviewLists(): { open: ReviewItem[]; done: ReviewItem[] } {
  const reviews = useOfficeStore((s) => s.reviews);
  const filters = useOfficeStore((s) => s.filters);
  const reviewed = useReviewed((s) => s.reviewed);
  return useMemo(() => {
    const sorted = byRisk(reviews.filter((r) => matchesReview(r, filters)));
    return { open: sorted.filter((r) => !isReviewed(r, reviewed)), done: sorted.filter((r) => isReviewed(r, reviewed)) };
  }, [reviews, filters, reviewed]);
}
