import type { MigrationKnowledge } from '@openupgrade/core';

/** Renders migration knowledge in the plain form described in the plan. */
export function formatMigrationKnowledge(knowledge: MigrationKnowledge): string {
  const lines = [
    'Migration Knowledge',
    '',
    'Package:',
    knowledge.packageName,
    '',
    'Version:',
    `${knowledge.fromVersion} -> ${knowledge.toVersion}`,
    '',
    'Breaking Changes:',
    '',
  ];

  if (knowledge.breakingChanges.length === 0) {
    lines.push(knowledge.incomplete ? 'Unknown (no sources found)' : 'None reported');
    return lines.join('\n');
  }

  for (const [index, change] of knowledge.breakingChanges.entries()) {
    lines.push(`${String(index + 1)}.`, '', change.title, '');
    if (change.remediation !== undefined) {
      lines.push(change.remediation, '');
    }
  }

  return lines.join('\n').trimEnd();
}
