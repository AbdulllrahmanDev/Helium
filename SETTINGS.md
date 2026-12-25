# Helium Settings Reference

All settings are stored in `settings.json` in the app config directory (`%APPDATA%/io.github.abdulllrahmandev.helium/`). The file is a flat JSON object with `helium-` prefixed keys. Helium watches this file for external changes and applies them in real-time.

## Quick Start

Edit `settings.json` with any text editor while Helium is running. Changes are applied immediately — no restart required.

```json
{
	"helium-dock-enabled": "true",
	"helium-dock-mode": "smart",
	"helium-theme-mode": "dark",
	"helium-scale": "1.0"
}
```

## Settings Keys

### Dock

| Key                                | Type                             | Default       | Description                                                                                                                                                                      |
| ---------------------------------- | -------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `helium-dock-enabled`               | `"true"` / `"false"`             | `"false"`     | Show or hide the Helium Dock (taskbar replacement).                                                                                                                               |
| `helium-dock-display`               | `"primary"` / `"all"` / display id | `"primary"`   | Which display to show the dock on: `"primary"` (always primary display regardless of name/resolution), `"all"` (all displays), or specific display id. Locked to `"primary"` when only one display is connected. |
| `helium-dock-isolation`             | `"true"` / `"false"`             | `"false"`     | In multi-monitor mode, isolate dock apps to only show open windows running on that specific display.                                                                           |
| `helium-dock-mode`                  | `"fixed"` / `"smart"` / `"work"` / `"peek"` | `"smart"`     | Dock visibility behavior. **fixed** = always visible as AppBar. **smart** = auto-hide when overlapped by fullscreen apps. **work** = hidden until holding `Ctrl` while moving the cursor to the dock edge. **peek** = hidden until cursor approaches the dock edge. |
| `helium-dock-position`              | `"bottom"` / `"left"` / `"right"`| `"bottom"`    | Screen edge where the dock attaches. Placing it on `left` or `right` automatically disables side overlays on that same edge.                                                       |
| `helium-dock-edge-delay`            | milliseconds `"0"`–`"2000"`      | `"200"`       | In smart/peek mode, how long the cursor must rest against the bottom screen edge before the dock appears. `"0"` reveals instantly.                                               |
| `helium-dock-preview-enabled`       | `"true"` / `"false"`             | `"true"`      | Show window thumbnail previews when hovering dock icons.                                                                                                                         |
| `helium-dock-icon-only`             | `"true"` / `"false"`             | `"false"`     | Minimal icon-only style (no background/padding around icons).                                                                                                                    |
| `helium-dock-separator-enabled`     | `"true"` / `"false"`             | `"true"`      | Show a divider between pinned and unpinned dock apps when unpinned apps are present. Unpinned apps remain on the right when disabled.                                            |
| `helium-start-icon`                 | icon key / `custom:<data URI>`   | `"default"`   | Start button icon: `default`, `helium-holographic`, `helium-emerald`, `helium-gold`, `helium-iznik-blue`, `helium-midnight-gold`, `helium-ivory-emerald`, `windows`, or `custom:` followed by an uploaded image's data URI. |
| `helium-start-menu-enabled` | `"true"` / `"false"` | `"true"` | While the dock replaces the taskbar, the Windows key, Ctrl+Esc and the Start button open Helium's Start menu and Windows' own never shows. With `"false"` they open Windows' Start. |
| `helium-dock-task-view`             | `"true"` / `"false"`             | `"false"`     | Show a Task View button beside Start that opens Task View, like the taskbar's. Right-click it to hide it again.                                                                  |
| `helium-dock-adaptive`              | `"true"` / `"false"`             | `"false"`     | Fixed dock only. Stretch the dock to full width like a traditional taskbar while a window is maximized, and contract back when it's restored.                                    |
| `helium-dock-floating`              | `"true"` / `"false"`             | `"false"`     | Detach the dock from the bottom screen edge as a rounded floating pill.                                                                                                          |
| `helium-dock-bottom-offset`         | `"0"`–`"48"`                     | `"12"`        | Bottom elevation in px when `helium-dock-floating` is enabled.                                                                                                                    |
| `helium-dock-style` | `"glass"`, `"simple"` | `"glass"` | Bar surface: tinted glass with light edges, or one flat colour. |
| `helium-dock-shadow` | `"true"` / `"false"` | `"true"` | Shadow under the bar, so it looks raised above the screen. |
| `helium-dock-transparency` | `"0"`–`"1"` | `"0.5"` | How see-through the bar is. |
| `helium-dock-tray-apps` | `"true"` / `"false"` | `"true"` | Arrow after the icons that opens the background apps. |
| `helium-dock-tray-lang` | `"true"` / `"false"` | `"true"` | Keyboard language; a click switches to the next one. |
| `helium-dock-tray-net` | `"true"` / `"false"` | `"true"` | Wi-Fi status; opens the network list in the notch, so it needs the notch enabled. |
| `helium-dock-tray-sound` | `"true"` / `"false"` | `"true"` | Volume button with a slider and the list of output devices. |
| `helium-dock-tray-battery` | `"true"` / `"false"` | `"true"` | Battery level, on devices that have one. |
| `helium-dock-tray-clock` | `"true"` / `"false"` | `"true"` | Clock at the end of the bar. |
| `helium-dock-tray-date` | `"true"` / `"false"` | `"true"` | Date under the clock. |
| `helium-dock-win-number-enabled`    | `"true"` / `"false"`             | `"true"`      | When the taskbar is replaced, Win+1 through Win+9 activate the matching pinned dock app (focus/minimize if running, launch otherwise) instead of the native taskbar slots.       |
| `helium-dock-extras-position`       | `"off"` / `"left"` / `"right"`   | `"off"`       | Show a dock extras section with drives, folders and the Recycle Bin beside the app icons, on the left or right side of the dock.                                                 |
| `helium-dock-extras-drives`         | `"true"` / `"false"`             | `"true"`      | Show fixed, removable (with media) and connected mapped network drives in the dock extras. Empty card readers and unloaded discs are hidden.                                     |
| `helium-dock-extras-hidden-drives`  | comma-separated letters          | `""`          | Drives left out of the dock extras, e.g. `"D,E"`. Drives not listed appear, including newly connected ones. Right-clicking a drive and choosing Remove from Dock adds it here. |
| `helium-dock-extras-recycle-bin`    | `"true"` / `"false"`             | `"true"`      | Show the Recycle Bin in the dock extras. The icon reflects whether the bin holds anything.                                                                                       |
| `helium-dock-extras-folders`        | comma-separated ids              | `"downloads"` | Known folders in the dock extras: any of `desktop`, `downloads`, `documents`, `pictures`, `music`, `videos`, or `"none"` for no folders.                                         |
| `helium-dock-extras-custom-folders` | JSON array                       | `"[]"`        | User-added folders, e.g. `[{"name":"Projects","path":"D:\\Projects"}]`. Folders that no longer exist are skipped until they return.                                              |

