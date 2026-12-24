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
| Accent | `#56B4FC` | `#1D4ED8` |
| Text on the accent | `#0D1220` | `#FFFFFF` |
| Warning | `#FFB07A` | `#8F3A00` |
| Destructive | `#FFB0A8` | `#A3211A` |

The logo runs from blue `#2563EB` at the bottom left to sky blue `#38BDF8` at the top right, with its orange dot unchanged. The default start icon uses the same gradient.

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
- **Page title:** shown once. Sub-pages have a back arrow instead of a parent title. About starts with the logo. While the pointer is on it, the orange dot turns to vapour, circles the logo and gathers again. It stays still when Windows animations are reduced. The name and version follow it, then the settings. The page ends, below a fading line, with "Designed and built by Abdulrahman Hussein" (in English in both languages), then three icon links: GitHub, <https://abdulllrahman.dev> with its own logo, and email to <hello@abdulllrahman.dev>. Pointing at one, or focusing it with the keyboard, condenses its name ("GitHub", "Website", or the email address) out of gas below it.
- **Features with their own page** (radial menu, converter and the notch features) have a visible settings button, separate from the on/off switch.
- **Previews** appear only where they show the effect of the settings below them.

### File Converter

- The same four tabs as the app: General, Donut & Presets, Packs, Watch & History.
- **Donut & Presets:** each file type has two faces, drawn as they open at the cursor. Slices are reordered with the arrows or by dragging, also between faces. The pencil opens that slice's options in the preset form below.
- **Packs:** every engine pack shows its formats, size and status, with Install, Update or Remove.
- **Watch & History:** quick convert, watch folders and recent conversions. A format that needs a missing pack offers to install it and then converts.
- Formats, default slices and texts come from `src/converter/formats.ts` and `src/i18n`.

### Local AI model

- One dropdown for the eight models in `LOCAL_MODEL_CATALOG` (`src-tauri/src/translator/config.rs`), instead of one fixed model.
- The chosen model shows its disk space, RAM, capability and image support (reads images, or text only), each with an icon. The catalogue's Arabic rating is not shown. Then it shows whether it suits this PC, and one button: Download, Cancel or Delete.
- Image support: the Gemma models can read images, Qwen 2.5 is text only, and none can create them. The app does not send images to local models yet (`ai_chat.rs`, `is_local`), and Gemma also needs its separate `mmproj` file. Build that before showing "Can read images", or show "Text only" until then.
- The PC's RAM is a sample value (16 GB) in the mockup.

### Recording & Meetings

- The live preview and the Start Recording button are at the top.
- While recording, the button becomes Stop Recording, a clock runs, and the capture options are locked. Then it shows "Saving...".
- The capture target (monitor or window) and the meeting session status with its Stop button are on the same page.

## Dock

- Glass bar tinted by the current theme, with macOS-like magnification on hover.
- App icons keep their own colours.
- Background transparency goes from 0 to 100%. At 100% only the icons remain.
- **Background style:** Glass, or Simple: one flat colour with no blur, light edges or shine.
- **Shadow** can be turned off, so the dock looks level with the screen instead of raised.
- **Status area**, after a separator at the end: background apps, keyboard language, Wi-Fi, volume, battery, and the clock with the date. Each has its own switch.
  - Background apps, volume and battery open a small panel 16px clear of the bar. Volume has the slider, mute and the output device, and the wheel changes it over the icon. Background apps is a compact grid of the apps' own icons, three to a row like the Windows tray, with the name on hover.
  - Wi-Fi opens the network list in the notch, and the clock opens its calendar.
  - These controls do not swell on hover, so the clock stays still.

## Notch

- The other panels keep their original layout. Only their finish and usability change.
- **Home panel**, top to bottom: Wi-Fi and Bluetooth, the dock and notch modes, volume and brightness, then labelled actions.
  - Each connection tile is an on/off button. Its arrow is a separate button. It turns the whole panel into a list, with a back arrow and the on/off switch at the top.
  - The list has two groups: what was connected before, and what can be connected now. Wi-Fi rows show the signal and a lock; a new secured network asks for its password in place. Bluetooth rows show the device type and battery.
  - Its Arabic text is Segoe UI, not Noto Naskh Arabic, which looks ornate at this size.
  - Notifications opens the past ones in the same kind of list, grouped by app, with dismiss, clear all, silent mode and a link to their settings. An orange dot shows there are some.
  - The four modes (Fixed, Smart, Work, Peek) are all visible and picked directly, instead of cycling on each click.
  - In Arabic, the sliders fill from the right, like the ones in Settings.
- Glass background like the dock, with a soft shadow and no white outline.
- The mouse wheel moves between panels, and opens the closed notch. Over a list with more to show, it scrolls the list. In a connection list it never leaves the panel.
- The downloads panel uses the theme colours. In the app it is white only (`VortexNotchPanel.css`), so it cannot be seen in the light theme.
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
| `helium-dock-style` | `glass`, `simple` | `glass` |
| `helium-dock-shadow` | `true`, `false` | `true` |
| `helium-dock-tray-clock`, `-date`, `-apps`, `-sound`, `-net`, `-battery`, `-lang` | `true`, `false` | `true` |
| `helium-notch-color-mode` | `theme`, `custom` | `theme` |
| `helium-notch-color` | hex colour | `#1E4F8F` |
| `helium-notch-transparency` | 0 to 1 | `0.2` |

The lists in the notch and dock already have backend commands in the app: `wifi_*` in `wifi.rs`, `bluetooth_*` in `bluetooth.rs`, `get_tray_apps` and its actions in `commands/integrations.rs`, and the inbox in `notifications.rs`. The current panels are `WifiPanel.tsx`, `BluetoothPanel.tsx` and `NotificationPanel.tsx`, so this is mostly a restyle.

Some other keys in the mockup are stand-ins that do not match the app. Use `SETTINGS.md` and `src/settings/schema.ts` as the source for existing settings. Add any new key to `SETTINGS.md` when it is built.

## Not in the mockup yet

The mockup does not cover every existing option. Keep these when building the real pages:

- **Converter:** the state where the core runtime is missing or being set up. The donut at the cursor and its crop window are separate from Settings and are not redesigned here.
- **Radial menu:** shortcut and workspace editor, tile size and spacing, dwell launch, workspace peek and the blocked apps list.
- **Prayer times:** country and city search, and location detection.
- **Media downloads:** yt-dlp and FFmpeg status and updates.
- **AI:** voice engine and model choice, a shortcut per dictation destination and custom provider fields.
- **Dock:** custom folders and fixed-mode side wings.
- **Recording:** the row that offers to download FFmpeg when it is missing.

This list comes from comparing the text used by the settings pages with the mockup, so check each page against its source before replacing it.

## Checks

The mockup was checked in Arabic and English with the dark, light, custom and adaptive themes. Body text meets a 4.5:1 contrast ratio. The timer colon is decorative and stays below it, as do small "Ai" labels on some custom notch colours. Reduced motion is respected in the new animations. The real implementation needs its own checks.
