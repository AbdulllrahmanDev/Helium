import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
	type ReactNode
} from "react";
import { invoke } from "@tauri-apps/api/core";
import type { MeetingAiStatus } from "../../components/MeetingAiPanel";
import type { ScreenRecordSources, ScreenRecordStatus } from "../../components/ScreenRecorderPanel";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import { errorText, Icon, useWin } from "./core";
import { Select, type Item } from "./menu";

/* Preview, start button and clock sit together at the top, then what to record.
   While it records, those choices are locked. */

interface Recorder {
	busy: boolean;
	mode: "monitor" | "window";
	items: Item[];
	target: string;
	setTarget: (id: string) => void;
	refresh: () => Promise<void>;
	status: ScreenRecordStatus | null;
	image: string | null;
	previewFailed: boolean;
	toggle: () => Promise<void>;
}
const RecorderContext = createContext<Recorder | null>(null);
/** Null on every page but the recording one. */
export const useRecorder = () => useContext(RecorderContext);

const time = (ms: number) => {
	const seconds = Math.max(0, Math.floor(ms / 1000));
	return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
};

export function RecorderProvider({ children }: { children: ReactNode }) {
	const { e, toast } = useWin();
	const { L } = e;
	const mode = e.s["helium-screen-rec-mode"] === "window" ? "window" : "monitor";
	const [sources, setSources] = useState<ScreenRecordSources | null>(null);
	const [chosen, setChosen] = useState<{ monitor: string; window: string }>({
		monitor: "",
		window: ""
	});
	const [status, setStatus] = useState<ScreenRecordStatus | null>(null);
	const [image, setImage] = useState<string | null>(null);
	const [previewFailed, setPreviewFailed] = useState(false);
	const loading = useRef(false);

	const refresh = useCallback(async () => {
		const next = await invoke<ScreenRecordSources>("screen_recorder_list_sources");
		setSources(next);
	}, []);
	const toastRef = useRef(toast);
	toastRef.current = toast;
	useEffect(() => {
		refresh().catch((error) => toastRef.current(errorText(error)));
		invoke<ScreenRecordStatus>("screen_recorder_status")
			.then(setStatus)
			.catch(() => {});
	}, [refresh]);
	useTauriEvent<ScreenRecordStatus>("screen-recorder-status", (next) => {
		if (!next) return;
		setStatus(next);
		if (next.error) toast(errorText(next.error));
	});

	const items: Item[] =
		mode === "monitor"
			? (sources?.monitors ?? []).map((m) => [
					String(m.index),
					e.tr(
						`Display ${m.index + 1} (${m.width}×${m.height})`,
						`الشاشة ${m.index + 1} \u2066(${m.width}×${m.height})\u2069`
					)
				])
			: (sources?.windows ?? []).map((w) => [String(w.hwnd), w.title]);
	const primary = String(sources?.monitors.find((m) => m.is_primary)?.index ?? items[0]?.[0] ?? "");
	const target = items.some(([id]) => id === chosen[mode])
		? chosen[mode]
		: mode === "monitor"
			? primary
			: (items[0]?.[0] ?? "");

	useEffect(() => {
		let active = true;
		setImage(null);
		setPreviewFailed(false);
		const load = async () => {
			if (loading.current || !target || document.hidden) return;
			loading.current = true;
			try {
				const url = await invoke<string>("screen_recorder_preview", {
					mode,
					monitorIndex: mode === "monitor" ? Number(target) : null,
					windowHwnd: mode === "window" ? Number(target) : null
				});
				if (active) {
					setImage(url);
					setPreviewFailed(false);
				}
			} catch {
				if (active) setPreviewFailed(true);
			} finally {
				loading.current = false;
			}
		};
		void load();
		const timer = window.setInterval(() => void load(), 1500);
		return () => {
			active = false;
			window.clearInterval(timer);
		};
	}, [mode, target]);

	const toggle = async () => {
		try {
			if (status?.recording) {
				setStatus(await invoke<ScreenRecordStatus>("screen_recorder_stop"));
				toast(
					e.tr(
						"Recording saved in Videos/Helium Recordings",
						"حُفظ التسجيل في Videos/Helium Recordings"
					)
				);
				return;
			}
			if (sources && !sources.ffmpeg_available) return toast(L("notch.recEngineMissing"));
			setStatus(
				await invoke<ScreenRecordStatus>("screen_recorder_start", {
					req: {
						mode,
						monitor_index: mode === "monitor" ? Number(target) : null,
						window_title:
							mode === "window" ? (items.find(([id]) => id === target)?.[1] ?? null) : null,
						window_hwnd: mode === "window" ? Number(target) : null,
						fps: Number(e.s["helium-screen-rec-fps"]) || 60,
						include_system_audio: Boolean(e.s["helium-screen-rec-system-audio"]),
						include_mic: Boolean(e.s["helium-screen-rec-mic"])
					}
				})
			);
		} catch (error) {
			toast(errorText(error));
		}
	};

	return (
		<RecorderContext.Provider
			value={{
				busy: Boolean(status?.recording || status?.finalizing),
				mode,
				items,
				target,
				setTarget: (id) => setChosen((prev) => ({ ...prev, [mode]: id })),
				refresh,
				status,
				image,
				previewFailed,
				toggle
			}}
		>
			{children}
		</RecorderContext.Provider>
	);
}

