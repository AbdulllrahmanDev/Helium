import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import type { LocalModelCatalogEntry } from "../../types/automations";
import { errorText, Icon, useWin } from "./core";
import { Select } from "./menu";

interface Download {
	runtime_ready: boolean;
	downloading: boolean;
	percent: number;
	total_mb: number;
	error: string | null;
}

const KEY = "helium-translator-local-model-id";
const RUNTIME_MB = 24;
const TIERS = ["light", "balanced", "smart", "pro"];
/** Models that accept images as well as text. */
const readsImages = (id: string) => id.startsWith("gemma");

export const Size = ({ mb }: { mb: number }) => (
	<bdi dir="ltr">{mb < 1024 ? `${mb} MB` : `${(mb / 1024).toFixed(1)} GB`}</bdi>
);
const Gb = ({ n }: { n: number }) => <bdi dir="ltr">{n} GB</bdi>;

export function LocalModel() {
	const { e, set, toast } = useWin();
	const { tr } = e;
	const [models, setModels] = useState<LocalModelCatalogEntry[]>([]);
	const [state, setState] = useState<Download | null>(null);
	/** The model being downloaded, which may not be the one on screen. */
	const [busyId, setBusyId] = useState<string | null>(null);
	const [ram, setRam] = useState<number | null>(null);
	const [error, setError] = useState("");
	const id = String(e.s[KEY]);

	const refresh = useCallback(() => {
		invoke<LocalModelCatalogEntry[]>("translator_list_local_models")
			.then((list) => {
				setModels(list);
			})
			.catch((err) => setError(errorText(err)));
		invoke<Download>("translator_get_local_status")
			.then(setState)
			.catch(() => {});
	}, []);
	useEffect(() => {
		refresh();
		invoke<number>("get_total_ram_gb")
			.then(setRam)
			.catch(() => {});
	}, [refresh]);
	useTauriEvent<Download>("translator-download-progress", (next) => {
		setState(next);
		if (!next.downloading) {
			setBusyId(null);
			refresh();
		}
	});

	const model = models.find((m) => m.id === id) ?? models.find((m) => m.active) ?? models[0];
	if (!model) return error ? <p className="msum warn">{error}</p> : null;

	const downloading = Boolean(state?.downloading);
	const here = downloading && (busyId === null || busyId === model.id);
	const needsRuntime = state?.runtime_ready === false;
	const tier = Math.max(0, TIERS.indexOf(model.tier));
	const fit =
		ram === null ? null : ram < model.min_ram_gb ? 2 : ram < model.recommended_ram_gb ? 1 : 0;
	const images = readsImages(model.id);
	const percent = Math.round(state?.percent ?? 0);

	const get = async () => {
		setError("");
		setBusyId(model.id);
		try {
			await invoke("translator_start_download");
			toast(`${model.name}: ${tr("installed", "تم التثبيت")}`);
		} catch (err) {
			if (!/cancel/i.test(String(err))) setError(errorText(err));
		} finally {
			setBusyId(null);
			refresh();
		}
	};
	const remove = async () => {
		setError("");
		try {
			await invoke("translator_delete_local_model");
			toast(`${model.name}: ${tr("deleted", "تم الحذف")}`);
		} catch (err) {
			setError(errorText(err));
		}
		refresh();
	};

	return (
		<div id="mdl">
			<div className="row mtop">
				<div className="tx1">
					<span className="lb">{tr("Local model", "الموديل المحلي")}</span>
					<span className="ds">
						{tr("Runs on your PC, without internet", "يعمل على جهازك بدون إنترنت")}
					</span>
				</div>
				<div className="ct">
					<Select
						value={model.id}
						items={models.map((m) => [m.id, m.name])}
						label={tr("Local model", "الموديل المحلي")}
						// The download always belongs to the chosen model, so it stays put meanwhile.
						disabled={downloading}
						onPick={(next) => {
							setError("");
							set(KEY, next);
						}}
					/>
				</div>
			</div>
			<p className="msum">{tr(model.summary_en, model.summary_ar)}</p>
			<div className="mgrid">
				<Cell
					icon={<Icon n="hard-drive" />}
					label={tr("Disk space", "المساحة")}
					value={<Size mb={model.approx_mb} />}
				/>
				<Cell
					icon={<Icon n="memory-stick" />}
					label={tr("Memory (RAM)", "الرام")}
					value={
						e.lang === "ar" ? (
							<>
								<Gb n={model.min_ram_gb} /> على الأقل
							</>
						) : (
							<>
								<Gb n={model.min_ram_gb} /> or more
							</>
						)
					}
				>
					{model.recommended_ram_gb > model.min_ram_gb && (
						<small>
							{e.lang === "ar" ? (
								<>
									الأنسب <Gb n={model.recommended_ram_gb} />
								</>
							) : (
								<>
									<Gb n={model.recommended_ram_gb} /> recommended
								</>
							)}
						</small>
					)}
				</Cell>
				<Cell
					icon={
						<svg
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth="2"
							strokeLinecap="round"
							strokeLinejoin="round"
							aria-hidden="true"
						>
							<path d="M12 3l1.9 5.6a2 2 0 0 0 1.3 1.3L21 12l-5.8 2.1a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.6a2 2 0 0 0-1.3-1.3L3 12l5.8-2.1a2 2 0 0 0 1.3-1.3z" />
						</svg>
					}
					label={tr("Capability", "القدرات")}
					value={
						[
							tr("Light tasks", "مهام خفيفة"),
							tr("Balanced", "متوازنة"),
							tr("Advanced", "متقدمة"),
							tr("Professional", "احترافية")
						][tier]
					}
				>
					<span className="mbars" aria-hidden="true">
						{TIERS.map((name, i) => (
							<i key={name} className={i <= tier ? "on" : ""} />
						))}
					</span>
				</Cell>
				<Cell
					icon={<Icon n={images ? "image" : "text"} />}
					label={tr("Images", "الصور")}
					value={images ? tr("Can read images", "يقرأ الصور") : tr("Text only", "نصي فقط")}
				>
					<small>
						{images
							? tr("Can’t create them", "لا ينشئ صورًا")
							: tr("Can’t read or create images", "لا يقرأ الصور ولا ينشئها")}
					</small>
				</Cell>
			</div>
			{fit !== null && ram !== null && (
				<p className={`mfit f${fit}`}>
					<Icon n={fit ? "triangle-alert" : "check"} />
					<span>
						{
							[
								tr(`Suits your PC (${ram} GB RAM)`, `مناسب لجهازك (رام \u2066${ram} GB\u2069)`),
								tr(
									`Works on your PC (${ram} GB RAM), but may be slow`,
									`يعمل على جهازك (رام \u2066${ram} GB\u2069) لكن قد يكون بطيئًا`
								),
								tr(
									`Needs more memory than your PC has (${ram} GB)`,
									`يحتاج رام أكبر من الموجودة في جهازك (\u2066${ram} GB\u2069)`
								)
							][fit]
						}
					</span>
				</p>
			)}
			<div className="mact">
				{here ? (
					<>
						<div
							className="mprog"
							role="progressbar"
							aria-valuemin={0}
							aria-valuemax={100}
							aria-valuenow={percent}
							aria-label={`${tr("Downloading", "جارٍ التحميل")} ${model.name}`}
						>
							<i style={{ width: `${percent}%` }} />
						</div>
						<span className="mpc">
							<bdi>{percent}%</bdi>
						</span>
						<button
							type="button"
							className="btn"
							onClick={() => void invoke("translator_cancel_download").catch(() => {})}
						>
							{tr("Cancel", "إلغاء")}
						</button>
					</>
				) : model.downloaded && !needsRuntime ? (
					<>
						<span className="mok">
							<Icon n="check" />
							{tr("Installed and in use", "مثبّت وقيد الاستخدام")}
						</span>
						<button type="button" className="btn dng" onClick={() => void remove()}>
							{tr("Delete model", "حذف الموديل")}
						</button>
					</>
				) : (
					<>
						<button
							type="button"
							className={`btn ${fit === 2 ? "" : "pri"}`}
							disabled={downloading}
							onClick={() => void get()}
						>
							{tr("Download", "تحميل")} ·{" "}
							<Size
								mb={(model.downloaded ? 0 : model.approx_mb) + (needsRuntime ? RUNTIME_MB : 0)}
							/>
						</button>
						<span className="ds">
							{error ||
								(needsRuntime ? tr("Includes the engine that runs it", "يشمل أدوات التشغيل") : "")}
						</span>
					</>
				)}
			</div>
		</div>
	);
}

export function Cell({
	icon,
	label,
	value,
	children
}: {
	icon: React.ReactNode;
	label: string;
	value: React.ReactNode;
	children?: React.ReactNode;
}) {
	return (
		<div className="mst">
			{icon}
			<div>
				<small>{label}</small>
				<b>{value}</b>
				{children}
			</div>
		</div>
	);
}
