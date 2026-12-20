import type { MouseEvent } from "react";
import { motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { ChevronRight } from "lucide-react";
import { useI18n } from "../../i18n";
import { VolumeLowIcon } from "../../icons";
import type { BatteryDetails } from "../../batteryTooltip";
import type { NotchPanelMode, WifiStatus } from "../types";
import { TrayIcon, WifiIcon } from "./NotchAtoms";

export interface NotchCommandCenterPanelProps {
	dir: "ltr" | "rtl";
	wifiEnabled: boolean;
	wifiConnected: boolean;
	wifiStatus: WifiStatus | null;
	toggleWifi: () => void | Promise<void>;
	handleWifiRightClick: (e: MouseEvent) => void;
	dockMode: string;
	toggleDockModeSetting: (e: MouseEvent) => void | Promise<void>;
	bluetoothEnabled: boolean;
	bluetoothBusy: boolean;
	btConnectedNames: string[];
	toggleBluetooth: () => void | Promise<void>;
	handleBluetoothRightClick: (e: MouseEvent) => void;
	notchMode: string;
	toggleNotchModeSetting: (e: MouseEvent) => void;
	notificationsSilent: boolean;
	toggleNotificationsSilentSetting: () => void;
	batteryDetails: BatteryDetails | null;
	batterySaverEnabled: boolean;
	openBatterySaverSettings: () => void;
	keepAwakeEnabled: boolean;
	toggleKeepAwake: () => void;
	dockEnabled: boolean;
	openSystemTray: (e: MouseEvent) => void;
	openSettingsWindow: () => void;
	setNotchPanelMode: (mode: NotchPanelMode) => void;
	displayVolume: number;
	handleVolumeChange: (val: number) => void;
	currentBrightness: number;
	handleBrightnessChange: (val: number) => void;
}

export function NotchCommandCenterPanel({
	dir,
	wifiEnabled,
	wifiConnected,
	wifiStatus,
	toggleWifi,
	handleWifiRightClick,
	dockMode,
	toggleDockModeSetting,
	bluetoothEnabled,
	bluetoothBusy,
	btConnectedNames,
	toggleBluetooth,
	handleBluetoothRightClick,
	notchMode,
	toggleNotchModeSetting,
	notificationsSilent,
	toggleNotificationsSilentSetting,
	batteryDetails,
	batterySaverEnabled,
	openBatterySaverSettings,
	keepAwakeEnabled,
	toggleKeepAwake,
	dockEnabled,
	openSystemTray,
	openSettingsWindow,
	setNotchPanelMode,
	displayVolume,
	handleVolumeChange,
	currentBrightness,
	handleBrightnessChange
}: NotchCommandCenterPanelProps) {
	const { t } = useI18n();
	const nu = t.notchUi;

	return (
		<motion.div
			className="command-center-content-minimal"
			dir={dir}
			onClick={(e) => e.stopPropagation()}
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.1 } }}
			transition={{ type: "spring", stiffness: 400, damping: 30 }}
		>
			{/* Pills Grid */}
			<div className="cc-pills-grid">
				{/* Wi-Fi Pill */}
				<div
					className={`cc-pill-tile ${wifiEnabled ? "active" : ""}`}
					onClick={(e) => {
						e.stopPropagation();
						toggleWifi();
					}}
					onContextMenu={handleWifiRightClick}
					title={nu.wifiTitle}
				>
					<div className="cc-pill-icon-wrapper">
						<WifiIcon enabled={wifiEnabled} connected={wifiConnected} />
					</div>
					<div className="cc-pill-info">
						<span className="cc-pill-title">{nu.wifi}</span>
						<span className="cc-pill-status">
							{wifiStatus === null
								? "…"
								: !wifiEnabled
									? t.common.off
									: wifiConnected
										? (wifiStatus?.ssid ?? t.common.connected)
										: t.common.notConnected}
						</span>
					</div>
					<button
						className="cc-pill-more"
						aria-label={nu.wifiNetworks}
						title={nu.wifiNetworks}
						onClick={(e) => {
							e.stopPropagation();
							setNotchPanelMode("wifi");
						}}
					>
						<ChevronRight />
					</button>
				</div>

				{/* Dock Mode Pill */}
				<div
					className={`cc-pill-tile ${dockMode === "fixed" ? "active" : ""}`}
					onClick={toggleDockModeSetting}
					title={nu.dockModeTitle}
				>
					<div className="cc-pill-icon-wrapper">
						<DockIcon />
					</div>
					<div className="cc-pill-info">
						<span className="cc-pill-title">{nu.dockMode}</span>
						<span className="cc-pill-status">
							{dockMode === "fixed"
								? t.dock.modeFixed
								: dockMode === "smart"
									? t.dock.modeSmart
									: dockMode === "work"
										? t.dock.modeWork
										: t.dock.modePeek}
						</span>
					</div>
				</div>

				{/* Bluetooth Pill */}
				<div
					className={`cc-pill-tile ${bluetoothEnabled ? "active" : ""} ${bluetoothBusy ? "busy" : ""}`}
					aria-busy={bluetoothBusy}
					onClick={(e) => {
						e.stopPropagation();
						if (!bluetoothBusy) void toggleBluetooth();
					}}
					onContextMenu={handleBluetoothRightClick}
					title={nu.bluetoothTitle}
				>
					<div className="cc-pill-icon-wrapper">
						<BluetoothIcon />
					</div>
					<div className="cc-pill-info">
						<span className="cc-pill-title">{nu.bluetooth}</span>
						<span className="cc-pill-status">
							{!bluetoothEnabled
								? t.common.off
								: btConnectedNames.length === 1
									? btConnectedNames[0]
									: btConnectedNames.length > 1
										? nu.bluetoothConnectedCount(btConnectedNames.length)
										: t.common.on}
						</span>
					</div>
					<button
						className="cc-pill-more"
						aria-label={nu.bluetoothDevices}
						title={nu.bluetoothDevices}
						onClick={(e) => {
							e.stopPropagation();
							setNotchPanelMode("bluetooth");
						}}
					>
						<ChevronRight />
					</button>
				</div>

				{/* Notch Mode Pill */}
				<div
					className={`cc-pill-tile ${notchMode === "fixed" ? "active" : ""}`}
					onClick={toggleNotchModeSetting}
					title={nu.notchModeTitle}
				>
					<div className="cc-pill-icon-wrapper">
						<NotchIcon />
					</div>
					<div className="cc-pill-info">
						<span className="cc-pill-title">{nu.notchMode}</span>
						<span className="cc-pill-status">
							{notchMode === "fixed"
								? t.notch.modeFixed
								: notchMode === "smart"
									? t.notch.modeSmart
									: notchMode === "work"
										? t.notch.modeWork
										: t.notch.modePeek}
						</span>
					</div>
				</div>
			</div>

			{/* Circular Actions Row */}
			<div className="cc-circular-actions-row">
				<button
					className={`cc-circular-btn ${notificationsSilent ? "active" : ""}`}
					onClick={(e) => {
						e.stopPropagation();
						toggleNotificationsSilentSetting();
					}}
					title={nu.focusDnd(notificationsSilent)}
				>
					<MoonIcon />
				</button>
				{batteryDetails?.present ? (
					<button
						className={`cc-circular-btn ${batterySaverEnabled ? "active" : ""}`}
						onClick={(e) => {
							e.stopPropagation();
							openBatterySaverSettings();
						}}
						title={nu.energySaver(batterySaverEnabled)}
					>
						<BatterySaverIcon />
					</button>
				) : (
					<button
						className={`cc-circular-btn ${keepAwakeEnabled ? "active" : ""}`}
						onClick={(e) => {
							e.stopPropagation();
							toggleKeepAwake();
						}}
						title={nu.keepAwake(keepAwakeEnabled)}
					>
						<KeepAwakeIcon />
					</button>
				)}
				{dockEnabled ? (
					<button
						className="cc-circular-btn"
						onClick={(e) => {
							e.stopPropagation();
							openSystemTray(e);
						}}
						title={nu.systemTray}
					>
						<TrayIcon />
					</button>
				) : (
					<button
						className="cc-circular-btn"
						onClick={(e) => {
							e.stopPropagation();
							setNotchPanelMode("clipboard");
						}}
						title={nu.smartClipboard}
					>
						<SmartClipboardIcon />
					</button>
				)}
				<button
					className="cc-circular-btn"
					onClick={(e) => {
						e.stopPropagation();
						setNotchPanelMode("notifications");
					}}
					onContextMenu={(e) => {
						e.preventDefault();
						e.stopPropagation();
						invoke("open_notification_center");
					}}
					title={nu.notificationsBtnTitle}
				>
					<BellIcon />
				</button>
				<button
					className="cc-circular-btn"
					onClick={(e) => {
						e.stopPropagation();
						openSettingsWindow();
					}}
					title={nu.heliumSettings}
				>
					<SettingsIcon />
				</button>
				<button
					className="cc-circular-btn"
					onClick={(e) => {
						e.stopPropagation();
						invoke("restart_helium");
					}}
					title={nu.restartHelium}
				>
					<ReloadIcon />
				</button>
			</div>

			{/* Classic Sliders Area */}
			<div className="cc-classic-sliders-area">
				{/* Volume Slider */}
				<div className="cc-classic-slider-row">
					<div className="cc-classic-slider-label">
						<VolumeLowIcon style={{ opacity: 0.5 }} />
						<span>{nu.volume}</span>
					</div>
					<div className="cc-classic-slider-track">
						<input
							type="range"
							min="0"
							max="1"
							step="0.01"
							value={displayVolume}
							onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
							onPointerDown={(e) => e.stopPropagation()}
							onClick={(e) => e.stopPropagation()}
							className="cc-classic-input"
						/>
						<div className="cc-classic-fill" style={{ width: `${displayVolume * 100}%` }} />
					</div>
					<span className="cc-classic-percentage">{Math.round(displayVolume * 100)}%</span>
				</div>

				{/* Brightness Slider */}
				<div className="cc-classic-slider-row">
					<div className="cc-classic-slider-label">
						<BrightnessLowIcon />
						<span>{nu.brightness}</span>
					</div>
					<div className="cc-classic-slider-track">
						<input
							type="range"
							min="0"
							max="100"
							step="1"
							value={currentBrightness}
							onChange={(e) => handleBrightnessChange(parseInt(e.target.value))}
							onPointerDown={(e) => e.stopPropagation()}
							onClick={(e) => e.stopPropagation()}
							className="cc-classic-input"
						/>
						<div className="cc-classic-fill" style={{ width: `${currentBrightness}%` }} />
					</div>
					<span className="cc-classic-percentage">{currentBrightness}%</span>
				</div>
			</div>
		</motion.div>
	);
}

