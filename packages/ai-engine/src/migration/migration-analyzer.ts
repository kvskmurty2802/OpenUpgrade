import {
  optionalField,
  readString,
  type BreakingChange,
  type DependencyUpdate,
  type MigrationKnowledge,
  type MigrationSource,
} from '@openupgrade/core';
import type { ModelProvider } from '../providers/types.js';
import { extractJsonObject, readObjectArray, readStringArray } from './json-response.js';

const SYSTEM_PROMPT = `You analyse npm dependency upgrades for a code migration tool.

You are given release notes and changelogs for a package upgrade. Extract only the
changes that require a consumer to modify their code. Ignore internal refactors,
performance work and documentation changes.

Reply with JSON only, in this exact shape:
{
  "summary": "one paragraph describing the upgrade",
  "breakingChanges": [
    {
      "title": "short title",
      "description": "what changed and why it breaks consumers",
      "affectedApis": ["exported symbols, imports or options a consumer would search for"],
      "remediation": "the concrete change a consumer must make"
    }
  ]
}

If the evidence shows no consumer-visible breaking changes, return an empty
breakingChanges array. Never invent a breaking change that the sources do not
support.`;

/** Cap on evidence sent to the model, keeping the request inside context limits. */
const MAX_EVIDENCE_CHARS = 40_000;

export interface MigrationAnalysisOptions {
  readonly provider: ModelProvider;
  readonly update: DependencyUpdate;
  readonly sources: readonly MigrationSource[];
  readonly maxOutputTokens?: number;
}

function buildEvidence(sources: readonly MigrationSource[]): string {
  let budget = MAX_EVIDENCE_CHARS;
  const blocks: string[] = [];

  for (const source of sources) {
    if (budget <= 0) {
      break;
    }
    const header = `## ${source.kind}${source.url === undefined ? '' : ` (${source.url})`}`;
    const body = source.content.slice(0, budget);
    budget -= body.length;
    blocks.push(`${header}\n\n${body}`);
  }

  return blocks.join('\n\n---\n\n');
}

function parseBreakingChanges(payload: Record<string, unknown>): readonly BreakingChange[] {
  return readObjectArray(payload, 'breakingChanges').flatMap((entry) => {
    const title = readString(entry, 'title');
    const description = readString(entry, 'description');
    if (title === undefined || description === undefined) {
      return [];
    }
    const change: BreakingChange = {
      title,
      description,
      affectedApis: readStringArray(entry, 'affectedApis'),
      ...optionalField('remediation', readString(entry, 'remediation')),
    };
    return [change];
  });
}

/**
 * Turns collected release notes into structured migration knowledge.
 *
 * When no evidence could be collected the result is marked incomplete rather
 * than guessed: downstream code treats that as a reason to raise the risk, not
 * as an all-clear.
 */
export async function analyzeMigration(
  options: MigrationAnalysisOptions,
): Promise<MigrationKnowledge> {
  const { update, sources } = options;
  const fromVersion = update.currentVersion ?? update.currentRange;

  if (sources.length === 0) {
    return {
      packageName: update.name,
      fromVersion,
      toVersion: update.targetVersion,
      summary: `No release notes or changelog could be found for ${update.name} ${fromVersion} to ${update.targetVersion}.`,
      breakingChanges: [],
      sources,
      incomplete: true,
    };
  }

  const response = await options.provider.complete({
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: `Package: ${update.name}\nUpgrade: ${fromVersion} -> ${update.targetVersion}\n\n${buildEvidence(sources)}`,
      },
    ],
    temperature: 0,
    ...optionalField('maxOutputTokens', options.maxOutputTokens),
  });

  const payload = extractJsonObject(response.message.content);

  return {
    packageName: update.name,
    fromVersion,
    toVersion: update.targetVersion,
    summary: readString(payload, 'summary') ?? 'No summary was produced.',
    breakingChanges: parseBreakingChanges(payload),
    sources,
    incomplete: false,
  };
}
