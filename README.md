# dsh-mattpocock-skills

English | [中文](README.zh-CN.md)

[Matt Pocock's engineering skills](https://github.com/mattpocock/skills) — grilling, spec/ticket flows, TDD, code review, domain modelling — adapted for [DeepSeek Harness (dsh)](https://github.com/deepseek-harness). 27 skills, one install, every dsh session.

The bodies were rewritten for dsh's tool surface (`skill`, `subagent`, session commands) rather than Claude Code's; every skill keeps upstream's description and takes a `dsh-` name prefix (`dsh-ask-matt`, `dsh-tdd`, …), so this pack can sit next to an official copy without colliding. See [PROVENANCE.md](PROVENANCE.md) for the pinned upstream commit and the per-skill adaptation log.

## Install

**Prerequisite**: the `dsh` CLI. Either install it globally once and use `dsh …` as written below:

```sh
npm install -g @deepseek-ai/dsh
```

or prefix every command with `npx -y @deepseek-ai/dsh` — no install, but the first run downloads the whole CLI and is slow.

### Option 1 — one command via `dsh plugin` (recommended)

```sh
dsh plugin --profile web add github:little3tar/dsh-mattpocock-skills
# no global dsh installed? same command via npx:
npx -y @deepseek-ai/dsh plugin --profile web add github:little3tar/dsh-mattpocock-skills
```

That is a pnpm install into the profile plus layer activation; verify with `dsh --profile web --dump-config` (a `# == dsh-mattpocock-skills` layer appears), then start a session on that profile.

A bare `github:` spec resolves the repository's **default branch**, so a re-install can pick up newer commits. For a reproducible install, pin a release: `dsh plugin --profile web add github:little3tar/dsh-mattpocock-skills#v0.4.1` (or a commit sha).

> **Not published to npm.** Install from git as shown above. The bare name `dsh-mattpocock-skills` resolves to a different, unrelated npm package — do not use it.

The bundle carries its skills inside the package (mounted as a custom skill root at rank 300), so nothing else is needed.

### Option 2 — drop into a skill root (no bundle, every profile)

```sh
git clone https://github.com/little3tar/dsh-mattpocock-skills
cd dsh-mattpocock-skills
bash scripts/install.sh            # macOS / Linux / Git Bash → $DSH_HOME/skills (~/.dsh/skills)
# Windows PowerShell:
powershell -ExecutionPolicy Bypass -File scripts\install.ps1
```

Flags: `--user-agents` (install to `~/.agents/skills` instead — shared with other Agent-Skills harnesses), `--project <dir>` (this project only, `<dir>/.dsh/skills`), `--uninstall`, `--list`. New sessions pick the skills up immediately — dsh watches its skill roots.

Rank works **within a layer**, not across them: the bundle mounts at **rank 300** (a custom skill root) against user roots 400/500 and project roots 100/200, but the skill registry is layered per scope and merges last-wins, so the nearest scope wins regardless of rank. A repository-plugin install registers into the **global** layer, while in the web profile a preset mounts its own filesystem provider with the user roots enabled — so a same-named skill in `~/.dsh/skills` **beats this bundle**, not the reverse. Pick one channel: if you install the bundle, remove any same-named directory copy first, otherwise the directory copy silently keeps winning.

### Option 3 — just ask your agent

Tell any dsh session:

> Install dsh-mattpocock-skills from GitHub.

The agent reads [AGENTS.md](AGENTS.md) in this repo and completes the install (clone + `scripts/install.sh`, or `dsh plugin add` if you prefer).

### Advanced — mount the clone without copying

Add to `$DSH_HOME/cordis.patch.yml` (the row's config is replaced whole, so restate everything you need):

```yaml
- id: skill-filesystem
  config:
    customSkillDirs: ["<absolute path to this clone>/skills"]
```

Or, for a web-profile preset that carries the skills: copy this repo's `skills/` into your preset directory and give that preset's `skill-filesystem` row `customSkillDirs: [!!js "process.getBuiltinModule('node:url').fileURLToPath(new URL('skills/', baseUrl))"]` — `baseUrl` is the preset's own directory.

## The 27 skills

**Flows (user-invoked — type `/name`)**

| Skill | What it does |
|---|---|
| `dsh-ask-matt` | Router: which skill or flow fits your situation |
| `dsh-grill-me` / `dsh-grill-with-docs` | Relentless interview to sharpen a plan; the docs variant persists to GLOSSARY.md + ADRs |
| `dsh-to-spec` / `dsh-to-tickets` | Synthesize the conversation into a spec / tracer-bullet tickets with blocking edges |
| `dsh-implement` | Build a spec or ticket, driving TDD and ending in code review |
| `dsh-implement-spec` | Build a whole spec in one run: tickets as a task graph, implementer subagents across the ready frontier, one integration branch |
| `dsh-pr` | Write the PR body (template adapted from Dex Horthy's `show-me` skill) |
| `dsh-retro` | Run a retrospective on a coding session and propose environment improvements |
| `dsh-triage` | Move issues and external PRs through a triage state machine |
| `dsh-wayfinder` | Chart a huge foggy effort as decision tickets on the tracker |
| `dsh-improve-codebase-architecture` | Scan for deepening opportunities, HTML report, then grill the pick |
| `dsh-handoff` | Compact the conversation into a handoff document |
| `dsh-teach` | Multi-session teaching workspace |
| `dsh-to-questionnaire` | Turn an unanswerable decision into a questionnaire for someone else |
| `dsh-wait-what` | Re-pitch the last message in plain language |
| `dsh-setup-matt-pocock-skills` | One-time per-repo setup: issue tracker, triage labels, doc layout — run this first |

**Disciplines (model-invoked — the agent reaches for them, or you can ask by name)**

`dsh-grilling`, `dsh-tdd`, `dsh-code-review`, `dsh-domain-modeling`, `dsh-codebase-design`, `dsh-prototype`, `dsh-research`, `dsh-diagnosing-bugs`, `dsh-wizard`, `dsh-writing-for-agents`.

Start with `/dsh-ask-matt` after running `/dsh-setup-matt-pocock-skills` once in your repo.

> Upstream dropped `resolving-merge-conflicts` after v1.2.3, so it is not part of this pack.

## Development

```sh
npm test                         # unit tests for the adaptation rules
node scripts/verify-skills.mjs   # frontmatter contract + adaptation checks
```

## Syncing from upstream

```sh
node scripts/sync-upstream.mjs --to <sha|HEAD>   # regenerate skills/ from upstream
npm run check:reproducible                       # verify the pack is reproducible
```

The pack is a pure function of upstream: every promoted skill file is read from
the target commit, passed through the adaptation rules, and written out. There is
no merge base and no three-way merge, so a sync cannot conflict. Two gates keep it
honest:

- `node scripts/verify-skills.mjs` — the dsh frontmatter contract, plus Claude
  Code artifacts the adaptation is supposed to have removed.
- `node scripts/sync-upstream.mjs --check` — the committed `skills/` is exactly
  what upstream at the pinned commit plus the rules produce, and every rule still
  fires. It exits non-zero on any drift, missing or extra file or skill, or a rule
  that upstream rewording has made stale.

`--dry-run` prints that same report without writing; `--prune` also deletes skill
directories upstream no longer promotes. The rules themselves live in the script;
[PROVENANCE.md](PROVENANCE.md) explains why each one exists.

Upstream is also watched for you: `.github/workflows/upstream-watch.yml` runs
`scripts/upstream-watch.mjs` daily, opens a pull request when the **promoted**
skills changed and the sync, the tests and `--check` all came out clean, and opens
an issue instead when a rule stopped firing — the case that needs a human. Cutting
the release (PROVENANCE log, version, tag, deploy) stays a manual step.

## License

MIT — [Matt Pocock](https://github.com/mattpocock/skills) for the original skills; this repository's adaptations under the same license. See [LICENSE](LICENSE).
