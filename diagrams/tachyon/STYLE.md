# Tachyon diagram style

These figures are Mermaid sources rendered to SVG. The page serves the SVG files and does not load the Mermaid runtime.

## Facts

- Draw only components, metrics, and flows named in the Tachyon writeup.
- Do not copy the generated JPEG artwork.
- Captions come from the writeup figure lines.

## Layout

- Each dense figure has a wide source and a stacked source.
- Wide layouts are for screens at 640px and up, matching the NAPP diagrams. Stacked layouts are for narrower screens.
- Labels stay short enough to read at article width. Do not rely on shrinking a wide drawing.

## Theme

- Surfaces are paper and ink from the site tokens: `--color-bg`, `--color-surface`, `--color-fill`, `--color-text`, `--color-muted`, `--color-border`, `--color-border-strong`.
- `--color-brand` is the only accent. Use it for the active path or a single emphasis, not for decoration.
- No gradients, drop shadows, or a second accent color.
- Strokes are 1px hairlines. Type uses the site sans face and stays readable, at least 14px in the SVG coordinate space.
- Light and dark both come from the tokens. Do not bake a separate dark palette into the SVG.

## Accessibility

- Each figure has a caption and alt text that names the same facts as the drawing.
- Wide and stacked SVGs share that description.