### Notch

| Key                      | Type                             | Default   | Description                                                                                                                    |
| ------------------------ | -------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `helium-notch-display`    | `"primary"` / `"all"` / display id | `"primary"` | Which display to show the notch on: `"primary"` (always primary display regardless of name/resolution), `"all"` (all displays), or specific display id. Locked to `"primary"` when only one display is connected. |
| `helium-notch-mode`       | `"fixed"` / `"smart"` / `"work"` / `"peek"` | `"fixed"` | Notch (top bar) visibility behavior. **smart** hides on overlap and reveals immediately at the top edge; **work** hides on full/overlapping windows and strictly requires holding `Ctrl` while moving the cursor to the top edge (with optional `helium-notch-work-delay`) or `"never"` reveal; **peek** reveals briefly on media events and notifications. |
| `helium-notch-edge-delay` | milliseconds `"0"`–`"2000"`      | `"200"`   | In smart/peek mode, how long the cursor must rest against the top screen edge before the notch peeks. `"0"` reveals instantly. |
| `helium-notch-work-delay` | milliseconds `"0"`–`"5000"` / `"never"` | `"0"`    | In work mode, how long to hold the cursor at the top edge with `Ctrl` pressed before revealing, or `"0"` for instant reveal, or `"never"` to never reveal while a window is full/maximized. |
| `helium-notch-position`   | `"left"` / `"center"` / `"right"` | `"center"` | Horizontal placement of the notch along the top edge of the screen. |
| `helium-notch-floating`   | `"true"` / `"false"`             | `"true"`  | Float the notch a few pixels below the top screen edge as a fully rounded island (no edge flares). `"false"` attaches it to the edge. |
| `helium-notch-color-mode` | `"theme"`, `"custom"` | `"theme"` | Whether the notch follows the theme or uses its own colour. |
| `helium-notch-color` | hex colour | `"#1E4F8F"` | The notch colour in `custom` mode. Shifted slightly when its text would be hard to read. |
| `helium-notch-transparency` | `"0"`–`"1"` | `"0.2"` | How see-through the resting notch is. Open panels stay at least 82% solid. |

### Weather

| Key                              | Type                         | Default     | Description                                                                        |
| -------------------------------- | ---------------------------- | ----------- | ---------------------------------------------------------------------------------- |
| `helium-weather-enabled`          | `"true"` / `"false"`         | `"true"`    | Show weather widget in the notch status bar.                                       |
| `helium-weather-city`             | string                       | `""`        | Manually set city name for weather. Empty string = auto-detect via IP geolocation. |
| `helium-weather-lat`              | number string                | (auto)      | Latitude coordinate for weather. Set automatically when a city is selected.        |
| `helium-weather-lon`              | number string                | (auto)      | Longitude coordinate for weather. Set automatically when a city is selected.       |
| `helium-weather-cached-temp`      | number string                | (none)      | Cached temperature value shown before next API fetch.                              |
| `helium-weather-cached-condition` | string                       | (none)      | Cached weather condition text (e.g. "Partly Cloudy").                              |
| `helium-temp-unit`                | `"celsius"` / `"fahrenheit"` | `"celsius"` | Temperature display unit.                                                          |

### Modules

