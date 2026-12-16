# TerraNova UI standards

Rules for any change a person can see. They come from three places: the owner's direct feedback, what went wrong while building the preview changes in December 2026, and Folio's standards and its 0.7.0 beta 8 retrospective, restated for a desktop React app. Each rule ends in something checkable.

A rule that cannot be followed for a good reason gets a comment at the site saying why.

## Rules

### Layout

- **UI-1. Content does not overlap content.** A readout, legend or badge sits beside the thing it describes, never on top of the data. Check by comparing element rectangles, not by eye.
- **UI-2. Floating windows may overlap.** The layout picker, draggable legends and future tool windows are allowed to cover content, because the person put them there. Content should still keep clear of a floating window's resting place (see UI-4).
- **UI-3. Everything has real padding.** Text never touches a border or another control. Use the Tailwind spacing scale; a value off the scale needs a comment.
- **UI-4. Spacing that depends on another element is measured, not typed.** If a view must clear a toolbar or picker, it reads that element's measured size through a shared definition. Example: `layoutPickerClearance` publishes CSS variables that views apply through `layoutPickerClearStyle`.
- **UI-5. One stack, one layout.** Things that share a corner go in one flex container so they cannot land on each other. Two absolutely positioned elements with the same offsets is the bug this prevents.
- **UI-6. Available space decides the layout.** Measure the panel's own box, since panels live inside draggable splits. Check a narrow and a wide panel for every layout change.
- **UI-7. Images keep their shape.** A square sample grid is drawn square at any pane shape (`object-contain`), never stretched to fill.

### Size

- **UI-8. Practical sizes.** New or touched text is at least 11px; 9px and smaller is not used for anything a person needs to read. Controls are at least 24px tall, and comfortably more where there is room.
- **UI-9. Numbers that are compared use `tabular-nums`.**

### One definition

- **UI-10. A value or formula exists once.** Labels, colors, thresholds and class strings shared by two places come from one export. A second copy is a bug waiting for the day one copy changes.
- **UI-11. What is drawn and what is clicked use the same mapping.** A preview and the action it previews are computed by the same function.
- **UI-12. Build from the shared parts first:** `PreviewControlPrimitives.tsx`, `ui/editorChrome`, `ui/surfaceStyles`, `focusRing` from `ui/settingsPrimitives`, and the `tn-*` color tokens. No retyped hex values.

### Honest display

- **UI-13. A number says what it measures.** "Band width" and "share of sampled map" are different numbers and are labeled as such. A color scale shows the range it is stretched over.
- **UI-14. Show where data came from** (saved, synthetic, estimated) next to the view, visible with the controls collapsed.
- **UI-15. Never round a real value to nothing.** A sliver is "<1%", not "0%".

### Access

- **UI-16. Every pointer action has a keyboard path** and a visible focus ring. A clickable canvas needs a matching list or button for the same action.
- **UI-17. Form controls and canvases have an accessible name.** Icon-only buttons have an `aria-label`.
- **UI-18. Never color alone.** A legend entry has a name and a value as well as a swatch.
- **UI-19. Nothing flashes.** Spinners and camera moves stop under `prefers-reduced-motion`. No more than three flashes a second, ever.
- **UI-20. Status changes are announced** with a polite live region, and space is reserved so the layout does not jump when they appear.

### State

- **UI-21. State survives a layout change:** target, selection, sample point and scroll carry across resize, split and drawer.
- **UI-22. One owner per piece of state,** classified as transient, saveable, durable or computed before it is built. Persisted values are validated on read.

## Definition of done for a UI change

1. Lint, typecheck and the full Vitest suite pass, run with `--maxWorkers=4` on this machine.
2. Each rule changed has a pure function with a test at the lowest level that can hold it.
3. It was looked at in the running app at a narrow and a wide panel, and element rectangles were checked for overlap.
4. A keyboard-only pass over what changed.
5. An external guideline review (the Vercel Web Interface Guidelines) over the changed files.
6. A claim says only what was checked. "Verified in the app", "covered by a unit test" and "not seen live" are three different statements.

