import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { ChevronRight, Sun, Volume2 } from "lucide-react";
import { useI18n } from "../../i18n";
import type { BatteryDetails } from "../../batteryTooltip";
import type { NotchPanelMode, WifiStatus } from "../types";
import { WifiIcon } from "./NotchAtoms";
import "../../components/QuickPanel.css";

export interface NotchCommandCenterPanelProps {
	dir: "ltr" | "rtl";
	wifiEnabled: boolean;
	wifiConnected: boolean;
	wifiStatus: WifiStatus | null;
	toggleWifi: () => void | Promise<void>;
	handleWifiRightClick: (e: MouseEvent) => void;
	dockMode: string;
	onDockMode: (mode: string) => void;
	bluetoothEnabled: boolean;
	bluetoothBusy: boolean;
	btConnectedNames: string[];
	toggleBluetooth: () => void | Promise<void>;
	handleBluetoothRightClick: (e: MouseEvent) => void;
	notchMode: string;
	onNotchMode: (mode: string) => void;
	notificationsSilent: boolean;
	toggleNotificationsSilentSetting: () => void;
	hasNotifications: boolean;
	batteryDetails: BatteryDetails | null;
	batterySaverEnabled: boolean;
	openBatterySaverSettings: () => void;
	keepAwakeEnabled: boolean;
	toggleKeepAwake: () => void;
	clipboardEnabled: boolean;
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
	onDockMode,
	bluetoothEnabled,
	bluetoothBusy,
	btConnectedNames,
	toggleBluetooth,
	handleBluetoothRightClick,
	notchMode,
	onNotchMode,
	notificationsSilent,
	toggleNotificationsSilentSetting,
	hasNotifications,
	batteryDetails,
	batterySaverEnabled,
	openBatterySaverSettings,
	keepAwakeEnabled,
	toggleKeepAwake,
	clipboardEnabled,
	openSettingsWindow,
	setNotchPanelMode,
	displayVolume,
	handleVolumeChange,
	currentBrightness,
	handleBrightnessChange
}: NotchCommandCenterPanelProps) {
	const { t } = useI18n();
	const nu = t.notchUi;
	const q = nu.quick;

	const mode = (
		icon: ReactNode,
		name: string,
		current: string,
		choose: (mode: string) => void
	) => (
		<div className="q-mode">
			{icon}
			<span>{name}</span>
			<div className="q-seg" role="group" aria-label={name}>
				{(["fixed", "smart", "work", "peek"] as const).map((value) => (
					<button
						key={value}
						type="button"
						aria-pressed={current === value}
						onClick={() => current !== value && choose(value)}
					>
						{q[value]}
					</button>
				))}
			</div>
		</div>
	);

	const level = (
		icon: ReactNode,
		name: string,
		percent: number,
		change: (percent: number) => void
	) => (
		<div className="q-level">
			{icon}
			<span>{name}</span>
			<input
				type="range"
				min={0}
				max={100}
				value={percent}
				aria-label={name}
				style={{ "--p": `${percent}%` } as CSSProperties}
				onChange={(e) => change(Number(e.target.value))}
			/>
			<output>{percent}%</output>
		</div>
	);

	const action = (
		icon: ReactNode,
		name: string,
		title: string,
		onClick: () => void,
		more?: { on?: boolean; isNew?: boolean; onContextMenu?: (e: MouseEvent) => void }
	) => (
		<button
			type="button"
			className="q-act"
			title={title}
			aria-pressed={more?.on}
			data-new={more?.isNew || undefined}
			onClick={onClick}
			onContextMenu={more?.onContextMenu}
		>
			{icon}
			<span>{name}</span>
		</button>
	);

	return (
		<motion.div
			className="command-center-content-minimal quick"
			dir={dir}
			onClick={(e) => e.stopPropagation()}
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.1 } }}
			transition={{ type: "spring", stiffness: 400, damping: 30 }}
		>
			<div className="q-net">
				<div className={`q-tile${wifiEnabled ? " on" : ""}`} onContextMenu={handleWifiRightClick}>
					<button
						type="button"
						className="q-main"
						aria-pressed={wifiEnabled}
						onClick={() => void toggleWifi()}
					>
						<span className="q-ico">
							<WifiIcon enabled={wifiEnabled} connected={wifiConnected} />
						</span>
						<span className="q-txt">
							<b>{nu.wifi}</b>
							<span dir="auto">
								{wifiStatus === null
									? "…"
									: !wifiEnabled
										? t.common.off
										: wifiConnected
											? (wifiStatus.ssid ?? t.common.connected)
											: t.common.notConnected}
							</span>
						</span>
					</button>
					<button
						type="button"
						className="q-more"
						aria-label={nu.wifiNetworks}
						title={nu.wifiNetworks}
						onClick={() => setNotchPanelMode("wifi")}
					>
						<ChevronRight className="q-flip" aria-hidden="true" />
					</button>
				</div>
				<div
					className={`q-tile${bluetoothEnabled ? " on" : ""}`}
					aria-busy={bluetoothBusy}
					onContextMenu={handleBluetoothRightClick}
				>
					<button
						type="button"
						className="q-main"
						aria-pressed={bluetoothEnabled}
						onClick={() => {
							if (!bluetoothBusy) void toggleBluetooth();
						}}
					>
						<span className="q-ico">
							<BluetoothIcon />
						</span>
						<span className="q-txt">
							<b>{nu.bluetooth}</b>
							<span dir="auto">
								{!bluetoothEnabled
									? t.common.off
									: btConnectedNames.length === 1
										? btConnectedNames[0]
										: btConnectedNames.length > 1
											? nu.bluetoothConnectedCount(btConnectedNames.length)
											: t.common.notConnected}
							</span>
						</span>
					</button>
					<button
						type="button"
						className="q-more"
						aria-label={nu.bluetoothDevices}
						title={nu.bluetoothDevices}
						onClick={() => setNotchPanelMode("bluetooth")}
					>
						<ChevronRight className="q-flip" aria-hidden="true" />
					</button>
				</div>
			</div>

			<div className="q-modes">
				{mode(<DockIcon />, q.dock, dockMode, onDockMode)}
				{mode(<NotchIcon />, q.notch, notchMode, onNotchMode)}
			</div>

			<div className="q-levels">
				{level(<Volume2 aria-hidden="true" />, q.volume, Math.round(displayVolume * 100), (v) =>
					handleVolumeChange(v / 100)
				)}
				{level(<Sun aria-hidden="true" />, q.brightness, currentBrightness, handleBrightnessChange)}
			</div>

			<div className="q-acts">
				{action(
					<MoonIcon />,
					q.focus,
					nu.focusDnd(notificationsSilent),
					toggleNotificationsSilentSetting,
					{ on: notificationsSilent }
				)}
				{batteryDetails?.present
					? action(
							<BatterySaverIcon />,
							q.saver,
							nu.energySaver(batterySaverEnabled),
							openBatterySaverSettings,
							{ on: batterySaverEnabled }
						)
					: action(<KeepAwakeIcon />, q.awake, nu.keepAwake(keepAwakeEnabled), toggleKeepAwake, {
							on: keepAwakeEnabled
						})}
				{clipboardEnabled &&
					action(<SmartClipboardIcon />, q.clipboard, nu.smartClipboard, () =>
						setNotchPanelMode("clipboard")
					)}
				{action(
					<BellIcon />,
					q.alerts,
					nu.notificationsBtnTitle,
					() => setNotchPanelMode("notifications"),
					{
						isNew: hasNotifications,
						onContextMenu: (e) => {
							e.preventDefault();
							e.stopPropagation();
							invoke("open_notification_center").catch(() => {});
						}
					}
				)}
				{action(<SettingsIcon />, q.settings, nu.heliumSettings, openSettingsWindow)}
				{action(<ReloadIcon />, q.restart, nu.restartHelium, () => {
					invoke("restart_helium").catch(() => {});
				})}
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