function BluetoothIcon() {
	return (
		<svg
			width="18"
			height="18"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2.5"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d="M6.5 6.5l11 11L12 23V1l5.5 5.5-11 11" />
		</svg>
	);
}

function SettingsIcon() {
	return (
		<svg
			width="14"
			height="14"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2.5"
			strokeLinecap="round"
			strokeLinejoin="round"
			style={{ opacity: 0.9 }}
		>
			<circle cx="12" cy="12" r="3" />
			<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
		</svg>
	);
}

function BrightnessLowIcon() {
	return (
		<svg
			width="12"
			height="12"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			style={{ opacity: 0.5 }}
		>
			<circle cx="12" cy="12" r="5" fill="currentColor" />
		</svg>
	);
}

function MoonIcon() {
	return (
		<svg
			width="18"
			height="18"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2.5"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
		</svg>
	);
}

function DockIcon() {
	return (
		<svg
			width="18"
			height="18"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2.5"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<rect x="2" y="14" width="20" height="8" rx="2" />
			<line x1="6" y1="18" x2="6.01" y2="18" strokeWidth="3.5" strokeLinecap="round" />
			<line x1="10" y1="18" x2="10.01" y2="18" strokeWidth="3.5" strokeLinecap="round" />
			<line x1="14" y1="18" x2="14.01" y2="18" strokeWidth="3.5" strokeLinecap="round" />
			<line x1="18" y1="18" x2="18.01" y2="18" strokeWidth="3.5" strokeLinecap="round" />
		</svg>
	);
}

