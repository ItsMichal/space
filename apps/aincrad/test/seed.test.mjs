import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { coding } from '../seed/coding.mjs'
import { debug } from '../seed/debug.mjs'
import { judge, runModules } from '../src/runner/judge.js'
import { solutions } from './reference.mjs'

for (const p of coding) {
  test(`reference solution passes every case: ${p.id}`, () => {
    const v = p.variant
    const impl = solutions[v.kind === 'class' ? v.className : v.fn]
    assert.ok(impl, `no reference solution for ${v.fn || v.className}`)
    assert.ok(v.prompt && v.examples.length && v.hidden.length >= 2, 'variant needs a prompt, examples and 2+ hidden cases')
    const r = judge(v, impl)
    const bad = [...r.examples.map((x, i) => ({ ...x, which: `example ${i}` })), ...r.hidden.map((x, i) => ({ ...x, which: `hidden ${i}` }))].filter((x) => !x.pass)
    assert.deepEqual(bad, [])
  })
}

for (const d of debug) {
  test(`debug challenge fails as shipped and passes once fixed: ${d.id}`, () => {
    const before = runModules(d.files)
    assert.ok(before.some((t) => !t.pass), 'the planted problem must fail at least one test')
    const files = { ...d.files }
    for (const [from, to] of d.fixed) {
      const target = d.answer.file
      assert.ok(files[target].includes(from), `fix text not found in ${target}: ${from}`)
      files[target] = files[target].replace(from, to)
    }
    const after = runModules(files)
    assert.deepEqual(after.filter((t) => !t.pass), [])
  })
}

test('generated seed SQL matches the seed sources', () => {
  execFileSync(process.execPath, ['scripts/build-seed.mjs', '--check'], { stdio: 'pipe' })
})
