import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useI18n } from "../../i18n";

export interface VortexQualityOption {
	height: number;
	label: string;
	quality_id: string;
	fps: number | null;
	size_str: string;
}

export interface VortexMediaInfo {
	title: string;
	uploader: string;
	duration: number | null;
	duration_str: string;
	webpage_url: string;
	source: string;
	thumbnail_data_url: string | null;
	qualities: VortexQualityOption[];
	ffmpeg_available: boolean;
}

export interface VortexSearchItem {
	id: string;
	title: string;
	url: string;
	uploader: string;
	duration: number | null;
	duration_str: string;
	source: string;
}

export type VortexProbeResult =
	| { kind: "media"; media: VortexMediaInfo }
	| { kind: "search"; query: string; items: VortexSearchItem[] };

export interface VortexProgressEvent {
	stage: string;
	percent: number;
	downloaded: number;
	total: number;
	speed_str: string;
	eta_str: string;
}

export interface VortexDownloadResult {
	filepath: string;
	filename: string;
	filesize: number;
	filesize_str: string;
	media_type: string;
	quality: string;
	title: string;
	source_url?: string;
}

const HISTORY_STORAGE_KEY = "helium-vortex-history";

function loadHistory(): VortexDownloadResult[] {
	try {
		const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
	} catch {
		return [];
	}
}

function defaultMediaType(): "video" | "audio" {
	return localStorage.getItem("helium-vortex-default-type") === "audio" ? "audio" : "video";
}

function defaultQualityFor(type: "video" | "audio"): string {
	if (type === "audio") {
		return localStorage.getItem("helium-vortex-default-audio-quality") || "high";
	}
	return localStorage.getItem("helium-vortex-default-video-quality") || "high";
}

