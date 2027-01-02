# Tachyon diagram style

These figures are Mermaid sources rendered to SVG. The page serves the SVG files and does not load the Mermaid runtime.

## Facts

- Draw only components, metrics, and flows named in the Tachyon writeup.
- Figure 1 is an `architecture-beta` drawing of the split-plane topology. Service and edge labels may be shortened, and the personal-device group may be omitted, when the longer names collide.
- Do not copy the generated JPEG artwork.
- Captions come from the writeup figure lines. A caption may drop a layout word such as Left or Right when that word is wrong for the stacked drawing.

## Layout

- Each dense figure has a wide source and a stacked source.
- Wide layouts are for screens at 640px and up, matching the NAPP diagrams. Stacked layouts are for narrower screens.
- Labels stay short enough to read at article width. Do not rely on shrinking a wide drawing.
- Stacked drawings use the phone column width. Rendered stacked labels stay at least 14px at a 390px viewport.
- Alternatives, such as routing lanes, sit in a group. Do not draw them as a sequence.
- Captions must stay true for both the wide and stacked layouts. Do not name a side that only exists in one layout.

## Theme

- Surfaces are paper and ink from the site tokens: `--color-bg`, `--color-surface`, `--color-fill`, `--color-text`, `--color-muted`, `--color-border`, `--color-border-strong`.
- `--color-brand` is the only accent. Use it for the active path or a single emphasis, not for decoration.
- No gradients, drop shadows, or a second accent color.
- Strokes are 1px hairlines. Type uses the site sans face and stays readable, at least 14px in the SVG coordinate space.
- Light and dark both come from the tokens. Do not bake a separate dark palette into the SVG.

## Accessibility

- Each figure has a caption and alt text that names the same facts as the drawing.
- Wide and stacked SVGs share that description.
