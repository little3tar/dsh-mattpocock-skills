# AGENTS.md

This repository is `dsh-mattpocock-skills`: a dsh (DeepSeek Harness) skill pack adapted from mattpocock/skills. You are likely reading it because a user asked you to install it.

## How to install this pack (for agents)

The user's dsh version determines nothing about these steps — all channels work on any dsh with the standard base composition. Ask the user which they prefer only if installation fails; otherwise pick by context:

1. **Preferred — `dsh plugin` (bundle channel, per-profile):**

   ```sh
   dsh plugin --profile <name> add github:little3tar/dsh-mattpocock-skills
   ```

   This pack is **not published to npm**: always install it from git, as above. The bare name `dsh-mattpocock-skills` resolves to a different, unrelated npm package.

   A bare `github:` spec resolves the default branch, so a re-install can move. To pin a release: `dsh plugin --profile <name> add github:little3tar/dsh-mattpocock-skills#v0.4.1` (or a commit sha).

   If `dsh` is not a global command, run the same through the CLI package: `npx -y @deepseek-ai/dsh plugin --profile <name> add github:little3tar/dsh-mattpocock-skills` (first run downloads the CLI; or install it once with `npm install -g @deepseek-ai/dsh`).

   Verify with `dsh --profile <name> --dump-config` — a `# == dsh-mattpocock-skills` layer must appear.

2. **Fallback — directory drop (all profiles, no CLI needed):** from this repository's root:

   - POSIX / Git Bash: `bash scripts/install.sh`
   - Windows PowerShell: `powershell -ExecutionPolicy Bypass -File scripts\install.ps1`
   - Other targets: `--user-agents` → `~/.agents/skills`; `--project <dir>` → `<dir>/.dsh/skills`; `--uninstall` removes the pack.

If this clone is the user's own checkout, install from the local path: `dsh plugin --profile <name> add <absolute path of this repo>`.

After installing either way, tell the user: new sessions pick the skills up automatically; to start, run `/dsh-setup-matt-pocock-skills` once in the target repo, then `/dsh-ask-matt`.

**Ranks, and the layer caveat.** *Within one layer*, lower rank wins: project roots 100/200, a *custom* root 300 (what this bundle mounts), user roots 400/500, bundled 600. That order decides nothing **across** layers, though — the skill registry is host+per-scope layered and merges last-wins (`collectFresh` walks `[global, ...chainLayers(scope)]`, each layer overwriting the previous), so the **nearest scope beats the global layer whatever the rank**. Deployment-level providers such as a repository plugin register into the *global* layer; in the web profile the host `skill-filesystem` row is disabled and a preset mounts its own with default roots on, so `~/.dsh/skills` (400) is collected *in the preset layer* and **wins over this bundle's 300**. Practical consequence: installing the bundle does **not** shadow a same-named directory copy — remove that copy, or deploy one channel only. Rank 300 is also the shared custom rank (the preset uses one too), so a tie falls to provider registration order rather than never happening.

## Repository layout

- `skills/` — the 27 adapted skills (`dsh-<name>/SKILL.md`, dsh format)
- `cordis.patch.yml` + `package.json` — the dsh bundle: it mounts a second instance of the built-in filesystem skill provider over `skills/` as a *custom* root (rank 300). This package ships no plugin code of its own.
- `scripts/install.sh`, `scripts/install.ps1` — directory-drop installers
- `scripts/verify-skills.mjs` — frontmatter contract and adaptation checks; run before committing
- `scripts/sync-upstream.mjs` — regenerate `skills/` from upstream (upstream + adaptation rules, no merge), or `--check` the pack against its pin; see PROVENANCE.md
- `scripts/sync-upstream.test.mjs` — unit tests for those rules (`npm test`); extend them whenever you add or change a rule
- `scripts/upstream-watch.mjs` — "is there a promoted upstream change since the pin?" (`npm run watch:upstream`), used by the scheduled workflow
- `.github/workflows/checks.yml` — CI: `npm test`, `verify-skills.mjs`, and `sync-upstream.mjs --check` on every push
- `.github/workflows/upstream-watch.yml` — daily upstream check: opens a sync pull request, or an issue when the adaptation needs a human
- `PROVENANCE.md` — pinned upstream commit and the adaptation rules; read it before editing skill bodies
- `README.md` / `README.zh-CN.md` — install and usage documentation

