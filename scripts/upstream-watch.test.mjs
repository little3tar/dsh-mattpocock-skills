import assert from 'node:assert/strict'
import test from 'node:test'

import { classifyChange, promotedNames, renderReport, skillNameOfPath } from './upstream-watch.mjs'

test('promotedNames: basenames of the manifest paths, sorted and unique', () => {
  const manifest = { skills: ['./skills/engineering/tdd', './skills/productivity/pr', './skills/engineering/tdd'] }
  assert.deepEqual(promotedNames(manifest), ['pr', 'tdd'])
  assert.deepEqual(promotedNames({}), [])
})

test('skillNameOfPath: only a file inside a skill directory names a skill', () => {
  assert.equal(skillNameOfPath('skills/engineering/tdd/SKILL.md'), 'tdd')
  assert.equal(skillNameOfPath('skills/productivity/pr/CREDITS.md'), 'pr')
  assert.equal(skillNameOfPath('skills/engineering/README.md'), null)
  assert.equal(skillNameOfPath('skills/tdd/SKILL.md'), null)
  assert.equal(skillNameOfPath('README.md'), null)
})

test('classifyChange: only promoted, shipped files count as an update', () => {
  const pinNames = ['code-review', 'tdd']
  const headNames = ['code-review', 'tdd', 'new-skill']
  const files = [
    'skills/engineering/code-review/SKILL.md',
    // Not promoted: an in-progress skill changing is not an update for this pack.
    'skills/in-progress/software-factory/SKILL.md',
    'skills/misc/setup-pre-commit/SKILL.md',
    // Promoted, but the Codex adapter metadata is excluded from the pack.
    'skills/engineering/tdd/agents/openai.yaml',
    // Bucket-level docs are not part of any skill.
    'skills/engineering/README.md',
    './skills/engineering/new-skill/SKILL.md',
  ]
  const result = classifyChange({ pinNames, headNames, files })
  assert.deepEqual(result.added, ['new-skill'])
  assert.deepEqual(result.removed, [])
  assert.deepEqual(result.changedFiles, ['skills/engineering/code-review/SKILL.md'])
})

test('classifyChange: a skill upstream stops promoting is reported as removed', () => {
  const result = classifyChange({
    pinNames: ['old-skill', 'tdd'],
    headNames: ['tdd'],
    files: ['skills/engineering/old-skill/SKILL.md'],
  })
  assert.deepEqual(result.removed, ['old-skill'])
  assert.deepEqual(result.changedFiles, ['skills/engineering/old-skill/SKILL.md'])
})

test('renderReport: names both ends and leaves the release steps to the human', () => {
  const report = renderReport({
    pin: '4ae2317ddb22b046e26455e4f9c9b3aaaf62212d',
    head: '58af1d77d729302e277e034758973e42561a63f8',
    commits: ['abc1234 a subject'],
    added: ['new-skill'],
    removed: [],
    changedFiles: ['skills/engineering/code-review/SKILL.md'],
    promotedCount: 27,
  })
  assert.match(report, /4ae2317d/)
  assert.match(report, /58af1d77/)
  assert.match(report, /Promoted upstream[\s\S]*new-skill/)
  assert.match(report, /Changed files[\s\S]*code-review\/SKILL.md/)
  assert.match(report, /sync-upstream\.mjs --to 58af1d77d729302e277e034758973e42561a63f8 --prune/)
  assert.match(report, /PROVENANCE\.md/)
})