function NotchIcon() {
	return (
		<svg
			width="18"
			height="18"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2.5"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d="M4 3h16a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
			<path d="M9 9v4a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2V9" />
		</svg>
	);
}

function BellIcon() {
	return (
		<svg
			width="14"
			height="14"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2.5"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9z" />
			<path d="M13.73 21a2 2 0 0 1-3.46 0" />
		</svg>
	);
}

function ReloadIcon() {
	return (
		<svg
			width="14"
			height="14"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2.5"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
		</svg>
	);
}

function BatterySaverIcon() {
	return (
		<svg
			width="18"
			height="18"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.75"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<rect x="2" y="7" width="17" height="10" rx="2.5" />
			<path d="M21 10.5v3" />
			<path d="M11 10l-1.5 2h3L11 14" />
		</svg>
	);
}

function KeepAwakeIcon() {
	return (
		<svg
			width="18"
			height="18"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d="M17 8h1a4 4 0 1 1 0 8h-1" />
			<path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
			<line x1="6" y1="2" x2="6" y2="4" />
			<line x1="10" y1="2" x2="10" y2="4" />
			<line x1="14" y1="2" x2="14" y2="4" />
		</svg>
	);
}

function SmartClipboardIcon() {
	return (
		<svg
			width="17"
			height="17"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
			<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
			<path d="M9 14h6" />
			<path d="M9 10h6" />
		</svg>
	);
}
