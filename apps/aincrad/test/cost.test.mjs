import assert from 'node:assert/strict'
import test from 'node:test'
import { costOf, roughTokens, typicalOut } from '../worker/cost.js'

test('costOf prices input and output per million tokens', () => {
  assert.equal(costOf('claude-opus-5-5', 1_000_000, 0), 4)
  assert.equal(costOf('claude-sonnet-5-5', 0, 1_000_000), 10)
  assert.ok(Math.abs(costOf('claude-haiku-5-5', 10_000, 1_000) - 0.0015) < 1e-12)
})

test('Haiku switches to the long-prompt price past 100K input tokens', () => {
  assert.ok(Math.abs(costOf('claude-haiku-5-5', 200_000, 0) - 0.1) < 1e-12)
})

test('unknown models cost 0 instead of throwing', () => {
  assert.equal(costOf('nope', 1000, 1000), 0)
})

test('typical output falls back by mode family', () => {
  assert.equal(typicalOut('grade-classic'), 4000)
  assert.equal(typicalOut('analyze'), 1500)
  assert.equal(roughTokens('abcdefgh'), 2)
})

test('cache writes cost 1.25x input and reads 0.05x on Sonnet', () => {
  // 1M written + 1M read on Sonnet 5.5: 2 * 1.25 + 2 * 0.05 = 2.6
  assert.ok(Math.abs(costOf('claude-sonnet-5-5', 0, 0, 1_000_000, 1_000_000) - 2.6) < 1e-9)
})