| Key                         | Type                              | Default  | Description                                                                                              |
| --------------------------- | --------------------------------- | -------- | -------------------------------------------------------------------------------------------------------- |
| `helium-calendar-enabled`    | `"true"` / `"false"`              | `"true"` | Enable calendar/timer mode in the notch.                                                                 |
| `helium-notch-palette-enabled` | `"true"` / `"false"`            | `"true"` | Enable the global `Alt+Space` Command Palette / Quick Launcher inside the notch.                         |
| `helium-timer-auto-dnd`        | `"true"` / `"false"`            | `"false"`| Automatically enable Focus/Silent mode while the Pomodoro timer is running and restore when stopped.     |
| `helium-clipboard-enabled`   | `"true"` / `"false"`              | `"true"` | Enable Smart Clipboard History monitoring and the Clipboard notch panel.                                 |
| `helium-clipboard-max-items` | `"20"` / `"40"` / `"80"` / `"100"` | `"40"`  | Maximum number of unpinned items retained in Smart Clipboard History (clamped `10`–`200`).               |
| `helium-clipboard-save-images` | `"true"` / `"false"`            | `"true"` | Capture copied images and screenshots in Smart Clipboard History.                                        |
| `helium-clipboard-ignore-passwords` | `"true"` / `"false"`       | `"true"` | Automatically ignore password manager entries, tokens, and secret-like strings.                          |
| `helium-clipboard-clear-on-exit` | `"true"` / `"false"`          | `"false"` | Clear unpinned clipboard history items when exiting or restarting Helium (pinned items are preserved).   |
| `helium-music-mode-enabled`  | `"true"` / `"false"`              | `"true"` | Enable interactive music media widget.                                                                   |
| `helium-music-compact-notch` | `"true"` / `"false"`              | `"true"` | Show compact music display (visualizer + artwork) in collapsed notch.                                    |
| `helium-notch-remember-panel` | `"true"` / `"false"` | `"true"` | Click opens the last-used panel when on; when off, click opens `helium-notch-default-panel`. |
| `helium-notch-default-panel` | `"calendar"` / `"command-center"` / `"prayer"` / `"tasks"` / `"ai-chat"` | `"calendar"` | Fixed panel opened on click when panel memory is off. If the chosen panel is disabled, Command Center opens instead. |
| `helium-notch-last-panel`    | `"calendar"` / `"command-center"` / `"prayer"` / `"tasks"` / `"ai-chat"` | (unset)  | Last panel the notch was left on, saved by Helium while panel memory is on. |
| `helium-notch-click-to-open` | `"true"` / `"false"` | (legacy) | Old setting read only when `helium-notch-remember-panel` is absent; `"false"` now selects fixed-panel behavior. |

### Online Sharing

| Key                             | Type                                  | Default     | Description                                                                                      |
| ------------------------------- | ------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------ |
| `helium-share-provider`         | `"tunnel"` / `"temp"` / `"custom"`    | `"tunnel"`  | Online share backend: Cloudflare Quick Tunnel (`tunnel`), temporary upload (`temp`), or `custom`. |
| `helium-share-auto-copy`        | `"true"` / `"false"`                  | `"true"`    | Automatically copy the generated online share URL to the clipboard.                              |
| `helium-share-temp-expiry`      | `"1h"` / `"12h"` / `"24h"` / `"72h"`  | `"24h"`     | Expiration duration for temporary uploads (`temp` provider).                                     |
| `helium-share-custom-url`       | string                                | `""`        | Target HTTP/HTTPS multipart upload endpoint when `helium-share-provider` is `"custom"`.          |
| `helium-share-custom-field`     | string                                | `"file"`    | Multipart form field name used for the uploaded file/text in `"custom"` mode.                    |
| `helium-share-custom-json-path` | string                                | `""`        | Dot-separated JSON path (e.g. `data.url`) to extract the share URL from a custom JSON response.  |
| `helium-share-custom-headers`   | string                                | `""`        | Optional HTTP headers (`Key: Value` per line or JSON object) sent with `"custom"` uploads.       |

### Prayer Times

| Key                       | Type                                                  | Default                | Description                                                                                                       |
| ------------------------- | ----------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `helium-prayer-enabled`    | `"true"` / `"false"`                                  | `"true"`               | Enable Islamic Prayer Times panel in the notch.                                                                   |
| `helium-prayer-location-mode` | `"auto"` / `"manual"`                              | `"auto"`               | Location mode: **auto** = device GPS / IP geolocation; **manual** = specific country and city selection.          |
| `helium-prayer-city`       | string                                                | `""`                   | Manually set city for prayer times when in manual mode.                                                           |
| `helium-prayer-country`    | string                                                | `""`                   | Manually set country for prayer times when in manual mode.                                                        |
| `helium-prayer-method`     | integer string (`"1"`–`"15"`)                         | `"4"`                  | Calculation method (e.g. 4 = Umm Al-Qura, 5 = Egyptian General Authority, 3 = MWL).                               |
| `helium-prayer-time-offset`| integer string (`"-120"`–`"120"`)                     | `"0"`                  | Manual time offset adjustment in minutes.                                                                         |
| `helium-prayer-alert-type` | `"sound_notification"` / `"notification_only"` / `"off"` | `"sound_notification"` | Notification mode when prayer time arrives (play Athan sound and/or show desktop notification).                   |
| `helium-prayer-pre-alert`  | `"true"` / `"false"`                                  | `"true"`               | Show an advance desktop reminder 15 minutes before the next prayer.                                              |

### Shelf

| Key                   | Type                 | Default   | Description                                                                                                    |
| --------------------- | -------------------- | --------- | -------------------------------------------------------------------------------------------------------------- |
| `helium-shelf-persist` | `"true"` / `"false"` | `"false"` | Keep notch shelf items across restarts. Off = items are cleared when Helium closes. Max 10 items, newest first. |

