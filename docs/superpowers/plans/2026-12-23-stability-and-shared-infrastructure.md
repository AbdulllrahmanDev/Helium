# Stability and Shared Infrastructure Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix the confirmed bugs found in the v1.9.5 review, and remove the duplicated code that caused most of them.

**Architecture:** Three small shared Rust modules replace copy-pasted logic: `shutdown.rs` (one teardown sequence), `json_store.rs` (one safe load/save path) and `process_util.rs` (process snapshots and tree termination). The frontend gets one race-free Tauri event helper. No command names, event names, setting keys or file formats change.

**Tech Stack:** Tauri v2, Rust (`windows` 0.61), React 19, TypeScript, Bun.

## Constraints

- Gates: `bun run build`, `bun test`, `cargo clippy --locked --all-targets`, `cargo test --locked`.
- No new dependencies.
- Every exit path must still restore the taskbar and release the AppBars.

## Task 1: One shutdown sequence

**Files:** create `src-tauri/src/shutdown.rs`; modify `main.rs`, `updater.rs`, `commands/audio.rs`.

**Root cause:** six hand-copied teardown lists drifted apart.

| Exit path | Missing step | Effect |
| --- | --- | --- |
| In-app Quit / Restart | `clipboard::shutdown` | "Clear clipboard on exit" ignored |
| In-app Quit / Restart, updater, `RunEvent::Exit` | `vortex::shutdown` | yt-dlp keeps running |
| Tray Quit / Restart | `restore_screen_warmth` | Night Light tint stays on screen |

- [x] Add `stop_background_services`, `restore_system_state` and `teardown`; call them from every path.

## Task 2: Never overwrite a damaged data file

**Files:** create `src-tauri/src/json_store.rs`; modify `tasks.rs`, `ai_chat.rs`, `automations.rs`, `clipboard.rs`.

**Root cause:** stores load with `.ok().unwrap_or_default()`, so an unreadable file becomes an empty store and the next save replaces the user's tasks, chats or rules with it.

- [x] Missing file: default. Damaged file: keep a `.corrupt-<ms>` copy, then default. Read error: return the error and do not write.
- [x] Tests: missing, BOM, damaged file preserved, unreadable path never overwritten.

## Task 3: Vortex download control

**Files:** create `src-tauri/src/process_util.rs`; modify `vortex.rs`, `converter/cli.rs`, `useVortexDownloader.ts`.

- [x] Cancel or pause pressed while preparing is lost, because no child exists yet. Give each download its own control object, and check it when the child is attached.
- [x] Kill the whole process tree, since yt-dlp starts ffmpeg and may run as a parent and child pair.
- [x] A quick Pause then Resume lets the old request's `finally` clear the new download's state. Tag each run.
- [x] Remove `--no-check-certificates`, which turned off TLS verification.
- [x] Match sites by host: `dropbox.com` contains `x.com` and was labelled "X".

## Task 4: LAN Drop and tunnel

**Files:** modify `lan_drop.rs`, `online_share.rs`.

- [x] Phones upload in parallel and iOS often names photos `image.jpg`. "Check, then create" lets two uploads share one file. Create files atomically with `create_new`.
- [x] Send non-ASCII (Arabic) download names with RFC 5987 `filename*`.
- [x] Do not block the async runtime while cloudflared starts, and drop the tunnel if the session was stopped meanwhile.

## Task 5: Automations that do what they say

**Files:** modify `automations.rs`, `useWindowsNotifications.ts`.

- [x] "Notch Alert" emits an event that nothing listens to. Show it through the existing banner queue.
- [x] "App Closed" fires on focus loss (any Alt+Tab). Watch the process list and fire when the process ends.
- [x] Webhook check by string prefix accepts `http://localhost.evil.com`. Parse the URL and compare the host.

## Task 6: Event listener hygiene

**Files:** modify `useTauriEvent.ts` and the components that hand-roll `listen()`.

- [x] Add `subscribe()`, which cleans up even if the component unmounts before `listen()` resolves, and use it in place of the 13 leaky copies.

## Task 7: Remove dead frontend code

- [x] Delete `radial/iconMap.tsx` (shadowed by `iconMap.ts`), `radial/RovylLogo.tsx` and `radial/mouseTrigger.ts` (no importers).

## Task 8: Remove the Telegram feature

- [x] Delete `telegram_bot.rs` (never compiled), `telegram-relay/`, the unused `automationsTab` translations and the README claim.

## Out of scope

- Splitting `App.tsx`, `useSettings.ts` and `ConverterTab.tsx`. That needs its own plan with manual UI testing.
