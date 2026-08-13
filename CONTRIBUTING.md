# Contributing to OpenUpgrade AI

Thanks for helping. This document covers what you need to send a change that can be merged.

## Getting set up

```bash
npm install
npm run build
npm test
```

Node 20.19 or newer is required. Docker is only needed to exercise the sandbox end to end; the
test suite substitutes a fake executor and never starts a container.

## Before you open a pull request

```bash
npm run format
npm run lint
npm run build
npm run typecheck
npm test
```

CI runs the same commands on Node 20 and 22. A pull request that fails any of them will not be
reviewed until it is green.

## Design rules

These are not style preferences; they are the reason the project can be trusted.

1. **The AI never acts directly.** Every model capability is a tool in
   `packages/ai-engine/src/tools`. If a change gives the model a new power, it goes through a tool
   with validated arguments.
2. **Deterministic code verifies.** Version bumps, validation and pull request gating are plain
   code. Never move one of them into a prompt.
3. **Project commands run in the sandbox.** Nothing the analysed project provides may execute on
   the host. `LocalExecutor` exists for disposable CI images and is never the default.
4. **Secrets stay out of everything.** Read credentials from the environment only, and pass any
   output that could contain them through `redactSecrets` before logging or sending it.
5. **No pull request without green checks.** The repair loop is capped at three attempts, and a
   failed run reports rather than proceeding.

## Code style

- TypeScript strict mode; `any` is rejected by lint. Use `unknown` and narrow it.
- Small, focused modules. Prefer readable code over clever code.
- Comment the _why_, not the _what_. Explain non-obvious decisions and constraints.
- Public functions and exported types carry a doc comment.
- Match the surrounding code's naming and structure.

## Tests

Every change needs a test. Tests live in `tests/`, mirroring the package they cover, and import
workspace packages by name (`@openupgrade/core`).

- Pure logic gets unit tests.
- Anything touching the network takes an injected `fetchImpl`.
- Anything running commands takes an injected `ExecutionProvider`.
- Filesystem tests use `mkdtemp`, never the repository itself.

No test may reach the real network, start a container, or call a model provider.

## Commits and pull requests

- Conventional Commits: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`.
- One logical change per pull request.
- Explain what changed and why in the description; link the issue it closes.

## Adding a model provider

Implement `ModelProvider` in `packages/ai-engine/src/providers`, register it in `factory.ts`, and
add tests that convert a representative conversation both ways. Providers that speak the OpenAI
chat completions API need no new class — pass a `baseUrl` to `OpenAiCompatibleProvider`.

## Adding a benchmark case

Add a fixture under `benchmarks/fixtures/` and an entry in `benchmarks/cases.json` describing the
package and the two versions. Fixtures should be as small as possible while still exercising the
breaking change.
