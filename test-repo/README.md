# OpenUpgrade test repository

A small Node.js/TypeScript project used to exercise `openupgrade analyze`.

Its dependencies are **deliberately outdated** — several are a major version or more behind — so
the analyzer always has something to report. Do not upgrade them; that would defeat the purpose.

```bash
openupgrade analyze ./test-repo
```

Nothing here is installed or executed by `analyze`; the command only reads `package.json` and
queries the npm registry.