### Music Appearance

| Key                                | Type                      | Default     | Description                                                                                     |
| ---------------------------------- | ------------------------- | ----------- | ----------------------------------------------------------------------------------------------- |
| `helium-media-layout`               | `"classic"` / `"compact"` | `"classic"` | Expanded player style. **classic** = large album art. **compact** = small thumbnail + controls. |
| `helium-media-ambience-enabled`     | `"true"` / `"false"`      | `"true"`    | Colored ambient glow behind expanded album art.                                                 |
| `helium-media-compact-glow-enabled` | `"true"` / `"false"`      | `"true"`    | Glow effect around the collapsed compact thumbnail.                                             |
| `helium-media-visualizer-enabled`   | `"true"` / `"false"`      | `"true"`    | Audio visualizer bars in music mode. Also accepts `helium-visualizer-enabled` (legacy alias).    |
| `helium-media-album-art-enabled`    | `"true"` / `"false"`      | `"true"`    | Show album artwork in the notch music display.                                                  |

### Overlays

| Key                                | Type                 | Default  | Description                                                              |
| ---------------------------------- | -------------------- | -------- | ------------------------------------------------------------------------ |
| `helium-overlays-work-mode`         | `"true"` / `"false"` | `"false"` | Require holding `Ctrl` when touching the left or right screen edges to reveal side overlays. |
| `helium-overlays-cycle-key`         | `"alt"` / `"tab"` / `"shift"` / `"space"` / `"off"` | `"alt"` | Shortcut key to cycle between overlays placed on the same side. |
| `helium-volume-overlay-side`        | `"left"` / `"right"` | `"left"` | Screen edge for the volume HUD. |
| `helium-brightness-overlay-side`    | `"left"` / `"right"` | `"right"` | Screen edge for the brightness HUD. |
| `helium-mic-overlay-side`           | `"left"` / `"right"` | `"left"` | Screen edge for the microphone HUD. |
| `helium-warmth-overlay-side`        | `"left"` / `"right"` | `"right"` | Screen edge for the night light / warmth HUD. |
| `helium-excluded-apps`              | comma-separated exe names | `""` | Apps where Helium suppresses Notch, Dock, and Side HUDs while focused. |
| `helium-keyboard-overlay-side`      | `"left"` / `"right"` | `"right"` | Screen edge for the keyboard & lock HUD. |
| `helium-volume-overlay-enabled`     | `"true"` / `"false"` | `"true"` | Show Helium volume HUD when volume changes (replaces native Windows OSD). |
| `helium-volume-edge-enabled`        | `"true"` / `"false"` | `"true"` | Trigger volume HUD by hovering the left screen edge.                     |
| `helium-brightness-overlay-enabled` | `"true"` / `"false"` | `"true"` | Show Helium brightness HUD when brightness changes.                       |
| `helium-brightness-edge-enabled`    | `"true"` / `"false"` | `"true"` | Trigger brightness HUD by hovering the right screen edge.                |

### Mouse Radial Launcher

