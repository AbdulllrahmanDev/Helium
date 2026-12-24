import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type MouseEvent,
	type ReactNode,
	type WheelEvent
} from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow, WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Check, ChevronUp, Speaker } from "lucide-react";
import { formatDuration, type BatteryDetails } from "../../batteryTooltip";
import type { TrayApp } from "../../dockApps";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import { useI18n } from "../../i18n";
import type { NotchPanelMode, WifiStatus } from "../../notch/types";
import { useSetting } from "../../settings/settingsStore";
import "./DockTray.css";

export type TrayPanel = "apps" | "sound" | "battery";

interface Volume {
	volume: number;
	is_muted: boolean;
}
interface OutputDevice {
	id: string;
	name: string;
	is_default: boolean;
}

/** Space between the bar and what opens from it. */
const GAP = 16;
const EDGE = 8;

const Svg = ({ children }: { children: ReactNode }) => (
	<svg
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		strokeWidth="2"
		strokeLinecap="round"
		strokeLinejoin="round"
		aria-hidden="true"
	>
		{children}
	</svg>
);

const VolumeGlyph = ({ percent }: { percent: number }) => (
	<Svg>
		<path d="M11 5 6 9H2v6h4l5 4z" />
		{percent > 0 ? (
			<>
				<path d="M15.5 8.5a5 5 0 0 1 0 7" />
				<path d="M19 5a10 10 0 0 1 0 14" opacity={percent > 50 ? 1 : 0.35} />
			</>
		) : (
			<path d="m16 9 6 6M22 9l-6 6" />
		)}
	</Svg>
);

const BatteryGlyph = ({ percent, charging }: { percent: number; charging: boolean }) => (
	<Svg>
		<rect x="2" y="7" width="16" height="10" rx="2.5" />
		<path d="M22 11v2" />
		{charging ? (
			<path d="m10.5 9-2 3h3l-2 3" strokeWidth="1.6" />
		) : (
			<rect
				x="4.5"
				y="9.5"
				width={(11 * percent) / 100}
				height="5"
				rx="1"
				fill="currentColor"
				stroke="none"
			/>
		)}
	</Svg>
);

const WifiGlyph = ({ connected }: { connected: boolean }) => (
	<Svg>
		{connected ? (
			<path d="M12 20h.01M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 14 0M2 8.8a15 15 0 0 1 20 0" />
		) : (
			<path d="M12 20h.01M8.5 16.4a5 5 0 0 1 7 0M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8A15 15 0 0 0 10.7 5M5 12.9a10 10 0 0 1 5.2-2.7M19 12.9a10 10 0 0 0-2-1.5m-15-9.4 20 20" />
		)}
	</Svg>
);

/** Reads a value now, on every `event`, and every `ms` while `on`. */
function usePolled<T>(on: boolean, command: string, ms: number, event?: string): [T | null, () => void] {
	const [value, setValue] = useState<T | null>(null);
	const read = () => {
		if (on) invoke<T>(command).then(setValue, () => {});
	};
	useEffect(() => {
		read();
		if (!on) return;
		const timer = window.setInterval(read, ms);
		return () => window.clearInterval(timer);
	}, [on]);
	useTauriEvent(event ?? "dock-tray-unused", read);
	return [value, read];
}

interface DockTrayProps {
	vertical: boolean;
	position: string;
	scale: number;
	apps: TrayApp[];
	icons: Record<string, string>;
	panel: TrayPanel | null;
	onPanel: (panel: TrayPanel | null) => void;
	/** The open panel moved or changed size, so its clickable area must follow. */
	onPanelResize: () => void;
}

