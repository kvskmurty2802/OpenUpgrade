import { describe, expect, it } from 'vitest';
import { PACKAGE_ID as aiEngine } from '@openupgrade/ai-engine';
import { PACKAGE_ID as benchmark } from '@openupgrade/benchmark';
import { PACKAGE_ID as cli } from '@openupgrade/cli';
import { PACKAGE_ID as core } from '@openupgrade/core';
import { PACKAGE_ID as dependencyEngine } from '@openupgrade/dependency-engine';
import { PACKAGE_ID as executor } from '@openupgrade/executor';
import { PACKAGE_ID as gitEngine } from '@openupgrade/git-engine';
import { PACKAGE_ID as githubApp } from '@openupgrade/github-app';
import { PACKAGE_ID as githubEngine } from '@openupgrade/github-engine';
import { PACKAGE_ID as orchestrator } from '@openupgrade/orchestrator';

/**
 * Guards the workspace layout: every app and package must resolve by name and
 * report the identifier it is published under.
 */
const workspace = {
  '@openupgrade/core': core,
  '@openupgrade/dependency-engine': dependencyEngine,
  '@openupgrade/ai-engine': aiEngine,
  '@openupgrade/executor': executor,
  '@openupgrade/git-engine': gitEngine,
  '@openupgrade/github-engine': githubEngine,
  '@openupgrade/orchestrator': orchestrator,
  '@openupgrade/benchmark': benchmark,
  '@openupgrade/cli': cli,
  '@openupgrade/github-app': githubApp,
};

describe('workspace', () => {
  it.each(Object.entries(workspace))('%s resolves to its own entry point', (name, packageId) => {
    expect(packageId).toBe(name);
  });

  it('contains every module of the monorepo', () => {
    expect(Object.keys(workspace)).toHaveLength(10);
  });
});
