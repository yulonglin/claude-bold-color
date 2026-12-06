# bold-color: coloured bold and italics in Claude Code replies

A Claude Code mod that draws **bold** in Claude's orange and *italics* in purple in Claude's replies, including the italic body of `>` quotes, in the terminal. It is for terminals with no bold-colour setting, such as Rex.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install bold-color --marketplace yulonglin/claude-bold-color
```

Answer `y` to add the marketplace, then pick a scope (user scope loads it in every session).

From a shell:

```
claude plugin install bold-color --marketplace yulonglin/claude-bold-color
```

## Switch it off

Two rows in the config menu: **Colour bold text** turns the whole mod off, and **Colour italic text** turns off italics and quote colouring only. A change reloads the mod; there is nothing to restart.

## What it changes, and what it leaves alone

- It colours only reply text in the terminal. The desktop and mobile apps are not touched.
- Colours are theme keys (`claude` for bold, `merged` for italics and quote bodies), so they follow light and dark themes and stay distinct from inline code.
- Links in a row the mod redraws keep Claude Code's own link colour (ANSI 256 index 12) and stay clickable.
- A quote that holds a list, a nested quote, a fence, a heading or a table is left to Claude Code's renderer, so it stays uncoloured.
- Fenced code, tables and headings are drawn by Claude Code's own renderer, so bold inside them stays uncoloured.
- While a reply streams, emphasis is uncoloured; it is coloured when the reply block finishes.

## Performance

The hook's matcher is a regular expression on the reply text, so Claude Code skips every block that has no bold or italic marker and no quote without calling the mod. Parses are cached by text, and a block with more than 100 emphasised rows is left to the native renderer. Measured in the engine's test harness: about 0.5 ms extra for a typical reply, and a few ms worst case for one long block. In a real terminal session (a bold-heavy reply, then 30 window resizes, three runs each way), Claude Code used 7.6–7.8 s of CPU with the mod and 7.0–7.5 s without, which includes loading the mod. The cost depends on what is drawn on screen, not on the length of the conversation.

A paragraph or list the parser cannot read exactly as Claude Code would (for example a stray `*`, as in `*.md and *.txt`) is left to Claude Code's own renderer, so it stays uncoloured rather than drawn differently.

## Development

```
claude plugin test .
claude plugin validate .
claude --plugin-dir .
```
