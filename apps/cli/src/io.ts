import { createLogger, type Logger, type LogLevel } from '@openupgrade/core';

/** Output ports, injected so commands stay testable without touching stdio. */
export interface CliIo {
  stdout(line: string): void;
  stderr(line: string): void;
}

export const defaultIo: CliIo = {
  stdout: (line) => {
    process.stdout.write(`${line}\n`);
  },
  stderr: (line) => {
    process.stderr.write(`${line}\n`);
  },
};

/** Routes log records to the CLI's streams: warnings and errors go to stderr. */
export function createCliLogger(io: CliIo, level: LogLevel): Logger {
  return createLogger({
    level,
    sink: (recordLevel, message, details) => {
      const suffix = details.length === 0 ? '' : ` ${details.map(String).join(' ')}`;
      const line = `${message}${suffix}`;
      if (recordLevel === 'warn' || recordLevel === 'error') {
        io.stderr(line);
      } else {
        io.stdout(line);
      }
    },
  });
}