/** Small controls after the icons: background apps, language, Wi-Fi, volume, battery and clock. */
export function DockTray({
	vertical,
	position,
	scale,
	apps,
	icons,
	panel,
	onPanel,
	onPanelResize
}: DockTrayProps) {
	const { lang, dir } = useI18n();
	const tr = (en: string, ar: string) => (lang === "ar" ? ar : en);
	const showApps = useSetting("helium-dock-tray-apps");
	const showLang = useSetting("helium-dock-tray-lang");
	const notchOn = useSetting("helium-notch-enabled");
	const showNet = useSetting("helium-dock-tray-net") && notchOn;
	const showSound = useSetting("helium-dock-tray-sound");
	const wantsBattery = useSetting("helium-dock-tray-battery");
	const showClock = useSetting("helium-dock-tray-clock");
	const showDate = useSetting("helium-dock-tray-date");
	const time24 = useSetting("helium-time-format-24h");

	const [now, setNow] = useState(() => new Date());
	useEffect(() => {
		if (!showClock) return;
		let timer = 0;
		const tick = () => {
			setNow(new Date());
			timer = window.setTimeout(tick, 60000 - (Date.now() % 60000) + 20);
		};
		tick();
		return () => window.clearTimeout(timer);
	}, [showClock]);

	const [wifi] = usePolled<WifiStatus>(showNet, "get_wifi_status", 60000, "wifi-changed");
	const [battery] = usePolled<BatteryDetails>(wantsBattery, "get_battery_details", 30000);
	const [saver] = usePolled<boolean>(
		wantsBattery && panel === "battery",
		"get_battery_saver_state",
		5000
	);
	const [layout, setLayout] = useState<string | null>(null);
	useEffect(() => {
		if (showLang) invoke<string | null>("get_keyboard_layout").then(setLayout, () => {});
	}, [showLang]);
	useTauriEvent<string>("keyboard-layout-change", setLayout);

	const [volume, setVolume] = useState<Volume>({ volume: 0, is_muted: false });
	const beforeMute = useRef(0.5);
	const takeVolume = (next: Volume) => {
		if (next.volume > 0.01) beforeMute.current = next.volume;
		setVolume(next);
	};
	useEffect(() => {
		if (showSound) invoke<Volume>("get_volume_state").then(takeVolume, () => {});
	}, [showSound]);
	useTauriEvent<Volume>("volume-change", takeVolume);
	const percent = volume.is_muted ? 0 : Math.round(volume.volume * 100);
	const applyVolume = (next: number) => {
		const value = Math.max(0, Math.min(1, Math.round(next * 100) / 100));
		takeVolume({ volume: value, is_muted: value <= 0.01 });
		invoke("set_volume", { volume: value }).catch(() => {});
	};
	const onWheel = (e: WheelEvent) => {
		e.stopPropagation();
		applyVolume(percent / 100 + (e.deltaY < 0 ? 0.05 : -0.05));
	};

	const [devices, setDevices] = useState<OutputDevice[]>([]);
	const readDevices = () =>
		invoke<OutputDevice[]>("list_audio_output_devices").then(setDevices, () => {});
	useEffect(() => {
		if (panel === "sound") void readDevices();
	}, [panel]);

	/* What opens floats clear of the bar, next to its button. */
	const bar = useRef<HTMLDivElement>(null);
	const pop = useRef<HTMLDivElement>(null);
	const place = () => {
		const box = pop.current;
		const button = bar.current?.querySelector(`[data-tray="${panel}"]`)?.getBoundingClientRect();
		const dock = bar.current?.closest(".dock")?.getBoundingClientRect();
		if (!box || !button || !dock) return;
		const { width, height } = box.getBoundingClientRect();
		const within = (at: number, room: number) => Math.max(EDGE, Math.min(room - EDGE, at));
		const left =
			position === "left"
				? dock.right + GAP
				: position === "right"
					? dock.left - width - GAP
					: within(button.left + button.width / 2 - width / 2, window.innerWidth - width);
		const top = vertical
			? within(button.top + button.height / 2 - height / 2, window.innerHeight - height)
			: dock.top - height - GAP;
		box.style.left = `${left / scale}px`;
		box.style.top = `${top / scale}px`;
	};
	useLayoutEffect(place);
	useEffect(() => {
		if (!panel || !pop.current) return;
		const observer = new ResizeObserver(() => {
			place();
			onPanelResize();
		});
		observer.observe(pop.current);
		pop.current.querySelector<HTMLElement>("button, input")?.focus({ preventScroll: true });
		return () => observer.disconnect();
	}, [panel]);
	const close = () => {
		bar.current
			?.querySelector<HTMLElement>(`[data-tray="${panel}"]`)
			?.focus({ preventScroll: true });
		onPanel(null);
	};

	const openInNotch = async (mode: NotchPanelMode) => {
		onPanel(null);
		// Each display has its own pair of windows: dock and main, dock-2 and main-2.
		const pair = getCurrentWebviewWindow().label.replace("dock", "main");
		const visible = await WebviewWindow.getByLabel(pair)
			.then((win) => win?.isVisible())
			.catch(() => false);
		emit("notch-open-panel", { target: visible ? pair : "main", mode }).catch(() => {});
	};
	const openApp = async (app: TrayApp) => {
		close();
		if (app.window_handles.length > 0) {
			const shown = await invoke("focus_window", { hwnd: app.window_handles[0] }).then(
				() => true,
				() => false
			);
			if (shown) return;
		}
		if (app.tray_ids[0]) invoke("activate_tray_icon", { trayId: app.tray_ids[0] }).catch(() => {});
	};
	const appMenu = (e: MouseEvent, app: TrayApp) => {
		e.preventDefault();
		e.stopPropagation();
		if (!app.tray_ids[0]) return;
		close();
		invoke("show_tray_context_menu", { trayId: app.tray_ids[0] }).catch(() => {});
	};

	const [time, period = ""] = now
		.toLocaleTimeString("en-US", {
			hour: time24 ? "2-digit" : "numeric",
			minute: "2-digit",
			hourCycle: time24 ? "h23" : "h12"
		})
		.split(/\s/);
	const date = now.toLocaleDateString(tr("en-GB", "ar-EG"), { day: "numeric", month: "short" });
	const charge = battery?.present ? (battery.percent ?? 0) : null;
	const charging = Boolean(battery?.charging);

	const button = (
		id: string,
		label: string,
		content: ReactNode,
		onClick: () => void,
		more?: { opens?: boolean; onWheel?: (e: WheelEvent) => void; onContextMenu?: () => void }
	) => (
		<button
			type="button"
			data-tray={id}
			aria-label={label}
			aria-haspopup={more?.opens ? "dialog" : undefined}
			aria-expanded={more?.opens ? panel === id : undefined}
			onClick={onClick}
			onWheel={more?.onWheel}
			onContextMenu={(e) => {
				e.preventDefault();
				e.stopPropagation();
				more?.onContextMenu?.();
			}}
		>
			{content}
			{!panel && (
				<span className="dock-tray-tip" dir={dir} aria-hidden="true">
					{label}
				</span>
			)}
		</button>
	);
	const toggle = (id: TrayPanel) => () => onPanel(panel === id ? null : id);

	if (!(showApps || showLang || showNet || showSound || charge !== null || showClock)) return null;

	const names = {
		apps: tr("Background apps", "برامج الخلفية"),
		sound: tr("Sound", "الصوت"),
		battery: tr("Battery", "البطارية")
	};
	const timeLeft = battery?.charging
		? battery.seconds_to_full
			? tr("Full in ", "تكتمل خلال ") + formatDuration(battery.seconds_to_full, lang)
			: tr("Charging", "قيد الشحن")
		: battery?.plugged_in
			? tr("Plugged in", "موصولة بالكهرباء")
			: battery?.seconds_left
				? tr("About ", "متبقٍ نحو ") + formatDuration(battery.seconds_left, lang) + tr(" left", "")
				: "";

	return (
		<>
			<div className="dock-app-divider" role="separator" />
			<div className="dock-tray" ref={bar} onClick={(e) => e.stopPropagation()}>
				{showApps &&
					button("apps", names.apps, <ChevronUp aria-hidden="true" />, toggle("apps"), {
						opens: true
					})}
				{showLang &&
					layout &&
					button(
						"lang",
						tr("Keyboard language", "لغة لوحة المفاتيح"),
						<b>{layout === "AR" ? "ع" : layout}</b>,
						() => invoke("next_keyboard_layout").catch(() => {})
					)}
				{showNet &&
					button(
						"net",
						`${tr("Wi-Fi", "واي فاي")}: ${
							!wifi?.enabled
								? tr("Off", "مُعطّل")
								: wifi.connected
									? (wifi.ssid ?? tr("Connected", "متصل"))
									: tr("Not connected", "غير متصل")
						}`,
						<WifiGlyph connected={Boolean(wifi?.enabled && wifi.connected)} />,
						() => void openInNotch("wifi")
					)}
				{showSound &&
					button(
						"sound",
						`${tr("Volume", "الصوت")} ${percent}%`,
						<VolumeGlyph percent={percent} />,
						toggle("sound"),
						{
							opens: true,
							onWheel,
							onContextMenu: () => void invoke("open_sound_settings").catch(() => {})
						}
					)}
				{charge !== null &&
					button(
						"battery",
						`${names.battery} ${charge}%`,
						<BatteryGlyph percent={charge} charging={charging} />,
						toggle("battery"),
						{ opens: true }
					)}
				{showClock &&
					button(
						"clock",
						tr("Calendar", "التقويم"),
						<span className="dock-tray-time">
							<b dir="ltr">
								{time}
								{!vertical && period && ` ${period}`}
							</b>
							{showDate && <span dir="auto">{date}</span>}
						</span>,
						() => notchOn && void openInNotch("calendar")
					)}
			</div>
			{panel &&
				createPortal(
					<div
						ref={pop}
						className={`dock-popover is-${panel}`}
						role="dialog"
						aria-label={names[panel]}
						dir={dir}
						style={{ zoom: scale }}
						onClick={(e) => e.stopPropagation()}
						onContextMenu={(e) => {
							e.preventDefault();
							e.stopPropagation();
						}}
						onKeyDown={(e) => e.key === "Escape" && close()}
					>
						{panel === "apps" &&
							(apps.length > 0 ? (
								<div className="dock-popover-apps">
									{apps.map((app) => (
										<button
											key={app.tray_ids[0] || app.path || app.name}
											type="button"
											aria-label={app.name}
											onClick={() => void openApp(app)}
											onContextMenu={(e) => appMenu(e, app)}
										>
											{icons[app.path] ? (
												<img src={icons[app.path]} alt="" draggable={false} />
											) : (
												<i>{(app.name.trim()[0] || "?").toUpperCase()}</i>
											)}
											<span className="dock-popover-name" aria-hidden="true">
												<bdi>{app.name}</bdi>
											</span>
										</button>
									))}
								</div>
							) : (
								<p>{tr("No background apps", "لا توجد برامج في الخلفية")}</p>
							))}
						{panel === "sound" && (
							<div onWheel={onWheel}>
								<div className="dock-popover-volume">
									<button
										type="button"
										aria-label={tr("Mute", "كتم الصوت")}
										aria-pressed={percent === 0}
										onClick={() => applyVolume(percent === 0 ? beforeMute.current : 0)}
									>
										<VolumeGlyph percent={percent} />
									</button>
									<input
										type="range"
										min={0}
										max={100}
										value={percent}
										aria-label={tr("Volume", "الصوت")}
										style={{ "--p": `${percent}%` } as CSSProperties}
										onChange={(e) => applyVolume(Number(e.target.value) / 100)}
									/>
									<output>{percent}%</output>
								</div>
								{devices.length > 0 && <h3>{tr("Play through", "تشغيل الصوت من")}</h3>}
								<div role="radiogroup" aria-label={tr("Play through", "تشغيل الصوت من")}>
									{devices.map((device) => (
										<button
											key={device.id}
											type="button"
											className="dock-popover-row"
											role="radio"
											aria-checked={device.is_default}
											onClick={() => {
												if (device.is_default) return;
												invoke("set_default_audio_output", { deviceId: device.id })
													.then(() => invoke<Volume>("get_volume_state").then(takeVolume))
													.catch(() => {})
													.finally(() => void readDevices());
											}}
										>
											<Speaker aria-hidden="true" />
											<span dir="auto" title={device.name}>
												{device.name}
											</span>
											{device.is_default && <Check aria-hidden="true" />}
										</button>
									))}
								</div>
							</div>
						)}
						{panel === "battery" && charge !== null && (
							<>
								<div className="dock-popover-battery">
									<BatteryGlyph percent={charge} charging={charging} />
									<b>{charge}%</b>
									<span>{timeLeft}</span>
								</div>
								<button
									type="button"
									className="dock-popover-row"
									onClick={() => {
										close();
										invoke("open_battery_saver_settings").catch(() => {});
									}}
								>
									<span>{tr("Energy saver", "توفير الطاقة")}</span>
									<small>{saver ? tr("On", "مُفعّل") : tr("Off", "مُعطّل")}</small>
								</button>
							</>
						)}
					</div>,
					document.body
				)}
		</>
	);
}
