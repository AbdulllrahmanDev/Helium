import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { stopTestAthan, triggerTestAthan } from "../../hooks/usePrayerTimes";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import { formatKeyEvent } from "../HotkeyRecorder";
import { normalizeShortcut } from "../shortcutsUtils";
import { copyReport } from "./About";
import { pickFolder, Segments } from "./controls";
import { cap, errorText, Icon, Keys, Switch, useWin, type Env, type Win } from "./core";
import { Select } from "./menu";
import { ADVANCED, descOf, HOTKEYS, labelOf, moreOptions, rowId, visible, W2 } from "./meta";
import { defaultOf, type Value } from "./model";
import type { ActionId, Group, Page, Row } from "./pages";
import { useRecorder } from "./Recorder";

const LEFT_RIGHT: Row["opts"] = [
	["left", "overlays.sideLeft"],
	["right", "overlays.sideRight"]
];

/** Names of the other shortcuts that use the same keys. */
export function clash(e: Env, key: string): string {
	const active = (k: string) =>
		Boolean(e.sv(k.startsWith("helium-voice") ? "voice-enabled" : "translator-enabled"));
	const combo = normalizeShortcut(String(e.s[key]));
	if (!combo || !active(key)) return "";
	const same = Object.keys(HOTKEYS)
		.filter((k) => k !== key && active(k) && normalizeShortcut(String(e.s[k])) === combo)
		.map((k) => e.L(HOTKEYS[k]));
	if (e.sv("notch-enabled") && e.sv("notch-palette-enabled") && combo === "alt+space")
		same.push(e.L("shortcutsTab.lblPalette"));
	return same.join(e.tr(", ", "، "));
}

const isChanged = (e: Env, r: Row, key: string) => {
	const def = defaultOf(key);
	return (
		def !== undefined &&
		r.type !== "hotkey" &&
		r.type !== "text" &&
		JSON.stringify(e.s[key]) !== JSON.stringify(def)
	);
};

/** Drop-downs and sliders work with text and numbers; the setting keeps its own type. */
const cast = (like: Value, value: string | number): Value =>
	typeof like === "number" ? Number(value) : String(value);

function Hotkey({ r, id, label }: { r: Row; id: string; label: string }) {
	const { e, set } = useWin();
	const [recording, setRecording] = useState(false);
	const button = useRef<HTMLButtonElement>(null);
	const chord = r.k === "helium-voice-hotkey";
	const save = useRef<(combo: string) => void>(() => {});
	save.current = (combo) => set(r.k, combo);

	useEffect(() => {
		if (!recording) return;
		invoke("translator_set_hotkeys_paused", { paused: true }).catch(() => {});
		let pending: string | null = null;
		const stop = (ev?: Event) => {
			ev?.preventDefault();
			ev?.stopPropagation();
		};
		const down = (ev: KeyboardEvent) => {
			stop(ev);
			if (ev.key === "Escape") return setRecording(false);
			if (["Control", "Alt", "Shift", "Meta"].includes(ev.key)) {
				if (chord) pending = formatKeyEvent(ev, true) ?? pending;
				return;
			}
			pending = null;
			const combo = formatKeyEvent(ev);
			if (!combo) return;
			save.current(combo);
			setRecording(false);
		};
		// Dictation may use modifier keys alone, which only count once they are let go.
		const up = (ev: KeyboardEvent) => {
			if (!pending || ev.ctrlKey || ev.altKey || ev.shiftKey || ev.metaKey) return;
			stop(ev);
			save.current(pending);
			setRecording(false);
		};
		const outside = (ev: PointerEvent) => {
			if (!button.current?.contains(ev.target as Node)) setRecording(false);
		};
		window.addEventListener("keydown", down, true);
		window.addEventListener("keyup", up, true);
		window.addEventListener("pointerdown", outside, true);
		return () => {
			window.removeEventListener("keydown", down, true);
			window.removeEventListener("keyup", up, true);
			window.removeEventListener("pointerdown", outside, true);
			invoke("translator_set_hotkeys_paused", { paused: false }).catch(() => {});
		};
	}, [recording, chord]);

	const combo = String(e.s[r.k]);
	return (
		<button
			ref={button}
			type="button"
			id={id}
			className={`hk ${recording ? "rec" : ""}`}
			aria-label={`${label}: ${combo}`}
			onClick={() => setRecording(!recording)}
		>
			{recording ? e.L("translatorTab.recordingShortcut") : <Keys combo={combo} />}
		</button>
	);
}

