import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties } from "react";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import {
	AlertCircle,
	AlertTriangle,
	ArrowLeft,
	ArrowRight,
	Check,
	CheckCircle2,
	ClipboardPaste,
	Download,
	ExternalLink,
	Film,
	FolderOpen,
	Inbox,
	Loader2,
	MonitorDown,
	Music,
	Pause,
	Play,
	RotateCcw,
	Search,
	Trash2,
	Volume2,
	VolumeX,
	X
} from "lucide-react";
import { useI18n } from "../i18n";
import type {
	VortexDownloadResult,
	VortexProbeResult,
	VortexProgressEvent
} from "../notch/hooks/useVortexDownloader";
import "./VortexNotchPanel.css";

interface VortexNotchPanelProps {
	dir: "ltr" | "rtl";
	query: string;
	setQuery: (q: string) => void;
	probing: boolean;
	probeResult: VortexProbeResult | null;
	error: string | null;
	mediaType: "video" | "audio";
	setMediaType: (t: "video" | "audio") => void;
	format: string;
	setFormat: (f: string) => void;
	quality: string;
	setQuality: (q: string) => void;
	downloading: boolean;
	paused: boolean;
	progress: VortexProgressEvent | null;
	toolStatus: string | null;
	completed: VortexDownloadResult | null;
	history: VortexDownloadResult[];
	missingPaths: Record<string, boolean>;
	missingNoticeItem: VortexDownloadResult | null;
	dismissMissingNotice: () => void;
	notice: string | null;
	activeTitle: string;
	onProbe: (override?: string) => void | Promise<void>;
	onDownload: (url?: string, titleHint?: string) => void | Promise<void>;
	onCopyToDesktop: (item: VortexDownloadResult) => void | Promise<void>;
	onRedownload: (item: VortexDownloadResult) => void | Promise<void>;
	onCancel: () => void | Promise<void>;
	onPause: () => void | Promise<void>;
	onResume: () => void | Promise<void>;
	onReset: () => void;
	onOpenFile: (path: string, fallbackItem?: VortexDownloadResult) => void | Promise<void>;
	onRevealFile: (path: string, fallbackItem?: VortexDownloadResult) => void | Promise<void>;
	onOpenFolder: () => void | Promise<void>;
	onSelectHistory: (item: VortexDownloadResult) => void;
	onRemoveHistoryItems: (filepaths: string[]) => void;
	onAddToShelf: (filepath: string) => void;
}

function formatMediaTime(sec: number): string {
	if (!Number.isFinite(sec) || sec < 0) return "0:00";
	const total = Math.floor(sec);
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	if (h > 0) {
		return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
	}
	return `${m}:${String(s).padStart(2, "0")}`;
}

