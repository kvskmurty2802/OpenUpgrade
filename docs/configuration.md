# Configuration

OpenUpgrade reads `openupgrade.yml`, `openupgrade.yaml` or `openupgrade.json` from the root of the
project being upgraded. Every field is optional; the defaults below apply when a file is absent.

Unknown fields are rejected with an error rather than ignored, so a typo can never silently change
behaviour.

## Full example

```yaml
model:
  provider: auto # auto | openai | anthropic | gemini | ollama | openai-compatible
  name: claude-sonnet-4-5
  baseUrl: https://api.example.test/v1
  apiKeyEnv: MY_PROVIDER_KEY
  temperature: 0
  maxOutputTokens: 8192

execution:
  provider: docker # docker | local
  image: node:22-bookworm-slim
  network: default # default | none
  timeoutMs: 600000
  memory: 2g

upgrade:
  maxRepairAttempts: 3
  maxAgentSteps: 24
  allowMajor: true
  include: []
  exclude:
    - react
```

## `model`

| Field             | Default      | Notes                                                                                                         |
| ----------------- | ------------ | ------------------------------------------------------------------------------------------------------------- |
| `provider`        | `auto`       | `auto` picks the first vendor with credentials in the environment, then falls back to a local Ollama endpoint |
| `name`            | per provider | Model identifier. `model` is accepted as an alias                                                             |
| `baseUrl`         | per provider | Required for `openai-compatible`                                                                              |
| `apiKeyEnv`       | per provider | Name of the environment variable holding the key                                                              |
| `temperature`     | `0`          | 0–2. Migrations want determinism                                                                              |
| `maxOutputTokens` | `8192`       | 256–200000                                                                                                    |

**API keys are never read from this file.** `apiKeyEnv` names an environment variable; the value
stays in the environment.

Provider defaults:

| Provider            | Default model       | Key variable        | Endpoint                                    |
| ------------------- | ------------------- | ------------------- | ------------------------------------------- |
| `anthropic`         | `claude-sonnet-4-5` | `ANTHROPIC_API_KEY` | `https://api.anthropic.com/v1`              |
| `openai`            | `gpt-4o`            | `OPENAI_API_KEY`    | `https://api.openai.com/v1`                 |
| `gemini`            | `gemini-2.5-pro`    | `GEMINI_API_KEY`    | `https://generativelanguage.googleapis.com` |
| `ollama`            | `qwen2.5-coder`     | none                | `http://localhost:11434/v1`                 |
| `openai-compatible` | `gpt-4o`            | `OPENAI_API_KEY`    | `baseUrl` is required                       |

## `execution`

| Field       | Default                 | Notes                                                     |
| ----------- | ----------------------- | --------------------------------------------------------- |
| `provider`  | `docker`                | `local` removes the sandbox and is announced at startup   |
| `image`     | `node:22-bookworm-slim` | Container image for the sandbox                           |
| `network`   | `default`               | `none` isolates the container, which breaks `npm install` |
| `timeoutMs` | `600000`                | Per command, 1s–1h                                        |
| `memory`    | `2g`                    | Docker memory limit syntax                                |

## `upgrade`

| Field               | Default | Notes                                                     |
| ------------------- | ------- | --------------------------------------------------------- |
| `maxRepairAttempts` | `3`     | 0–3. The ceiling is a hard product rule, not a preference |
| `maxAgentSteps`     | `24`    | Tool-calling iterations per agent run                     |
| `allowMajor`        | `true`  | When false, major updates are reported but never applied  |
| `include`           | `[]`    | Empty means every dependency                              |
| `exclude`           | `[]`    | Package names to skip                                     |

## Command line overrides

`--provider`, `--model` and `--executor` override the configuration file for a single run.