export function useVortexDownloader({
	windowLabel,
	onAutoAddToShelf
}: {
	windowLabel: string;
	onAutoAddToShelf?: (filepath: string) => void;
}) {
	const { t } = useI18n();
	const [query, setQuery] = useState("");
	const [probing, setProbing] = useState(false);
	const [probeResult, setProbeResult] = useState<VortexProbeResult | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [mediaType, setMediaTypeState] = useState<"video" | "audio">(defaultMediaType);
	const [format, setFormat] = useState<string>(() =>
		defaultMediaType() === "audio" ? "mp3" : "mp4"
	);
	const [quality, setQuality] = useState<string>(() => defaultQualityFor(defaultMediaType()));
	const [downloading, setDownloading] = useState(false);
	const [paused, setPaused] = useState(false);
	const [progress, setProgress] = useState<VortexProgressEvent | null>(null);
	const [toolStatus, setToolStatus] = useState<string | null>(null);
	const [completed, setCompleted] = useState<VortexDownloadResult | null>(null);
	const [history, setHistory] = useState<VortexDownloadResult[]>(loadHistory);
	const [missingPaths, setMissingPaths] = useState<Record<string, boolean>>({});
	const [missingNoticeItem, setMissingNoticeItem] = useState<VortexDownloadResult | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [activeTitle, setActiveTitle] = useState<string>("");
	const activeParamsRef = useRef<{
		url: string;
		titleHint: string;
		mediaType: "video" | "audio";
		quality: string;
	} | null>(null);
	// Identifies the current download, so a stopped one that settles late can't
	// overwrite the state of the one that replaced it.
	const runIdRef = useRef(0);
	const progressStateRef = useRef<{ maxPct: number; phase: 0 | 1 }>({
		maxPct: 0,
		phase: 0
	});

	const setMediaType = useCallback((nextType: "video" | "audio") => {
		setMediaTypeState(nextType);
		setFormat(nextType === "audio" ? "mp3" : "mp4");
		setQuality(defaultQualityFor(nextType));
	}, []);

	const checkHistoryFiles = useCallback(async (items: VortexDownloadResult[]) => {
		if (items.length === 0) return;
		try {
			const paths = items.map((i) => i.filepath);
			const existsList = await invoke<boolean[]>("vortex_check_files_exist", { paths });
			const nextMissing: Record<string, boolean> = {};
			paths.forEach((p, idx) => {
				if (!existsList[idx]) nextMissing[p] = true;
			});
			setMissingPaths(nextMissing);
		} catch {}
	}, []);

	useEffect(() => {
		if (windowLabel !== "main") return;
		void checkHistoryFiles(history);
	}, [windowLabel, history, checkHistoryFiles]);

	useEffect(() => {
		if (windowLabel !== "main") return;
		const unsubProg = listen<VortexProgressEvent>("vortex-progress", (e) => {
			if (!e.payload) return;
			const incoming = e.payload;
			const state = progressStateRef.current;

			if (incoming.stage === "preparing") {
				setProgress({ ...incoming, percent: state.maxPct });
				return;
			}
			if (incoming.stage === "processing") {
				state.maxPct = Math.max(state.maxPct, 99);
				setProgress({ ...incoming, percent: state.maxPct });
				return;
			}

			// Detect video -> audio stream transition (yt-dlp resets % from ~100 back to 0).
			if (state.phase === 0 && state.maxPct >= 82 && incoming.percent < 25) {
				state.phase = 1;
			}
			const isAudio = activeParamsRef.current?.mediaType === "audio";
			const mapped =
				state.phase === 0
					? incoming.percent * (isAudio ? 0.96 : 0.88)
					: 88 + incoming.percent * 0.1;

			const smoothPct = Math.min(98, Math.max(state.maxPct, mapped));
			state.maxPct = smoothPct;
			setProgress({ ...incoming, percent: smoothPct });
		});
		const unsubStatus = listen<{ stage: string; message: string }>("vortex-status", (e) => {
			if (e.payload?.stage === "downloading_tool") {
				setToolStatus(t.vortexPanel.downloadingTool);
			} else if (e.payload?.stage === "ready") {
				setToolStatus(null);
			}
		});
		return () => {
			void unsubProg.then((f) => f());
			void unsubStatus.then((f) => f());
		};
	}, [windowLabel, t.vortexPanel.downloadingTool]);

	const showNotice = useCallback((msg: string) => {
		setNotice(msg);
		window.setTimeout(() => {
			setNotice((prev) => (prev === msg ? null : prev));
		}, 2400);
	}, []);

	const probe = useCallback(
		async (overrideQuery?: string) => {
			const target = (overrideQuery ?? query).trim();
			if (!target || probing || downloading) return;
			if (overrideQuery !== undefined) setQuery(overrideQuery);
			setProbing(true);
			setError(null);
			setCompleted(null);
			setMissingNoticeItem(null);
			try {
				const res = await invoke<VortexProbeResult>("vortex_probe", { query: target });
				setProbeResult(res);
				if (res.kind === "media") {
					const defType = defaultMediaType();
					setMediaTypeState(defType);
					setFormat(defType === "audio" ? "mp3" : "mp4");
					setQuality(defaultQualityFor(defType));
				}
			} catch (e: unknown) {
				setError(typeof e === "string" ? e : t.vortexPanel.errorGeneric);
			} finally {
				setProbing(false);
				setToolStatus(null);
			}
		},
		[query, probing, downloading, t.vortexPanel.errorGeneric]
	);

	const startDownload = useCallback(
		async (
			overrideUrl?: string,
			titleHint?: string,
			overrideType?: "video" | "audio",
			overrideQuality?: string
		) => {
			if (downloading) return;
			const targetUrl =
				overrideUrl ??
				(probeResult?.kind === "media" ? probeResult.media.webpage_url : query.trim());
			if (!targetUrl.startsWith("http://") && !targetUrl.startsWith("https://")) return;

			const activeType = overrideType ?? mediaType;
			const activeQuality = overrideQuality ?? quality;
			const resolvedTitle =
				titleHint ??
				(probeResult?.kind === "media" ? probeResult.media.title : targetUrl);

			const runId = ++runIdRef.current;
			const isCurrent = () => runIdRef.current === runId;
			setDownloading(true);
			setPaused(false);
			setError(null);
			setCompleted(null);
			setMissingNoticeItem(null);
			setActiveTitle(resolvedTitle);
			const isResuming =
				activeParamsRef.current?.url === targetUrl && progressStateRef.current.maxPct > 0;
			if (!isResuming) {
				progressStateRef.current = { maxPct: 0, phase: 0 };
			}
			activeParamsRef.current = {
				url: targetUrl,
				titleHint: resolvedTitle,
				mediaType: activeType,
				quality: activeQuality
			};
			setProgress((prev) =>
				prev && isResuming
					? prev
					: {
							stage: "preparing",
							percent: 0,
							downloaded: 0,
							total: 0,
							speed_str: "",
							eta_str: ""
						}
			);

			try {
				const res = await invoke<VortexDownloadResult>("vortex_download", {
					input: {
						url: targetUrl,
						media_type: activeType,
						quality: activeQuality,
						format,
						title_hint: resolvedTitle
					}
				});
				if (isCurrent()) {
					activeParamsRef.current = null;
					setPaused(false);
					setCompleted(res);
				}
				setHistory((prev) => {
					const next = [res, ...prev.filter((item) => item.filepath !== res.filepath)].slice(0, 8);
					try {
						localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
					} catch {}
					return next;
				});
				if (localStorage.getItem("helium-vortex-auto-shelf") === "true") {
					onAutoAddToShelf?.(res.filepath);
				}
			} catch (e: unknown) {
				// Pause and cancel retire the run first, so what is left is a real failure.
				if (isCurrent()) {
					setError(typeof e === "string" ? e : t.vortexPanel.errorGeneric);
				}
			} finally {
				if (isCurrent()) {
					setDownloading(false);
					setToolStatus(null);
				}
			}
		},
		[downloading, probeResult, query, mediaType, quality, format, onAutoAddToShelf, t.vortexPanel.errorGeneric]
	);

	const copyToDesktop = useCallback(
		async (item: VortexDownloadResult) => {
			try {
				await invoke<string>("vortex_copy_to_desktop", { path: item.filepath });
				setMissingNoticeItem(null);
				showNotice(t.vortexPanel.copiedToDesktop);
			} catch (e: unknown) {
				const msg = typeof e === "string" ? e : "";
				if (msg === "FILE_MISSING") {
					setMissingPaths((prev) => ({ ...prev, [item.filepath]: true }));
					setMissingNoticeItem(item);
				} else {
					setError(msg || t.vortexPanel.errorGeneric);
				}
			}
		},
		[showNotice, t.vortexPanel.copiedToDesktop, t.vortexPanel.errorGeneric]
	);

	const redownloadItem = useCallback(
		async (item: VortexDownloadResult) => {
			if (!item.source_url) return;
			setMissingNoticeItem(null);
			const type = item.media_type === "audio" ? "audio" : "video";
			await startDownload(item.source_url, item.title, type, item.quality || "high");
		},
		[startDownload]
	);

	const pauseDownload = useCallback(async () => {
		runIdRef.current += 1;
		setToolStatus(null);
		setPaused(true);
		setDownloading(false);
		await invoke("vortex_pause").catch(() => {});
	}, []);

	const resumeDownload = useCallback(async () => {
		const params = activeParamsRef.current;
		if (!params) return;
		await startDownload(params.url, params.titleHint, params.mediaType, params.quality);
	}, [startDownload]);

	const cancelDownload = useCallback(async () => {
		runIdRef.current += 1;
		setToolStatus(null);
		activeParamsRef.current = null;
		progressStateRef.current = { maxPct: 0, phase: 0 };
		setPaused(false);
		setDownloading(false);
		setProgress(null);
		await invoke("vortex_cancel").catch(() => {});
	}, []);

	const resetToIdle = useCallback(() => {
		setCompleted(null);
		setProbeResult(null);
		setError(null);
		setMissingNoticeItem(null);
		setQuery("");
	}, []);

	const openFile = useCallback(
		async (path: string, fallbackItem?: VortexDownloadResult) => {
			try {
				await invoke("vortex_open_file", { path });
			} catch {
				setMissingPaths((prev) => ({ ...prev, [path]: true }));
				if (fallbackItem) setMissingNoticeItem(fallbackItem);
			}
		},
		[]
	);

	const revealFile = useCallback(
		async (path: string, fallbackItem?: VortexDownloadResult) => {
			try {
				await invoke("vortex_reveal", { path });
			} catch {
				setMissingPaths((prev) => ({ ...prev, [path]: true }));
				if (fallbackItem) setMissingNoticeItem(fallbackItem);
			}
		},
		[]
	);

	const openDownloadsFolder = useCallback(async () => {
		try {
			const dir = await invoke<string>("vortex_get_download_dir");
			await invoke("vortex_reveal", { path: dir });
		} catch {}
	}, []);

	const selectHistoryItem = useCallback((item: VortexDownloadResult) => {
		setError(null);
		setMissingNoticeItem(null);
		setCompleted(item);
	}, []);

	const removeHistoryItems = useCallback((filepaths: string[]) => {
		if (filepaths.length === 0) return;
		const set = new Set(filepaths);
		setHistory((prev) => {
			const next = prev.filter((item) => !set.has(item.filepath));
			try {
				localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
			} catch {}
			return next;
		});
		setCompleted((prev) => (prev && set.has(prev.filepath) ? null : prev));
	}, []);

	return {
		query,
		setQuery,
		probing,
		probeResult,
		error,
		mediaType,
		setMediaType,
		format,
		setFormat,
		quality,
		setQuality,
		downloading,
		paused,
		progress,
		toolStatus,
		completed,
		history,
		missingPaths,
		missingNoticeItem,
		dismissMissingNotice: () => setMissingNoticeItem(null),
		notice,
		activeTitle,
		probe,
		startDownload,
		pauseDownload,
		resumeDownload,
		copyToDesktop,
		redownloadItem,
		cancelDownload,
		resetToIdle,
		openFile,
		revealFile,
		openDownloadsFolder,
		selectHistoryItem,
		removeHistoryItems
	};
}
