import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import {
	buildConvertRequestFromOption,
	buildCustomMatcherInputs,
	DEFAULT_PRESET_CATALOG,
	DEFAULT_TOOLBAR_PROFILES,
	matchFormatsForPaths,
	normalizeConverterPathKey
} from "../../converter/formats";
import type {
	ConverterPresetConfig,
	ConverterRuntimeStatus,
	ConverterState,
	ConvertJobResult,
	CoreInstallProgressEvent,
	DonutSides,
	EngineInstallProgressEvent,
	EnginePackInfo,
	FileCategory,
	TargetOption,
	ToolbarProfileState,
	WatchRule,
	WatchRuleStatus
} from "../../converter/types";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import { errorText, useWin } from "./core";

export type Faces = [string[], string[]];

export interface PresetDraft {
	name: string;
	fmt: string;
	/** 0 leaves the quality to the converter. */
	q: number;
	pages: string;
	conflict: string;
	split: "none" | "every" | "parts";
	n: number;
	iso: string;
	vol: string;
	dates: boolean;
	zip: boolean;
}

export interface WatchDraft {
	id: string | null;
	folder: string;
	/** A preset id, or "*" for a typed format. */
	target: string;
	fmt: string;
	out: string;
	sub: boolean;
	move: boolean;
	dates: boolean;
	on: boolean;
	err: string;
}

export interface Job {
	id: string;
	option: TargetOption;
	inputs: string[];
	status: "converting" | "need" | "installing" | "done" | "error";
	fraction: number;
	outputs: string[];
	error: string;
	needsCore: boolean;
	engine: string | null;
}

interface Progress {
	job_id: string;
	kind: string;
	source: string;
	fraction?: number;
}

type Attempt = { ok: true } | { ok: false; error: string };

const EMPTY: ConverterState = { profiles: [], presets: [], recent: [], watch_rules: [] };
export const cleanFormat = (format: string) => format.trim().replace(/^\./, "").toLowerCase();
const sameFaces = (a: Faces, b: Faces) => JSON.stringify(a) === JSON.stringify(b);

const without = <T,>(record: Record<string, T>, id: string) => {
	const next = { ...record };
	delete next[id];
	return next;
};

export function draftOf(id: string, presets: ConverterPresetConfig[]): PresetDraft {
	const saved = presets.find((p) => p.id === id);
	const builtIn = DEFAULT_PRESET_CATALOG[id];
	return {
		name: saved?.name ?? builtIn?.label ?? "",
		fmt: saved?.target_format ?? builtIn?.format ?? "webp",
		q: saved ? (saved.quality ?? 0) : builtIn ? (builtIn.quality ?? 0) : 85,
		pages: saved?.pages ?? "",
		conflict: saved?.conflict || "rename",
		split: saved?.split_every ? "every" : saved?.split_parts ? "parts" : "none",
		n: saved?.split_every || saved?.split_parts || 5,
		iso: saved?.iso_filesystem ?? "",
		vol: saved?.iso_label ?? "",
		dates: Boolean(saved?.keep_dates),
		zip: Boolean(saved?.zip)
	};
}

