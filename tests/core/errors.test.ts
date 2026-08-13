import { describe, expect, it } from 'vitest';
import { ConfigurationError, isOpenUpgradeError, OpenUpgradeError } from '@openupgrade/core';

describe('OpenUpgradeError', () => {
  it('exposes the code, message and subclass name', () => {
    const error = new OpenUpgradeError('SANDBOX_FAILED', 'container exited');

    expect(error.code).toBe('SANDBOX_FAILED');
    expect(error.message).toBe('container exited');
    expect(error.name).toBe('OpenUpgradeError');
    expect(error).toBeInstanceOf(Error);
  });

  it('preserves the underlying cause', () => {
    const cause = new Error('ENOENT');
    const error = new OpenUpgradeError('READ_FAILED', 'cannot read package.json', { cause });

    expect(error.cause).toBe(cause);
  });
});

describe('ConfigurationError', () => {
  it('carries a fixed code and its own name', () => {
    const error = new ConfigurationError('missing model provider');

    expect(error.code).toBe('CONFIGURATION_ERROR');
    expect(error.name).toBe('ConfigurationError');
    expect(error).toBeInstanceOf(OpenUpgradeError);
  });
});

describe('isOpenUpgradeError', () => {
  it('accepts OpenUpgradeError instances and subclasses', () => {
    expect(isOpenUpgradeError(new OpenUpgradeError('X', 'x'))).toBe(true);
    expect(isOpenUpgradeError(new ConfigurationError('x'))).toBe(true);
  });

  it('rejects other thrown values', () => {
    expect(isOpenUpgradeError(new Error('x'))).toBe(false);
    expect(isOpenUpgradeError('x')).toBe(false);
    expect(isOpenUpgradeError(undefined)).toBe(false);
  });
});
