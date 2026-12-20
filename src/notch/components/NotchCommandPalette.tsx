import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
	AppWindow,
	Bluetooth,
	Calculator,
	Calendar,
	Camera,
	CheckSquare,
	Clipboard,
	Layers,
	Mic,
	Moon,
	Pipette,
	RotateCcw,
	Search,
	Settings,
	SlidersHorizontal,
	Sparkles,
	Timer,
	Wifi,
	Workflow
} from "lucide-react";
import { useI18n } from "../../i18n";
import { evaluateMath } from "../utils/safeCalc";
import type { NotchPanelMode } from "../types";
import "./NotchCommandPalette.css";

interface InstalledApp {
	name: string;
	path: string;
}

interface PaletteItem {
	id: string;
	title: string;
	subtitle?: string;
	badge: string;
	kind: "calc" | "action" | "app" | "ai";
	icon?: ReactNode;
	appPath?: string;
	run: () => void | Promise<void>;
}

export interface NotchCommandPaletteProps {
	dir: "ltr" | "rtl";
	aiChatEnabled: boolean;
	onClose: () => void;
	onOpenPanel: (panel: NotchPanelMode) => void;
	onStartTimer: (seconds: number) => void;
	onToggleWifi: () => void | Promise<void>;
	onToggleBluetooth: () => void | Promise<void>;
	onToggleDnd: () => void;
	onToggleMic: () => void;
	onPickColor: () => void;
	onOpenSettings: () => void;
	onAskAi: (prompt: string) => void;
	onAskAboutScreen?: () => void;
}

