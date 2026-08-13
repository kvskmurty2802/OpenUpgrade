import type { ModelUsage, UpgradeResult, ValidationReport } from '@openupgrade/core';

const RISK_LABELS = { low: 'Low', medium: 'Medium', high: 'High' } as const;

function formatValidation(report: ValidationReport | undefined): string {
  if (report === undefined) {
    return '_Validation did not run._';
  }

  return report.steps
    .map((step) => {
      const mark = step.skipped ? '–' : step.passed ? '✓' : '✗';
      const suffix = step.skipped ? ' (no script)' : '';
      return `${mark} ${step.name}${suffix}`;
    })
    .join('\n');
}

function formatUsage(usage: ModelUsage | undefined): string {
  if (usage === undefined) {
    return 'No model was used.';
  }
  return `${usage.provider} / ${usage.model} (${String(usage.requests)} request(s))`;
}

/** Pull request title, e.g. `Upgrade express from 4.21.0 to 5.1.0`. */
export function buildPullRequestTitle(result: UpgradeResult): string {
  const from = result.update.currentVersion ?? result.update.currentRange;
  return `Upgrade ${result.update.name} from ${from} to ${result.update.targetVersion}`;
}

/**
 * Renders the pull request body.
 *
 * The body has to stand on its own for a reviewer who was not watching the run:
 * what changed, why, what was verified, and how much of it the model decided.
 */
export function buildPullRequestBody(result: UpgradeResult): string {
  const { update, migration } = result;
  const from = update.currentVersion ?? update.currentRange;

  const sections: string[] = [
    `## Dependency Upgrade`,
    '',
    `**${update.name}** \`${from}\` → \`${update.targetVersion}\` (${update.updateKind})`,
    '',
    `**Risk:** ${RISK_LABELS[result.risk]}`,
    ...(update.riskFactors.length === 0
      ? []
      : [`**Risk factors:** ${update.riskFactors.join(', ')}`]),
    '',
  ];

  if (migration !== undefined) {
    sections.push('## Migration summary', '', migration.summary, '');

    if (migration.breakingChanges.length > 0) {
      sections.push('### Breaking changes handled', '');
      for (const change of migration.breakingChanges) {
        sections.push(
          `- **${change.title}** — ${change.description}${
            change.remediation === undefined ? '' : ` _Fix:_ ${change.remediation}`
          }`,
        );
      }
      sections.push('');
    }

    if (migration.incomplete) {
      sections.push(
        '> No release notes or changelog could be found for this upgrade. Review the changes with extra care.',
        '',
      );
    }
  }

  sections.push('## Files modified', '');
  if (result.changes.length === 0) {
    sections.push('_No source changes were required beyond the dependency bump._', '');
  } else {
    for (const change of result.changes) {
      sections.push(`- \`${change.path}\` — ${change.reason}`);
    }
    sections.push('');
  }

  sections.push(
    '## Validation',
    '',
    '```',
    formatValidation(result.validation),
    '```',
    '',
    '## Run details',
    '',
    `- Model: ${formatUsage(result.usage)}`,
    `- AI repair attempts: ${String(result.repairAttempts)}`,
    ...(result.migration === undefined
      ? []
      : [`- Migration sources: ${String(result.migration.sources.length)}`]),
    '',
    '---',
    '',
    '_Opened by [OpenUpgrade AI](https://github.com/openupgrade/openupgrade). AI proposed the changes; the checks above verified them. Review before merging._',
  );

  return sections.join('\n');
}

/** Labels applied to an upgrade pull request. */
export function buildPullRequestLabels(result: UpgradeResult): readonly string[] {
  return ['dependencies', `risk:${result.risk}`, `semver:${result.update.updateKind}`];
}
