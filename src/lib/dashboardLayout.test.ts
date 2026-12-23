import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultLayout, moveSection, readLayout, toggleSection } from './dashboardLayout.ts'

test('nothing saved, or something broken, gives the default', () => {
  for (const s of [null, '', '{', '5', '[]', '{"order":3}']) assert.deepEqual(readLayout(s), defaultLayout())
})

test('unknown sections are dropped and missing ones added at the end', () => {
  const l = readLayout('{"order":["stages","gone","stages","funnel"],"hidden":["gone","cards"]}')
  assert.deepEqual(l.order.slice(0, 3), ['stages', 'funnel', 'headline'])
  assert.equal(l.order.length, defaultLayout().order.length)
  assert.deepEqual(l.hidden, ['cards'])
})

test('move and hide', () => {
  const d = defaultLayout()
  assert.deepEqual(moveSection(d, 'cards', -1).order.slice(0, 2), ['cards', 'headline'])
  assert.equal(moveSection(d, 'headline', -1), d)
  assert.deepEqual(toggleSection(toggleSection(d, 'cards'), 'cards'), d)
})