| Key                                   | Type                                            | Default       | Description                                                                                                                                                 |
| ------------------------------------- | ----------------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `helium-mouse-radial-enabled`         | `"true"` / `"false"`                            | `"true"`      | Enable or disable the Helium Mouse Radial Menu launcher.                                                                                                    |
| `helium-mouse-trigger-button`         | string                                          | `"middle"`    | Activation button / combo (e.g. `"middle"`, `"x1"`, `"x2"`, `"Ctrl+middle"`). Can be recorded directly in Settings.                                         |
| `helium-mouse-trigger-mode`           | `"hold"` / `"click"`                            | `"hold"`      | Activation interaction mode. **hold** = menu opens on press and activates on release. **click** = click opens/pins menu, click item executes.               |
| `helium-mouse-placement`              | `"cursor"` / `"center"`                         | `"cursor"`    | Where the wheel spawns: at cursor coordinates or fixed at monitor center.                                                                                   |
| `helium-mouse-monitor`                | `"cursor"` / `"primary"`                        | `"cursor"`    | Which display to show the menu on: monitor where cursor resides or primary display.                                                                         |
| `helium-mouse-selection-mode`         | `"area"` / `"cursor"`                           | `"area"`      | Aiming mechanics: **area** = 360° directional sectors; **cursor** = pointer must hover inside the tile plate.                                               |
| `helium-mouse-area-wedges`            | `"true"` / `"false"`                            | `"true"`      | Leave gaps between the wheel slices; off draws one ring.                                                                                                    |
| `helium-mouse-menu-radius`            | integer string (`"80"`–`"210"`)                 | `"126"`       | Radial distance in CSS px from center hub to tile plates.                                                                                                   |
| `helium-mouse-icon-size`              | integer string (`"40"`–`"76"`)                  | `"56"`        | Tile plate size in CSS px.                                                                                                                                  |
| `helium-mouse-app-spacing`            | integer string (`"4"`–`"28"`)                   | `"12"`        | Minimum spacing in CSS px between adjacent tiles.                                                                                                           |
| `helium-mouse-backdrop-opacity`       | float string (`"0"`–`"1"`)                      | `"0.75"`      | Smoothstep radial scrim darkness behind the wheel.                                                                                                          |
| `helium-mouse-hover-color`            | hex color string                                | `"#FFFFFF"`   | Highlight color for active slice and sector beam.                                                                                                           |
| `helium-mouse-activation-threshold`   | integer string (`"36"`–`"96"`)                  | `"60"`        | Center hub dead-zone radius in CSS px before directional selection activates.                                                                               |
| `helium-mouse-show-labels`            | `"true"` / `"false"`                            | `"true"`      | Show outer ray-aligned label pills around the wheel.                                                                                                        |
| `helium-mouse-always-show-labels`     | `"true"` / `"false"`                            | `"false"`     | Keep all shortcut labels visible simultaneously instead of only the active slice.                                                                           |
| `helium-mouse-show-workspace-pill`    | `"true"` / `"false"`                            | `"true"`      | Show the workspace switcher pill bar below the wheel.                                                                                                       |
| `helium-mouse-number-launch`          | `"true"` / `"false"`                            | `"true"`      | Allow pressing number keys 1 through 9 while radial menu is visible to instantly trigger the corresponding slice.                                           |
| `helium-mouse-number-labels`          | `"true"` / `"false"`                            | `"true"`      | Show circular 1–9 number badges on the top-left of tiles.                                                                                                   |
| `helium-mouse-workspace-peek`         | `"true"` / `"false"`                            | `"true"`      | Hovering a workspace tab previews its slices without switching workspaces.                                                                                  |
| `helium-mouse-workspace-peek-style`   | `"fan"` / `"ring"`                              | `"fan"`       | Layout style for workspace peek preview.                                                                                                                    |
| `helium-mouse-workspace-peek-delay-ms`| milliseconds string (`"100"`–`"600"`)           | `"220"`       | Hover delay in ms before revealing workspace peek.                                                                                                          |
| `helium-mouse-instant-activate`       | `"off"` / `"dwell"`                             | `"off"`       | Dwell activation: holding aim on a slice automatically triggers it after `helium-mouse-instant-dwell-ms`.                                                   |
| `helium-mouse-instant-dwell-ms`       | milliseconds string (`"160"`–`"900"`)           | `"220"`       | Hold duration in ms required for dwell auto-launch.                                                                                                         |
| `helium-mouse-instant-sensitivity`    | `"low"` / `"medium"` / `"high"`                 | `"medium"`    | Jitter tolerance before dwell ring begins filling.                                                                                                          |
| `helium-mouse-game-mode-enabled`      | `"true"` / `"false"`                            | `"true"`      | Suppress radial menu triggers while a fullscreen game or application is in the foreground.                                                                  |
| `helium-mouse-game-mode-scope`        | `"all"` / `"list"`                              | `"all"`       | Game protection scope: suppress on **all** fullscreen apps, or only for listed executables.                                                                 |
| `helium-mouse-game-mode-auto-detect`  | `"true"` / `"false"`                            | `"true"`      | Automatically detect Steam, Epic, Riot, and Xbox games when scope is `"list"`.                                                                              |
| `helium-mouse-game-mode-blocked-apps` | comma-separated executables                     | `"csgo.exe, valorant.exe, league of legends.exe, dota2.exe"` | Process names to block trigger for when scope is `"list"`.                                                   |
| `helium-mouse-sound-enabled`          | `"true"` / `"false"`                            | `"true"`      | Enable WebAudio procedural sound synthesizer for radial menu open and slice hover.                                                                         |
| `helium-mouse-sound-volume`           | integer string (`"0"`–`"100"`)                  | `"70"`        | Master volume percentage for radial menu sound effects.                                                                                                     |
| `helium-mouse-open-sound`             | sound voice id or `"off"`                       | `"sub-tick"`  | Synthesizer voice played on wheel open (`sub-tick`, `thump`, `knock`, `pluck`, `pulse`, `drop`, `felt-tap`, `rubber`, `reese`, `haptic`, or `off`).         |
| `helium-mouse-hover-sound`            | sound voice id or `"off"`                       | `"sub-tick"`  | Synthesizer voice played on slice hover (`sub-tick`, `thump`, `knock`, `pluck`, `pulse`, `drop`, `felt-tap`, `rubber`, `reese`, `haptic`, or `off`).        |
| `helium-mouse-active-workspace`       | workspace id                                    | `"main"`      | Currently selected radial workspace ID.                                                                                                                     |
| `helium-mouse-workspaces`             | JSON string array                               | (default)     | Custom radial workspaces and items (`[{"id":"main","name":"Main","items":[...]}]`).                                                                         |

### Mouse File Converter

| Key                                | Type                                       | Default            | Description                                                                                                                   |
| ---------------------------------- | ------------------------------------------ | ------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `helium-converter-enabled`         | `"true"` / `"false"`                       | `"true"`           | Enable or disable the drag-and-drop File Converter trigger.                                                                   |
| `helium-converter-trigger-key`     | `"ctrl"` / `"alt"` / `"shift"` / `"right-drag"` | `"ctrl"`      | Modifier key or drag gesture held while dragging files to open the converter donut.                                           |
| `helium-converter-flip-key`        | `"trigger"` / `"tab"` / `"space"` / `"ctrl"` / `"alt"` / `"shift"` / `"right-click"` / `"off"` | `"trigger"` | Alternative key or click to flip between converter donut format pages in addition to the mouse wheel. |
| `helium-converter-browser-drag`    | `"true"` / `"false"`                       | `"true"`           | Allow dragging images or file links directly out of web browsers (Chrome, Edge, Firefox) into the converter donut.            |
| `helium-converter-output-mode`     | `"next-to-source"` / `"folder"`            | `"next-to-source"` | Default destination for converted files: **next-to-source** = save alongside input file; **folder** = save to custom folder.  |
| `helium-converter-output-folder`   | string                                     | `""`               | Custom output directory path used when `helium-converter-output-mode` is `"folder"`.                                          |
| `helium-converter-explorer-menu`   | `"true"` / `"false"`                       | `"false"`          | Register the optional `"Convert with Helium"` Windows File Explorer right-click context menu entry.                           |

