import type { ProjectAnalysis } from '@openupgrade/core';

function formatSection(label: string, value: string): string {
  return `${label}\n${value}\n`;
}

/**
 * Renders a project analysis in the plain, scannable form described in the
 * plan. Counts of available updates are appended by the caller when known.
 */
export function formatProjectAnalysis(analysis: ProjectAnalysis, outdatedCount?: number): string {
  const frameworks =
    analysis.frameworks.length === 0
      ? 'None detected'
      : analysis.frameworks.map((framework) => framework.name).join(', ');

  const sections = [
    'Project Analysis',
    '',
    formatSection('Framework:', frameworks),
    formatSection('Language:', analysis.typescript.enabled ? 'TypeScript' : 'JavaScript'),
    formatSection('Package manager:', analysis.packageManager),
    formatSection('Node:', analysis.nodeVersion ?? 'Unspecified'),
    formatSection('Dependencies:', String(analysis.dependencies.length)),
  ];

  if (outdatedCount !== undefined) {
    sections.push(formatSection('Outdated:', String(outdatedCount)));
  }

  return sections.join('\n').trimEnd();
}
