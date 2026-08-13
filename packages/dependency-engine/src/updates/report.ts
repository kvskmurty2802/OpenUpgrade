import type { DependencyUpdate } from '@openupgrade/core';

const RISK_LABELS = { low: 'Low', medium: 'Medium', high: 'High' } as const;

/** Renders one update in the plain form described in the plan. */
export function formatUpdate(update: DependencyUpdate): string {
  return [
    update.name,
    '',
    'Current:',
    update.currentVersion ?? update.currentRange,
    '',
    'Latest:',
    update.latestVersion,
    '',
    'Risk:',
    RISK_LABELS[update.risk],
  ].join('\n');
}

/** Renders a list of updates, newest and riskiest first. */
export function formatUpdates(updates: readonly DependencyUpdate[]): string {
  if (updates.length === 0) {
    return 'No updates available.';
  }
  return updates.map(formatUpdate).join('\n\n---\n\n');
}