### Appearance

| Key                      | Type                                             | Default     | Description                                                                                                                                                 |
| ------------------------ | ------------------------------------------------ | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `helium-theme-mode`       | `"dark"` / `"light"` / `"custom"` / `"adaptive"` | `"dark"`    | Theme mode. **dark** = dark translucent. **light** = light translucent. **custom** = user-picked color. **adaptive** = follows Windows system accent color. |
| `helium-theme-color`      | hex string                                       | `"#007aff"` | Custom theme color (used in `custom` and `adaptive` modes).                                                                                                 |
| `helium-theme-opacity`    | float string                                     | `"0.80"`    | Background opacity (0.1 to 1.0).                                                                                                                            |
| `helium-theme-saturation` | float string                                     | `"0.50"`    | Color saturation for custom/adaptive themes (0.0 to 1.0).                                                                                                   |
| `helium-theme-brightness` | float string                                     | `"0.15"`    | Background brightness for custom/adaptive themes (0.0 to 1.0).                                                                                              |
| `helium-corners-enabled`  | `"true"` / `"false"`                             | `"false"`   | Render rounded screen corner overlays on top edges.                                                                                                         |

### Status Widgets

| Key                    | Type        | Default                                    | Description                                                                                                 |
| ---------------------- | ----------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `helium-status-widgets` | JSON string | `{"left":["weather"],"right":["battery"]}` | Widget layout in collapsed notch. Available: `"weather"`, `"battery"`, `"cpu"`, `"ram"`, `"disk"`, `"net"`. |

Example:

```json
{
	"helium-status-widgets": "{\"left\":[\"cpu\",\"ram\"],\"right\":[\"battery\",\"net\"]}"
}
```

### System

| Key                            | Type                 | Default   | Description                                                                                          |
| ------------------------------ | -------------------- | --------- | ---------------------------------------------------------------------------------------------------- |
| `helium-language`               | `"en"` / `"ar"`      | `"en"`    | Application UI language (`"en"` for English, `"ar"` for Arabic).                                     |
| `helium-scale`                  | float string         | `"1.0"`   | UI scale factor (0.8 to 1.3). Changing this re-registers AppBars to resize the reserved screen area. |
| `helium-low-battery-threshold`  | integer string       | `"20"`    | Battery percentage that triggers the low-battery alert pulse (5 to 50, step 5).                      |
| `helium-auto-update`            | `"true"` / `"false"` | `"false"` | Check for and download updates automatically on startup.                                             |
| `helium-show-update-indicator`  | `"true"` / `"false"` | `"true"`  | Show a green dot on the notch when an update is available.                                           |
| `helium-announcement-dismissed` | announcement id      | `""`      | ID of the last dismissed in-app announcement (published via `website/public/announcements.json`).    |
| `helium-time-format-24h`        | `"true"` / `"false"` | `"false"` | Use 24-hour clock format in the notch. When `"false"`, displays 12-hour format with AM/PM.           |

### Internal (Do Not Edit Manually)

| Key                 | Type     | Description                                                                           |
| ------------------- | -------- | ------------------------------------------------------------------------------------- |
| `helium-first-run`   | sentinel | Set to `"done"` after first launch. Triggers splash screen if absent.                 |
| `helium-app-version` | string   | Last known app version. If it differs from current, splash screen is shown on update. |

## Event System

Helium uses two Tauri events for settings synchronization:

### `settings-changed`

- **Emitted by:** `save_setting` command (frontend or backend)
- **Payload:** `{ "key": "helium-...", "value": ... }`
- **Purpose:** Broadcasts changes made through the Helium UI to all windows
- **Key format:** Helium-prefixed keys as-is (e.g. `"helium-dock-mode"`)

### `settings-external-changed`

- **Emitted by:** File watcher (detects external edits to `settings.json`)
- **Payload:** `{ "key": "helium-...", "value": ... }` or `{ "key": "helium-...", "value": null }` for removed keys
- **Purpose:** Broadcasts changes made by external editors (VS Code, notepad, scripts)
- **Key format:** Helium-prefixed keys as-is
- **Behavior:** Also syncs values to `localStorage` for instant frontend reads

### Flow

```
External editor saves settings.json
    ↓
File watcher detects change (ReadDirectoryChangesW)
    ↓
Diffs against SETTINGS_CACHE
    ↓
Emits settings-external-changed for each changed/removed key
    ↓
useSettingsSync hook updates React state + localStorage
    ↓
useSettingsSync hook updates React state
    ↓
UI re-renders with new values
```

## Example: Changing Dock Mode via Script

```powershell
# PowerShell: switch dock to smart mode
$json = Get-Content "$env:APPDATA\io.github.abdulllrahmandev.helium\settings.json" | ConvertFrom-Json
$json.'helium-dock-mode' = 'smart'
$json | ConvertTo-Json | Set-Content "$env:APPDATA\io.github.abdulllrahmandev.helium\settings.json"
```

