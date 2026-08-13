## What changed

<!-- One paragraph. Link the issue this closes. -->

## Why

<!-- The problem this solves, not a restatement of the diff. -->

## Checklist

- [ ] `npm run format`, `npm run lint`, `npm run build`, `npm run typecheck` and `npm test` pass
- [ ] Tests cover the change, and they touch no network, container or model provider
- [ ] Any new model capability goes through a tool with validated arguments
- [ ] Credentials are read from the environment and passed through `redactSecrets` before logging
- [ ] Documentation updated if behaviour or configuration changed
