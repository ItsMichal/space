import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixNext } from '../worker/analysis.js'

test('fixNext reads the numbered lines under the heading and stops at the next block', () => {
  const text = 'Mistakes:\n- one\n\n**Fix next:**\n1. Stay in one mode.\n2. Write **your own** assumptions.\n\nOther: x'
  assert.deepEqual(fixNext(text), ['Stay in one mode.', 'Write your own assumptions.'])
})

test('fixNext handles a markdown heading with a blank line and bullets', () => {
  assert.deepEqual(fixNext('## Fix next\n\n- a\n- b'), ['a', 'b'])
})

test('fixNext is empty when there is no heading', () => {
  assert.deepEqual(fixNext('Timeline:\n- a'), [])
})
