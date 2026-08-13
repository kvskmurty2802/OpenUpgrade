/** Severity levels, ordered from most to least verbose. `silent` disables output. */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

/** Levels that can actually be written; `silent` is a threshold only. */
export type WritableLogLevel = Exclude<LogLevel, 'silent'>;

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: Number.POSITIVE_INFINITY,
};

/** Destination for formatted log records. Swappable for tests and transports. */
export type LogSink = (
  level: WritableLogLevel,
  message: string,
  details: readonly unknown[],
) => void;

export interface Logger {
  debug(message: string, ...details: unknown[]): void;
  info(message: string, ...details: unknown[]): void;
  warn(message: string, ...details: unknown[]): void;
  error(message: string, ...details: unknown[]): void;
  /** Creates a logger that prefixes every message with `[name]`. */
  child(name: string): Logger;
}

export interface LoggerOptions {
  /** Minimum level to emit. Defaults to `info`. */
  level?: LogLevel;
  /** Where records are written. Defaults to the console sink. */
  sink?: LogSink;
  /** Prefix applied to every message. */
  name?: string;
}

const consoleSink: LogSink = (level, message, details) => {
  // eslint-disable-next-line no-console -- the default sink is the console by design
  console[level](message, ...details);
};

function formatMessage(name: string | undefined, message: string): string {
  return name === undefined ? message : `[${name}] ${message}`;
}

/** Returns true when `level` should be emitted under the `threshold`. */
export function isLevelEnabled(level: WritableLogLevel, threshold: LogLevel): boolean {
  return LEVEL_PRIORITY[level] >= LEVEL_PRIORITY[threshold];
}

/**
 * Creates a leveled logger.
 *
 * Never pass secrets (API keys, tokens) as messages or details: sinks may
 * persist records outside the process.
 */
export function createLogger(options: LoggerOptions = {}): Logger {
  const { level = 'info', sink = consoleSink, name } = options;

  const write = (target: WritableLogLevel, message: string, details: readonly unknown[]): void => {
    if (!isLevelEnabled(target, level)) {
      return;
    }
    sink(target, formatMessage(name, message), details);
  };

  return {
    debug: (message, ...details) => {
      write('debug', message, details);
    },
    info: (message, ...details) => {
      write('info', message, details);
    },
    warn: (message, ...details) => {
      write('warn', message, details);
    },
    error: (message, ...details) => {
      write('error', message, details);
    },
    child: (childName) =>
      createLogger({
        level,
        sink,
        name: name === undefined ? childName : `${name}:${childName}`,
      }),
  };
}
