# Screenshots

Images referenced by the READMEs and the release notes. They are captured manually before each
release (see [release-checklist.md](../release-checklist.md)).

| File | Content | How to capture |
| --- | --- | --- |
| `office.png` | The office with several agents and subagents in different states | Demo mode (`#/office?demo=1`), wait until a subagent joins (about 50 s with the default seed), sidebar open |
| `agent-panel.png` | Detail panel of a selected agent (state, current tool, recent activity) | Click a working character (ideally the parent of a subagent), crop to the panel and part of the scene, keeping the demo banner |
| `replay.png` | The replay of what happened while you were away | Demo mode, open the replay and stop at a failure |
| `landing.png` | Top of the landing page | `npm run build:pages && npm run preview:pages`, top of the page |

Guidelines:

- **Size:** 1600×1000 (16:10) for `office.png` and `landing.png`; any size ≥ 800 px wide for
  `agent-panel.png`. Use a browser zoom of 100% and a device pixel ratio of 2 if possible, then
  downscale.
- **Format:** PNG, optimized (e.g. `oxipng -o 4` or `pngquant`), ideally under 800 KB each.
- **Privacy:** use **demo mode or simulated data only**. Never capture real project names, paths,
  session ids or task titles. Screenshots from demo mode must keep the
  "DEMO MODE — SIMULATED DATA" badge visible.
- **Consistency:** English UI, quality **High**, labels on, default camera.

## Website stills

`src/landing/stills/*.webp` show the stops of the tour (`src/office/camera/tour.ts`) on phones, without
3D, and until the live office has loaded. Retake them when the stops or the decor change: open the
site at 1600×1000, hide the text and the shade (`.site-scrim`), scroll to each stop and save it as WebP,
under 200 KB.
