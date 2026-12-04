#!/usr/bin/env node
/**
 * Generate this repository's skills/ straight from upstream mattpocock/skills.
 *
 * The pack is a pure function of upstream: every promoted skill file is read
 * from the target commit, passed through the dsh adaptation rules below, then
 * renamed under the pack prefix (PACK_PREFIX), and written out. There is no
 * merge base and no three-way merge, so a sync cannot conflict. Upstream
 * rewording that invalidates a rule is surfaced instead: the rule stops
 * firing, and --check reports it.
 *
 * Usage:
 *   node scripts/sync-upstream.mjs [--to <sha|HEAD>] [--out <dir>] [--cache <dir>]
 *                                  [--check] [--dry-run] [--prune] [--eol lf|crlf]
 *
 * Options:
 *   --to <sha>      upstream commit to generate from (default: HEAD)
 *   --out <dir>     destination for the generated skills (default: <repo>/skills)
 *   --cache <dir>   git clone used to read upstream (default: <repo>/.upstream-cache)
 *   --check         verify <dir> is reproducible from --to; writes nothing; exits
 *                   non-zero on any content drift, missing/extra file or skill,
 *                   or rule that no longer fires. --to defaults to the pinned
 *                   commit in .upstream.json, so --check answers "is what is
 *                   committed reproducible from its pin?".
 *   --dry-run       print what a sync would change; writes nothing
 *   --strict        fail when a rule no longer fires (a normal sync only warns);
 *                   pair with --dry-run to gate a sync before it writes
 *   --prune         also delete local skill directories upstream no longer promotes
 *   --eol <mode>    output line endings: lf (default, matches .gitattributes) or crlf
 */

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const UPSTREAM_URL = 'https://github.com/mattpocock/skills.git'
const STATE_FILE = '.upstream.json'
/** Upstream buckets whose skills are promoted into the plugin manifest. */
const MANIFEST = '.claude-plugin/plugin.json'
/** Excluded from the adapted pack: the Codex adapter metadata every skill ships. */
const EXCLUDED_FILES = new Set(['agents/openai.yaml'])

/**
 * dsh adaptation rules, applied in order to every upstream body (PROVENANCE.md).
 * Each rule is `{ name, pattern, replace }` applied with String.replace.
 * Every rule is expected to fire on the pinned commit; --check reports the ones
 * that do not, which is how upstream rewording of adapted prose is caught.
 */
