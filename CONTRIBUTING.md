# Contributing to PanelRook

A useful bug report includes the browser version, displayed units, a small synthetic project, steps to reproduce and the expected dimensions or placements. Please remove identifying names from samples. For packing bugs, include the sheet ID, part ID and first incorrect step.

## Development

Use Node.js 24 with npm. Install the locked development dependencies with `npm ci --ignore-scripts`, then install a test browser with `npx --no-install playwright install chromium`. Run `npm run dev` for the editor.

| Area | Source |
| --- | --- |
| Project format, units, validation, dimensions and part IDs | [src/model.ts](src/model.ts) |
| Material grouping, packing strategies and recorded splits | [src/nest.ts](src/nest.ts) |
| Projection, panel faces, procedural textures and sheet maps | [src/svg.ts](src/svg.ts) |
| Project history, interactions, browser storage and downloads | [src/main.ts](src/main.ts) |
| Templates, controls, icons and layout | [src/ui.ts](src/ui.ts), [src/icons.ts](src/icons.ts), [src/style.css](src/style.css) |
| Tables, CSV and printable plans | [src/reports.ts](src/reports.ts) |
| Standalone build | [scripts/inline.mjs](scripts/inline.mjs) |

## Before submitting

1. Keep changes focused. Describe the behavior and link a reproducible example. Update both README files when behavior changes.
2. Keep project measurements in integer micrometres and prices in integer cents. Validate new fields on import and define migration behavior when changing the format. Escape any project text that enters HTML or SVG.
3. Add a regression test. Geometry changes should preserve non-overlap, part multiplicity, material, orientation and the independent replay of each parent rectangle. Exercise UI changes by keyboard and at phone width. For new assets, document provenance and redistribution terms.
4. Run `npm run format` and `npm run verify`. Verify runs formatting checks, Node tests, type checking, the standalone production build and headless Chromium tests. The production app must continue to work directly from disk without fetching resources.

Keep build products and test downloads out of commits. The read-only CI workflow verifies changes only. Contributions are distributed under the [MIT license](LICENSE).
