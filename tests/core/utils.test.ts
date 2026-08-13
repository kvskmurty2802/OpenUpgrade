import { describe, expect, it } from 'vitest';
import {
  OpenUpgradeError,
  isPathInside,
  optionalField,
  redactSecrets,
  relativeToRoot,
  resolveWithinRoot,
  toPosixPath,
} from '@openupgrade/core';

describe('redactSecrets', () => {
  it('removes known secrets passed by the caller', () => {
    expect(redactSecrets('token=super-secret-value', ['super-secret-value'])).toBe(
      'token=[redacted]',
    );
  });

  it('ignores short values that would over-match', () => {
    expect(redactSecrets('the cat sat', ['cat'])).toBe('the cat sat');
  });

  it('removes GitHub tokens by shape', () => {
    const text = 'remote: ghp_abcdefghijklmnopqrstuvwxyz0123456789';
    expect(redactSecrets(text)).toBe('remote: [redacted]');
  });

  it('removes vendor API keys by shape', () => {
    expect(redactSecrets('key sk-ant-abcdefghijklmnop1234')).toContain('[redacted]');
    expect(redactSecrets('key AIzaSyABCDEFGHIJKLMNOPQRSTUV')).toContain('[redacted]');
  });

  it('removes credentials embedded in URLs', () => {
    expect(redactSecrets('https://x-access-token:ghs_secretvalue@github.com/a/b')).toBe(
      'https://[redacted]@github.com/a/b',
    );
  });
});

describe('path helpers', () => {
  it('normalises separators', () => {
    expect(toPosixPath('src\\index.ts')).toBe(
      process.platform === 'win32' ? 'src/index.ts' : 'src\\index.ts',
    );
  });

  it('recognises paths inside the root', () => {
    expect(isPathInside('/project', '/project/src/index.ts')).toBe(true);
    expect(isPathInside('/project', '/project')).toBe(true);
    expect(isPathInside('/project', '/etc/passwd')).toBe(false);
  });

  it('resolves project-relative paths', () => {
    expect(relativeToRoot('/project', resolveWithinRoot('/project', 'src/a.ts'))).toBe('src/a.ts');
  });

  it('refuses traversal out of the project', () => {
    expect(() => resolveWithinRoot('/project', '../../etc/passwd')).toThrow(OpenUpgradeError);
  });

  it('refuses absolute paths outside the project', () => {
    expect(() => resolveWithinRoot('/project', '/etc/passwd')).toThrow(/outside the project/);
  });
});

describe('optionalField', () => {
  it('omits absent values', () => {
    expect({ a: 1, ...optionalField('b', undefined) }).toEqual({ a: 1 });
  });

  it('includes present values', () => {
    expect({ a: 1, ...optionalField('b', 2) }).toEqual({ a: 1, b: 2 });
  });
});