/* ---------- Buttons ---------- */
async function perform(act: ActionId, { e, settings, set, toast }: Win) {
	switch (act) {
		case "restart":
			return settings.restartHelium();
		case "quit":
			return settings.quitHelium();
		case "reset":
			return (document.getElementById("dlg") as HTMLDialogElement | null)?.showModal();
		case "recFolder":
			return invoke("screen_recorder_open_folder");
		case "testNotification":
			await invoke("trigger_test_windows_notification", {});
			return toast(e.L("notch.testNotificationSentDesc"));
		case "clearClipboard":
			await invoke("clipboard_clear_history");
			return toast(e.L("notch.clipboardCleared"));
		case "vortexFolder": {
			const path = await pickFolder(e.L("vortexSettings.folderLabel"));
			if (!path) return;
			set("helium-vortex-download-dir", path);
			return toast(`${e.L("vortexSettings.folderLabel")}: \u2066${path}\u2069`);
		}
		case "export":
			return settings.handleExportSettings();
		case "import":
			return settings.handleImportSettings();
		case "resetHooks":
			await invoke("reset_system_hooks");
			return toast(e.L("about.hooksResetDone"));
		case "copyReport":
			await copyReport();
			return toast(e.L("about.diagCopied"));
	}
}

function ActionButton({ r, label }: { r: Row; label: string }) {
	const win = useWin();
	const text = win.e.L(r.btn);
	return (
		<button
			type="button"
			className={`btn ${r.dng ? "dng" : ""} ${r.pri ? "pri" : ""}`}
			aria-label={text === label ? undefined : `${text}: ${label}`}
			onClick={() =>
				r.act && void perform(r.act, win).catch((error) => win.toast(errorText(error)))
			}
		>
			{text}
		</button>
	);
}

function AthanButton() {
	const { e } = useWin();
	const [playing, setPlaying] = useState(false);
	useTauriEvent<{ playing?: boolean }>("helium-athan-state", (state) =>
		setPlaying(Boolean(state?.playing))
	);
	const wasPlaying = useRef(false);
	wasPlaying.current = playing;
	useEffect(() => () => void (wasPlaying.current && stopTestAthan()), []);
	return (
		<button
			type="button"
			className="btn"
			onClick={() => (playing ? stopTestAthan() : triggerTestAthan("Asr"))}
		>
			{e.L(playing ? "notch.stopPreview" : "notch.playAudio")}
		</button>
	);
}

interface GoogleStatus {
	connected: boolean;
	lists: { id: string; title: string }[];
}
/** Signs in and out, and picks the list once there is an account. */
function GoogleButton() {
	const { e, settings, set, toast } = useWin();
	const [status, setStatus] = useState<GoogleStatus | null>(null);
	const [waiting, setWaiting] = useState(false);
	const refresh = () =>
		invoke<GoogleStatus>("tasks_google_get_status")
			.then(setStatus)
			.catch(() => {});
	useEffect(() => void refresh(), []);
	useTauriEvent("tasks-auth-updated", () => void refresh());
	const connected = Boolean(status?.connected);
	const clientId = settings.tasksGoogleClientId.trim();
	const clientSecret = settings.tasksGoogleClientSecret.trim();
	const LIST = "helium-tasks-google-list-id";
	const run = async () => {
		setWaiting(true);
		try {
			if (connected) setStatus(await invoke("tasks_google_disconnect"));
			else {
				setStatus(await invoke("tasks_google_start_auth", { clientId, clientSecret }));
				toast(e.L("tasksSettings.googleConnectedDesc"));
			}
		} catch (error) {
			toast(errorText(error));
		} finally {
			setWaiting(false);
		}
	};
	return (
		<>
			{connected && (
				<Select
					value={String(e.s[LIST])}
					items={[
						["@default", e.tr("Default list", "القائمة الافتراضية")],
						...(status?.lists ?? []).map((list): [string, string] => [list.id, list.title])
					]}
					label={e.L("tasksSettings.googleTaskList")}
					onPick={(id) => set(LIST, id)}
				/>
			)}
			<button
				type="button"
				className={`btn ${connected ? "" : "pri"}`}
				disabled={waiting || (!connected && !(clientId && clientSecret))}
				title={
					connected || (clientId && clientSecret)
						? undefined
						: e.tr("Enter the client ID and secret first", "أدخل معرّف العميل والرمز السري أولًا")
				}
				onClick={() => void run()}
			>
				{e.L(
					`tasksSettings.${connected ? "googleDisconnect" : waiting ? "googleWaiting" : "googleSignIn"}`
				)}
			</button>
		</>
	);
}

