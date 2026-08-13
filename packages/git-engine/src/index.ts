export const PACKAGE_ID = '@openupgrade/git-engine';

export { GitClient, parseNumstat, type DiffStat, type GitClientOptions } from './git-client.js';
export { buildUpgradeBranchName, shortenVersion, slugifyPackageName } from './branch-name.js';
export { buildCommitMessage, buildDiffSummary, type CommitMessageInput } from './commit-message.js';
