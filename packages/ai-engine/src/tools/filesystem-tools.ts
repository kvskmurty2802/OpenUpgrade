import { readFile, stat, writeFile } from 'node:fs/promises';
import { OpenUpgradeError, relativeToRoot, resolveWithinRoot } from '@openupgrade/core';
import type { FileChangeRecorder } from './change-recorder.js';
import { optionalStringArg, requireStringArg, stringArrayArg, type AgentTool } from './tool.js';
import { SOURCE_EXTENSIONS, walkSourceFiles } from './walk.js';

/** Hard caps that keep a single tool result inside the model's context. */
const MAX_FILE_CHARS = 60_000;
const MAX_SEARCH_MATCHES = 60;
const MAX_MATCH_LINE_CHARS = 200;

export interface FileToolsOptions {
  /** Project root. Every path is resolved inside it. */
  readonly root: string;
  readonly recorder: FileChangeRecorder;
  /** When true, `modify_file` reports what it would do without writing. */
  readonly dryRun?: boolean;
}

function truncate(text: string, limit: number): string {
  return text.length <= limit ? text : `${text.slice(0, limit)}\n\n[truncated]`;
}

/** Escapes a literal string for use inside a regular expression. */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function readFileTool(options: FileToolsOptions): AgentTool {
  return {
    definition: {
      name: 'read_file',
      description:
        'Read a UTF-8 text file from the project. Paths are relative to the project root.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Path relative to the project root' },
        },
        required: ['path'],
        additionalProperties: false,
      },
    },
    execute: async (args) => {
      const requested = requireStringArg(args, 'path');
      const absolute = resolveWithinRoot(options.root, requested);
      const content = await readFile(absolute, 'utf8');
      return truncate(content, MAX_FILE_CHARS);
    },
  };
}

function searchCodeTool(options: FileToolsOptions): AgentTool {
  return {
    definition: {
      name: 'search_code',
      description:
        'Search project source files for a regular expression. Returns matching file paths with line numbers.',
      parameters: {
        type: 'object',
        properties: {
          pattern: { type: 'string', description: 'JavaScript regular expression' },
          extensions: {
            type: 'array',
            description: 'File extensions to search, e.g. [".ts", ".tsx"]',
            items: { type: 'string' },
          },
        },
        required: ['pattern'],
        additionalProperties: false,
      },
    },
    execute: async (args) => {
      const pattern = requireStringArg(args, 'pattern');
      const extensions = stringArrayArg(args, 'extensions');

      let matcher: RegExp;
      try {
        matcher = new RegExp(pattern, 'u');
      } catch (cause) {
        throw new OpenUpgradeError('INVALID_TOOL_ARGUMENT', `Invalid pattern: ${pattern}`, {
          cause,
        });
      }

      const matches: string[] = [];
      const walkOptions =
        extensions.length > 0 ? { extensions } : { extensions: SOURCE_EXTENSIONS };

      for await (const file of walkSourceFiles(options.root, walkOptions)) {
        let content: string;
        try {
          content = await readFile(file, 'utf8');
        } catch {
          continue;
        }
        if (!matcher.test(content)) {
          continue;
        }

        const relative = relativeToRoot(options.root, file);
        for (const [index, line] of content.split('\n').entries()) {
          if (!matcher.test(line)) {
            continue;
          }
          matches.push(
            `${relative}:${String(index + 1)}: ${line.trim().slice(0, MAX_MATCH_LINE_CHARS)}`,
          );
          if (matches.length >= MAX_SEARCH_MATCHES) {
            return `${matches.join('\n')}\n\n[result limit reached]`;
          }
        }
      }

      return matches.length === 0 ? 'No matches found.' : matches.join('\n');
    },
  };
}

function modifyFileTool(options: FileToolsOptions): AgentTool {
  return {
    definition: {
      name: 'modify_file',
      description:
        'Replace an exact snippet in a file. The snippet must appear exactly once. Always state why the change is needed.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Path relative to the project root' },
          find: { type: 'string', description: 'Exact text to replace, including indentation' },
          replace: { type: 'string', description: 'Replacement text' },
          reason: {
            type: 'string',
            description: 'Why this change is required by the upgrade',
          },
        },
        required: ['path', 'find', 'replace', 'reason'],
        additionalProperties: false,
      },
    },
    execute: async (args) => {
      const requested = requireStringArg(args, 'path');
      const find = requireStringArg(args, 'find');
      const replace = requireStringArg(args, 'replace');
      const reason = requireStringArg(args, 'reason');
      const absolute = resolveWithinRoot(options.root, requested);
      const relative = relativeToRoot(options.root, absolute);

      const content = await readFile(absolute, 'utf8');
      const occurrences = content.split(find).length - 1;
      if (occurrences === 0) {
        throw new OpenUpgradeError(
          'SNIPPET_NOT_FOUND',
          `The snippet was not found in ${relative}. Read the file again before editing.`,
        );
      }
      if (occurrences > 1) {
        throw new OpenUpgradeError(
          'SNIPPET_AMBIGUOUS',
          `The snippet appears ${String(occurrences)} times in ${relative}. Include more surrounding context.`,
        );
      }

      if (options.dryRun === true) {
        options.recorder.record(relative, reason);
        return `Dry run: ${relative} would be updated.`;
      }

      await writeFile(
        absolute,
        content.replace(find, () => replace),
        'utf8',
      );
      options.recorder.record(relative, reason);
      return `Updated ${relative}.`;
    },
  };
}

function listFilesTool(options: FileToolsOptions): AgentTool {
  return {
    definition: {
      name: 'list_files',
      description: 'List project source files, optionally filtered by a substring of the path.',
      parameters: {
        type: 'object',
        properties: {
          contains: { type: 'string', description: 'Only list paths containing this text' },
        },
        additionalProperties: false,
      },
    },
    execute: async (args) => {
      const contains = optionalStringArg(args, 'contains');
      const paths: string[] = [];

      for await (const file of walkSourceFiles(options.root, { maxFiles: 2_000 })) {
        const relative = relativeToRoot(options.root, file);
        if (contains === undefined || relative.includes(contains)) {
          paths.push(relative);
        }
        if (paths.length >= 500) {
          break;
        }
      }

      return paths.length === 0 ? 'No files found.' : paths.join('\n');
    },
  };
}

/**
 * File tools, all confined to the project root.
 *
 * Path resolution rejects traversal, so the model cannot read or write outside
 * the repository it was pointed at.
 */
export function createFileTools(options: FileToolsOptions): readonly AgentTool[] {
  return [
    readFileTool(options),
    listFilesTool(options),
    searchCodeTool(options),
    modifyFileTool(options),
  ];
}

/** True when the path exists and is a regular file. */
export async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

export { escapeRegExp };
