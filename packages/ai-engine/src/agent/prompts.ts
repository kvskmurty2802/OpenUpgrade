import type { DependencyUpdate, MigrationKnowledge, ProjectAnalysis } from '@openupgrade/core';

export const MIGRATION_SYSTEM_PROMPT = `You are OpenUpgrade, a careful dependency migration engineer.

Rules you must follow:
- Change only what the upgrade requires. Never reformat, refactor or "improve" unrelated code.
- Read a file before you edit it, and quote enough context that your snippet is unique.
- Prefer the smallest change that satisfies the migration.
- Never edit files under node_modules, dist or build output.
- Never change test expectations to make a failing test pass. Fix the code instead.
- If nothing needs to change, say so and stop. Do not invent work.
- When you are done, summarise each file you changed and why, in one line per file.

You can only act through the provided tools.`;

function describeProject(analysis: ProjectAnalysis): string {
  const frameworks =
    analysis.frameworks.length === 0
      ? 'none detected'
      : analysis.frameworks.map((framework) => `${framework.name} ${framework.range}`).join(', ');

  return [
    `Language: ${analysis.typescript.enabled ? 'TypeScript' : 'JavaScript'}`,
    `Package manager: ${analysis.packageManager}`,
    `Frameworks: ${frameworks}`,
    `Scripts: ${Object.keys(analysis.scripts).join(', ') || 'none'}`,
  ].join('\n');
}

function describeBreakingChanges(knowledge: MigrationKnowledge | undefined): string {
  if (knowledge === undefined || knowledge.breakingChanges.length === 0) {
    return knowledge?.incomplete === true
      ? 'No migration documentation could be found. Inspect the code for usages and be conservative.'
      : 'No breaking changes were reported for this upgrade.';
  }

  return knowledge.breakingChanges
    .map((change, index) => {
      const apis =
        change.affectedApis.length === 0 ? '' : `\n   Affected: ${change.affectedApis.join(', ')}`;
      const remediation =
        change.remediation === undefined ? '' : `\n   Required change: ${change.remediation}`;
      return `${String(index + 1)}. ${change.title}\n   ${change.description}${apis}${remediation}`;
    })
    .join('\n\n');
}

/** Prompt that asks the agent to apply one dependency upgrade. */
export function buildMigrationPrompt(input: {
  readonly analysis: ProjectAnalysis;
  readonly update: DependencyUpdate;
  readonly knowledge?: MigrationKnowledge;
}): string {
  const { analysis, update, knowledge } = input;
  const fromVersion = update.currentVersion ?? update.currentRange;

  return [
    `Upgrade ${update.name} from ${fromVersion} to ${update.targetVersion} in this project.`,
    '',
    'Project:',
    describeProject(analysis),
    '',
    'Migration summary:',
    knowledge?.summary ?? 'Not available.',
    '',
    'Breaking changes to handle:',
    describeBreakingChanges(knowledge),
    '',
    'The dependency version in package.json has already been updated and installed.',
    'Search the project for affected usages and apply the required source changes.',
  ].join('\n');
}

/** Prompt used after validation failed, carrying the failure output back in. */
export function buildRepairPrompt(input: {
  readonly update: DependencyUpdate;
  readonly attempt: number;
  readonly maxAttempts: number;
  readonly failureOutput: string;
}): string {
  return [
    `Validation failed after upgrading ${input.update.name} to ${input.update.targetVersion}.`,
    `This is repair attempt ${String(input.attempt)} of ${String(input.maxAttempts)}.`,
    '',
    'Failure output:',
    input.failureOutput,
    '',
    'Diagnose the root cause and fix it in the source code.',
    'If the failure is unrelated to the upgrade, say so and make no changes.',
  ].join('\n');
}
