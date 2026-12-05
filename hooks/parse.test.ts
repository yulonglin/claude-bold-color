// Parser edge cases found in code review (Dec 2026): each one falls back to native rendering or parses correctly.
import { expect, test } from 'claude-code/testing'

import { faithful, hasEmphasis, inline, needsWholeMessage, split } from './parse'
import type { Inline } from './parse'

const flat = (nodes: Inline[]): string =>
  nodes.map(n => (n.t === 'text' || n.t === 'code' ? n.v : flat(n.c))).join('')

test('a longer fence holding a shorter fence stays one native block', () => {
  const groups = split('~~~\n```\n\n**keep**\n\n~~~')
  expect(groups).toEqual([{ kind: 'markdown', text: '~~~\n```\n\n**keep**\n\n~~~' }])
})

test('indented code stays native', () => {
  const groups = split("    total = '**value**'\n    print(total)")
  expect(groups.every(g => g.kind === 'markdown')).toBe(true)
})

test('a link destination with balanced parentheses keeps them', () => {
  const [, , link] = inline('**See** [article](/wiki/Test_(term))')
  expect(link).toEqual({ t: 'link', href: '/wiki/Test_(term)', c: [{ t: 'text', v: 'article' }] })
})

test('bold does not close inside a code span', () => {
  const [bold] = inline('**Read `x ** y` now**')
  expect(bold?.t).toBe('bold')
  expect(flat([bold as Inline])).toBe('Read x ** y now')
})

test('a reply with reference definitions is left whole', () => {
  expect(needsWholeMessage('[manual][doc]\n\n**Note**\n\n[doc]: /manual')).toBe(true)
  expect(needsWholeMessage('**Note** [a](https://x.y)')).toBe(false)
})

test('pipe-less tables and setext headings stay native', () => {
  for (const text of ['A | B\n--- | ---\nx | **y**', '**Title**\n---', '**Title**\n===']) {
    expect(split(text).every(g => g.kind === 'markdown')).toBe(true)
  }
})

test('escaped stars draw literally', () => {
  expect(inline('**Use** \\*literal\\*').slice(1)).toEqual([{ t: 'text', v: ' *literal*' }])
})

test('a list chunk with indented children is still redrawn', () => {
  const [group] = split('- **a**\n    - nested')
  expect(group?.kind).toBe('styled')
})

test('a closing star after a space is not emphasis: globs stay literal', () => {
  expect(hasEmphasis('Match *.md and *.txt files', true)).toBe(false)
  expect(faithful('**Match** *.md and *.txt files')).toBeNull()
})

test('triple stars are bold italic with no stray stars', () => {
  const runs = faithful('***both*** done')
  expect(runs?.[0]).toEqual({ t: 'bold', c: [{ t: 'italic', c: [{ t: 'text', v: 'both' }] }] })
  expect(flat(runs ?? [])).toBe('both done')
})

test('nesting the parser cannot read sends the row back to the engine', () => {
  expect(faithful('*outer **inner** outer*')).toBeNull()
})

test('single-letter and escaped emphasis still read', () => {
  expect(faithful('*a* and \\*lit\\* and **b**')?.map(n => n.t)).toEqual(['italic', 'text', 'bold'])
})

test('an unreadable row falls back only for its own paragraph', () => {
  const groups = split('**Lead** with *italics*.\n\n- Match *.md and *.txt files', true)
  expect(groups.map(g => g.kind)).toEqual(['styled', 'markdown'])
})
