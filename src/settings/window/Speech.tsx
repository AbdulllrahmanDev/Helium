import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import { errorText, Icon, useWin } from "./core";
import { Cell, Size } from "./LocalModel";
import { Select } from "./menu";

interface VoiceStatus {
	ready: boolean;
	downloading: boolean;
	percent: number;
	phase: string;
	error: string | null;
}

const KEY = "helium-voice-model";
const LEVELS = 3;
const MODELS = {
	base: { name: "Whisper Base", mb: 57, speed: 3, accuracy: 1 },
	small: { name: "Whisper Small", mb: 181, speed: 2, accuracy: 2 },
	turbo: { name: "Whisper Large v3 Turbo", mb: 547, speed: 1, accuracy: 3 }
} as const;
type ModelId = keyof typeof MODELS;

const Level = ({ n }: { n: number }) => (
	<span className="mbars" aria-hidden="true">
		{Array.from({ length: LEVELS }, (_, i) => (
			<i key={i} className={i < n ? "on" : ""} />
		))}
	</span>
);

/** Runs a check that answers with text, and shows how long the answer took. */
export function CheckRow({
	command,
	label,
	desc,
	button
}: {
	command: "translator_test_connection" | "voice_test_engine";
	label: string;
	desc: string;
	button: string;
}) {
	const { e } = useWin();
	const [state, setState] = useState<"idle" | "busy" | "ok" | "error">("idle");
	const [text, setText] = useState("");
	const run = async () => {
		setState("busy");
		const started = performance.now();
		try {
			const reply = await invoke<string>(command);
			const seconds = ((performance.now() - started) / 1000).toFixed(1);
			setText(`${reply} · \u2066${seconds} s\u2069`);
			setState("ok");
		} catch (error) {
			setText(errorText(error));
			setState("error");
		}
	};
	return (
		<div className="row">
			<div className="tx1">
				<span className="lb">{label}</span>
				<span className={`ds ${state === "error" ? "warn" : ""}`} role="status">
					{state === "ok" || state === "error" ? text : desc}
				</span>
			</div>
			<div className="ct">
				{state === "ok" && (
					<span className="okc">
						<Icon n="check" />
					</span>
				)}
				<button
					type="button"
					className="btn"
					disabled={state === "busy"}
					onClick={() => void run()}
				>
					{state === "busy" ? e.L("translatorTab.testing") : button}
				</button>
			</div>
		</div>
	);
}

export function AiCheck() {
	const { L } = useWin().e;
	return (
		<CheckRow
			command="translator_test_connection"
			label={L("translatorTab.testConnection")}
			desc={L("translatorTab.testConnectionDesc")}
			button={L("translatorTab.testButton")}
		/>
	);
}

export function VoiceCheck() {
	const { L, tr } = useWin().e;
	return (
		<CheckRow
			command="voice_test_engine"
			label={tr("Test the voice engine", "تجربة محرك الصوت")}
			desc={L("aiSettings.voiceGroqReadyDesc").replace(" above", "").replace(" المضاف أعلاه", "")}
			button={L("aiSettings.voiceTestBtn")}
		/>
	);
}