export function RecorderBox() {
	const { e } = useWin();
	const { L, tr } = e;
	const rec = useRecorder();
	if (!rec) return null;
	const on = Boolean(rec.status?.recording);
	const saving = Boolean(rec.status?.finalizing);
	const name = rec.items.find(([id]) => id === rec.target)?.[1] ?? "";
	return (
		<div className={`recb ${on ? "on" : ""}`} id="recb">
			<div className="recv" role="img" aria-label={`${L("notch.recPreviewTitle")}: ${name}`}>
				{rec.image ? (
					<img src={rec.image} alt="" />
				) : (
					<p>{L(rec.previewFailed ? "notch.recPreviewUnavailable" : "notch.recPreviewLoading")}</p>
				)}
			</div>
			<div className="recf">
				<div className="gr">
					<strong>
						{on ? (
							<>
								<span className="rd" />
								<bdi role="timer">{time(rec.status?.elapsed_ms ?? 0)}</bdi>
							</>
						) : (
							L("notch.recPreviewTitle")
						)}
					</strong>
					<span className="ds">
						<span className="nmx">{name}</span>
						<bdi>{String(e.s["helium-screen-rec-fps"])} FPS</bdi>
						{(
							[
								["system-audio", "volume-2", "volume-x", "notch.recSystemAudio"],
								["mic", "mic", "mic-off", "notch.recMic"]
							] as const
						).map(([key, yes, no, label]) => {
							const active = Boolean(e.s[`helium-screen-rec-${key}`]);
							const text = `${L(label)}: ${active ? tr("on", "مفعّل") : tr("off", "متوقف")}`;
							return (
								<span key={key} role="img" aria-label={text} title={text}>
									<Icon n={active ? yes : no} />
								</span>
							);
						})}
					</span>
				</div>
				<button
					type="button"
					className={`btn wi ${on ? "stopb" : "pri"}`}
					disabled={saving || (!on && !rec.target)}
					onClick={() => void rec.toggle()}
				>
					{!saving && <Icon n={on ? "square" : "video"} />}
					{L(saving ? "notch.recFinalizing" : on ? "notch.recStopBtn" : "notch.recStartBtn")}
				</button>
			</div>
		</div>
	);
}

export function RecorderTarget() {
	const { e, toast } = useWin();
	const rec = useRecorder();
	const [spinning, setSpinning] = useState(false);
	if (!rec) return null;
	const label = e.L("notch.recRefreshSources");
	return (
		<>
			<button
				type="button"
				className={`btn sq ${spinning ? "spin" : ""}`}
				aria-label={label}
				title={label}
				disabled={rec.busy}
				onClick={() => {
					setSpinning(true);
					window.setTimeout(() => setSpinning(false), 700);
					rec.refresh().catch((error) => toast(errorText(error)));
				}}
			>
				<Icon n="rotate-cw" />
			</button>
			<Select
				value={rec.target}
				items={rec.items}
				label={e.L("notch.recSourceTarget")}
				disabled={rec.busy || rec.items.length === 0}
				onPick={rec.setTarget}
			/>
		</>
	);
}

export function MeetingRow() {
	const { e, toast } = useWin();
	const [active, setActive] = useState(false);
	const read = (status: MeetingAiStatus) =>
		setActive(status.active || status.phase === "running" || status.phase === "starting");
	useEffect(() => {
		invoke<MeetingAiStatus>("meeting_ai_status")
			.then(read)
			.catch(() => {});
	}, []);
	useTauriEvent<MeetingAiStatus>("meeting-ai-status", (status) => status && read(status));
	const stop = () =>
		invoke<MeetingAiStatus>("meeting_ai_stop")
			.then((status) => {
				read(status);
				toast(e.L("notch.meetingStatusIdle"));
			})
			.catch((error) => toast(errorText(error)));
	return (
		<div className="row">
			<div className="tx1">
				<span className="lb">{e.L("notch.meetingStatusLabel")}</span>
				<span className="ds">
					{e.L(active ? "notch.meetingStatusActive" : "notch.meetingStatusIdle")}
				</span>
			</div>
			<div className="ct">
				{active && (
					<button type="button" className="btn wi" onClick={() => void stop()}>
						<Icon n="square" />
						{e.L("notch.meetingStopBtn")}
					</button>
				)}
			</div>
		</div>
	);
}