function useConverterState() {
	const { e, toast } = useWin();
	const cv = useCallback(
		(key: string, ...args: unknown[]) => e.L(`converter.${key}`, ...args),
		[e]
	);

	const [state, setState] = useState<ConverterState>(EMPTY);
	const [core, setCore] = useState<ConverterRuntimeStatus | null>(null);
	const [coreBusy, setCoreBusy] = useState(false);
	const [coreProgress, setCoreProgress] = useState<CoreInstallProgressEvent | null>(null);
	const [coreError, setCoreError] = useState("");
	const [engines, setEngines] = useState<EnginePackInfo[]>([]);
	const [enginesError, setEnginesError] = useState("");
	const [busy, setBusy] = useState<Record<string, "installing" | "removing">>({});
	const [engineProgress, setEngineProgress] = useState<Record<string, EngineInstallProgressEvent>>(
		{}
	);
	const [engineErrors, setEngineErrors] = useState<Record<string, string>>({});
	const [watchStatuses, setWatchStatuses] = useState<WatchRuleStatus[]>([]);

	const [category, setCategory] = useState<FileCategory>("image");
	/** The preset being edited; empty while a new one is written. */
	const [preset, setPreset] = useState("to-jpg");
	const [draft, setDraft] = useState<PresetDraft | null>(null);
	const [presetError, setPresetError] = useState("");
	const [queue, setQueue] = useState<string[]>([]);
	const [job, setJob] = useState<Job | null>(null);
	const [watchDraft, setWatchDraft] = useState<WatchDraft | null>(null);

	const refresh = useCallback(async () => {
		const [status, list] = await Promise.allSettled([
			invoke<ConverterRuntimeStatus>("converter_status"),
			invoke<EnginePackInfo[]>("converter_list_engines")
		]);
		if (status.status === "fulfilled") setCore(status.value);
		setCoreError(status.status === "fulfilled" ? "" : errorText(status.reason));
		if (list.status === "fulfilled") setEngines(list.value);
		setEnginesError(list.status === "fulfilled" ? "" : errorText(list.reason));
		return {
			core: status.status === "fulfilled" ? status.value : null,
			engines: list.status === "fulfilled" ? list.value : null
		};
	}, []);

	const toastRef = useRef(toast);
	toastRef.current = toast;
	const fail = useCallback((error: unknown) => toastRef.current(errorText(error)), []);

	useEffect(() => {
		void refresh();
		invoke<ConverterState>("converter_get_state").then(setState).catch(fail);
		invoke<WatchRuleStatus[]>("converter_get_watch_statuses")
			.then(setWatchStatuses)
			.catch(() => {});
	}, [refresh, fail]);
	useTauriEvent<ConverterState>("converter-state-changed", (next) => next && setState(next));
	useTauriEvent<WatchRuleStatus[]>(
		"converter-watch-status",
		(next) => next && setWatchStatuses(next)
	);
	useTauriEvent<CoreInstallProgressEvent>(
		"converter-core-progress",
		(next) => next && setCoreProgress(next)
	);
	useTauriEvent<EngineInstallProgressEvent>(
		"converter-engine-progress",
		(next) => next && setEngineProgress((prev) => ({ ...prev, [next.id]: next }))
	);

	/* ---------- Names and faces ---------- */
	const nameOf = (id: string) =>
		state.presets.find((p) => p.id === id)?.name || DEFAULT_PRESET_CATALOG[id]?.label || id;
	const profiles = useMemo(
		() =>
			DEFAULT_TOOLBAR_PROFILES.map((def) => {
				const saved = state.profiles.find((p) => p.id === def.id || p.category === def.category);
				const standard: Faces = [def.primaryIds, def.secondaryIds];
				const faces: Faces = saved ? [saved.primary_ids, saved.secondary_ids] : standard;
				return {
					id: def.id,
					category: def.category,
					label: saved?.label || def.label,
					standard,
					faces,
					edited: !sameFaces(faces, standard)
				};
			}),
		[state.profiles]
	);
	const profile = profiles.find((p) => p.category === category) ?? profiles[0];

	const saveProfiles = async (list: ToolbarProfileState[]) => {
		// Shown at once; the saved copy replaces it a moment later.
		setState((prev) => ({ ...prev, profiles: list }));
		try {
			setState(await invoke<ConverterState>("converter_save_profiles", { profiles: list }));
		} catch (error) {
			setState((prev) => ({ ...prev, profiles: state.profiles }));
			fail(error);
		}
	};
	const withFaces = (
		change: (faces: Faces, category: FileCategory) => Faces
	): ToolbarProfileState[] =>
		profiles.flatMap((p) => {
			const [primary, secondary] = change(p.faces, p.category);
			return sameFaces([primary, secondary], p.standard)
				? []
				: [
						{
							id: p.id,
							category: p.category,
							label: p.label,
							primary_ids: primary,
							secondary_ids: secondary
						}
					];
		});
	/** Saves new faces for the chosen category and returns the way back. */
	const putFaces = (faces: Faces) => {
		const before = state.profiles;
		void saveProfiles(withFaces((old, of) => (of === profile.category ? faces : old)));
		return () => void saveProfiles(before);
	};
	const resetFaces = (all: boolean) => {
		const before = state.profiles;
		void saveProfiles(
			all ? [] : withFaces((old, of) => (of === profile.category ? profile.standard : old))
		);
		return () => void saveProfiles(before);
	};

	/* ---------- Presets ---------- */
	const savePresets = async (presets: ConverterPresetConfig[]) =>
		setState(await invoke<ConverterState>("converter_save_presets", { presets }));

	const editPreset = (id: string) => {
		setPreset(id);
		setDraft(null);
		setPresetError("");
	};
	const savePreset = async (): Promise<boolean> => {
		const d = draft ?? draftOf(preset, state.presets);
		const format = cleanFormat(d.fmt);
		if (!format) {
			setPresetError(cv("presets.validationFormatRequired"));
			return false;
		}
		const iso = format === "iso";
		const id = preset || `custom-${Date.now()}`;
		const count = Math.max(d.split === "parts" ? 2 : 1, Math.round(d.n) || 0);
		const next: ConverterPresetConfig = {
			id,
			name: d.name.trim() || format.toUpperCase(),
			target_format: format,
			quality: d.q ? Math.max(1, Math.min(100, Math.round(d.q))) : null,
			pages: d.pages.trim() || null,
			split_every: d.split === "every" ? count : null,
			split_parts: d.split === "parts" ? count : null,
			conflict: d.conflict,
			keep_dates: d.dates,
			zip: d.zip,
			iso_filesystem: iso ? d.iso || null : null,
			iso_label: iso ? d.vol.trim() || null : null
		};
		const before = state.presets;
		try {
			await savePresets(
				before.some((p) => p.id === id)
					? before.map((p) => (p.id === id ? next : p))
					: [...before, next]
			);
		} catch (error) {
			setPresetError(errorText(error));
			return false;
		}
		editPreset(id);
		toast(`${cv("donutEditor.saved")}: ${next.name}`, () => {
			savePresets(before).catch(fail);
			editPreset(DEFAULT_PRESET_CATALOG[id] || before.some((p) => p.id === id) ? id : "to-jpg");
		});
		return true;
	};
	const deletePreset = async (texts: { reset: string; deleted: string }) => {
		const id = preset;
		const { presets, profiles: savedProfiles, watch_rules } = state;
		const target = presets.find((p) => p.id === id);
		if (!target) return;
		const builtIn = Boolean(DEFAULT_PRESET_CATALOG[id]);
		const usedInWatch = !builtIn && watch_rules.some((rule) => rule.preset_id === id);
		try {
			await savePresets(presets.filter((p) => p.id !== id));
			if (!builtIn) {
				// Nothing may keep pointing at a preset that is gone.
				if (savedProfiles.some((p) => [...p.primary_ids, ...p.secondary_ids].includes(id)))
					await saveProfiles(
						withFaces((faces) => faces.map((ids) => ids.filter((x) => x !== id)) as Faces)
					);
				if (usedInWatch)
					await saveWatch(
						watch_rules.map((rule) =>
							rule.preset_id === id
								? {
										...rule,
										preset_id: null,
										target_format: rule.target_format.trim() || target.target_format
									}
								: rule
						)
					);
			}
		} catch (error) {
			setPresetError(errorText(error));
			return;
		}
		editPreset(builtIn ? id : "to-jpg");
		toast(builtIn ? texts.reset : texts.deleted, () => {
			void (async () => {
				try {
					await savePresets(presets);
					if (!builtIn) await saveProfiles(savedProfiles);
					if (usedInWatch) await saveWatch(watch_rules);
					editPreset(id);
				} catch (error) {
					fail(error);
				}
			})();
		});
	};

	/* ---------- Engines ---------- */
	const ensureCore = async (): Promise<Attempt> => {
		if (coreBusy || core?.installing) return { ok: false, error: cv("runtime.installingTitle") };
		setCoreBusy(true);
		setCoreError("");
		setCoreProgress(null);
		try {
			const status = await invoke<ConverterRuntimeStatus>("converter_ensure_core");
			setCore(status);
			await refresh();
			return status.core_installed
				? { ok: true }
				: { ok: false, error: cv("runtime.missingTitle") };
		} catch (error) {
			setCoreError(errorText(error));
			return { ok: false, error: errorText(error) };
		} finally {
			setCoreBusy(false);
		}
	};
	const packName = (id: string) =>
		e.L(`converter.packs.catalog.${id}.name`).replace(/^converter\.packs.*/, id);

	const installPack = async (id: string): Promise<Attempt> => {
		if (busy[id]) return { ok: false, error: cv("packs.installing") };
		setEngineErrors((prev) => without(prev, id));
		setBusy((prev) => ({ ...prev, [id]: "installing" }));
		try {
			if (!core?.core_installed) {
				const ready = await ensureCore();
				if (!ready.ok) {
					setEngineErrors((prev) => ({ ...prev, [id]: ready.error }));
					return ready;
				}
			}
			const pack = await invoke<EnginePackInfo>("converter_install_engine", { id });
			setEngines((prev) =>
				prev.some((p) => p.id === id) ? prev.map((p) => (p.id === id ? pack : p)) : [...prev, pack]
			);
			toast(`${packName(id)}: ${cv("packs.statusInstalled")}`);
			return { ok: true };
		} catch (error) {
			setEngineErrors((prev) => ({ ...prev, [id]: errorText(error) }));
			return { ok: false, error: errorText(error) };
		} finally {
			setBusy((prev) => without(prev, id));
			setEngineProgress((prev) => without(prev, id));
		}
	};
	const removePack = async (id: string) => {
		if (busy[id]) return;
		setEngineErrors((prev) => without(prev, id));
		setBusy((prev) => ({ ...prev, [id]: "removing" }));
		try {
			const pack = await invoke<EnginePackInfo>("converter_remove_engine", { id });
			setEngines((prev) => prev.map((p) => (p.id === id ? pack : p)));
			toast(e.tr("Removed: ", "أُزيلت: ") + packName(id));
		} catch (error) {
			setEngineErrors((prev) => ({ ...prev, [id]: errorText(error) }));
		} finally {
			setBusy((prev) => without(prev, id));
		}
	};

	/* ---------- Quick convert ---------- */
	const matcher = useMemo(() => buildCustomMatcherInputs(state), [state]);
	const targets = useMemo<DonutSides | null>(
		() =>
			queue.length ? matchFormatsForPaths(queue, matcher.profiles, matcher.extraPresets) : null,
		[queue, matcher]
	);
	const active = useRef<string | null>(null);
	const fileProgress = useRef(new Map<string, number>());
	const jobs = useRef(0);

	useTauriEvent<Progress>("converter-progress", (next) => {
		if (!next || next.job_id !== active.current) return;
		const done = next.kind === "file" ? 1 : next.fraction;
		if (typeof done === "number")
			fileProgress.current.set(
				normalizeConverterPathKey(next.source),
				Math.max(0, Math.min(1, done))
			);
		const all = [...fileProgress.current.values()];
		const fraction = all.length ? all.reduce((sum, part) => sum + part, 0) / all.length : 0;
		setJob((prev) =>
			prev?.id === next.job_id && prev.status === "converting" ? { ...prev, fraction } : prev
		);
	});

	const addFiles = (paths: string[]) => {
		setQueue((prev) => [...new Set([...prev, ...paths.filter(Boolean)])]);
		setJob((prev) => (prev?.status === "converting" ? prev : null));
	};
	const cancelJob = () => {
		const id = active.current;
		active.current = null;
		if (id) invoke("converter_cancel", { jobId: id }).catch(() => {});
		setJob(null);
	};
	const removeFile = (path: string | null) => {
		const next = path === null ? [] : queue.filter((file) => file !== path);
		setQueue(next);
		if (!next.length) cancelJob();
	};

	const run = async (option: TargetOption, inputs: string[]) => {
		const id = `settings-${Date.now()}-${++jobs.current}`;
		active.current = id;
		fileProgress.current = new Map(inputs.map((path) => [normalizeConverterPathKey(path), 0]));
		const base: Job = {
			id,
			option,
			inputs,
			status: "converting",
			fraction: 0,
			outputs: [],
			error: "",
			needsCore: false,
			engine: null
		};
		setJob(base);
		const folder = String(e.s["helium-converter-output-folder"]).trim();
		const finish = (next: Partial<Job>) => {
			active.current = null;
			const ended = { ...base, ...next };
			setJob(ended);
			if (ended.status === "need") return;
			emit("converter-job-finished", {
				jobId: id,
				status: ended.status === "done" ? "completed" : "failed",
				targetFormat: option.format,
				targetLabel: option.label,
				inputs,
				outputs: ended.outputs,
				...(ended.error && { error: ended.error })
			}).catch(() => {});
		};
		try {
			const result = await invoke<ConvertJobResult>("converter_convert", {
				req: buildConvertRequestFromOption({
					jobId: id,
					inputs,
					option,
					outputDir: e.s["helium-converter-output-mode"] === "folder" && folder ? folder : null,
					presetsById: matcher.presetsById
				})
			});
			if (active.current !== id) return;
			const outputs = result.files.flatMap((file) => file.outputs ?? []);
			const engine =
				result.missing_engine ||
				result.files.find((file) => file.missing_engine)?.missing_engine ||
				null;
			const failed = result.files.find((file) => file.state.toLowerCase() === "failed");
			if (outputs.length === 0 && engine) finish({ status: "need", engine });
			else if (outputs.length === 0 && failed)
				finish({
					status: "error",
					error: failed.error ? errorText(failed.error) : cv("donut.failedTitle")
				});
			else finish({ status: "done", fraction: 1, outputs });
		} catch (error) {
			if (active.current !== id) return;
			const raw = error instanceof Error ? error.message : String(error);
			if (raw.startsWith("CANCELLED")) {
				active.current = null;
				setJob(null);
			} else if (raw.startsWith("CORE_NOT_INSTALLED"))
				finish({ status: "need", needsCore: true, engine: option.requiredEngine?.trim() || null });
			else if (raw.startsWith("MISSING_ENGINE:"))
				finish({ status: "need", engine: raw.slice("MISSING_ENGINE:".length).trim() });
			else finish({ status: "error", error: errorText(raw) });
		}
	};
	const convert = async (option: TargetOption) => {
		if (!queue.length || job?.status === "converting" || job?.status === "installing") return;
		const inputs = [...queue];
		const latest = await refresh();
		const ready = (latest.core ?? core)?.core_installed ?? false;
		const engine = option.requiredEngine?.trim() || null;
		const pack = (latest.engines ?? engines).find(
			(p) => p.id.toLowerCase() === engine?.toLowerCase()
		);
		const needsEngine = Boolean(engine) && (!pack || pack.status === "notinstalled");
		if (ready && !needsEngine) return run(option, inputs);
		setJob({
			id: "",
			option,
			inputs,
			status: "need",
			fraction: 0,
			outputs: [],
			error: "",
			needsCore: !ready,
			engine: needsEngine ? engine : null
		});
	};
	const installAndConvert = async () => {
		if (job?.status !== "need") return;
		const waiting = job;
		setJob({ ...waiting, status: "installing", error: "" });
		let result: Attempt = waiting.needsCore ? await ensureCore() : { ok: true };
		if (result.ok && waiting.engine) result = await installPack(waiting.engine);
		if (result.ok) await run(waiting.option, waiting.inputs);
		else setJob({ ...waiting, error: result.error });
	};

	/* ---------- Watched folders and history ---------- */
	const saveWatch = async (rules: WatchRule[]) => {
		setWatchStatuses(await invoke<WatchRuleStatus[]>("converter_save_watch_rules", { rules }));
		setState((prev) => ({ ...prev, watch_rules: rules }));
	};
	const putWatch = async (rules: WatchRule[], said?: string) => {
		const before = state.watch_rules;
		try {
			await saveWatch(rules);
			if (said) toast(said, () => void saveWatch(before).catch(fail));
			return true;
		} catch (error) {
			fail(error);
			return false;
		}
	};
	const open = (path: string, revealInFolder: boolean) => {
		if (path.trim()) invoke("converter_open_output", { path, revealInFolder }).catch(fail);
	};
	const clearHistory = async () => {
		try {
			setState(await invoke<ConverterState>("converter_clear_history"));
			toast(e.tr("History cleared", "مُسح السجل"));
		} catch (error) {
			fail(error);
		}
	};

	return {
		cv,
		state,
		nameOf,
		packName,
		profiles,
		profile,
		setCategory,
		putFaces,
		resetFaces,
		preset,
		draft: draft ?? draftOf(preset, state.presets),
		setDraft,
		presetError,
		editPreset,
		savePreset,
		deletePreset,
		core,
		coreBusy: coreBusy || Boolean(core?.installing),
		coreProgress,
		coreError,
		ensureCore,
		engines,
		enginesError,
		engineErrors,
		engineProgress,
		busy,
		refresh,
		installPack,
		removePack,
		queue,
		addFiles,
		removeFile,
		targets,
		job,
		convert,
		cancelJob,
		installAndConvert,
		watchStatuses,
		watchDraft,
		setWatchDraft,
		putWatch,
		open,
		clearHistory,
		fail
	};
}

type Converter = ReturnType<typeof useConverterState>;
const ConverterContext = createContext<Converter | null>(null);

/** Keeps a conversion or a half-written preset alive while the tabs change. */
export function ConverterProvider({ children }: { children: ReactNode }) {
	return (
		<ConverterContext.Provider value={useConverterState()}>{children}</ConverterContext.Provider>
	);
}
export function useConverter(): Converter {
	const value = useContext(ConverterContext);
	if (!value) throw new Error("The converter is only available on its own page");
	return value;
}
