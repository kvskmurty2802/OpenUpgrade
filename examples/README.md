# Examples

## Configuration

[`openupgrade.yml`](openupgrade.yml) is a commented starting point. Copy it to the root of the
project you want to upgrade.

## Analysing a project

```bash
node apps/cli/dist/main.js analyze ../my-app
node apps/cli/dist/main.js analyze ../my-app --json | jq '.updates[] | select(.risk == "high")'
```

## Upgrading

```bash
# See what an upgrade would involve, changing nothing.
node apps/cli/dist/main.js upgrade express -C ../my-app --dry-run

# Upgrade and open a pull request.
GITHUB_TOKEN=... node apps/cli/dist/main.js upgrade express -C ../my-app

# Commit to a branch without opening a pull request.
node apps/cli/dist/main.js upgrade express -C ../my-app --no-pull-request

# Work through the three riskiest updates, one branch each.
node apps/cli/dist/main.js upgrade -C ../my-app --limit 3
```

## Running locally with Ollama

```bash
ollama pull qwen2.5-coder
node apps/cli/dist/main.js upgrade express -C ../my-app --provider ollama --model qwen2.5-coder
```

## Triggering the GitHub App

The app acts on a `repository_dispatch` event with the type `openupgrade-run`:

```bash
curl -X POST \
  -H "Authorization: Bearer $GITHUB_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/OWNER/REPO/dispatches \
  -d '{"event_type":"openupgrade-run","client_payload":{"package":"express","limit":1}}'
```

## Running the benchmark

```bash
node apps/cli/dist/main.js benchmark benchmarks/cases.json
```
