import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

const REPLY = [
  '**Short answer: yes.** Plain words with `code` after.',
  '',
  '- ✅ **Done** in a [link](https://example.com) item',
  '  - nested **deep** item',
  '1. ordered with no bold',
  '',
  '> **Decision:** a quote',
  '',
  '| a | b |',
  '|---|---|',
  '| **cell** | x |',
  '',
  '```py',
  'x = "**not bold**"',
  '',
  'y = 2',
  '```',
  '',
  'A plain paragraph.',
].join('\n')

const mount = ($: Engine, text: string, surface = 'terminal') =>
  $.ui.mount({
    plugin: 'bold-color',
    surface,
    component: 'AssistantMessage',
    props: { text, isFirstOfReply: true },
  } as never)

test('bold in prose, lists and quotes is drawn in the bold colour', async $ => {
  const ui = await mount($, REPLY)
  const bold = await ui.findAll({ type: 'Text' })
  const coloured = bold.filter(t => t.props.color === 'claude').map(t => t.text)

  expect(coloured).toEqual(['Short answer: yes.', 'Done', 'deep', 'Decision:'])
  expect((await ui.find({ type: 'Link' }))?.props.href).toBe('https://example.com')
  const code = bold.find(t => t.text === 'code')
  expect(code?.props.color).toBe('permission')
  await ui.unmount()
})

test('tables, fences and plain paragraphs stay with the engine renderer', async $ => {
  const ui = await mount($, REPLY)
  const md = (await ui.findAll({ type: 'Markdown' })).map(m => m.text)

  expect(md).toHaveLength(1)
  expect(md[0]).toContain('| **cell** | x |')
  expect(md[0]).toContain('x = "**not bold**"\n\ny = 2')
  expect(md[0]).toContain('A plain paragraph.')
  await ui.unmount()
})

test('a reply with no bold, or bold only in code, is left to the engine', async $ => {
  for (const text of ['no bold here', 'only `**code**` and\n```\n**fence**\n```']) {
    const ui = await mount($, text)
    expect(await ui.find({ type: 'Text', text: /fence|code/ })).toBeUndefined()
    await ui.unmount()
  }
})

test('desktop is left alone', async $ => {
  const ui = await mount($, '**bold**', 'desktop')
  const coloured = (await ui.findAll({ type: 'Text' })).filter(t => t.props.color === 'claude')
  expect(coloured).toHaveLength(0)
  await ui.unmount()
})

test('switched off in the config menu, it draws nothing of its own', { options: { enabled: false } }, async $ => {
  const ui = await mount($, '**bold** text')
  const coloured = (await ui.findAll({ type: 'Text' })).filter(t => t.props.color === 'claude')
  expect(coloured).toHaveLength(0)
  await ui.unmount()
})

test('italics are coloured, also in a block with no bold, but snake_case is not italic', async $ => {
  const ui = await mount($, 'An *aside* and _another_ in my_var_name text.')
  const italic = (await ui.findAll({ type: 'Text' })).filter(t => t.props.color === 'merged').map(t => t.text)
  expect(italic).toEqual(['aside', 'another'])
  expect(await ui.find({ type: 'Text', text: 'my_var_name' })).toBeDefined()
  await ui.unmount()
})

test('with italics switched off, an italic-only block is left to the engine', { options: { italics: false } }, async $ => {
  const ui = await mount($, 'An *aside* only.')
  const italic = (await ui.findAll({ type: 'Text' })).filter(t => t.props.color === 'merged')
  expect(italic).toHaveLength(0)
  await ui.unmount()
})

test('a path with # links to the whole path', async $ => {
  const ui = await mount($, '**Open** `/tmp/Q#1.md`')
  expect((await ui.find({ type: 'Link' }))?.props.href).toBe('file:///tmp/Q%231.md')
  await ui.unmount()
})

test('a quote with no emphasis is redrawn, its italic body in the italic colour', async $ => {
  const ui = await mount($, 'Intro line.\n\n> A plain quote with `code` in it.\n> Second line.')
  const texts = await ui.findAll({ type: 'Text' })
  const body = texts.find(t => t.props.color === 'merged')
  expect(body?.props.italic).toBe(true)
  expect(body?.text).toContain('A plain quote with')
  expect(body?.text).toContain('Second line.')
  expect(texts.find(t => t.text === 'code')?.props.color).toBe('permission')
  expect((await ui.findAll({ type: 'Markdown' })).map(m => m.text)).toEqual(['Intro line.'])
  await ui.unmount()
})

test('a quote holding block syntax, or a > inside a fence, stays with the engine', async $ => {
  for (const text of ['```\n> not a quote\n```', '> - a list in a quote', '> > nested', '> ```\n> code\n> ```']) {
    const ui = await mount($, text)
    expect((await ui.findAll({ type: 'Text' })).filter(t => t.props.color === 'merged')).toHaveLength(0)
    await ui.unmount()
  }
})

test('with italics switched off, a quote-only block is left to the engine', { options: { italics: false } }, async $ => {
  const ui = await mount($, '> A plain quote.')
  expect((await ui.findAll({ type: 'Text' })).filter(t => t.props.color === 'merged')).toHaveLength(0)
  expect(await ui.find({ type: 'Text', text: /▎/ })).toBeUndefined()
  await ui.unmount()
})

test('links in a redrawn row keep the engine link colour', async $ => {
  const ui = await mount($, '**Bold** and [a link](https://example.com) and https://example.org')
  const coloured = (await ui.findAll({ type: 'Text' })).filter(t => t.props.color === 'ansi256(12)')
  expect(coloured).toHaveLength(2)
  expect((await ui.findAll({ type: 'Link' })).map(l => l.props.href)).toEqual(['https://example.com', 'https://example.org'])
  await ui.unmount()
})
