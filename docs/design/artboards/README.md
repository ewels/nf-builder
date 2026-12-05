# Design artboards

The approved redesign from the Claude Design canvas "nf-builder UI redesign", exported on 2026-12-05 so agents can see it without the canvas. These are the reference for how each screen looks and is built; `../capture/` shows the app before the redesign.

- `<Name>.dc.html.txt`: the artboard's source (renamed from `.dc.html` so Biome, which lints HTML, skips these mock-ups; open them as HTML). Plain HTML with the classes in `../components.css` and the tokens in `../tokens.css` (the same files, formatted; the artboards link them as `./`), plus inline styles. A small template layer: `{{themeClass}}` and `{{theme}}` are `theme-light` / `light` or `theme-dark` / `dark`; `<dc-import name="Builder">` embeds `Builder.dc.html` (the popup and dialog boards draw the builder behind an overlay); `support.js` is the canvas runtime and is not included. Read the markup for structure, class names, spacing and copy.
- `<Name>-light.png`, `<Name>-dark.png`: each artboard rendered at 1:1 (1440 px wide) in both themes. `BuilderDark` is dark only (its `-light` file is the same dark board). `Components` scrolls inside its frame, so its PNG stops at the canvas node section: the source has the rest.
- `canvas.json`: the canvas index (titles, sizes, layout).

| Artboard | Title |
|---|---|
| `Main` | Foundations: tokens |
| `Components` | Component spec and states |
| `Welcome` | Welcome |
| `NewProject` | New project dialog |
| `Builder`, `BuilderDark` | Builder: canvas, selection, details (light, dark) |
| `Popup` | Add and edit popup |
| `CodeViews` | Code, Split and Preview |
| `Schema` | Schema builder |
| `MetaYml` | meta.yml form |
| `FilesMetro` | Files view and metro map |
| `Problems` | Problems panel |
| `Dialogs` | Dialogs |
| `States` | Empty, loading and error states |
| `ReadOnly` | Read-only views |
| `BeforeAfter` | Before and after |

Where an artboard and the app differ, the artboard wins unless an ADR records the difference (ADRs 0101 and 0102 list behaviour left out; `../audit.md` lists layout gaps found after F-709).
