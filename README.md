# PanelRook

**Design a cabinet. Trace every panel from the assembly to the sheet.**

**[Open the designer](https://cobalt-otter.github.io/panelrook/)** · [Watch the quick tour](https://cobalt-otter.github.io/panelrook/tour/) · [Offline HTML](https://github.com/cobalt-otter/panelrook/releases/latest/download/PanelRook-0.1.0.html) · [Example project and plans](https://github.com/cobalt-otter/panelrook/releases/latest/download/PanelRook-sideboard-example.zip) · [简体中文](README.zh-CN.md) · [Contributing](CONTRIBUTING.md) · [MIT](LICENSE)

PanelRook is an offline cabinet and shelving designer. Edit the dimensions, drag shelves in the front elevation, then inspect a dimensioned assembly, a cut list and a sequence of rectangular sheet splits. The production app fits in one HTML file. No account, backend, tracking, ads or CDN.

[![Studio sideboard in PanelRook with dimensioned oak panels, bay controls and linked part IDs](docs/workbench.jpg)](https://cobalt-otter.github.io/panelrook/)

## Try the sample

1. Open the standalone **PanelRook-0.1.0.html** in a modern browser, or build it from this checkout using the commands below. Everything runs locally.
2. Start with **Studio sideboard** or choose **Presets** for a reading tower, record console or open grid. Edit the project name in the header. Press Enter or leave a field to apply. Escape cancels the current field. Crossing the 1160 px desktop layout breakpoint applies valid edits before the controls redraw. Invalid entries revert to the last valid value.
3. In **Design**, set the outer width, height, depth and repeat count. Choose a bay, edit its clear width, set shelf positions or copy a layout to all bays. **Front** exposes drag handles for shelves and dividers.
4. In **Stock**, enter thickness, sheet length and width, grain, rotation, trim, kerf and USD price. Case and back have separate stock. Preview finishes affect appearance only.
5. Select a panel in **Assembly** or **Parts** and choose **Sheet**. The same ID appears in the cut list and on the placement map. Select a sequence number to highlight the corresponding split.

The sample is 1440 × 880 × 380 mm with an 18 mm case and 6 mm overlay back. Its 12 panels fit one 2440 × 1525 mm case sheet and one 1525 × 915 mm back sheet. At the illustrative prices this gives **$115.50 and 13.8% unused area**. All sample data is synthetic.

![Sheet C1 with labeled placements, unused area and the sixth split highlighted](docs/sequence.jpg)

## Reading the model

| Setting | Meaning |
| --- | --- |
| Envelope | Width, height and depth are outside dimensions of one module. The full overlay back, when enabled, consumes its thickness from the depth. |
| Panels | Full-height sides enclose the top and bottom. Dividers fit between the top and bottom. Shelves fill their bay. All case panels share the same depth and thickness. |
| Layout | Shelf positions are underside offsets above the inside base, indexed bottom to top. Front labels show clear width × height, or just height where space is tight. The printed schedule retains all values. |
| Edits | Resizing preserves proportions of clear openings. A width change takes space from the next bay, or the previous bay at the right edge. Changing divider count evens widths and adds or removes bays on the right. Changing shelf count evens that bay. |
| Units | Millimetres or decimal inches. Inch inputs also accept `7/16` and `12 3/4`. Measurements accept up to 32 characters and round once to the nearest 0.001 mm. Exact half steps round up. Switching units preserves stored integers. Front handles snap to 1 mm or 1/16 inch, subject to the opening limits. |
| Limits | 1–12 identical modules, 1–6 bays and 0–10 shelves per bay. Outer width and height 100–4500 mm, depth 50–1500 mm, panel thickness 1–100 mm, clear openings and case depth at least 10 mm. Sheet sides 100–6000 mm, trim 0–200 mm and kerf 0–20 mm. |

### How to read a sheet

- **IDs.** L/R are sides, T/B are top and bottom, V1… are dividers, A1…F10 are shelves and BK is the back. `A2.3` means shelf 2 in bay A of module 3. C sheets hold case parts and K sheets hold backs, even when the stock names match.
- **Coordinates.** Origin is the top left of the original sheet. X increases rightward along its length, Y downward. Placement coordinates identify the upper-left corner of the placed rectangle. ↻ indicates a quarter turn. The first part dimension is the grain axis when locked, vertical on uprights and across horizontal panels and the back.
- **Splits.** Each row divides one live rectangle across its full span. An X entry specifies a vertical line, Y a horizontal line. “At” is the absolute lower coordinate of the kerf band, which extends toward increasing coordinates. Region origin and size describe the parent before that split. A whole sheet may need no splits. Recalculation keeps the displayed sheet ID when available. A click on a changed or missing cut is rejected. Review the updated sequence and select again.
- **Fit.** Uniform edge trim includes kerf. Use zero or at least one kerf per edge. An exact fit is valid. Any positive remainder must contain the full kerf. Unplaceable copies are flagged, listed as `UNPLACED` in the parts CSV and excluded from stock totals. The sequence covers placed copies only.
- **Estimates.** Four deterministic guillotine packing trials vary part order, leaf choice and split direction per stock group. The planner prefers more placed parts, then fewer sheets, then fewer cuts. There is no global optimality guarantee. Waste is unused gross sheet area including trim, kerf and reusable remnants. Cost covers whole sheets only. There is no remnant inventory, tax, hardware or labor calculation.

**Scope.** These are nominal rectangular blanks and dimensional references. No joints, clearances, edge banding, hardware, fasteners, tolerances, loads, stability, anchoring or installation allowances are modeled. Check dimensions, material and suitability independently. Diagrams are fitted to the view. Use the stated values for dimensions.

## Files, privacy and controls

- **Save / Open** transfers a version 1 `.panelrook.json` file. Lengths are integer micrometres, prices integer cents. The importer rejects unknown fields, invalid geometry and files over 100,000 bytes before replacing the design. The browser keeps one local project when storage is available. Local-file storage can vary across browsers. Save a JSON copy before moving devices or clearing browser data.
- **Export** offers the current assembly or sheet as SVG, one CSV row per physical part with coordinates, a sequence CSV, and A4 print plans for the assembly, elevation, cut list and sheet schedules. Use the print dialog to save a PDF. Print pagination can vary with browser and paper settings.
- **Navigation.** Drag or use arrow keys in the focused viewport to orbit. Shift with drag or arrows pans. + / − zoom, Home resets and Escape clears selection. Parts are keyboard-selectable. Ctrl or ⌘ with Z, Shift+Z, S and O provide undo, redo, save and open. Up to 80 edits are retained during the session.
- The production file has no network dependencies. Help contains a manual link to the [source repository](https://github.com/cobalt-otter/panelrook). Projects stay in your browser unless you share an exported file.

## Build and verify

Use Node.js 24 LTS with npm. The build uses TypeScript and Vite. Chromium is only required for browser tests.

```sh
npm ci --ignore-scripts
npm run build
npx --no-install playwright install chromium
npm run verify
```

The build produces identical files at `dist/index.html` and `artifacts/PanelRook-0.1.0.html`. The first works as a static GitHub Pages entry under `/panelrook/`. The second opens directly from disk. For development use `npm run dev`.

`npm test` checks geometry and independently replays the splits on seeded synthetic designs. `npm run test:browser` checks the built file with Playwright, including accessibility scans, direct manipulation, JSON, CSV, SVG, PDF pagination, responsive layouts and network isolation. CI verifies changes with read-only permissions and does not publish.

See [contributing](CONTRIBUTING.md) for the source map and [third-party notices](THIRD_PARTY_NOTICES.md) for asset provenance. © 2026 cobalt-otter, [MIT licensed](LICENSE).
