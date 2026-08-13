# Security Policy

## Reporting a vulnerability

Report security issues privately through GitHub's "Report a vulnerability" flow on the repository's
Security tab. Please do not open a public issue for a vulnerability.

Include what you did, what happened, and what you expected. We aim to acknowledge a report within
three working days.

## Threat model

OpenUpgrade reads untrusted repositories, runs untrusted project scripts, and passes untrusted text
(release notes, changelogs, source code) to a language model. The design assumes all three are
hostile.

| Boundary               | Control                                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Project code execution | Runs in a disposable Docker container: dropped capabilities, `no-new-privileges`, memory limit, removed after the run                            |
| Agent capabilities     | Tools only. No shell. Commands are an allowlisted program plus an argument vector, never a shell string                                          |
| File access            | Every path resolves through `resolveWithinRoot`; traversal outside the project is refused                                                        |
| npm side effects       | `publish`, `login`, `token` and similar subcommands are refused                                                                                  |
| Credentials            | Read from environment variables only, never from configuration files, and stripped from logs, model prompts and pull requests by `redactSecrets` |
| Repository writes      | Only on a fresh `upgrade/*` branch. The default branch is never modified                                                                         |
| Merging                | Pull requests are opened, never merged                                                                                                           |

## Known limitations

- The `local` execution provider deliberately removes the sandbox. It is opt-in, announced at
  startup, and intended only for environments that are already disposable.
- Release notes are attacker-influenced text fed to a model. The model's output can only reach the
  repository through the `modify_file` tool, and every change is gated by the validation suite and
  by human review of the pull request — but a hostile changelog remains a prompt-injection surface.
- OpenUpgrade trusts the npm registry's metadata about which versions exist.
