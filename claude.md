# OpenUpgrade AI - Claude Code Instructions

## Project Overview

OpenUpgrade AI is an open-source AI software maintenance agent.

The goal is to automatically upgrade Node.js/npm/TypeScript projects by:

- Detecting outdated dependencies
- Understanding breaking changes
- Modifying source code
- Running validation
- Creating verified GitHub Pull Requests

The project must prioritize safety, transparency, extensibility, and developer trust.

---

# Core Development Rules

## 1. Code Quality

Always write production-quality code.

Requirements:

- TypeScript strict mode enabled
- No unnecessary complexity
- Prefer readable code over clever code
- Follow SOLID principles
- Keep modules small and focused
- Avoid duplicate logic
- Write reusable utilities

Never:

- Write temporary hacks
- Ignore TypeScript errors
- Disable lint rules without strong reason
- Use `any` unless unavoidable

---

# 2. Technology Decisions

## Backend

Use:

- Node.js
- TypeScript
- Fastify or Express
- PostgreSQL
- Prisma ORM

## CLI

Use:

- TypeScript
- Commander.js or similar CLI framework

## Queue / Background Tasks

Use:

- Redis
- BullMQ

## AI Providers

Architecture must support:

- OpenAI
- Anthropic
- Gemini
- Ollama
- OpenRouter
- Any OpenAI-compatible provider

Never hardcode a single AI provider.

---

# 3. AI Agent Design Rules

The AI agent must never directly execute dangerous operations.

Every AI action must go through tools.

Example:

Allowed:

```

AI
|
Tool
|
Executor

```

Not allowed:

```

AI
|
Shell access
|
Machine

```

---

## Agent Tools

The agent should interact through controlled tools:

- read_file()
- search_code()
- analyze_dependency()
- modify_file()
- run_command()
- run_tests()
- git_diff()
- create_branch()
- create_commit()
- create_pull_request()

---

# 4. Docker Sandbox Rules

All code execution must happen inside Docker sandbox.

Never execute project commands directly on the host machine.

Commands like:

```

npm install
npm test
npm run build
npm audit

```

must run inside sandbox.

Sandbox requirements:

- Isolated filesystem
- Limited permissions
- Controlled network access
- Temporary environment
- Destroy after execution

Create abstraction:

```

ExecutionProvider

Implementations:

DockerExecutor
LocalExecutor (future)
CloudExecutor (future)

```

---

# 5. Dependency Upgrade Rules

Never blindly upgrade packages.

Before upgrading:

Analyze:

- Current version
- Target version
- Breaking changes
- Migration guides
- Changelog
- Repository usage

Example:

Bad:

```

npm install express@latest

```

Good:

```

Analyze express migration
Find affected files
Apply changes
Validate

```

---

# 6. Git Rules

Never modify main branch.

Always:

```

main
|
create upgrade branch
|
changes
|
tests
|
PR

```

Branch format:

```

upgrade/{package-name}-{from-version}-to-{to-version}

```

Example:

```

upgrade/express-4-to-5

```

---

# 7. Pull Request Rules

Create PR only when:

- Installation succeeds
- Tests pass
- Build passes
- Type checking passes
- Lint passes

PR must contain:

- Dependency changes
- Files modified
- Migration summary
- Tests executed
- AI model used
- Risk level

---

# 8. AI Repair Rules

When validation fails:

Maximum repair attempts:

```

3

```

Workflow:

```

Change
|
Test
|
Failure
|
AI analysis
|
Fix
|
Test again

````

After 3 failures:

Stop and report.

Do not create PR.

---

# 9. Model Provider Rules

Users must be able to select:

- Auto
- OpenAI
- Anthropic
- Gemini
- Ollama
- Custom OpenAI-compatible API

Configuration example:

```yaml
model:
  provider: ollama
  name: qwen3
````

---

# 10. Open Source Rules

License:

Apache-2.0

Requirements:

* Clear documentation
* Contribution guide
* Issue templates
* Good README
* Examples
* Tests

The project must be contributor-friendly.

---

# 11. Testing Rules

Every feature requires:

* Unit tests
* Integration tests where needed

Before completing a phase:

Run:

```
npm test
npm run lint
npm run build
```

Never mark work complete without validation.

---

# 12. Security Rules

Security is a priority.

Never:

* Store API keys in code
* Log secrets
* Execute untrusted code outside sandbox
* Automatically merge PRs

Always:

* Validate inputs
* Sanitize commands
* Protect credentials

---

# 13. Development Style

Before implementing:

1. Understand existing architecture
2. Explain approach
3. Implement
4. Test
5. Document

Do not rewrite working code unnecessarily.

---

# Project Philosophy

OpenUpgrade AI follows:

"AI proposes and modifies. Deterministic systems verify."

The AI is powerful but never trusted blindly.