const ADAPT_RULES = [
  { name: 'drop argument-hint frontmatter', pattern: /^argument-hint:.*\n/gm, replace: '' },
  // `metadata` and `whenToUse` are supported by dsh's loader (YAML frontmatter,
  // then `optionalMetadata`/`optionalString`), so upstream `pr`'s
  // `metadata.credits` is kept as-is; only `argument-hint` is dead weight.
  {
    name: 'Skill tool -> `skill` tool (quoted name)',
    pattern: /([Cc]all(?:s|ing)?) the Skill tool with "([^"]+)"/g,
    replace: (_, verb, s) => `${verb} the \`skill\` tool with name \`${s}\``,
  },
  {
    name: 'Skill tool -> `skill` tool (backticked name)',
    pattern: /([Cc]all(?:s|ing)?) the Skill tool with `([^`]+)`/g,
    replace: (_, verb, s) => `${verb} the \`skill\` tool with name \`${s}\``,
  },
  {
    name: 'Skill tool for -> `skill` tool for',
    pattern: /([Cc]all(?:s|ing)?) the Skill tool for\b/g,
    replace: (_, verb) => `${verb} the \`skill\` tool for`,
  },
  {
    name: 'Skill tool twice -> `skill` tool twice',
    pattern: /([Cc]all(?:s|ing)?) the Skill tool twice, for "([^"]+)" and "([^"]+)"/g,
    replace: (_, verb, a, b) => `${verb} the \`skill\` tool twice, with names \`${a}\` and \`${b}\``,
  },
  { name: 'sub-agents -> subagents', pattern: /sub-agents/g, replace: 'subagents' },
  { name: 'sub-agent -> subagent', pattern: /sub-agent/g, replace: 'subagent' },
  // PROVENANCE per-skill log: /clear has no dsh counterpart; it becomes a new session.
  {
    name: '/clear -> new session (inline)',
    pattern: /If so, \*\*`\/clear`\*\*\./g,
    replace: 'If so, start a **new session**.',
  },
  {
    name: '/clear -> new session (resumable)',
    pattern: /`\/clear` also isn't terminal:/g,
    replace: "A new session also isn't terminal:",
  },
  {
    name: '/clear -> new session (list item)',
    pattern: /- \*\*`\/clear`\*\*: empty the window,/g,
    replace: '- **New session**: start from an empty window,',
  },
  {
    name: '/clear -> new session (gerund)',
    pattern: /`\/clear`ing context between each one/g,
    replace: 'starting a fresh session between each one',
  },
  {
    name: '/clear -> new session (table row)',
    pattern: /\| \*\*`\/clear`\*\* \| Empty the context window and start from nothing\./g,
    replace: '| **New session** | Start from an empty context window.',
  },
  // Model-side skill references lose the slash; user-typed commands keep it.
  // ask-matt is the exception: its body is a catalogue of the commands the
  // *user* types, and it writes every entry that way, so its slashes stay.
  {
    name: 'de-slash model-side skill reference',
    // `grill-with-docs` and `improve-codebase-architecture` are here too: one
    // sentence names all three siblings the same way, and de-slashing only the
    // one that happened to be listed first left the notation mixed.
    pattern: /`\/(codebase-design|grilling|domain-modeling|grill-with-docs|improve-codebase-architecture)`/g,
    replace: '`$1`',
    skipFiles: ['ask-matt/SKILL.md'],
  },
  // Name the subagent tool where a body dispatches one.
  {
    name: 'name the `subagent` tool (walk the codebase)',
    pattern: /Then spawn a subagent with a fresh context window to walk the codebase\./g,
    replace: 'Then spawn a subagent with a fresh context window (`subagent` tool) to walk the codebase.',
  },
  {
    name: 'name the `subagent` tool (resolved by)',
    pattern: /Resolved by a subagent that calls/g,
    replace: 'Resolved by a subagent (`subagent` tool) that calls',
  },
  {
    name: 'name the `subagent` tool (spin up)',
    pattern: /spin up a subagent with a fresh context window that calls/g,
    replace: 'spin up a subagent with a fresh context window (`subagent` tool) that calls',
  },
  {
    name: 'name the `subagent` tool (grilling facts)',
    pattern: /dispatch a subagent with a fresh context window to find it/g,
    replace: 'dispatch a subagent with a fresh context window (the `subagent` tool) to find it',
  },
  {
    // dsh ships two delegation tools: `subagent` starts a fresh context, and
    // `subagent_fork` inherits this conversation. Upstream's "fresh context
    // window" sentences leave that choice open, so name the right one.
    name: 'fresh context window -> `subagent`, not `subagent_fork`',
    pattern: /Start (every subagent|it) with a fresh context window\./g,
    replace: 'Start $1 with a fresh context window (`subagent`, not `subagent_fork`, which inherits this conversation).',
  },
  {
    name: 'background agent -> background subagent',
    pattern: /\*\*background agent\*\*/g,
    replace: '**background subagent** (the `subagent` tool with `run_in_background: true`)',
  },
  {
    // The same idiom, un-bolded, in `research`'s description. Routing is keyed
    // on the description text, so this is the narrowest phrase that removes the
    // inconsistency without touching the trigger words around it.
    name: 'background agent -> background subagent (research description)',
    pattern: /delegated to a background agent\./g,
    replace: 'delegated to a background subagent.',
  },
  // dsh's `subagent` tool backgrounds by default, so upstream's Claude Code
  // "in the foreground" idiom describes an action dsh has no equivalent for.
  // Replace the sentence outright rather than appending a second one: the
  // dsh-accurate mechanism is the one-message dispatch.
  {
    name: 'code-review: one-message dispatch replaces the foreground idiom',
    pattern: /Issue both subagent calls together, in the foreground, and aggregate the reports they return\./g,
    replace: 'Issue the two `subagent` tool calls in one message so they run concurrently, then aggregate the reports they return.',
  },
  {
    name: 'code-review: prompt-heading wording',
    pattern: /\*\*Standards subagent prompt\*\* should include:/g,
    replace: '**Standards subagent prompt** — include:',
  },
  {
    name: 'code-review: Spec prompt wording',
    pattern: /\*\*Spec subagent prompt\*\* should include:/g,
    replace: '**Spec subagent prompt** — include:',
  },
  {
    name: 'codebase-design: name the one-message dispatch',
    pattern: /Spawn 3\+ subagents in parallel, each with a fresh context window\. Each must/g,
    replace: 'Spawn 3+ subagents in parallel — one `subagent` tool call each, all issued in the same message, each starting with a fresh context window. Each must',
  },
  {
    name: 'handoff: suggested-skills wording',
    pattern: /naming which skills the next agent should call the `skill` tool for\./g,
    replace: 'naming which skills the next agent should load via the `skill` tool, or ask the user to invoke by name.',
  },
  // Example harness swap: dsh is the second harness here, not Codex.
  {
    name: 'harness swap example',
    pattern: /\(Claude → Codex\)/g,
    replace: '(e.g. Claude Code → dsh)',
  },
]

