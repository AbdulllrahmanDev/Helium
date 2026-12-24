# Helium redesign: settings, dock and notch

This folder holds an interactive mockup of the new design. It is a reference for the look and behaviour, not app code: nothing in `src/` or `src-tauri/` uses it, and its data is sample data.

## Open the mockup

```sh
bun design/settings-redesign/serve.ts
```

Then open <http://127.0.0.1:5510>. The page reloads when `index.html` changes. Port 1420 stays free for `bun run tauri dev`. You can also open `index.html` directly in a browser.

| File | What it is |
| --- | --- |
| `index.html` | The current, approved design |
| `v9-colored-icons.html` | The same design with one hue per settings area |
| `v1.html` to `v8.html` | Earlier steps, kept for comparison |
| `serve.ts` | Local live-reload server |

## Principles

1. **Usability before decoration.** A visual element stays only if it explains a setting or helps someone find it.
2. **Few colours.** Surfaces, text and icons are neutral. One accent marks what is on, selected or the main action. Red is for recording and destructive actions.
3. **One component per job.** Every dropdown, switch, slider and segmented control looks and behaves the same everywhere.
4. **Arabic and English are equal.** Both directions are designed, not mirrored as an afterthought.

## Colour

| Role | Dark | Light |
| --- | --- | --- |
| Window background | `#191919` | `#FFFFFF` |
| Sidebar | `#1F1F1F` | 3% black over the background |
| Divider beside the sidebar | `#363636` | 12% black |
| Text | `#EDEDED` | `#1B1B1B` |
| Secondary text | `#BFBFBF` | `#555555` |
| Accent | `#8DB4FF` | `#1D4ED8` |
| Text on the accent | `#0D1220` | `#FFFFFF` |
| Warning | `#FFB07A` | `#8F3A00` |
| Destructive | `#FFB0A8` | `#A3211A` |

The dark theme avoids blue-grey and leaden tones. The custom and adaptive themes tint the windows, and the dock and notch follow them.

## Type

Each role has its own Arabic face. English changes less between roles.

| Role | Arabic | English |
| --- | --- | --- |
| Page title | Arabic Typesetting | Sitka Heading |
| Section heading | Sakkal Majalla Bold | Segoe UI Variable Display |
| Setting name and controls | Noto Naskh Arabic | Segoe UI Variable Text |
| Description | Sakkal Majalla | Segoe UI Variable Small |

Noto Naskh Arabic is already in `src/assets/fonts` and is the fallback for the other Arabic faces. Arabic Typesetting and Sakkal Majalla are read from Windows and are not bundled, so check that they are present on a clean install.

## Settings window

- **Sidebar:** General, Appearance and Shortcuts; then Desktop (Notch, Dock, Overlays, Mouse); then Tools (AI, Translator, Tasks & Notes, Automations); About is last.
- **Icons:** one colour, the text colour, with no tile behind them. They are outlined at rest and filled on hover, on keyboard focus and on the current page. AI is the text "Ai".
- **Tabs:** they never scroll sideways. Names shorten first, then the rest move into a "More" menu.
- **Page title:** shown once. Sub-pages have a back arrow instead of a parent title. About starts with the logo.
- **Features with their own page** (radial menu, converter and the notch features) have a visible settings button, separate from the on/off switch.
- **Previews** appear only where they show the effect of the settings below them.

### Recording & Meetings

- The live preview and the Start Recording button are at the top.
- While recording, the button becomes Stop Recording, a clock runs, and the capture options are locked. Then it shows "Saving...".
- The capture target (monitor or window) and the meeting session status with its Stop button are on the same page.

## Dock

- Glass bar tinted by the current theme, with macOS-like magnification on hover.
- App icons keep their own colours.
- Background transparency goes from 0 to 100%. At 100% only the icons remain.

## Notch

- The original layout and panels are kept. The changes are to finish and usability only.
- Glass background like the dock, with a soft shadow and no white outline.
- Neutral icons and sliders. The accent marks only the open panel and what is on or selected.
- Navigation icons fill on hover, like the settings icons, with no square behind them.
- Its background colour can follow the theme or be its own colour.
- Its transparency is separate from the dock's. The closed notch can lose its background completely. Open panels keep at least 82% of it so their text stays readable.
- A custom colour is shifted only as far as its text needs, and the text switches between light and dark to suit it.

## New settings to build

These do not exist in the app yet. The names are the mockup's and can change.

| Key | Values | Default |
| --- | --- | --- |
| `helium-dock-transparency` | 0 to 1 | `0.5` |
| `helium-notch-color-mode` | `theme`, `custom` | `theme` |
| `helium-notch-color` | hex colour | `#1E4F8F` |
| `helium-notch-transparency` | 0 to 1 | `0.2` |

Some other keys in the mockup are stand-ins that do not match the app. Use `SETTINGS.md` and `src/settings/schema.ts` as the source for existing settings. Add any new key to `SETTINGS.md` when it is built.

## Not in the mockup yet

The mockup does not cover every existing option. Keep these when building the real pages:

- **Converter:** drop zone, presets, engine packs, donut slice editor, watch folders and history.
- **Radial menu:** shortcut and workspace editor, tile size and spacing, dwell launch, workspace peek and the blocked apps list.
- **Prayer times:** country and city search, and location detection.
- **Media downloads:** yt-dlp and FFmpeg status and updates.
- **AI:** voice engine and model choice, a shortcut per dictation destination and custom provider fields.
- **Dock:** custom folders and fixed-mode side wings.
- **Recording:** the row that offers to download FFmpeg when it is missing.

This list comes from comparing the text used by the settings pages with the mockup, so check each page against its source before replacing it.

## Checks

The mockup was checked in Arabic and English with the dark, light, custom and adaptive themes. Body text meets a 4.5:1 contrast ratio. The timer colon is decorative and stays below it, as do small "Ai" labels on some custom notch colours. Reduced motion is respected in the new animations. The real implementation needs its own checks.