## Conventions when editing skills

- Frontmatter stays within what dsh's loader actually reads: `name` and `description` (required), plus `whenToUse`, `metadata`, `disable-model-invocation`, `user-invocable`. Unknown keys are ignored by the loader, so a field like `argument-hint` is dropped as dead weight; `agents/openai.yaml` never ships; upstream `pr`'s nested `metadata:` is kept as-is.
- Model-facing instructions load other skills via the `skill` tool ("call the `skill` tool with name `x`"); `/name` slash syntax is reserved for text the user types (a valid dsh gesture for every skill here).
- Subagents are spawned with the `subagent` tool; parallel means several calls in one message, background means `run_in_background: true`.
- `/compact` is a real dsh command; there is no `/clear` — write "start a new session" instead.
- Keep the `dsh-` prefix on every skill directory and frontmatter `name`: the namespace step in `scripts/sync-upstream.mjs` derives it from `PACK_PREFIX` (upstream name + prefix), and `verify-skills.mjs` enforces it. References to a skill carry the prefix too, except the ticket-type labels and literal words masked in `NAMESPACE_PROTECT`. Run `npm test` and `node scripts/verify-skills.mjs` before committing.
- A deliberate change to a skill body belongs in the adaptation-rule table in `scripts/sync-upstream.mjs` (with a unit test and a PROVENANCE entry): `skills/` is regenerated from upstream, so a hand edit there is overwritten by the next sync.

## Re-syncing from upstream

```sh
node scripts/sync-upstream.mjs --to HEAD    # regenerate skills/ from upstream
node scripts/verify-skills.mjs              # frontmatter contract + adaptation leftovers
npm test                                    # the rules are data; this pins their behaviour
npm run check:reproducible                  # skills/ is exactly upstream + rules, no stale rule
git diff --stat                             # review; a pure re-sync shows only what upstream changed
```

`skills/` is a pure function of upstream: the script reads every promoted skill at the target commit, re-applies the adaptation rules, and writes it out — there is no merge base, so a sync cannot conflict. `--check` re-derives the pack from the pinned commit in `.upstream.json` and fails on any drift, missing or extra file or skill, or rule that no longer fires (upstream rewording is the usual cause). `--dry-run` reports without writing; `--prune` also drops skills upstream removed — without it they are kept and listed.

## Watching upstream (GitHub Actions)

`.github/workflows/upstream-watch.yml` runs daily at 03:17 UTC (and on demand). `scripts/upstream-watch.mjs` decides whether upstream changed anything this pack ships: promoted skills only, so `misc/`, `in-progress/`, `deprecated/` and the excluded `agents/openai.yaml` do not count as an update. From there:

- **clean sync** → force-pushes the single `sync/upstream` branch and opens, or refreshes, one pull request with the upstream commits, the changed files, and the remaining release steps. One rolling branch on purpose: upstream moves almost daily and a release is manual, so a branch per upstream commit would leave a stack of superseded pull requests;
- **anything red** → opens (or comments on) an issue titled `upstream adaptation needed: <short>` and commits nothing. Red means the `--strict` gate found a rule that no longer fires, or the sync, `npm test`, `verify-skills.mjs` or `--check` failed, or the pull request could not be opened after the branch was pushed.

The workflow stops at the pull request. Cutting the release stays local: the `PROVENANCE.md` log lines, the version bump, the `v*` tag, and the deploy. `--strict` is the gate flag on `sync-upstream.mjs` — a normal sync only warns about stale rules, `--strict` (pair it with `--dry-run`) exits non-zero and writes nothing.

Two repository settings this job needs, both on for this repo: *Settings → Actions → General* keeps the default workflow permission read-only (the workflow's `permissions:` block asks for what it uses) and has **Allow GitHub Actions to create and approve pull requests** enabled. And both the pull request and the issue are opened through `gh api` (REST): with this repository's `GITHUB_TOKEN`, the GraphQL mutations behind `gh pr create` and `gh issue create` answer `Resource not accessible by integration` even when the token lists `PullRequests: write` and `Issues: write`. GitHub also parks the `checks` run of a bot-opened pull request at `action_required` (first-time-contributor approval), so the pull request shows no green tick until a human approves it — the job runs the same `npm test`, `verify-skills.mjs` and `--check` itself before pushing for exactly that reason.
