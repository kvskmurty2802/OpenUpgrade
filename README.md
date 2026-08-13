# OpenUpgrade AI

Open-source AI software maintenance agent for Node.js / npm / TypeScript projects.

OpenUpgrade finds outdated dependencies, reads their release notes, changes your source code,
verifies the result inside a Docker sandbox, and opens a pull request you can actually review.

> **AI proposes and modifies. Deterministic systems verify.**

A pull request is opened only when install, typecheck, lint, test and build all pass. If they do
not, the agent gets at most three repair attempts, and then the run stops and reports.

## Requirements

- Node.js >= 20.19
- npm >= 10
- Docker (for the sandbox; `--executor local` skips it, without isolation)
- An API key for one model provider, or a local Ollama instance

## Install

```bash
git clone https://github.com/openupgrade/openupgrade.git
cd openupgrade
npm install
npm run build
```

To use `openupgrade` as a command from any directory, link it once after building:

```bash
npm link --workspace @openupgrade/cli
```

Without linking, run it as `npx openupgrade` from inside this repository, or as
`node apps/cli/dist/main.js`. Re-run `npm run build` after changing the source; the link points at
`dist`, so it picks the rebuild up automatically.

## Usage

Analyse a project — read-only, and it needs no API key and no Docker:

```bash
openupgrade analyze /path/to/project
openupgrade analyze ./test-repo        # the bundled sample project
```

```
Project Analysis

Framework:
Next.js

Language:
TypeScript

Dependencies:
245

Outdated:
18
```

Upgrade a single dependency:

```bash
node apps/cli/dist/main.js upgrade express -C /path/to/project
```

See what would change without touching anything:

```bash
node apps/cli/dist/main.js upgrade express -C /path/to/project --dry-run
```

Upgrade several packages, each on its own branch and pull request:

```bash
node apps/cli/dist/main.js upgrade -C /path/to/project --limit 5
```

### Commands

| Command                        | Description                                  |
| ------------------------------ | -------------------------------------------- |
| `openupgrade analyze [path]`   | Report the project and its available updates |
| `openupgrade upgrade [pkg]`    | Upgrade, validate and open a pull request    |
| `openupgrade benchmark [file]` | Run the benchmark suite                      |

Useful flags: `--dry-run`, `--no-pull-request`, `--limit <n>`, `--provider <name>`,
`--model <id>`, `--executor docker|local`, `--verbose`, `--json`.

### Credentials

Keys are read from the environment and never from a configuration file:

| Variable                                                  | Used for                         |
| --------------------------------------------------------- | -------------------------------- |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GEMINI_API_KEY` | the model provider               |
| `GITHUB_TOKEN`                                            | pushing branches and opening PRs |

With no key set, OpenUpgrade falls back to a local Ollama endpoint. Without `GITHUB_TOKEN` the
upgrade is still committed to a branch; only the pull request step is skipped.

## Configuration

Optional `openupgrade.yml` in the project root:

```yaml
model:
  provider: ollama
  name: qwen3

execution:
  provider: docker
  image: node:22-bookworm-slim

upgrade:
  maxRepairAttempts: 3
  allowMajor: true
  exclude:
    - react
```

Full reference: [docs/configuration.md](docs/configuration.md).

## How a run works

```
analyze project
      │
detect updates (npm registry, semver, risk)
      │
collect release notes and changelog
      │
extract breaking changes (AI)
      │
bump package.json (deterministic)
      │
install in Docker sandbox
      │
modify source code (AI, through tools only)
      │
typecheck · lint · test · build   ──fail──▶  repair (max 3) ──▶ give up, report
      │pass
branch · commit · push · pull request
```

The agent can only act through tools: `read_file`, `list_files`, `search_code`, `modify_file`,
`run_command`, `run_tests`. It has no shell, and every project command runs in a throwaway
container with dropped capabilities.

## Workspace layout

```
apps/
├── cli            # openupgrade command line interface
└── github-app     # webhook service that runs upgrades on installed repositories

packages/
├── core               # shared types, config, logging, redaction
├── dependency-engine  # project analysis, registry client, update detection
├── ai-engine          # providers, tools, agent loop, migration analysis
├── executor           # ExecutionProvider, Docker sandbox, validation engine
├── git-engine         # branches, commits, diff summaries
├── github-engine      # GitHub REST client, pull request rendering
├── orchestrator       # the end-to-end upgrade workflow
└── benchmark          # benchmark harness

benchmarks/         # benchmark cases and fixtures
docs/               # architecture, configuration and security documentation
tests/              # unit and integration tests for the whole workspace
```

## Development

```bash
npm run build        # compile every package
npm test             # run the test suite
npm run lint         # type-aware ESLint
npm run typecheck    # sources and tests
npm run format       # Prettier
```

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

Report vulnerabilities privately: see [SECURITY.md](SECURITY.md). OpenUpgrade never merges a pull
request, never runs project code on the host by default, and strips credentials from logs.

## License

[Apache-2.0](LICENSE)