```python
# Python: disable dock
import json, os
path = os.path.join(os.environ["APPDATA"], "io.github.abdulllrahmandev.helium", "settings.json")
with open(path) as f: settings = json.load(f)
settings['helium-dock-enabled'] = 'false'
with open(path, 'w') as f: json.dump(settings, f)
```

## Notes

- All boolean values are strings (`"true"` / `"false"`) for consistency with `localStorage`.
- `helium-autostart` (`"true"` / `"false"`, default `"false"`): Mirrors the Windows `HKCU\...\Run\helium` quoted startup entry and allows Helium to repair unquoted or relocated executable paths on launch.

### AI (`الذكاء الاصطناعي`)

Shared AI provider & local model settings (stored under `helium-translator-*` keys for backwards compatibility and shared with Translator) plus Notch AI Chat settings:

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `helium-ai-chat-enabled` | boolean string | `"true"` | Enable or disable the AI Chat panel in the Notch and drag-and-drop routing |
| `helium-ai-chat-provider` | `"inherit"` \| `"gemini"` \| `"groq"` \| `"openai"` \| `"custom"` \| `"local"` | `"inherit"` | Quick provider override for Notch AI Chat (`"inherit"` uses the shared AI engine & provider) |
| `helium-ai-chat-system-prompt` | string | `""` | Optional custom system prompt for Notch AI Chat |
| `helium-local-ai-idle-timeout` | `"0"` \| `"60"` \| `"300"` \| `"600"` \| `"900"` | `"0"` | Seconds of inactivity before stopping the local `llama-server` process (`"0"` disables auto-stop) |
| `helium-voice-enabled` | boolean string | `"true"` | Enable or disable offline Whisper voice-to-text dictation |
| `helium-voice-engine` | `"local"` \| `"groq"` | `"local"` | Voice transcription backend (`local` = `whisper.cpp`, `groq` = Groq `whisper-large-v3-turbo`) |
| `helium-voice-model` | `"base"` \| `"small"` \| `"turbo"` \| `"small-egy"` \| `"medium-egy"` \| `"turbo-ar"` | `"base"` | Whisper GGML model (`base` = `ggml-base-q5_1.bin`, `small` = `ggml-small-q5_1.bin`, `turbo` = `ggml-large-v3-turbo-q5_0.bin`; tuned for Arabic with English words: `small-egy`, `medium-egy`, `turbo-ar`). Text appears while you speak, so the model is timed once after it is downloaded or chosen, and one that is too slow on this computer gives way to a smaller downloaded one; the Arabic models try each other first. The settings page shows the model in use, and its Test button measures again |
| `helium-voice-language` | `"ar"` \| `"en"` \| `"ar-en"` \| `"auto"` | `"auto"` | Spoken language mode for Whisper (`ar` = Arabic only, `en` = English only, `ar-en` = mixed Arabic/English, `auto` = all languages) |
| `helium-voice-hotkey` | string | `"Win+Alt"` | Global hotkey to toggle voice dictation |
| `helium-voice-trigger-mode` | `"toggle"` \| `"hold"` | `"toggle"` | `"toggle"` starts/stops on press; `"hold"` records while held and stops on release |
| `helium-voice-output-mode` | `"paste"` \| `"shelf"` \| `"note"` \| `"task"` | `"paste"` | Default destination for dictated text (`paste` types into the focused text field while you speak, or shows the text in the Notch and saves it as a note when no text field has focus; `shelf` + clipboard + Notch, `note` in Notes + Notch, `task` in Tasks + Notch) |
| `helium-voice-multi-hotkeys` | boolean string | `"false"` | Enable separate global shortcuts per voice destination |
| `helium-voice-hotkey-paste` | string | `""` | Optional shortcut dedicated to auto-paste dictation |
| `helium-voice-hotkey-shelf` | string | `""` | Optional shortcut dedicated to Shelf & Clipboard dictation |
| `helium-voice-hotkey-note` | string | `""` | Optional shortcut dedicated to Notes dictation |
| `helium-voice-hotkey-task` | string | `""` | Optional shortcut dedicated to Tasks dictation |
| `helium-voice-auto-paste` | boolean string | `"true"` | Legacy alias synced with `helium-voice-output-mode === "paste"` |

