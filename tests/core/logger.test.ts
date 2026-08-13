import { describe, expect, it, vi } from 'vitest';
import { createLogger, isLevelEnabled, type LogSink } from '@openupgrade/core';

describe('isLevelEnabled', () => {
  it('emits levels at or above the threshold', () => {
    expect(isLevelEnabled('warn', 'info')).toBe(true);
    expect(isLevelEnabled('info', 'info')).toBe(true);
  });

  it('suppresses levels below the threshold', () => {
    expect(isLevelEnabled('debug', 'info')).toBe(false);
  });

  it('suppresses every level when silent', () => {
    expect(isLevelEnabled('error', 'silent')).toBe(false);
  });
});

describe('createLogger', () => {
  it('forwards message and details to the sink', () => {
    const sink = vi.fn<LogSink>();
    const logger = createLogger({ level: 'debug', sink });

    logger.info('upgrade started', { package: 'express' });

    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink).toHaveBeenCalledWith('info', 'upgrade started', [{ package: 'express' }]);
  });

  it('filters records below the configured level', () => {
    const sink = vi.fn<LogSink>();
    const logger = createLogger({ level: 'warn', sink });

    logger.debug('noise');
    logger.info('noise');
    logger.warn('kept');
    logger.error('kept');

    expect(sink.mock.calls.map(([level]) => level)).toEqual(['warn', 'error']);
  });

  it('defaults to the info level', () => {
    const sink = vi.fn<LogSink>();
    const logger = createLogger({ sink });

    logger.debug('noise');
    logger.info('kept');

    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink).toHaveBeenCalledWith('info', 'kept', []);
  });

  it('prefixes messages with the logger name', () => {
    const sink = vi.fn<LogSink>();

    createLogger({ sink, name: 'executor' }).info('ready');

    expect(sink).toHaveBeenCalledWith('info', '[executor] ready', []);
  });

  it('nests child logger names', () => {
    const sink = vi.fn<LogSink>();

    createLogger({ sink, name: 'executor' }).child('docker').info('container created');

    expect(sink).toHaveBeenCalledWith('info', '[executor:docker] container created', []);
  });

  it('names a child of an unnamed logger after the child', () => {
    const sink = vi.fn<LogSink>();

    createLogger({ sink }).child('docker').info('ready');

    expect(sink).toHaveBeenCalledWith('info', '[docker] ready', []);
  });

  it('keeps the parent level in child loggers', () => {
    const sink = vi.fn<LogSink>();

    createLogger({ level: 'error', sink }).child('docker').warn('ignored');

    expect(sink).not.toHaveBeenCalled();
  });
});
