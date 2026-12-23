import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
	BadgeCheck,
	Cpu,
	Download,
	Film,
	FolderOpen,
	Inbox,
	Music,
	SlidersHorizontal
} from "lucide-react";
import { useI18n } from "../i18n";
import { SettingRow } from "./SettingRow";
import { HeliumSelect } from "../components/HeliumSelect";

interface VortexEngineStatus {
	ytdlp_ready: boolean;
	ffmpeg_ready: boolean;
	download_dir: string;
}

interface VortexUpdateCheck {
	current_version: string | null;
	latest_version: string | null;
	update_available: boolean;
}

const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const LAST_CHECK_KEY = "helium-vortex-ytdlp-last-check";
const UPDATE_AVAIL_KEY = "helium-vortex-ytdlp-update-available";

function saveStrSetting(key: string, value: string) {
	localStorage.setItem(key, value);
	void invoke("save_setting", { key, value }).catch(() => {});
}

export function NotchVortexTab() {
	const { t } = useI18n();
	const vs = t.vortexSettings;

	const [enabled, setEnabled] = useState(
		() => localStorage.getItem("helium-vortex-enabled") !== "false"
	);
	const [autoDetect, setAutoDetect] = useState(
		() => localStorage.getItem("helium-vortex-auto-detect") !== "false"
	);
	const [downloadDir, setDownloadDir] = useState(
		() => localStorage.getItem("helium-vortex-download-dir") || ""
	);
	const [defaultType, setDefaultType] = useState<"video" | "audio">(() =>
		localStorage.getItem("helium-vortex-default-type") === "audio" ? "audio" : "video"
	);
	const [defaultVideoQuality, setDefaultVideoQuality] = useState(
		() => localStorage.getItem("helium-vortex-default-video-quality") || "high"
	);
	const [defaultAudioQuality, setDefaultAudioQuality] = useState(
		() => localStorage.getItem("helium-vortex-default-audio-quality") || "high"
	);
	const [autoShelf, setAutoShelf] = useState(
		() => localStorage.getItem("helium-vortex-auto-shelf") === "true"
	);
	const [engineStatus, setEngineStatus] = useState<VortexEngineStatus | null>(null);
	const [updateAvailable, setUpdateAvailable] = useState(
		() => localStorage.getItem(UPDATE_AVAIL_KEY) === "true"
	);
	const [updatingYtdlp, setUpdatingYtdlp] = useState(false);
	const [statusMsg, setStatusMsg] = useState<string | null>(null);

	const refreshStatus = useCallback(async () => {
		try {
			const res = await invoke<VortexEngineStatus>("vortex_engine_status");
			setEngineStatus(res);
		} catch {}
	}, []);

	useEffect(() => {
		void refreshStatus();
	}, [refreshStatus]);

	// Silent weekly background check for yt-dlp updates.
	useEffect(() => {
		if (!engineStatus?.ytdlp_ready) return;
		const lastCheck = Number(localStorage.getItem(LAST_CHECK_KEY) || "0");
		if (lastCheck && Date.now() - lastCheck < ONE_WEEK_MS) return;

		let cancelled = false;
		void invoke<VortexUpdateCheck>("vortex_check_ytdlp_update")
			.then((res) => {
				if (cancelled) return;
				localStorage.setItem(LAST_CHECK_KEY, String(Date.now()));
				localStorage.setItem(UPDATE_AVAIL_KEY, String(res.update_available));
				setUpdateAvailable(res.update_available);
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	}, [engineStatus?.ytdlp_ready]);

	const handleBrowseFolder = async () => {
		try {
			const selected = await open({ directory: true, multiple: false });
			if (typeof selected === "string" && selected.trim()) {
				setDownloadDir(selected);
				saveStrSetting("helium-vortex-download-dir", selected);
				void refreshStatus();
			}
		} catch {}
	};

	const handleResetFolder = () => {
		setDownloadDir("");
		saveStrSetting("helium-vortex-download-dir", "");
		void refreshStatus();
	};

	const handleOpenFolder = async () => {
		try {
			const dir = engineStatus?.download_dir || (await invoke<string>("vortex_get_download_dir"));
			await invoke("vortex_reveal", { path: dir });
		} catch {}
	};

	const handleUpdateYtdlp = async () => {
		if (updatingYtdlp) return;
		setUpdatingYtdlp(true);
		setStatusMsg(null);
		try {
			await invoke("vortex_update_ytdlp");
			localStorage.setItem(UPDATE_AVAIL_KEY, "false");
			localStorage.setItem(LAST_CHECK_KEY, String(Date.now()));
			setUpdateAvailable(false);
			await refreshStatus();
			setStatusMsg(vs.updatedNotice);
			window.setTimeout(() => setStatusMsg(null), 2600);
		} catch (e: unknown) {
			setStatusMsg(typeof e === "string" ? e : String(e));
		} finally {
			setUpdatingYtdlp(false);
		}
	};

	return (
		<>
			<div className="setting-group-label">{vs.sectionTitle}</div>
			<div className="setting-group">
				<SettingRow icon={Download} label={vs.enableLabel} desc={vs.enableDesc}>
					<label className="toggle-switch">
						<input
							type="checkbox"
							checked={enabled}
							onChange={() => {
								const next = !enabled;
								setEnabled(next);
								saveStrSetting("helium-vortex-enabled", String(next));
							}}
						/>
						<span className="toggle-slider" />
					</label>
				</SettingRow>

				<SettingRow icon={Download} label={vs.autoDetectLabel} desc={vs.autoDetectDesc} divider>
					<label className="toggle-switch">
						<input
							type="checkbox"
							checked={autoDetect}
							onChange={() => {
								const next = !autoDetect;
								setAutoDetect(next);
								saveStrSetting("helium-vortex-auto-detect", String(next));
							}}
						/>
						<span className="toggle-slider" />
					</label>
				</SettingRow>

				<SettingRow
					icon={FolderOpen}
					label={vs.folderLabel}
					desc={downloadDir || engineStatus?.download_dir || vs.folderDesc}
					divider
				>
					<div style={{ display: "flex", alignItems: "center", gap: 6 }}>
						<button type="button" className="settings-btn" onClick={() => void handleBrowseFolder()}>
							{vs.browseBtn}
						</button>
						<button type="button" className="settings-btn" onClick={() => void handleOpenFolder()}>
							{vs.openBtn}
						</button>
						{downloadDir && (
							<button type="button" className="settings-btn" onClick={handleResetFolder}>
								{vs.resetBtn}
							</button>
						)}
					</div>
				</SettingRow>
			</div>

			<div className="setting-group-label">{vs.defaultsTitle}</div>
			<div className="setting-group">
				<SettingRow icon={SlidersHorizontal} label={vs.defaultTypeLabel} desc={vs.defaultTypeDesc}>
					<HeliumSelect
						value={defaultType}
						onChange={(e) => {
							const val = e.target.value === "audio" ? "audio" : "video";
							setDefaultType(val);
							saveStrSetting("helium-vortex-default-type", val);
						}}
					>
						<option value="video">{vs.typeVideo}</option>
						<option value="audio">{vs.typeAudio}</option>
					</HeliumSelect>
				</SettingRow>

				<SettingRow
					icon={Film}
					label={vs.defaultVideoQualityLabel}
					desc={vs.defaultVideoQualityDesc}
					divider
				>
					<HeliumSelect
						value={defaultVideoQuality}
						onChange={(e) => {
							const val = e.target.value;
							setDefaultVideoQuality(val);
							saveStrSetting("helium-vortex-default-video-quality", val);
						}}
					>
						<option value="high">{vs.qualityBest}</option>
						<option value="1080p">1080p Full HD</option>
						<option value="720p">720p HD</option>
						<option value="480p">480p SD</option>
						<option value="360p">360p</option>
					</HeliumSelect>
				</SettingRow>

				<SettingRow
					icon={Music}
					label={vs.defaultAudioQualityLabel}
					desc={vs.defaultAudioQualityDesc}
					divider
				>
					<HeliumSelect
						value={defaultAudioQuality}
						onChange={(e) => {
							const val = e.target.value;
							setDefaultAudioQuality(val);
							saveStrSetting("helium-vortex-default-audio-quality", val);
						}}
					>
						<option value="high">{vs.audioHigh}</option>
						<option value="medium">{vs.audioMedium}</option>
						<option value="low">{vs.audioLow}</option>
					</HeliumSelect>
				</SettingRow>

				<SettingRow icon={Inbox} label={vs.autoShelfLabel} desc={vs.autoShelfDesc} divider>
					<label className="toggle-switch">
						<input
							type="checkbox"
							checked={autoShelf}
							onChange={() => {
								const next = !autoShelf;
								setAutoShelf(next);
								saveStrSetting("helium-vortex-auto-shelf", String(next));
							}}
						/>
						<span className="toggle-slider" />
					</label>
				</SettingRow>

				<SettingRow icon={Download} label={vs.autoDetectLabel} desc={vs.autoDetectDesc} divider>
					<label className="toggle-switch">
						<input
							type="checkbox"
							checked={autoDetect}
							onChange={() => {
								const next = !autoDetect;
								setAutoDetect(next);
								saveStrSetting("helium-vortex-auto-detect", String(next));
							}}
						/>
						<span className="toggle-slider" />
					</label>
				</SettingRow>
			</div>

			<div className="setting-group-label">{vs.engineTitle}</div>
			<div className="setting-group">
				<SettingRow
					icon={Cpu}
					label={vs.ytdlpLabel}
					desc={statusMsg || vs.ytdlpDesc}
				>
					<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
						{updateAvailable && (
							<button
								type="button"
								disabled={updatingYtdlp}
								onClick={() => void handleUpdateYtdlp()}
								style={{
									background: "transparent",
									border: "none",
									padding: 0,
									color: "#4ade80",
									fontSize: 12,
									fontWeight: 600,
									cursor: updatingYtdlp ? "default" : "pointer",
									opacity: updatingYtdlp ? 0.65 : 1
								}}
							>
								{updatingYtdlp ? vs.updatingBtn : vs.updateNowBtn}
							</button>
						)}
						{engineStatus?.ytdlp_ready ? (
							<span
								title={vs.readyBadge}
								style={{ display: "inline-flex", alignItems: "center" }}
							>
								<BadgeCheck
									size={18}
									style={{ color: "#4ade80" }}
									aria-label={vs.readyBadge}
								/>
							</span>
						) : (
							<span
								style={{
									fontSize: 11,
									fontWeight: 600,
									color: "rgba(255, 255, 255, 0.55)"
								}}
							>
								{vs.notInstalledBadge}
							</span>
						)}
					</div>
				</SettingRow>

				<SettingRow icon={Film} label={vs.ffmpegLabel} desc={vs.ffmpegDesc} divider>
					{engineStatus?.ffmpeg_ready ? (
						<span
							title={vs.readyBadge}
							style={{ display: "inline-flex", alignItems: "center" }}
						>
							<BadgeCheck
								size={18}
								style={{ color: "#4ade80" }}
								aria-label={vs.readyBadge}
							/>
						</span>
					) : (
						<span
							style={{
								fontSize: 11,
								fontWeight: 600,
								color: "rgba(255, 255, 255, 0.55)"
							}}
						>
							{vs.notInstalledBadge}
						</span>
					)}
				</SettingRow>
			</div>
		</>
	);
}