/** The offline speech model: what each one costs, and downloading or deleting it. */
export function VoiceModel() {
	const { e, set, toast } = useWin();
	const { L, tr } = e;
	const id = (String(e.s[KEY]) in MODELS ? String(e.s[KEY]) : "base") as ModelId;
	const model = MODELS[id];
	const [state, setState] = useState<VoiceStatus | null>(null);
	const [error, setError] = useState("");
	const [confirming, setConfirming] = useState(false);
	const wanted = useRef(id);
	wanted.current = id;
	const refresh = () =>
		invoke<VoiceStatus>("voice_get_status", { model: id })
			.then((next) => wanted.current === id && setState(next))
			.catch((err) => setError(errorText(err)));
	useEffect(() => {
		setState(null);
		setError("");
		setConfirming(false);
		void refresh();
	}, [id]);
	useTauriEvent<VoiceStatus>("voice-download-progress", (next) => {
		if (next.downloading) setState(next);
		else void refresh();
	});

	const run = async (command: string, args?: Record<string, unknown>, done?: string) => {
		setError("");
		setConfirming(false);
		try {
			await invoke(command, args);
			if (done) toast(`${model.name}: ${done}`);
		} catch (err) {
			if (!/cancel/i.test(String(err))) setError(errorText(err));
		}
		void refresh();
	};
	const downloading = Boolean(state?.downloading);
	const percent = Math.round(Math.max(0, Math.min(100, state?.percent ?? 0)));
	const phase =
		state?.phase === "extract"
			? "voiceExtracting"
			: state?.phase === "runtime"
				? "voiceDownloadingRuntime"
				: "voiceDownloadingModel";

	return (
		<div className="mdl">
			<div className="row mtop">
				<div className="tx1">
					<span className="lb">{L("aiSettings.voiceModel")}</span>
					<span className="ds">{L("aiSettings.voiceModelDesc")}</span>
				</div>
				<div className="ct">
					<Select
						value={id}
						items={Object.entries(MODELS).map(([key, m]) => [key, m.name])}
						label={L("aiSettings.voiceModel")}
						disabled={downloading}
						onPick={(next) => set(KEY, next)}
					/>
				</div>
			</div>
			<div className="mgrid three">
				<Cell
					icon={<Icon n="hard-drive" />}
					label={tr("Disk space", "المساحة")}
					value={<Size mb={model.mb} />}
				/>
				<Cell
					icon={<Icon n="timer" />}
					label={tr("Speed", "السرعة")}
					value={
						[tr("Slow", "بطيء"), tr("Balanced", "متوازن"), tr("Fast", "سريع")][model.speed - 1]
					}
				>
					<Level n={model.speed} />
				</Cell>
				<Cell
					icon={<Icon n="target" />}
					label={tr("Accuracy", "الدقة")}
					value={
						[tr("Basic", "أساسية"), tr("Good", "جيدة"), tr("Highest", "الأعلى")][model.accuracy - 1]
					}
				>
					<Level n={model.accuracy} />
				</Cell>
			</div>
			<div className="mact" style={{ marginTop: 12 }}>
				{downloading ? (
					<>
						<div
							className="mprog"
							role="progressbar"
							aria-valuemin={0}
							aria-valuemax={100}
							aria-valuenow={percent}
							aria-label={L(`aiSettings.${phase}`, percent)}
						>
							<i style={{ width: `${percent}%` }} />
						</div>
						<span className="ds">{L(`aiSettings.${phase}`, percent)}</span>
						<button type="button" className="btn" onClick={() => void run("voice_cancel_download")}>
							{tr("Cancel", "إلغاء")}
						</button>
					</>
				) : state?.ready ? (
					<>
						<span className="mok">
							<Icon n="check" />
							{tr("Installed and in use", "مثبّت وقيد الاستخدام")}
						</span>
						{confirming && (
							<button type="button" className="btn" onClick={() => setConfirming(false)}>
								{tr("Keep it", "إبقاء")}
							</button>
						)}
						<button
							type="button"
							className="btn dng"
							onClick={() =>
								confirming
									? void run("voice_delete_model", { model: id }, tr("deleted", "تم الحذف"))
									: setConfirming(true)
							}
						>
							{confirming ? tr("Yes, delete", "نعم، احذف") : L("aiSettings.voiceDeleteModel")}
						</button>
					</>
				) : (
					<button
						type="button"
						className="btn pri"
						disabled={!state}
						onClick={() =>
							void run(
								"voice_download_runtime_and_model",
								{ model: id },
								tr("installed", "تم التثبيت")
							)
						}
					>
						{tr("Download", "تحميل")} · <Size mb={model.mb} />
					</button>
				)}
			</div>
			{(error || state?.error) && <p className="msum warn">{error || state?.error}</p>}
			{state?.ready && !downloading && (
				<CheckRow
					command="voice_test_engine"
					label={tr("Test the voice engine", "تجربة محرك الصوت")}
					desc={L("aiSettings.voiceReadyDesc")}
					button={L("aiSettings.voiceTestBtn")}
				/>
			)}
		</div>
	);
}