export function NotchCommandPalette({
	dir,
	aiChatEnabled,
	onClose,
	onOpenPanel,
	onStartTimer,
	onToggleWifi,
	onToggleBluetooth,
	onToggleDnd,
	onToggleMic,
	onPickColor,
	onOpenSettings,
	onAskAi,
	onAskAboutScreen
}: NotchCommandPaletteProps) {
	const { t } = useI18n();
	const p = t.notchUi.palette;

	const inputRef = useRef<HTMLInputElement>(null);
	const listRef = useRef<HTMLDivElement>(null);
	const [query, setQuery] = useState("");
	const [selectedIdx, setSelectedIdx] = useState(0);
	const [apps, setApps] = useState<InstalledApp[]>([]);
	const [appIcons, setAppIcons] = useState<Record<string, string>>({});
	const iconPendingRef = useRef<Set<string>>(new Set());

	useEffect(() => {
		invoke("set_notch_keyboard_focus", { focused: true }).catch(() => {});
		inputRef.current?.focus();
		invoke<InstalledApp[]>("get_installed_apps")
			.then((list) => setApps(Array.isArray(list) ? list : []))
			.catch(() => {});
		return () => {
			invoke("set_notch_keyboard_focus", { focused: false }).catch(() => {});
		};
	}, []);

	const builtInActions = useMemo<PaletteItem[]>(() => {
		const nu = t.notchUi;
		const items: PaletteItem[] = [
			{
				id: "panel-cc",
				title: nu.navHome,
				badge: p.catPanel,
				kind: "action",
				icon: <SlidersHorizontal size={14} />,
				run: () => onOpenPanel("command-center")
			},
			{
				id: "panel-calendar",
				title: nu.navCalendar,
				badge: p.catPanel,
				kind: "action",
				icon: <Calendar size={14} />,
				run: () => onOpenPanel("calendar")
			},
			{
				id: "panel-tasks",
				title: nu.navTasks,
				badge: p.catPanel,
				kind: "action",
				icon: <CheckSquare size={14} />,
				run: () => onOpenPanel("tasks")
			},
			{
				id: "panel-ai",
				title: nu.navAi,
				badge: p.catPanel,
				kind: "action",
				icon: <Sparkles size={14} />,
				run: () => onOpenPanel("ai-chat")
			},
			{
				id: "panel-automations",
				title: t.automationsPanel.title,
				badge: p.catPanel,
				kind: "action",
				icon: <Workflow size={14} />,
				run: () => onOpenPanel("automations")
			},
			{
				id: "panel-clipboard",
				title: nu.navClipboard,
				badge: p.catPanel,
				kind: "action",
				icon: <Clipboard size={14} />,
				run: () => onOpenPanel("clipboard")
			},
			{
				id: "panel-shelf",
				title: p.openShelf,
				badge: p.catPanel,
				kind: "action",
				icon: <Layers size={14} />,
				run: () => onOpenPanel("shelf")
			},
			{
				id: "timer-25",
				title: p.pomodoro(25),
				badge: p.catTimer,
				kind: "action",
				icon: <Timer size={14} />,
				run: () => {
					onStartTimer(25 * 60);
					onOpenPanel("calendar");
				}
			},
			{
				id: "timer-15",
				title: p.pomodoro(15),
				badge: p.catTimer,
				kind: "action",
				icon: <Timer size={14} />,
				run: () => {
					onStartTimer(15 * 60);
					onOpenPanel("calendar");
				}
			},
			{
				id: "toggle-wifi",
				title: nu.wifi,
				badge: p.catSystem,
				kind: "action",
				icon: <Wifi size={14} />,
				run: () => {
					void onToggleWifi();
					onClose();
				}
			},
			{
				id: "toggle-bt",
				title: nu.bluetooth,
				badge: p.catSystem,
				kind: "action",
				icon: <Bluetooth size={14} />,
				run: () => {
					void onToggleBluetooth();
					onClose();
				}
			},
			{
				id: "toggle-dnd",
				title: p.toggleDnd,
				badge: p.catSystem,
				kind: "action",
				icon: <Moon size={14} />,
				run: () => {
					onToggleDnd();
					onClose();
				}
			},
			{
				id: "toggle-mic",
				title: p.toggleMic,
				badge: p.catSystem,
				kind: "action",
				icon: <Mic size={14} />,
				run: () => {
					onToggleMic();
					onClose();
				}
			},
			{
				id: "pick-color",
				title: p.pickColor,
				badge: p.catSystem,
				kind: "action",
				icon: <Pipette size={14} />,
				run: () => {
					onPickColor();
				}
			},
			...(aiChatEnabled && onAskAboutScreen
				? [
						{
							id: "ai-ask-screen",
							title: p.actAskScreen,
							badge: p.catAi,
							kind: "action" as const,
							icon: <Camera size={14} />,
							run: () => {
								onAskAboutScreen();
							}
						}
					]
				: []),
			{
				id: "open-settings",
				title: nu.heliumSettings,
				badge: p.catSystem,
				kind: "action",
				icon: <Settings size={14} />,
				run: () => {
					onOpenSettings();
					onClose();
				}
			},
			{
				id: "restart-helium",
				title: nu.restartHelium,
				badge: p.catSystem,
				kind: "action",
				icon: <RotateCcw size={14} />,
				run: () => {
					void invoke("restart_helium").catch(() => {});
				}
			}
		];
		return items;
	}, [t, p, onOpenPanel, onStartTimer, onToggleWifi, onToggleBluetooth, onToggleDnd, onToggleMic, onPickColor, onOpenSettings, onClose]);

	const results = useMemo<PaletteItem[]>(() => {
		const q = query.trim();
		const qLower = q.toLowerCase();
		const out: PaletteItem[] = [];

		const calcVal = q ? evaluateMath(q) : null;
		if (calcVal !== null) {
			out.push({
				id: "calc-result",
				title: `= ${calcVal}`,
				subtitle: p.calcCopy,
				badge: p.catCalc,
				kind: "calc",
				icon: <Calculator size={14} />,
				run: async () => {
					await writeText(calcVal).catch(() => {});
					onClose();
				}
			});
		}

		const matchingActions = qLower
			? builtInActions.filter(
					(a) =>
						a.title.toLowerCase().includes(qLower) ||
						a.badge.toLowerCase().includes(qLower)
				)
			: builtInActions.slice(0, 6);
		out.push(...matchingActions);

		if (qLower) {
			const matchingApps = apps
				.filter((app) => app.name.toLowerCase().includes(qLower))
				.slice(0, 8);
			for (const app of matchingApps) {
				out.push({
					id: `app-${app.path || app.name}`,
					title: app.name,
					subtitle: app.path,
					badge: p.catApp,
					kind: "app",
					appPath: app.path,
					run: () => {
						void invoke("open_app", { appName: app.path || app.name }).catch(() => {});
						onClose();
					}
				});
			}
		}

		if (aiChatEnabled && q.length >= 2 && calcVal === null) {
			out.push({
				id: "ask-ai",
				title: p.askAi(q),
				badge: p.catAi,
				kind: "ai",
				icon: <Sparkles size={14} />,
				run: () => onAskAi(q)
			});
		}

		return out;
	}, [query, builtInActions, apps, aiChatEnabled, p, onClose, onAskAi]);

	useEffect(() => {
		setSelectedIdx(0);
	}, [query]);

	useEffect(() => {
		const missing = results
			.filter((r) => r.kind === "app" && r.appPath && !appIcons[r.appPath] && !iconPendingRef.current.has(r.appPath))
			.map((r) => r.appPath as string);
		if (missing.length === 0) return;
		missing.forEach((path) => {
			iconPendingRef.current.add(path);
			invoke<string | null>("get_app_icon", { path })
				.then((icon) => {
					if (icon) {
						setAppIcons((prev) => ({ ...prev, [path]: icon }));
					}
				})
				.catch(() => {})
				.finally(() => iconPendingRef.current.delete(path));
		});
	}, [results, appIcons]);

	useEffect(() => {
		const el = listRef.current?.children[selectedIdx] as HTMLElement | undefined;
		el?.scrollIntoView({ block: "nearest" });
	}, [selectedIdx]);

	const executeItem = (item: PaletteItem | undefined) => {
		if (!item) return;
		void item.run();
	};

	return (
		<div
			className="palette-notch-wrapper"
			dir={dir}
			onClick={(e) => e.stopPropagation()}
			onWheel={(e) => e.stopPropagation()}
		>
			<div className="palette-search-row">
				<Search size={14} className="palette-search-icon" />
				<input
					ref={inputRef}
					type="text"
					className="palette-input"
					value={query}
					placeholder={p.placeholder}
					onChange={(e) => setQuery(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "ArrowDown") {
							e.preventDefault();
							setSelectedIdx((i) => (results.length > 0 ? (i + 1) % results.length : 0));
						} else if (e.key === "ArrowUp") {
							e.preventDefault();
							setSelectedIdx((i) =>
								results.length > 0 ? (i - 1 + results.length) % results.length : 0
							);
						} else if (e.key === "Enter") {
							e.preventDefault();
							executeItem(results[selectedIdx]);
						} else if (e.key === "Escape") {
							e.preventDefault();
							onClose();
						}
					}}
				/>
				<span className="palette-kbd">Esc</span>
			</div>

			<div className="palette-list" ref={listRef}>
				{results.length === 0 ? (
					<div className="palette-empty">{p.empty}</div>
				) : (
					results.map((item, idx) => {
						const appIcon = item.appPath ? appIcons[item.appPath] : undefined;
						return (
							<button
								key={item.id}
								type="button"
								className={`palette-item${idx === selectedIdx ? " is-selected" : ""}${item.kind === "calc" ? " is-calc" : ""}`}
								onMouseEnter={() => setSelectedIdx(idx)}
								onClick={() => executeItem(item)}
							>
								<span className="palette-item-icon">
									{item.kind === "app" ? (
										appIcon ? (
											<img src={appIcon} alt="" draggable={false} />
										) : (
											<AppWindow size={14} />
										)
									) : (
										item.icon
									)}
								</span>
								<span className="palette-item-meta">
									<span className="palette-item-title">{item.title}</span>
									{item.subtitle && (
										<span className="palette-item-sub">{item.subtitle}</span>
									)}
								</span>
								<span className="palette-item-badge">{item.badge}</span>
							</button>
						);
					})
				)}
			</div>
		</div>
	);
}