/* ---------- One row ---------- */
function Control({ r, id, label }: { r: Row; id: string; label: string }) {
	const { e, set } = useWin();
	const value = e.s[r.k];
	const aria = { id, "aria-labelledby": `${id}-l`, "aria-describedby": `${id}-d` };
	const locked = useRecorder()?.busy && r.k.startsWith("helium-screen-rec");
	switch (r.type) {
		case "toggle":
			return (
				<>
					{r.side && value && <Segments k={r.side} opts={LEFT_RIGHT} label={label} />}
					<Switch
						id={id}
						labelledBy={`${id}-l`}
						describedBy={`${id}-d`}
						on={Boolean(value)}
						disabled={locked}
						onChange={(on) => set(r.k, on)}
					/>
				</>
			);
		case "select":
			return (
				<Select
					value={String(value)}
					items={r.opts.map(([v, text]) => [v, e.L(text)])}
					label={label}
					onPick={(v) => set(r.k, cast(value, v))}
				/>
			);
		case "seg":
			return <Segments k={r.k} opts={r.opts} label={label} disabled={locked} />;
		case "range":
			return (
				<>
					<input
						type="range"
						{...aria}
						min={r.min}
						max={r.max}
						step={r.step}
						value={Number(value)}
						style={
							{
								"--p": `${((Number(value) - r.min) / (r.max - r.min)) * 100}%`
							} as React.CSSProperties
						}
						onChange={(ev) => set(r.k, cast(value, Number(ev.target.value)), true)}
					/>
					<output>{r.fmt(Number(value))}</output>
				</>
			);
		case "step": {
			const by = (delta: number) => {
				const next = Math.round((Number(value) + delta) * 10) / 10;
				if (next >= r.min && next <= r.max) set(r.k, next);
			};
			return (
				<>
					<button
						type="button"
						className="btn sq"
						aria-label={e.L("appearance.decreaseScale")}
						onClick={() => by(-r.step)}
					>
						<Icon n="minus" />
					</button>
					<output style={{ textAlign: "center" }}>{r.fmt(Number(value))}</output>
					<button
						type="button"
						className="btn sq"
						aria-label={e.L("appearance.increaseScale")}
						onClick={() => by(r.step)}
					>
						<Icon n="plus" />
					</button>
				</>
			);
		}
		case "color":
			return (
				<>
					<output style={{ minWidth: 64 }}>{String(value).toUpperCase()}</output>
					<input
						type="color"
						{...aria}
						value={String(value)}
						onChange={(ev) => set(r.k, ev.target.value, true)}
					/>
				</>
			);
		case "hotkey":
			return <Hotkey r={r} id={id} label={label} />;
		case "text": {
			const ph = e.L(typeof r.ph === "function" ? r.ph(e) : r.ph);
			if (r.area)
				return (
					<textarea
						className="tx"
						{...aria}
						dir="ltr"
						rows={3}
						value={String(value)}
						placeholder={ph}
						onChange={(ev) => set(r.k, ev.target.value, true)}
					/>
				);
			return (
				<input
					className="tx"
					{...aria}
					type={r.pw ? "password" : "text"}
					dir={value ? "auto" : undefined}
					value={String(value)}
					placeholder={ph}
					style={r.stack ? { width: "100%" } : undefined}
					autoComplete="off"
					onChange={(ev) => set(r.k, ev.target.value, true)}
				/>
			);
		}
		case "button":
			if (r.act === "testAthan") return <AthanButton />;
			if (r.act === "googleSignIn") return <GoogleButton />;
			return <ActionButton r={r} label={label} />;
		case "custom":
			return r.render?.() ?? null;
	}
}