/** Every skill this pack installs carries this prefix, so it never hides a copy of the same upstream skill. */
export const PACK_PREFIX = 'dsh-'

/**
 * Backticked phrases where a promoted skill name is a ticket-type label or a
 * literal word rather than a reference to the skill. They are masked before the
 * blanket rename below and restored afterwards.
 */
const NAMESPACE_PROTECT = [
  'one of `research`, `prototype`, `grilling`, `task`',
  '`wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`)',
  'ticket type (`research`/`prototype`/`grilling`/`task`)',
  'For each `research` ticket',
  'the word `prototype`',
  '`mr` in place of `pr`',
]

/**
 * Rename this pack's skills to `dsh-<name>`, so a machine that also installs the
 * official skills can tell the two apart. `names` is the promoted upstream set;
 * a skill's own frontmatter `name` is renamed when `selfName` is given.
 *
 * References are renamed in the forms the pack uses: backticked tool names,
 * backticked slash gestures, and plain `/name` after whitespace or a bracket.
 * Ticket-type labels and literal words in NAMESPACE_PROTECT keep their name.
 * Renaming is idempotent: `dsh-` names are not in `names`, so a second pass is a
 * no-op.
 */
export function namespace(text, names, selfName = '') {
  const promoted = new Set(names)
  const nul = String.fromCharCode(0)
  const quote = '`'
  const slash = '/'
  let out = text
  if (selfName !== '') {
    out = out.replace(new RegExp('^name: ' + selfName + '$', 'm'), 'name: ' + PACK_PREFIX + selfName)
  }

  const masked = []
  for (const phrase of NAMESPACE_PROTECT) {
    if (!out.includes(phrase)) continue
    out = out.split(phrase).join(nul + masked.length + nul)
    masked.push(phrase)
  }

  out = out.replace(/`([a-z0-9-]+)`/g, (whole, token) => (promoted.has(token) ? quote + PACK_PREFIX + token + quote : whole))
  out = out.replace(
    /`\/([a-z0-9-]+)`/g,
    (whole, token) => (promoted.has(token) ? quote + slash + PACK_PREFIX + token + quote : whole),
  )
  out = out.replace(
    /(^|[^a-z0-9-./<:`])\/([a-z0-9-]+)(?![a-z0-9-])/g,
    (whole, lead, token) => (promoted.has(token) ? lead + slash + PACK_PREFIX + token : whole),
  )

  for (let index = 0; index < masked.length; index++) out = out.split(nul + index + nul).join(masked[index])
  return out
}

function arg(name, fallback = undefined) {
  const index = process.argv.indexOf(name)
  return index === -1 ? fallback : process.argv[index + 1]
}

const flag = (name) => process.argv.includes(name)

/** Run a command, returning stdout; throws with stderr on failure. */
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options })
  if (result.error) throw result.error
  if (result.status !== 0 && !options.allowFailure) {
    throw new Error(`${command} ${args.join(' ')} failed (${result.status}): ${(result.stderr || '').trim()}`)
  }
  return result
}

const normalize = (text) => text.replace(/\r\n/g, '\n')

async function readText(file) {
  return normalize(await fsp.readFile(file, 'utf8'))
}

/** Write with the target EOL; comparison and generation stay LF-only. */
async function writeText(file, text, eol = '\n') {
  await fsp.mkdir(path.dirname(file), { recursive: true })
  await fsp.writeFile(file, eol === '\n' ? text : text.replace(/\n/g, eol), 'utf8')
}

/**
 * Apply a `compareTrees` result to `outDir`. The generated tree is
 * authoritative, so files it does not have inside a promoted skill always go;
 * a whole extra skill directory is only removed with `prune`, because dropping
 * a skill stays a deliberate step.
 */
export async function applyChanges(diff, outDir, generatedDir, { prune = false, eol = '\n' } = {}) {
  for (const rel of diff.extraFiles) await fsp.rm(path.join(outDir, rel), { force: true })
  if (prune) {
    for (const name of diff.extraSkillDirs) await fsp.rm(path.join(outDir, name), { recursive: true, force: true })
  }
  for (const rel of [...diff.added, ...diff.changed.map((item) => item.path)]) {
    await writeText(path.join(outDir, rel), await readText(path.join(generatedDir, rel)), eol)
  }
}

/**
 * Apply the dsh adaptation rules; returns the text and the rules that fired.
 * `file` is the repo-relative path (`<skill>/<file>`), so a rule can exempt a
 * file whose text is not model-facing (see the de-slash rule).
 */
export function adapt(text, file = '') {
  const fired = new Set()
  let out = text
  for (const rule of ADAPT_RULES) {
    if (rule.skipFiles?.includes(file)) continue
    const before = out
    out = out.replace(rule.pattern, rule.replace)
    if (out !== before) fired.add(rule.name)
  }
  return { text: out, fired: [...fired] }
}

/** Recursively list files under `dir`, relative POSIX paths; [] when missing. */
async function listFiles(dir) {
  const found = []
  async function walk(current) {
    for (const entry of await fsp.readdir(current, { withFileTypes: true })) {
      const absolute = path.join(current, entry.name)
      if (entry.isDirectory()) await walk(absolute)
      else found.push(path.relative(dir, absolute).split(path.sep).join('/'))
    }
  }
  if (fs.existsSync(dir)) await walk(dir)
  return found.sort()
}

/** Line-aligned difference between two texts, for the report. */
function diffLines(before, after, limit = 20) {
  const a = before.split('\n')
  const b = after.split('\n')
  const hunks = []
  for (let i = 0; i < Math.max(a.length, b.length) && hunks.length < limit; i++) {
    if (a[i] === b[i]) continue
    hunks.push({ line: i + 1, pack: a[i], expected: b[i] })
  }
  return hunks
}

/**
 * Compare a skill tree against the freshly generated one. The generated tree is
 * authoritative: every file it holds must match, and everything left over in
 * `currentDir` is drift. Leftovers inside a promoted skill are stale files;
 * leftovers that form a whole extra directory are skills upstream dropped.
 */
async function compareTrees(currentDir, generatedDir, promotedNames) {
  const current = await listFiles(currentDir)
  const generated = await listFiles(generatedDir)
  const currentSet = new Set(current)
  const generatedSet = new Set(generated)
  const added = generated.filter((rel) => !currentSet.has(rel))
  const stale = current.filter((rel) => !generatedSet.has(rel))
  const extraFiles = stale.filter((rel) => promotedNames.has(rel.split('/')[0]))
  const extraSkillDirs = [
    ...new Set(stale.filter((rel) => !promotedNames.has(rel.split('/')[0])).map((rel) => rel.split('/')[0])),
  ].sort()
  const changed = []
  for (const rel of generated) {
    if (!currentSet.has(rel)) continue
    const before = await readText(path.join(currentDir, rel))
    const after = await readText(path.join(generatedDir, rel))
    if (before === after) continue
    changed.push({ path: rel, hunks: diffLines(before, after) })
  }
  return { added, extraFiles, extraSkillDirs, changed }
}

async function main() {
  const check = flag('--check')
  const dryRun = flag('--dry-run')
  const strict = flag('--strict')
  const prune = flag('--prune')
  const eol = arg('--eol', 'lf') === 'crlf' ? '\r\n' : '\n'
  const outDir = path.resolve(arg('--out', path.join(REPO_ROOT, 'skills')))
  const cacheDir = path.resolve(arg('--cache', path.join(REPO_ROOT, '.upstream-cache')))
  const statePath = path.join(REPO_ROOT, STATE_FILE)
  const state = fs.existsSync(statePath) ? JSON.parse(await readText(statePath)) : {}
  const requested = arg('--to', check ? state.baseCommit : 'HEAD')
  if (requested === undefined) {
    throw new Error(`no upstream commit: pass --to or record baseCommit in ${STATE_FILE}`)
  }

  // Upstream cache: a working repo we can add a worktree to. `init` + shallow
  // `fetch` is used instead of `clone` because partial clone / filter
  // negotiation is more fragile over flaky links.
  if (!fs.existsSync(path.join(cacheDir, '.git'))) {
    console.log(`initializing upstream cache at ${cacheDir}`)
    await fsp.mkdir(cacheDir, { recursive: true })
    run('git', ['-C', cacheDir, 'init', '--quiet'])
    run('git', ['-C', cacheDir, 'remote', 'add', 'origin', UPSTREAM_URL], { allowFailure: true })
  }

  const revParse = (ref) =>
    run('git', ['-C', cacheDir, 'rev-parse', '--verify', `${ref}^{commit}`], { allowFailure: true })
  function resolveRef(ref) {
    const result = revParse(ref)
    return result.status === 0 ? result.stdout.trim() : null
  }
  async function ensureRef(ref) {
    if (resolveRef(ref) !== null) return
    for (let attempt = 1; attempt <= 3; attempt++) {
      const result = run('git', ['-C', cacheDir, 'fetch', '--depth', '1', 'origin', ref], { allowFailure: true })
      if (result.status === 0) return
      const detail = (result.stderr || result.stdout || '').trim().split('\n').pop()
      console.warn(`fetch ${ref} attempt ${attempt}/3 failed: ${detail}`)
      await new Promise((resolve) => setTimeout(resolve, 2000))
    }
    throw new Error(`unable to fetch ${ref} from ${UPSTREAM_URL}`)
  }

  await ensureRef(requested)
  const target = resolveRef(requested)
  const label = path.relative(REPO_ROOT, outDir).split(path.sep).join('/') || '.'
  console.log(`upstream ${target.slice(0, 8)} -> ${label}`)

  const workRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'mattpocock-sync-'))
  const upstreamDir = path.join(workRoot, 'upstream')
  run('git', ['-C', cacheDir, 'worktree', 'add', '--detach', upstreamDir, target])
  try {
    const manifest = JSON.parse(await readText(path.join(upstreamDir, MANIFEST)))
    const promoted = manifest.skills.map((entry) => entry.replace(/^\.\/skills\//, ''))
    const promotedNames = new Set(promoted.map((entry) => path.posix.basename(entry)))
    const packNames = new Set([...promotedNames].map((name) => PACK_PREFIX + name))

    // Generate the whole pack from upstream, then compare: the pack must be
    // exactly what the rules produce, with nothing added or left behind.
    const generatedDir = path.join(workRoot, 'generated')
    const fired = new Set()
    let namespaceFired = false
    let files = 0
    for (const entry of promoted) {
      const name = path.posix.basename(entry)
      for (const rel of await listFiles(path.join(upstreamDir, 'skills', entry))) {
        if (EXCLUDED_FILES.has(rel)) continue
        const { text, fired: rules } = adapt(await readText(path.join(upstreamDir, 'skills', entry, rel)), `${name}/${rel}`)
        for (const rule of rules) fired.add(rule)
        const renamed = namespace(text, promotedNames, rel === 'SKILL.md' ? name : '')
        if (renamed !== text) namespaceFired = true
        await writeText(path.join(generatedDir, PACK_PREFIX + name, rel), renamed, eol)
        files++
      }
    }
    const staleRules = [
      ...ADAPT_RULES.map((rule) => rule.name).filter((ruleName) => !fired.has(ruleName)),
      ...(namespaceFired ? [] : ['dsh- namespace']),
    ]
    const diff = await compareTrees(outDir, generatedDir, packNames)
    const drift = diff.changed.length + diff.added.length + diff.extraFiles.length + diff.extraSkillDirs.length

    if (drift === 0) {
      console.log(`clean: all ${files} files in ${promoted.length} skills reproduce ${label}`)
    } else {
      console.log(`drift: ${drift} file(s) in ${label} differ from upstream ${target.slice(0, 8)} + the rules`)
      for (const item of diff.changed) {
        console.log(`  changed  ${item.path}`)
        for (const hunk of item.hunks) {
          console.log(`    L${hunk.line} pack     | ${hunk.pack ?? '<missing>'}`)
          console.log(`    L${hunk.line} expected | ${hunk.expected ?? '<missing>'}`)
        }
      }
      for (const rel of diff.added) console.log(`  missing  ${rel}`)
      for (const rel of diff.extraFiles) console.log(`  extra    ${rel}`)
      for (const name of diff.extraSkillDirs) console.log(`  extra skill dir  ${name}/`)
    }
    if (staleRules.length > 0) {
      console.log(`stale rules (never fired on upstream ${target.slice(0, 8)}): ${staleRules.join(', ')}`)
    }

    if (check) {
      if (drift > 0 || staleRules.length > 0) {
        console.error(`check failed: ${label} is not reproducible from upstream ${target.slice(0, 8)}`)
        process.exitCode = 1
      } else {
        console.log(`ok — all ${files} files reproducible from upstream ${target.slice(0, 8)}, ${ADAPT_RULES.length} rules live (0 stale)`)
      }
      return
    }
    if (strict && staleRules.length > 0) {
      console.error(
        `strict: ${staleRules.length} rule(s) no longer fire on upstream ${target.slice(0, 8)} — adapt the rules before syncing`,
      )
      process.exitCode = 1
      return
    }
    if (dryRun) {
      console.log('dry run: nothing written')
      return
    }

    // Apply: the generated tree is authoritative, so stale files inside a
    // promoted skill always go; a whole extra skill directory needs --prune.
    await applyChanges(diff, outDir, generatedDir, { prune, eol })
    if (!prune && diff.extraSkillDirs.length > 0) {
      console.log(`kept (pass --prune to remove): ${diff.extraSkillDirs.join(', ')}`)
    }
    // The pin record only moves when the pin moves, so a no-op sync leaves the
    // working tree untouched.
    if (state.baseCommit !== target) {
      await writeText(statePath, `${JSON.stringify({ upstream: UPSTREAM_URL, baseCommit: target, syncedAt: new Date().toISOString() }, null, 2)}\n`)
    }

    console.log(`synced: ${diff.changed.length} updated, ${diff.added.length} added, ${diff.extraFiles.length} removed, ${diff.extraSkillDirs.length} skill dir(s) ${prune ? 'pruned' : 'extra'}`)
    if (state.baseCommit !== target) {
      console.log(`next: git tag -a sync/${target.slice(0, 8)} -m "generated from mattpocock/skills ${target}" && git push origin sync/${target.slice(0, 8)}`)
    }
  } finally {
    run('git', ['-C', cacheDir, 'worktree', 'remove', '--force', upstreamDir], { allowFailure: true })
    await fsp.rm(workRoot, { recursive: true, force: true })
  }
}

/** Run the sync only when executed directly, so the rules stay unit-testable. */
if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}
