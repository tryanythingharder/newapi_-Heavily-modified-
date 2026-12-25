# Fridge-magnet design kit (`@/components/fridge`)

The shared visual language of the redesigned public pages: a brushed-metal
fridge door on a dark floor, paper notes and tickets pinned by magnets, die-cut
stickers with ink outlines and offset print shadows, Archivo Narrow caps over
CJK type, film grain. The home page (`features/home/fridge`) is the reference
implementation; this folder holds the parts every other page reuses.

The kit is **skin only**. It wraps the project components (`ui/button`,
`ui/input`, `password-input`, `ui/checkbox`, `ui/select`, `ui/popover`,
`dialog`) and never replaces their behaviour, so forms, focus handling,
`disabled`, `render`, React Hook Form wiring and accessibility stay exactly as
they are.

## Scopes

| Class | Where | What it does |
| --- | --- | --- |
| `.fridge-ui` | page root (`PageShell` adds it; the home page root carries it too) | palette tokens, the shadcn tokens pinned to the fridge palette, and the skin for `data-slot` controls inside |
| `.fridge-layer` (`FRIDGE_LAYER`) | portaled popups: dialog content, popover content, select list | same palette and skin outside the page root |
| `.fz-layer` | the header's own menus / notice / dialogs (`fridge-chrome.css`) | palette for the sticker top bar popups |
| `body[data-fridge-ui]` | set by `PageShell` while mounted | sonner toasts drawn as paper slips |

The palette is fixed (light) in both themes, like the home page.

Tokens (CSS custom properties on both scopes): `--cream #f2efe6`, `--paper
#fbf8f1`, `--ink #0a0a0a`, `--orange #ff4f1f`, `--yellow #ffd23f`, `--pink`,
`--mint`, `--blue`, `--floor #141312`, `--danger`, fonts `--narrow` / `--cjk` /
`--mono`, shadows `--die` (white die-cut edge + ink line) and `--sticker`
(die + offset), `--focus` (focus ring colour). Inside a `Door`, `--dbg`,
`--dfg` and `--dacc` are the door's background, ink and accent colours.

Files: `fridge-ui.css` (tokens + primitives + control skin), `fridge-chrome.css`
(the sticker top bar and footer, moved from the home page), `assets/` (grain and
brush textures).

## Primitives

### `PageShell`
Full page: dark floor, grain, `FridgeHeader`, `<main>`, `FridgeFooter`.
Props: `header?`, `footer?`, `grain?` (all default `true`), `className`.
```tsx
<PageShell>
  <Door tone='orange'>…</Door>
</PageShell>
```

### `FridgeHeader` / `FridgeFooter`
The home page's sticker top bar (nav modules, language, theme, notices, sign in /
account menu, mobile drawer) and footer (custom footer HTML, demo columns, legal
links, attribution). `FridgeHeader` takes `sound?: { on, toggle }` for the
home page's magnet click toggle; leave it out elsewhere. Both need a
`.fridge-ui` ancestor and `fridge-chrome.css` (PageShell brings both).

### `Door`
A door panel with the brushed texture. `tone`: `orange` (default), `cream`,
`yellow`, `mint`, `ink`. Any `<section>` props. Children sit above the texture.

### `PaperCard`
Paper note / ticket. Props: `tone` (`paper` default, `yellow`, `cream`, `mint`,
`pink`, `white`), `tilt` (deg), `ticket` (punched side notches in the door
colour; move them with `--notch-y`), `lined` (ruled note pad), `pin` (`true` or a
CSS colour: a magnet pinning the top edge), `pinRing` (target ring magnet).
```tsx
<PaperCard tone='yellow' ticket pin pinRing tilt={-1}>…</PaperCard>
```

### `MagnetPin`
Decorative round magnet. Props: `color`, `ring`, `size` (px).

### `StickerButton`
`components/ui/button` drawn as a sticker. Props: `tone` (`cream` default,
`ink` = primary with an orange offset, `yellow`, `orange`, `ghost` = underlined
text), `size` (`sm` 34px, `md` 46px, `lg` 56px), `tilt`, `block` (full width),
and every Button prop (`type`, `disabled`, `render={<Link …/>}` …). Inside an
`ink` sticker, `<b>` and icons are inked orange.
```tsx
<StickerButton type='submit' tone='ink' size='lg' block>{t('Sign in')}</StickerButton>
```

### `StickerTag`
Small caps chip for kickers and status. Props: `tone` (`paper`, `ink`,
`yellow`, `orange`, `mint`, `ghost`), `dot`, `tilt`.

### `MagnetButton`
Round brand magnet with a caps caption, for "continue with …" choices (OAuth
providers). Props: `icon` (svg or a monogram), `label` (short caption),
`color` / `foreground` (disc fill and icon colour), `tilt`, plus Button props.
Give the full action as `aria-label`. Lay several out in `<div className='fz-magnets'>`.

### `Field`
Label row (+ optional `aside`, e.g. a link) + control + `hint` + `error`, for
controls outside React Hook Form. `children` may be a function receiving the id.
RHF forms keep `FormItem` / `FormLabel` / `FormMessage`; the scope skins them.

### `FridgeInput`, `FridgePasswordInput`, `FridgeCheckbox`
The project `Input` (`mono` prop for keys / codes), `PasswordInput` (show/hide
toggle kept) and `Checkbox`. In scope they render as 48px ink-outlined slots that
lift on focus; `aria-invalid` turns them red. `FridgeCheckbox` with children
renders the dashed consent row (box + label). Plain `Input` / `PasswordInput` /
`Checkbox` / `SelectTrigger` inside a scope get the same skin.

### `FridgeSelectContent`, `FridgePopoverContent`, `FRIDGE_LAYER`
Select list / popover content carrying `.fridge-layer`, because they portal out
of the page scope. Add `FRIDGE_LAYER` to any other portaled popup's className.

### `FridgeDialog`
`components/dialog` as a paper note pinned by a ring magnet. Same props as
`Dialog`, plus `pin` (`orange`, `blue`, `mint`, `yellow`, `pink`). Plain
Buttons inside are drawn as cream stickers, `type='submit'` as the ink sticker.

### `tilt(i)`, `TILTS`
The home top bar's sticker rotation sequence: `style={tilt(i)}` sets `--r`.

## CSS classes (no component)

- Type: `.fz-lat` (Latin caps line), `.fz-h` (poster headline; `<em>` takes the
  door accent), `.fz-sub` (body copy, `<b>` in narrow caps).
- `.fz-or` dashed divider with a caps word, `.fz-tear` dashed tear line,
  `.fz-magnets` magnet row, `.fz-link` inked underline link,
  `.fz-label` / `.fz-hint` / `.fz-error` field text.

## Rules

- Wrap, don't fork: new controls compose the project components and add a
  class; behaviour and accessibility come from the wrapped component.
- Every string still goes through `t()`. Caps captions are CSS
  (`text-transform`), so translations stay normal case.
- Mobile: the kit is responsive but the redesign currently targets desktop.