function RowView({ r, hit }: { r: Row; hit: boolean }) {
	const { e, set, toast, undoLast } = useWin();
	const id = rowId(r);
	const ref = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		if (!hit) return;
		ref.current?.scrollIntoView({ block: "center" });
		ref.current
			?.querySelector<HTMLElement>(".ct :is(input,select,button)")
			?.focus({ focusVisible: true, preventScroll: true } as FocusOptions);
	}, [hit]);
	if (r.raw)
		return (
			<div id={`${id}-row`} ref={ref} className={hit ? "hit" : ""}>
				{r.render?.()}
			</div>
		);
	const label = labelOf(e, r);
	const key = r.ck ?? r.k;
	const used = r.type === "hotkey" ? clash(e, r.k) : "";
	const desc = used ? e.L(W2.used) + used : r.conf ? "" : descOf(e, r);
	return (
		<div
			className={`row ${r.stack ? "stack" : ""} ${r.type === "toggle" && !r.side ? "tg" : ""} ${hit ? "hit" : ""}`}
			id={`${id}-row`}
			ref={ref}
		>
			<div className="tx1">
				<span className="lb" id={`${id}-l`}>
					{label}
				</span>
				{isChanged(e, r, key) && (
					<button
						type="button"
						className="undo"
						aria-label={`${e.L(W2.reset)}: ${label}`}
						title={e.L(W2.reset)}
						onClick={() => {
							set(key, defaultOf(key) as Value);
							ref.current?.querySelector<HTMLElement>(".ct :is(input,select,button)")?.focus();
							toast(e.L(W2.wasreset), undoLast);
						}}
					>
						<Icon n="rotate-ccw" />
					</button>
				)}
				<span className={`ds ${used ? "warn" : ""}`} id={`${id}-d`} hidden={!desc}>
					{desc}
				</span>
			</div>
			<div className="ct">
				<Control r={r} id={id} label={label} />
			</div>
		</div>
	);
}

/* ---------- One group ---------- */
export function GroupView({
	page,
	group: [title, ...rows],
	heading,
	expanded,
	onExpand,
	hit
}: {
	page: Page;
	group: Group;
	heading: boolean;
	expanded: boolean;
	onExpand: () => void;
	hit: string | null;
}) {
	const { e } = useWin();
	const shown = rows.filter((r) => !(r.k && r.k === page.m) && visible(e, r));
	if (shown.length === 0) return null;
	const basic = shown.filter((r) => !ADVANCED.has(r.k));
	const extra = shown.filter((r) => ADVANCED.has(r.k));
	const draw = (r: Row) => <RowView key={rowId(r)} r={r} hit={hit === rowId(r)} />;
	return (
		<section>
			{heading && <h2>{e.L(title)}</h2>}
			<div className="panel">
				<div>
					{basic.map(draw)}
					{extra.length > 0 && (
						<>
							{expanded && <div>{extra.map(draw)}</div>}
							<button type="button" className="more" aria-expanded={expanded} onClick={onExpand}>
								<Icon n="chevron-down" />
								{expanded ? e.L(W2.less) : moreOptions(e, extra.length)}
							</button>
						</>
					)}
				</div>
			</div>
		</section>
	);
}

/** The dock and the edge sliders cannot share one side of the screen. */
export function Alerts({ page }: { page: Page }) {
	const { e, go } = useWin();
	const side = String(e.sv("dock-position"));
	if (!e.sv("dock-enabled") || side === "bottom") return null;
	if (page.id !== "overlays" && page.id !== "dock") return null;
	return (
		<div className="alert">
			<Icon n="triangle-alert" />
			<span>
				{e.L(
					page.id === "overlays"
						? `overlays.dockConflict${cap(side)}`
						: `dock.positionSideWarning${cap(side)}`
				)}
			</span>
			{page.id === "overlays" && (
				<button type="button" onClick={() => go("dock")}>
					{e.L("dock.position")}
				</button>
			)}
		</div>
	);
}