### Translator (`المترجم`)

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `helium-translator-enabled` | boolean string | `"true"` | Enable or disable global translator hotkeys |
| `helium-translator-engine` | `"cloud"` \| `"local"` | `"cloud"` | AI backend (`cloud` API or offline `local` GGUF model) |
| `helium-translator-provider` | `"gemini"` \| `"groq"` \| `"openai"` \| `"custom"` | `"gemini"` | Cloud API provider |
| `helium-translator-api-key` | string | `""` | Google Gemini API key |
| `helium-translator-groq-api-key` | string | `""` | Groq API key |
| `helium-translator-openai-api-key` | string | `""` | OpenAI API key |
| `helium-translator-custom-api-url` | string | `""` | Custom API base URL or full endpoint URL |
| `helium-translator-custom-api-key` | string | `""` | Custom API key (optional for local servers) |
| `helium-translator-custom-model` | string | `""` | Model identifier for the custom API |
| `helium-translator-custom-api-format` | `"openai"` \| `"anthropic"` \| `"gemini"` | `"openai"` | Wire protocol used by the custom API |
| `helium-translator-local-model-id` | string | `"qwen2.5-1.5b-instruct-q4_k_m"` | Offline local GGUF model identifier |
| `helium-translator-target-language` | string | `"Arabic"` | Target language for quick card and screen overlays |
| `helium-translator-output-mode` | `"full"` \| `"explain"` \| `"summarize"` | `"full"` | Quick processing mode |
| `helium-translator-display-target` | `"floating"` \| `"notch"` | `"floating"` | Where translation card results appear (`floating` popup or `notch`) |
| `helium-translator-select-all-fallback` | boolean string | `"true"` | Fallback to Ctrl+A if no text is selected |
| `helium-translator-auto-paste-ar-to-en` | boolean string | `"true"` | Auto-paste English translation in-place via Ctrl+V |
| `helium-translator-hotkey-ar-to-en` | string | `"Ctrl+Alt+A"` | Global hotkey for instant Arabic→English replacement |
| `helium-translator-hotkey-any-to-ar` | string | `"Ctrl+Alt+X"` | Global hotkey for floating card translation/explanation |
| `helium-translator-hotkey-screen` | string | `"Ctrl+Alt+S"` | Global hotkey for screen overlay translation |
| `helium-translator-hotkey-fullpage` | string | `"Ctrl+Alt+W"` | Global hotkey for scrolling full-page overlay translation |
| `helium-translator-hotkey-toggle` | string | `"Ctrl+Alt+Space"` | Global hotkey to open Helium Settings |
| `helium-translator-font-size` | integer string | `"15"` | Font size (`11`–`28` px) for floating card and screen overlay |
| `helium-translator-card-timeout-sec` | integer string | `"12"` | Auto-dismiss timeout (`3`–`60` seconds) for floating card |
| `helium-translator-overlay-opacity` | integer string | `"88"` | Overlay backdrop opacity (`40`–`100`) |
| `helium-translator-custom-prompt-inplace` | string | `""` | Optional custom system prompt for in-place English translation |
| `helium-translator-custom-prompt-quick` | string | `""` | Optional custom system prompt for quick card / overlay translation |
| `helium-translator-card-pos` | JSON string | `""` | Saved floating card screen coordinates (`{"x":0,"y":0}`) |

### Tasks & Notes (`المهام والملاحظات`)

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `helium-tasks-enabled` | boolean string | `"true"` | Enable or disable the Tasks & Notes panel in the Notch |
| `helium-tasks-default-tab` | `"tasks"` \| `"notes"` \| `"remember"` | `"tasks"` | Initial sub-tab inside the Tasks & Notes notch panel |
| `helium-tasks-last-tab` | `"tasks"` \| `"notes"` | `"tasks"` | Last sub-tab remembered when `helium-tasks-default-tab` is `"remember"` |
| `helium-tasks-show-tasks` | boolean string | `"true"` | Show the Tasks switcher icon on the left rail |
| `helium-tasks-show-notes` | boolean string | `"true"` | Show the Notes switcher icon on the left rail |
| `helium-tasks-show-quick-add` | boolean string | `"true"` | Show the quick-add input bar at the top of Tasks |
| `helium-tasks-show-completed` | boolean string | `"true"` | Show completed tasks below active tasks |
| `helium-tasks-show-task-notes` | boolean string | `"true"` | Display optional task details/notes subtext |
| `helium-tasks-show-source-badge` | boolean string | `"true"` | Display Local/Google/Notion source badges |
| `helium-tasks-density` | `"comfortable"` \| `"compact"` | `"comfortable"` | Spacing density for task rows |
| `helium-tasks-default-source` | `"auto"` \| `"local"` \| `"google"` \| `"notion"` | `"auto"` | Default destination for newly created tasks |
| `helium-tasks-auto-sync` | boolean string | `"true"` | Automatically sync when opening the panel and periodically |
| `helium-tasks-sync-interval` | integer string | `"120"` | Background sync interval in seconds |
| `helium-tasks-notion-token` | string | `""` | Notion internal integration token |
| `helium-tasks-notion-tasks-db` | string | `""` | Notion Tasks database ID or URL |
| `helium-tasks-notion-notes-db` | string | `""` | Notion Notes database or page ID / URL |
| `helium-tasks-google-client-id` | string | `""` | Google OAuth 2.0 Desktop Client ID |
| `helium-tasks-google-client-secret` | string | `""` | Google OAuth 2.0 Desktop Client Secret |
| `helium-tasks-google-list-id` | string | `"@default"` | Selected Google Tasks list ID |
- The `useSettingsSync` hook auto-converts `"true"` / `"false"` strings to booleans.
- `auto-hide` mode values in `helium-dock-mode` and `helium-notch-mode` are legacy aliases for `smart` — they are mapped automatically.
- Changing `helium-scale` triggers AppBar re-registration to adjust reserved screen space.
- Settings → General → Reset to Defaults removes every `helium-` key from `settings.json` and `localStorage` (except the `helium-first-run` / `helium-app-version` lifecycle sentinels), then restarts Helium. Pinned apps (`pinned_apps.json`) and uploaded icons (`custom_icons/`) are preserved.
- Theme changes (`helium-theme-*`) are applied by reading all theme values from `localStorage` and calling `applyTheme()` — the theme system depends on all five theme keys being in sync.
