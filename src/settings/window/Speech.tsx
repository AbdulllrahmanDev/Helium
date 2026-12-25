import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import { errorText, Icon, useWin } from "./core";
import { Cell, Size } from "./LocalModel";
import { Select } from "./menu";
import { VOICE_MODELS, voiceModelId, voiceModelNote, type VoiceModelInfo } from "../voiceModels";

interface VoiceStatus {
	ready: boolean;
	runtime_ready: boolean;
	active_model: string;
	measured_ms: number | null;
	measuring: boolean;
	downloading: boolean;
	percent: number;
	phase: string;
	error: string | null;
}

const KEY = "helium-voice-model";
const LEVELS = 3;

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
	const id = voiceModelId(e.s[KEY]);
	const model: VoiceModelInfo = VOICE_MODELS[id];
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
	const phaseText =
		state?.phase === "verify"
			? tr("Checking the file…", "جارٍ التأكد من سلامة الملف…")
			: L(`aiSettings.${phase}`, percent);

	const note = state && !downloading ? voiceModelNote(id, state) : null;
	const active = VOICE_MODELS[voiceModelId(state?.active_model)].name;
	const seconds = ((state?.measured_ms ?? 0) / 1000).toFixed(1);
	const lighter = VOICE_MODELS[model.arabic && id !== "small-egy" ? "small-egy" : "base"].name;
	const noteText = note && {
		missing: tr(
			`Until you download it, dictation uses ${active}.`,
			`لحد ما تحمّله، الإملاء شغّال بـ ${active}.`
		),
		measuring:
			state?.active_model === id
				? tr("Checking how fast this model is on your computer…", "جارٍ قياس سرعة الموديل على جهازك…")
				: tr(
						`Checking how fast this model is on your computer. Until then dictation uses ${active}.`,
						`جارٍ قياس سرعة الموديل على جهازك. لحد ما يخلص، الإملاء شغّال بـ ${active}.`
					),
		unmeasured: tr(
			`This model's speed is not known yet, so dictation uses ${active}. Run the test below to check it.`,
			`سرعة الموديل لسه ما اتقاستش، فالإملاء شغّال بـ ${active}. شغّل التجربة تحت لقياسها.`
		),
		slow: tr(
			`This model is too slow for live text on your computer (${seconds} s for 3 s of speech), so dictation uses ${active}.`,
			`الموديل ده أبطأ من الكتابة الفورية على جهازك (${seconds} ث لكل 3 ث كلام)، فالإملاء شغّال بـ ${active}.`
		),
		"slow-alone": tr(
			`This model is slow on your computer (${seconds} s for 3 s of speech), so text will lag.${id === "base" ? "" : ` Download ${lighter} for faster text.`}`,
			`الموديل ده بطيء على جهازك (${seconds} ث لكل 3 ث كلام) فالنص هيتأخر.${id === "base" ? "" : ` حمّل ${lighter} لنتيجة أسرع.`}`
		)
	}[note];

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
						items={Object.entries(VOICE_MODELS).map(([key, m]) => [key, m.name])}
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
			{model.arabic && (
				<p className="msum" style={{ marginTop: 10 }}>
					{tr(
						"Trained on Arabic speech with English words in it. Published by independent developers, not OpenAI.",
						"متدرّب على كلام عربي فيه كلمات إنجليزي. ناشره مطوّرون مستقلون، مش OpenAI."
					)}{" "}
					{model.speed === 1 &&
						tr(
							"It needs a strong processor to keep up with live text.",
							"محتاج معالج قوي عشان يلحق الكتابة الفورية."
						)}
				</p>
			)}
			<div className="mact" style={{ marginTop: 12 }}>
				{downloading ? (
					<>
						<div
							className="mprog"
							role="progressbar"
							aria-valuemin={0}
							aria-valuemax={100}
							aria-valuenow={percent}
							aria-label={phaseText}
						>
							<i style={{ width: `${percent}%` }} />
						</div>
						<span className="ds">{phaseText}</span>
						<button type="button" className="btn" onClick={() => void run("voice_cancel_download")}>
							{tr("Cancel", "إلغاء")}
						</button>
					</>
				) : state?.ready ? (
					<>
						<span className="mok">
							<Icon n="check" />
							{state.active_model === id
								? tr("Installed and in use", "مثبّت وقيد الاستخدام")
								: tr("Installed", "مثبّت")}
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
			{noteText && (
				<p className={`msum ${note === "measuring" || note === "missing" ? "" : "warn"}`} style={{ marginTop: 10 }} role="status">
					{noteText}
				</p>
			)}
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