## Lessons log

Blameless. Each lesson ends in a rule above, a test, or "accepted, no action".

### December 2026, preview slice 1

| What a person would have seen | How it got in | Why the checks missed it | Ends in |
| --- | --- | --- | --- |
| A min, max and scale readout drawn over the heatmap it described | Added as an absolutely positioned overlay, copying the old min and max overlay | Tests covered the scale math, not the layout; first look was at one size | UI-1, done item 3 |
| Compare heatmaps stretched to tall strips in a narrow pane | `height: 100%` with `max-width` clamping, so the aspect ratio was lost (older than this slice) | No one had looked at Compare in a narrow pane | UI-7 |
| A data source badge on top of the camera buttons | Two elements both at bottom-left, in different React trees | Needs a Bridge connection to appear, so it was never on screen. The voxel count badge had the same overlap already | UI-5 |
| The layout picker covering the bottom of the maps | The picker floats over every view by design and nothing reserved room for it | Seen as normal | UI-2, UI-4, `layoutPickerClearance` tests |
| 9px text in a new readout and legend | Matched the surrounding code, which uses 9px and 10px widely | No size rule existed | UI-8 |
| The editor squeezed to under 100px between the side panels | Side panels had a minimum width and the editor had none | The app window has a 1024px minimum, so only a wide dragged panel or the browser showed it | UI-6, `panelFit` tests |
| A Compare pane still reading "shared scale" after its partner was emptied | The shared scale looked at leftover values, not at whether a node was chosen | Found by looking at the screen after the delete test, not by a test | Fixed; assert on what is drawn |
| Fixed pixel offsets proposed to dodge the picker | Fastest fix | Caught in review by the owner | UI-4 |
| 11 test failures on the first full run | Tests time out when all cores are busy | They pass alone and with four workers | Done item 1 |

### Carried over from Folio's 0.7.0 beta 8 retrospective

- **Preview and commit computed by two rules** (Folio L1) is UI-11.
- **A color or position not derived from the surface it is drawn on** (L2, L3) is UI-4 and UI-12.
- **A second copy of a value** (L11) is UI-10.
- **A test that measured something other than what is drawn** (L3, L6): assert on the thing on screen, which is why done item 3 measures rectangles in the running app.
- **A claim says only what was checked** (L10) is done item 6.
- **A fix is done when someone else has tried to break it** (L8): the external review in done item 5 is the nearest stand-in here.
- **An assumption that has only seen one value** (L4): test persisted settings with a value written by an older build, and with garbage.

## Known gaps

Scanned on December 14, 2026. Counts can only go down.

| Gap | Count | Rule |
| --- | --- | --- |
| Text at 10px, below the 11px floor for new work | about 770 | UI-8 |
| UI strings with three dots instead of an ellipsis (tests match on some of them) | 46 | consistency |
| Backdrop `<div>`s that close a dialog on click (check each also closes on Escape) | 5 | UI-16 |
| One search input in `DocsPanel.tsx` with `outline-none` and no focus style of its own | 1 | UI-16 |

Still open in the running app:

- **The 2D map is mouse only:** no keyboard way to read a value, no pinned sample. Planned as slice 4 of the preview redesign.
- **The left panel has no rail.** When a narrow window hides it, the way back is View > Show Left Panel or a wider window.

Closed on December 14, 2026:

- Text at 9px and 8px (82 places, now 10px).
- Spinners without a reduced-motion variant: one rule in `index.css` covers all of them.
- Canvases and dropdowns without an accessible name (13 canvases, 21 dropdowns).
- The center panel crushed in a narrow window: `fitPanelWidths` in `utils/panelFit.ts`.
- The editor toolbar cut off at the right edge: `useCompactOnOverflow`.
- Compare listing every node by raw id, and keeping a deleted node's image: `compareNodeOptions`.
- "Cycle View Mode" written twice: one `nextViewMode`. Returning to Graph from Compare or JSON is kept on purpose, since those two are chosen from the layout picker.
- The Root dock name as a clickable `<div>`: now a button.
