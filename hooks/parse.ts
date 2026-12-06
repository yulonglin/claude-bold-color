// Pure markdown splitting for the bold-color mod: no engine calls, so tests can drive it directly.

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'code'; v: string }
  | { t: 'bold'; c: Inline[] }
  | { t: 'italic'; c: Inline[] }
  | { t: 'strike'; c: Inline[] }
  | { t: 'link'; href: string; c: Inline[] }

export type Row = {
  /** Spaces of list nesting, already divided down to levels. */
  depth: number
  /** What precedes the text: a list marker, a quote bar, or nothing. */
  marker: { kind: 'bullet' } | { kind: 'ordered'; n: string } | { kind: 'quote' } | null
  text: string
  /** The row's inline runs, parsed once by `faithful`. */
  runs?: Inline[]
}

export type Group = { kind: 'markdown'; text: string } | { kind: 'styled'; rows: Row[] }

const FENCE = /^\s{0,3}(`{3,}|~{3,})/
const TABLE = /^\s*\|/
const HEADING = /^\s{0,3}#{1,6}\s/
// Block syntax this parser does not redraw: setext underlines, table separators
// with or without outer pipes, and indented code. A chunk with any stays native.
const RULE_OR_SEPARATOR = /^\s*\|?\s*(:?-{3,}:?\s*\|?\s*)+$|^\s{0,3}(=+|-+)\s*$/
const INDENTED_CODE = /^( {4}|\t)/
// A reference definition elsewhere in the reply resolves links in any chunk,
// so splitting would break them; such replies stay native whole.
const REFERENCE_DEF = /^\s{0,3}\[[^\]]+\]:\s*\S/m

/** True when the reply uses syntax that only the whole-message renderer can resolve. */
export function needsWholeMessage(text: string): boolean {
  return REFERENCE_DEF.test(text)
}
const LIST = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/
const QUOTE = /^\s{0,3}>\s?(.*)$/

// Bold `**x**` / `__x__`, and italic `*x*` / `_x_` where `_` is not inside a word,
// so snake_case names and paths do not count as emphasis.
export const BOLD = /\*\*[^*\n]+?\*\*|(^|[^\w])__[^_\n]+?__(?!\w)/
export const ITALIC = /(^|[^*\w])\*(?![\s*])[^*\n]*?[^\s*]\*(?!\*)|(^|[^\w])_(?![\s_])[^_\n]*?[^\s_]_(?!\w)/

/** Bold or italic markers anywhere: the hook's matcher, so the engine skips other blocks. */
export const EMPHASIS = new RegExp(`${BOLD.source}|${ITALIC.source}`)

/** True when the text holds a bold span (or, with `italics`, an italic one) outside code. */
export function hasEmphasis(text: string, italics = false): boolean {
  const withoutCode = text.replace(/(```|~~~)[\s\S]*?(\1|$)/g, '').replace(/`[^`\n]*`/g, '')
  return BOLD.test(withoutCode) || (italics && ITALIC.test(withoutCode))
}

/** A blockquote line: the engine draws its body italic, so the mod colours it with italics. */
export const QUOTE_LINE = /(?:^|\n)\s{0,3}>/

/** True when the text holds a blockquote line outside fenced code. */
export function hasQuote(text: string): boolean {
  return QUOTE_LINE.test(text.replace(/(```|~~~)[\s\S]*?(\1|$)/g, ''))
}