function InlineMediaPreview({ src, isAudio }: { src: string; isAudio: boolean }) {
	const videoRef = useRef<HTMLVideoElement | null>(null);
	const audioRef = useRef<HTMLAudioElement | null>(null);
	const [playing, setPlaying] = useState(false);
	const [currentTime, setCurrentTime] = useState(0);
	const [duration, setDuration] = useState(0);
	const [muted, setMuted] = useState(false);

	const getMediaEl = (): HTMLMediaElement | null =>
		isAudio ? audioRef.current : videoRef.current;

	useEffect(() => {
		setPlaying(false);
		setCurrentTime(0);
		setDuration(0);
		setMuted(false);
		return () => {
			const el = isAudio ? audioRef.current : videoRef.current;
			if (el) el.pause();
		};
	}, [src, isAudio]);

	const togglePlay = () => {
		const el = getMediaEl();
		if (!el) return;
		if (el.paused) {
			void el.play().catch(() => {});
		} else {
			el.pause();
		}
	};

	const toggleMute = () => {
		const el = getMediaEl();
		if (!el) return;
		el.muted = !el.muted;
		setMuted(el.muted);
	};

	const handleSeek = (e: ChangeEvent<HTMLInputElement>) => {
		const el = getMediaEl();
		if (!el) return;
		const nextTime = Number(e.target.value);
		el.currentTime = nextTime;
		setCurrentTime(nextTime);
	};

	const pct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

	const mediaEvents = {
		onLoadedMetadata: (e: { currentTarget: HTMLMediaElement }) => {
			const d = e.currentTarget.duration;
			setDuration(Number.isFinite(d) ? d : 0);
		},
		onTimeUpdate: (e: { currentTarget: HTMLMediaElement }) => {
			setCurrentTime(e.currentTarget.currentTime);
		},
		onPlay: () => setPlaying(true),
		onPause: () => setPlaying(false),
		onEnded: () => setPlaying(false)
	};

	return (
		<div className={`vortex-player-wrap${isAudio ? " is-audio" : ""}`}>
			{isAudio ? (
				<audio ref={audioRef} preload="metadata" src={src} {...mediaEvents} />
			) : (
				<div className="vortex-video-stage" onClick={togglePlay}>
					<video
						ref={videoRef}
						className="vortex-preview-video"
						playsInline
						preload="metadata"
						src={src}
						{...mediaEvents}
					/>
					{!playing && (
						<span className="vortex-video-play-overlay" aria-hidden="true">
							<Play size={13} fill="currentColor" />
						</span>
					)}
				</div>
			)}
			<div className="vortex-player-bar" dir="ltr">
				<button
					type="button"
					className="vortex-player-btn"
					onClick={togglePlay}
					aria-label={playing ? "Pause" : "Play"}
				>
					{playing ? <Pause size={13} /> : <Play size={13} />}
				</button>
				<span className="vortex-player-time">{formatMediaTime(currentTime)}</span>
				<input
					type="range"
					className="vortex-player-range"
					min={0}
					max={duration || 0}
					step={0.1}
					value={currentTime}
					onChange={handleSeek}
					style={{ "--progress": `${pct}%` } as CSSProperties}
					aria-label="Seek"
				/>
				<span className="vortex-player-time is-muted">{formatMediaTime(duration)}</span>
				<button
					type="button"
					className="vortex-player-btn"
					onClick={toggleMute}
					aria-label={muted ? "Unmute" : "Mute"}
				>
					{muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
				</button>
			</div>
		</div>
	);
}

function toHeliumMediaUrl(filepath: string): string {
	return `http://helium-media.localhost/stream?path=${encodeURIComponent(filepath)}`;
}

function isAudioFile(item: VortexDownloadResult): boolean {
	if (item.media_type.toLowerCase() === "audio") return true;
	const lower = (item.filepath || item.filename || "").toLowerCase();
	return /\.(mp3|m4a|wav|ogg|opus|flac|aac)$/.test(lower);
}

function extractDomain(rawUrl: string): string | null {
	try {
		const u = new URL(rawUrl.trim());
		if (u.protocol !== "http:" && u.protocol !== "https:") return null;
		return u.hostname.replace(/^www\./, "");
	} catch {
		return null;
	}
}

function formatFriendlyError(
	raw: string,
	vp: {
		errUnsupportedTitle: string;
		errUnsupportedTip: string;
		errPrivateTitle: string;
		errPrivateTip: string;
		errNetworkTitle: string;
		errNetworkTip: string;
		errGenericTitle: string;
		errGenericTip: string;
	}
): { title: string; tip: string } {
	const low = raw.toLowerCase();
	if (
		low.includes("unsupported url") ||
		low.includes("no video formats") ||
		low.includes("unable to extract") ||
		low.includes("not a valid url")
	) {
		return { title: vp.errUnsupportedTitle, tip: vp.errUnsupportedTip };
	}
	if (
		low.includes("private") ||
		low.includes("sign in") ||
		low.includes("login") ||
		low.includes("403") ||
		low.includes("cookies")
	) {
		return { title: vp.errPrivateTitle, tip: vp.errPrivateTip };
	}
	if (
		low.includes("timed out") ||
		low.includes("timeout") ||
		low.includes("getaddrinfo") ||
		low.includes("unable to download webpage") ||
		low.includes("network") ||
		low.includes("connection")
	) {
		return { title: vp.errNetworkTitle, tip: vp.errNetworkTip };
	}
	return { title: vp.errGenericTitle, tip: vp.errGenericTip };
}

export function VortexNotchPanel({
	dir,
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
	dismissMissingNotice,
	notice,
	activeTitle,
	onProbe,
	onDownload,
	onCopyToDesktop,
	onRedownload,
	onCancel,
	onPause,
	onResume,
	onReset,
	onOpenFile,
	onRevealFile,
	onOpenFolder,
	onSelectHistory,
	onRemoveHistoryItems,
	onAddToShelf
}: VortexNotchPanelProps) {
	const { t } = useI18n();
	const vp = t.vortexPanel;
	const inputRef = useRef<HTMLInputElement | null>(null);
	const [copiedUrlChip, setCopiedUrlChip] = useState<{ url: string; domain: string } | null>(null);
	const [addedToShelfPath, setAddedToShelfPath] = useState<string | null>(null);
	const [selectMode, setSelectMode] = useState(false);
	const [selectedPaths, setSelectedPaths] = useState<Set<string>>(() => new Set());

	const canShowTrash =
		history.length > 0 &&
		!probing &&
		!downloading &&
		!paused &&
		!completed &&
		!probeResult &&
		!error;
	const allSelected = history.length > 0 && selectedPaths.size === history.length;

	const exitSelectMode = () => {
		setSelectMode(false);
		setSelectedPaths(new Set());
	};

	const toggleSelectAll = () => {
		if (allSelected) {
			setSelectedPaths(new Set());
		} else {
			setSelectedPaths(new Set(history.map((h) => h.filepath)));
		}
	};

	const toggleSelectItem = (filepath: string) => {
		setSelectedPaths((prev) => {
			const next = new Set(prev);
			if (next.has(filepath)) next.delete(filepath);
			else next.add(filepath);
			return next;
		});
	};

	const handleTrashClick = () => {
		if (!selectMode) {
			setSelectMode(true);
			setSelectedPaths(new Set());
			return;
		}
		if (selectedPaths.size > 0) {
			onRemoveHistoryItems(Array.from(selectedPaths));
		}
		exitSelectMode();
	};

	useEffect(() => {
		if (query.trim() || probeResult || downloading || completed) return;
		let cancelled = false;
		void readText()
			.then((clip) => {
				if (cancelled || !clip) return;
				const trimmed = clip.trim();
				const domain = extractDomain(trimmed);
				if (domain) {
					setCopiedUrlChip({ url: trimmed, domain });
				}
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	}, [query, probeResult, downloading, completed]);

	const handlePasteAndProbe = async () => {
		try {
			const clip = await readText();
			const trimmed = clip?.trim();
			if (trimmed) {
				setCopiedUrlChip(null);
				void onProbe(trimmed);
			}
		} catch {}
	};

	const handleAddToShelf = (filepath: string) => {
		onAddToShelf(filepath);
		setAddedToShelfPath(filepath);
		window.setTimeout(() => {
			setAddedToShelfPath((prev) => (prev === filepath ? null : prev));
		}, 1800);
	};

	const pct = Math.max(0, Math.min(100, Math.round(progress?.percent ?? 0)));

	const selectedSizeStr =
		probeResult?.kind === "media" && mediaType === "video"
			? probeResult.media.qualities.find((q) => q.quality_id === quality)?.size_str ??
				probeResult.media.qualities[0]?.size_str
			: undefined;

	return (
		<div
			className="vortex-panel"
			dir={dir}
			onClick={(e) => e.stopPropagation()}
			onWheel={(e) => e.stopPropagation()}
		>
			{/* Top Input Bar */}
			<form
				className="vortex-input-row"
				onSubmit={(e) => {
					e.preventDefault();
					void onProbe();
				}}
			>
				{canShowTrash && selectMode && (
					<button
						type="button"
						className={`vortex-checkbox-btn${allSelected ? " is-checked" : ""}`}
						title={vp.selectAll}
						aria-label={vp.selectAll}
						onClick={toggleSelectAll}
					>
						{allSelected && <Check size={11} strokeWidth={3} />}
					</button>
				)}
				<div className="vortex-input-wrap">
					<Search size={13} className="vortex-input-icon" />
					<input
						ref={inputRef}
						type="text"
						className="vortex-input"
						value={query}
						placeholder={vp.placeholder}
						disabled={downloading}
						onChange={(e) => setQuery(e.target.value)}
						onPaste={(e) => {
							const text = e.clipboardData.getData("text").trim();
							if (text.startsWith("http://") || text.startsWith("https://")) {
								e.preventDefault();
								setCopiedUrlChip(null);
								void onProbe(text);
							}
						}}
					/>
					{query && !downloading && (
						<button
							type="button"
							className="vortex-clear-btn"
							onClick={onReset}
							aria-label="Clear"
						>
							<X size={12} />
						</button>
					)}
				</div>
				<button
					type="button"
					className="vortex-icon-btn"
					title={vp.pasteBtn}
					disabled={probing || downloading}
					onClick={() => void handlePasteAndProbe()}
				>
					<ClipboardPaste size={13} />
				</button>
				{canShowTrash && (
					<>
						<button
							type="button"
							className={`vortex-icon-btn${
								selectMode && selectedPaths.size > 0 ? " is-delete-active" : ""
							}`}
							title={selectMode ? vp.deleteSelected : vp.selectToDelete}
							aria-label={selectMode ? vp.deleteSelected : vp.selectToDelete}
							onClick={handleTrashClick}
						>
							<Trash2 size={13} />
						</button>
						{selectMode && (
							<button
								type="button"
								className="vortex-icon-btn"
								title={vp.cancelBtn}
								aria-label={vp.cancelBtn}
								onClick={exitSelectMode}
							>
								<X size={13} />
							</button>
						)}
					</>
				)}
				<button
					type="button"
					className="vortex-icon-btn"
					title={vp.openFolder}
					onClick={() => void onOpenFolder()}
				>
					<FolderOpen size={13} />
				</button>
			</form>

			{notice && <div className="vortex-notice-banner">{notice}</div>}
			{missingNoticeItem && (
				<div className="vortex-missing-banner">
					<AlertTriangle size={13} />
					<span className="vortex-missing-text">{vp.fileMissingNotice}</span>
					{missingNoticeItem.source_url && (
						<button
							type="button"
							className="vortex-missing-retry"
							onClick={() => void onRedownload(missingNoticeItem)}
						>
							<RotateCcw size={11} />
							<span>{vp.redownloadBtn}</span>
						</button>
					)}
					<button
						type="button"
						className="vortex-clear-btn"
						onClick={dismissMissingNotice}
						aria-label="Dismiss"
					>
						<X size={11} />
					</button>
				</div>
			)}

			{/* Body */}
			<div className="vortex-body">
				{probing ? (
					<div className="vortex-center-state">
						<Loader2 size={20} className="vortex-spin vortex-accent" />
						<div className="vortex-state-title">{toolStatus || vp.preparing}</div>
					</div>
				) : error && !downloading && !paused ? (
					(() => {
						const friendly = formatFriendlyError(error, vp);
						return (
							<div className="vortex-error-card">
								<div className="vortex-error-head">
									<AlertCircle size={16} className="vortex-error-icon" />
									<div className="vortex-error-title">{friendly.title}</div>
								</div>
								<div className="vortex-error-tip">{friendly.tip}</div>
								<div className="vortex-error-actions">
									{query.trim() && (
										<button
											type="button"
											className="vortex-error-action"
											onClick={() => void onProbe(query)}
										>
											<RotateCcw size={12} />
											<span>{vp.retryBtn}</span>
										</button>
									)}
									<button
										type="button"
										className="vortex-error-action"
										onClick={() => {
											onReset();
											window.setTimeout(() => inputRef.current?.focus(), 20);
										}}
									>
										<Search size={12} />
										<span>{vp.trySearchBtn}</span>
									</button>
								</div>
							</div>
						);
					})()
				) : downloading || paused ? (
					<div className="vortex-download-card">
						<div className="vortex-dl-head">
							<span className="vortex-dl-title">{activeTitle}</span>
							<span className="vortex-dl-pct">{pct}%</span>
						</div>
						<div className="vortex-progress-track">
							<div className="vortex-progress-fill" style={{ width: `${pct}%` }} />
						</div>
						<div className="vortex-dl-meta">
							<span>
								{paused
									? vp.paused
									: toolStatus
										? toolStatus
										: progress?.stage === "processing"
											? vp.processing
											: progress?.stage === "preparing"
												? vp.preparing
												: vp.downloading}
							</span>
							<span className="vortex-dl-stats">
								{!paused && progress?.speed_str ? progress.speed_str : ""}
								{!paused && progress?.speed_str && progress?.eta_str && progress.eta_str !== "N/A"
									? " · "
									: ""}
								{!paused && progress?.eta_str && progress.eta_str !== "N/A"
									? progress.eta_str
									: ""}
							</span>
						</div>
						<div className="vortex-dl-actions">
							<button
								type="button"
								className={`vortex-dl-btn ${paused ? "is-resume" : "is-pause"}`}
								aria-label={paused ? vp.resumeBtn : vp.pauseBtn}
								title={paused ? vp.resumeBtn : vp.pauseBtn}
								onClick={() => void (paused ? onResume() : onPause())}
							>
								<span className="vortex-dl-btn-icon" aria-hidden="true">
									{paused ? <Play size={14} /> : <Pause size={14} />}
								</span>
								<span className="vortex-dl-btn-label">
									{paused ? vp.resumeBtn : vp.pauseBtn}
								</span>
							</button>
							<button
								type="button"
								className="vortex-dl-btn is-cancel"
								aria-label={vp.cancelBtn}
								title={vp.cancelBtn}
								onClick={() => void onCancel()}
							>
								<span className="vortex-dl-btn-icon" aria-hidden="true">
									<X size={14} />
								</span>
								<span className="vortex-dl-btn-label">{vp.cancelBtn}</span>
							</button>
						</div>
					</div>
				) : completed ? (
					<div className="vortex-completed-card">
						<div className="vortex-completed-head">
							{missingPaths[completed.filepath] ? (
								<AlertTriangle size={18} className="vortex-warn-icon" />
							) : (
								<CheckCircle2 size={18} className="vortex-success-icon" />
							)}
							<div className="vortex-completed-info">
								<div
									className={`vortex-completed-label${
										missingPaths[completed.filepath] ? " is-missing" : ""
									}`}
								>
									{missingPaths[completed.filepath]
										? vp.fileMissingBadge
										: vp.completed}
								</div>
								<div className="vortex-completed-name" title={completed.title || completed.filename}>
									{completed.title || completed.filename}
								</div>
								<div className="vortex-completed-meta" title={completed.filename}>
									{completed.media_type.toUpperCase()}
									{completed.quality ? ` · ${completed.quality}` : ""}
									{` · ${completed.filesize_str}`}
								</div>
							</div>
						</div>
						{!missingPaths[completed.filepath] && completed.filepath && (
							<InlineMediaPreview
								key={completed.filepath}
								src={toHeliumMediaUrl(completed.filepath)}
								isAudio={isAudioFile(completed)}
							/>
						)}
						<div className="vortex-completed-actions">
							{missingPaths[completed.filepath] && completed.source_url ? (
								<button
									type="button"
									className="vortex-action-btn is-primary"
									onClick={() => void onRedownload(completed)}
								>
									<RotateCcw size={12} />
									<span>{vp.redownloadBtn}</span>
								</button>
							) : (
								<>
									<button
										type="button"
										className="vortex-action-btn is-primary"
										onClick={() => void onOpenFile(completed.filepath, completed)}
									>
										<ExternalLink size={12} />
										<span>{vp.openFile}</span>
									</button>
									<button
										type="button"
										className="vortex-action-btn"
										title={vp.copyToDesktop}
										onClick={() => void onCopyToDesktop(completed)}
									>
										<MonitorDown size={12} />
										<span>{vp.copyToDesktop}</span>
									</button>
									<button
										type="button"
										className="vortex-action-btn"
										onClick={() => void onRevealFile(completed.filepath, completed)}
									>
										<FolderOpen size={12} />
										<span>{vp.revealFile}</span>
									</button>
									<button
										type="button"
										className="vortex-action-btn"
										onClick={() => handleAddToShelf(completed.filepath)}
									>
										<Inbox size={12} />
										<span>
											{addedToShelfPath === completed.filepath
												? vp.addedToShelf
												: vp.addToShelf}
										</span>
									</button>
								</>
							)}
							<button
								type="button"
								className="vortex-action-btn is-icon-only"
								title={vp.newDownload}
								onClick={onReset}
							>
								{dir === "rtl" ? <ArrowLeft size={13} /> : <ArrowRight size={13} />}
							</button>
						</div>
					</div>
				) : probeResult?.kind === "media" ? (
					<div className="vortex-media-card">
						<div className="vortex-media-top">
							<div className="vortex-thumb-wrap">
								{probeResult.media.thumbnail_data_url ? (
									<img
										src={probeResult.media.thumbnail_data_url}
										alt=""
										className="vortex-thumb"
									/>
								) : (
									<Film size={18} className="vortex-thumb-fallback" />
								)}
							</div>
							<div className="vortex-media-meta">
								<div className="vortex-media-title" title={probeResult.media.title}>
									{probeResult.media.title}
								</div>
								<div className="vortex-media-sub">
									<span className="vortex-source-pill">
										{probeResult.media.source}
									</span>
									<span>{probeResult.media.uploader}</span>
									{probeResult.media.duration_str !== "N/A" && (
										<span>· {probeResult.media.duration_str}</span>
									)}
									{selectedSizeStr && selectedSizeStr !== "N/A" && (
										<span>· ~{selectedSizeStr}</span>
									)}
								</div>
							</div>
						</div>

						<div className="vortex-controls-row">
							<div className="vortex-type-toggle">
								<button
									type="button"
									className={`vortex-type-btn${mediaType === "video" ? " active" : ""}`}
									onClick={() => setMediaType("video")}
								>
									<Film size={11} />
									<span>{vp.videoTab}</span>
								</button>
								<button
									type="button"
									className={`vortex-type-btn${mediaType === "audio" ? " active" : ""}`}
									onClick={() => setMediaType("audio")}
								>
									<Music size={11} />
									<span>{vp.audioTab}</span>
								</button>
							</div>

							<div className="vortex-type-toggle">
								{mediaType === "video" ? (
									<>
										<button
											type="button"
											className={`vortex-type-btn${format === "mp4" ? " active" : ""}`}
											onClick={() => setFormat("mp4")}
										>
											{vp.formatMp4}
										</button>
										<button
											type="button"
											className={`vortex-type-btn${format === "original" ? " active" : ""}`}
											onClick={() => setFormat("original")}
										>
											{vp.formatOriginal}
										</button>
									</>
								) : (
									<>
										<button
											type="button"
											className={`vortex-type-btn${format === "mp3" ? " active" : ""}`}
											onClick={() => setFormat("mp3")}
										>
											{vp.formatMp3}
										</button>
										<button
											type="button"
											className={`vortex-type-btn${format === "m4a" ? " active" : ""}`}
											onClick={() => setFormat("m4a")}
										>
											{vp.formatM4a}
										</button>
									</>
								)}
							</div>
						</div>

						<div
							className="vortex-quality-pills"
							onWheel={(e) => {
								e.stopPropagation();
								if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
									e.currentTarget.scrollLeft += e.deltaY;
								}
							}}
						>
							{mediaType === "video" ? (
								<>
									<button
										type="button"
										className={`vortex-q-pill${quality === "high" ? " active" : ""}`}
										onClick={() => setQuality("high")}
									>
										{vp.bestQuality}
									</button>
									{probeResult.media.qualities.slice(0, 5).map((q) => (
										<button
											key={q.quality_id}
											type="button"
											className={`vortex-q-pill${quality === q.quality_id ? " active" : ""}`}
											onClick={() => setQuality(q.quality_id)}
										>
											{q.label}
											{q.size_str && q.size_str !== "N/A" ? ` · ${q.size_str}` : ""}
										</button>
									))}
								</>
							) : (
								<>
									{[
										{ id: "high", label: "320 kbps" },
										{ id: "medium", label: "192 kbps" },
										{ id: "low", label: "128 kbps" }
									].map((q) => (
										<button
											key={q.id}
											type="button"
											className={`vortex-q-pill${quality === q.id ? " active" : ""}`}
											onClick={() => setQuality(q.id)}
										>
											{q.label}
										</button>
									))}
								</>
							)}
						</div>

						<button
							type="button"
							className="vortex-download-btn"
							onClick={() => void onDownload()}
						>
							<Download size={13} />
							<span>{vp.downloadBtn}</span>
						</button>
					</div>
				) : probeResult?.kind === "search" ? (
					<div className="vortex-list-wrap">
						<div className="vortex-list-header">{vp.searchResultsTitle}</div>
						<div className="vortex-scroll-list">
							{probeResult.items.map((item) => (
								<button
									key={item.id || item.url}
									type="button"
									className="vortex-list-row"
									onClick={() => void onProbe(item.url)}
								>
									<div className="vortex-row-main">
										<span className="vortex-row-title">{item.title}</span>
										<span className="vortex-row-sub">
											{item.uploader}
											{item.duration_str !== "N/A"
												? ` · ${item.duration_str}`
												: ""}
										</span>
									</div>
									<span className="vortex-source-pill">{item.source}</span>
								</button>
							))}
						</div>
					</div>
				) : (
					<div className="vortex-idle-wrap">
						{copiedUrlChip && (
							<button
								type="button"
								className="vortex-clip-chip"
								onClick={() => {
									const u = copiedUrlChip.url;
									setCopiedUrlChip(null);
									void onProbe(u);
								}}
							>
								<Download size={12} />
								<span>{vp.useCopiedLink(copiedUrlChip.domain)}</span>
							</button>
						)}
						{history.length > 0 ? (
							<div className="vortex-list-wrap">
								<div className="vortex-list-header">
									<span>{vp.recentTitle}</span>
								</div>
								<div className="vortex-scroll-list">
									{history.map((item) => {
										const isMissing = Boolean(missingPaths[item.filepath]);
										const isChecked = selectedPaths.has(item.filepath);
										return (
											<div
												key={item.filepath}
												className={`vortex-history-row${
													selectMode && isChecked ? " is-selected" : ""
												}`}
												role="button"
												tabIndex={0}
												onClick={() => {
													if (selectMode) {
														toggleSelectItem(item.filepath);
													} else {
														onSelectHistory(item);
													}
												}}
												onKeyDown={(e) => {
													if (e.key === "Enter" || e.key === " ") {
														e.preventDefault();
														if (selectMode) {
															toggleSelectItem(item.filepath);
														} else {
															onSelectHistory(item);
														}
													}
												}}
											>
												{selectMode && (
													<span
														className={`vortex-checkbox${isChecked ? " is-checked" : ""}`}
														aria-hidden="true"
													>
														{isChecked && <Check size={11} strokeWidth={3} />}
													</span>
												)}
												<div className="vortex-history-main">
													<span className="vortex-row-title">{item.title}</span>
													<span className="vortex-row-sub">
														{item.media_type.toUpperCase()} · {item.filesize_str}
														{isMissing ? ` · ${vp.fileMissingBadge}` : ""}
													</span>
												</div>
												{!selectMode && (
													<div
														className="vortex-history-actions"
														onClick={(e) => e.stopPropagation()}
													>
														{isMissing && item.source_url ? (
															<button
																type="button"
																className="vortex-mini-btn is-warn"
																title={vp.redownloadBtn}
																onClick={() => void onRedownload(item)}
															>
																<RotateCcw size={12} />
															</button>
														) : (
															<>
																<button
																	type="button"
																	className="vortex-mini-btn"
																	title={vp.copyToDesktop}
																	onClick={() => void onCopyToDesktop(item)}
																>
																	<MonitorDown size={12} />
																</button>
																<button
																	type="button"
																	className="vortex-mini-btn"
																	title={vp.revealFile}
																	onClick={() => void onRevealFile(item.filepath, item)}
																>
																	<FolderOpen size={12} />
																</button>
																<button
																	type="button"
																	className="vortex-mini-btn"
																	title={vp.addToShelf}
																	onClick={() => handleAddToShelf(item.filepath)}
																>
																	<Inbox size={12} />
																</button>
															</>
														)}
													</div>
												)}
											</div>
										);
									})}
								</div>
							</div>
						) : (
							<div className="vortex-center-state">
								<Download size={22} className="vortex-muted-icon" />
								<div className="vortex-state-hint">{vp.emptyHint}</div>
							</div>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