// Block syntax inside a quote that the row renderer would draw as literal text:
// a nested quote, a list, a fence, a heading or a table. Such quotes stay native.
const QUOTE_BLOCK = /^\s*(>|[-*+]\s|\d{1,9}[.)]\s|`{3,}|~{3,}|#{1,6}\s|\|)/

/** True when the text holds a `**` or `__` bold span outside code. */
export const hasBold = (text: string): boolean => hasEmphasis(text)

/**
 * Splits a reply into blank-line-separated chunks. A chunk that holds bold and is
 * prose, a list or a quote becomes `styled`; every other chunk (fences, tables,
 * headings, text with no bold) stays markdown for the engine to draw, and
 * neighbouring markdown chunks merge so the engine keeps its own spacing.
 */
export function split(text: string, italics = false): Group[] {
  const chunks: string[][] = []
  let current: string[] = []
  // The open fence's marker: only the same character, at least as long, closes it.
  let fence: string | null = null

  for (const line of text.split('\n')) {
    const marker = FENCE.exec(line)?.[1]
    if (marker) {
      if (fence === null) {
        fence = marker
      } else if (marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker) {
        fence = null
      }
      current.push(line)
      continue
    }
    if (fence === null && line.trim() === '') {
      if (current.length > 0) {
        chunks.push(current)
      }
      current = []
      continue
    }
    current.push(line)
  }
  if (current.length > 0) {
    chunks.push(current)
  }

  const groups: Group[] = []
  for (const chunk of chunks) {
    const body = chunk.join('\n')
    const isList = LIST.test(chunk[0] ?? '')
    // With italics on, a quote is redrawn even without emphasis, so its italic body takes
    // the italic colour. A quote holding block syntax stays native in either case.
    const quoteLines = chunk.map(l => QUOTE.exec(l)?.[1]).filter((q): q is string => q !== undefined)
    const quoteHasBlocks = quoteLines.some(q => QUOTE_BLOCK.test(q))
    const isQuote = italics && quoteLines.length > 0
    const isPlain =
      chunk.some(
        l =>
          FENCE.test(l) ||
          TABLE.test(l) ||
          HEADING.test(l) ||
          RULE_OR_SEPARATOR.test(l) ||
          (!isList && INDENTED_CODE.test(l)),
      ) ||
      quoteHasBlocks ||
      (!isQuote && !hasEmphasis(body, italics))
    const last = groups[groups.length - 1]
    // Parse each row once; a row the parser cannot read faithfully (a `*` no rule
    // consumed) leaves only its own chunk to the engine's renderer.
    const rows = isPlain ? [] : toRows(chunk)
    const faithfulRows = rows.every(r => {
      const runs = faithful(r.text)
      r.runs = runs ?? undefined
      return runs !== null
    })

    if (isPlain || !faithfulRows) {
      if (last?.kind === 'markdown') {
        last.text += `\n\n${body}`
      } else {
        groups.push({ kind: 'markdown', text: body })
      }
    } else {
      groups.push({ kind: 'styled', rows })
    }
  }

  return groups
}

const prev = (rows: Row[]): Row | undefined => rows[rows.length - 1]

function toRows(lines: string[]): Row[] {
  const rows: Row[] = []

  for (const line of lines) {
    const list = LIST.exec(line)
    const quote = QUOTE.exec(line)

    if (list) {
      const [, indent = '', mark = '', rest = ''] = list
      rows.push({
        depth: Math.floor(indent.replace(/\t/g, '  ').length / 2),
        marker: /\d/.test(mark) ? { kind: 'ordered', n: mark } : { kind: 'bullet' },
        text: rest,
      })
    } else if (quote) {
      const text = quote[1] ?? ''
      const last = prev(rows)
      if (last?.marker?.kind === 'quote' && last.text.trim() && text.trim() && !/ {2}$|\\$/.test(last.text)) {
        // Consecutive quote lines are one paragraph, as markdown joins soft breaks.
        last.text = `${last.text} ${text.trim()}`
      } else {
        rows.push({ depth: 0, marker: { kind: 'quote' }, text })
      }
    } else if (prev(rows) && !/ {2}$|\\$/.test(prev(rows)!.text)) {
      // A continuation line joins the row above, as markdown joins soft breaks.
      const last = prev(rows)!
      last.text = `${last.text} ${line.trim()}`
    } else {
      rows.push({ depth: 0, marker: null, text: line.trim() })
    }
  }

  return rows
}

let stray = false

/**
 * Parses a row's inline markdown, or answers null when a `*` is left that no rule
 * consumed (such as `*outer **inner** outer*`): the caller then leaves the block to
 * the engine's renderer rather than draw stray asterisks.
 */
export function faithful(s: string): Inline[] | null {
  stray = false
  const runs = inline(s)
  return stray ? null : runs
}

/** Parses one row's inline markdown into nested runs. */
export function inline(s: string): Inline[] {
  const out: Inline[] = []
  let plain = ''
  let i = 0

  const flush = () => {
    if (plain) {
      out.push({ t: 'text', v: plain })
      plain = ''
    }
  }

  while (i < s.length) {
    const rest = s.slice(i)
    let m: RegExpExecArray | null

    if ((m = /^\\([!-\/:-@[-`{-~])/.exec(rest))) {
      // A markdown escape: the character drawn literally, never a delimiter.
      plain += m[1] ?? ''
    } else if ((m = /^`([^`]+)`/.exec(rest))) {
      flush()
      out.push({ t: 'code', v: m[1] ?? '' })
    } else if ((m = /^\*\*\*([^*\n]+?)\*\*\*(?!\*)/.exec(rest))) {
      flush()
      out.push({ t: 'bold', c: [{ t: 'italic', c: inline(m[1] ?? '') }] })
    } else if ((m = /^\*\*((?:`[^`]*`|\\.|[^`\\])+?)\*\*/.exec(rest)) || (m = /^__(.+?)__(?!\w)/.exec(rest))) {
      flush()
      out.push({ t: 'bold', c: inline(m[1] ?? '') })
    } else if ((m = /^~~(.+?)~~/.exec(rest))) {
      flush()
      out.push({ t: 'strike', c: inline(m[1] ?? '') })
    } else if ((i === 0 || /\s|\(/.test(s[i - 1] ?? ' ')) && (m = /^https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"]/.exec(rest))) {
      // A bare URL stays clickable, as the engine's renderer makes it.
      flush()
      out.push({ t: 'link', href: m[0], c: [{ t: 'text', v: m[0] }] })
    } else if ((m = /^\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/.exec(rest))) {
      flush()
      out.push({ t: 'link', href: m[2] ?? '', c: inline(m[1] ?? '') })
    } else if (
      // A closing delimiter cannot follow whitespace: `*.md and *.txt` stays literal.
      (m = /^\*(?![\s*])([^*]*?[^\s*])\*(?!\*)/.exec(rest)) ||
      ((i === 0 || /\W/.test(s[i - 1] ?? ' ')) && (m = /^_(?![\s_])([^_]*?[^\s_])_(?!\w)/.exec(rest)))
    ) {
      flush()
      out.push({ t: 'italic', c: inline(m[1] ?? '') })
    } else {
      if (s[i] === '*') {
        // A `*` no rule consumed: the engine's renderer may read it differently.
        stray = true
      }
      plain += s[i] ?? ''
      i += 1
      continue
    }
    i += m[0].length
  }
  flush()

  return out
}
