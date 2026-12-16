import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { AppWindow, Pencil, Play, Plus, Search, Trash2, Workflow, X } from "lucide-react";
import { SettingRow } from "./SettingRow";
import { ZenithSelect } from "../components/ZenithSelect";
import { useI18n } from "../i18n";
import type {
	AutomationAction,
	AutomationTrigger,
	AutomationsSnapshot,
	LocalAutomationRule
} from "../types/automations";
import "./AutomationsTab.css";

interface AutomationsTabProps {
	automationsEnabled: boolean;
	toggleAutomationsEnabled: () => void;
}

type TriggerKind = AutomationTrigger["kind"];
type ActionKind = AutomationAction["kind"];

interface InstalledAppItem {
	name: string;
	path: string;
	executable?: string | null;
}

type AppPickerTarget = null | { kind: "trigger" } | { kind: "action"; index: number };

function exeFromPath(path: string): string {
	const base = path.trim().split(/[/\\]/).pop() ?? "";
	return base.toLowerCase();
}

function defaultTrigger(kind: TriggerKind): AutomationTrigger {
	switch (kind) {
		case "app_focused":
			return { kind: "app_focused", exe: "acad.exe" };
		case "app_closed":
			return { kind: "app_closed", exe: "acad.exe" };
		case "daily":
			return { kind: "daily", time_hhmm: "22:00", weekdays: [] };
		case "startup":
			return { kind: "startup" };
		case "interval":
			return { kind: "interval", every_minutes: 30 };
		case "power_plugged":
			return { kind: "power_plugged" };
		case "power_unplugged":
			return { kind: "power_unplugged" };
		case "idle":
			return { kind: "idle", minutes: 10 };
		case "pomodoro_start":
			return { kind: "pomodoro_start" };
		case "pomodoro_complete":
			return { kind: "pomodoro_complete" };
		case "low_battery":
			return { kind: "low_battery" };
		case "prayer_time":
			return { kind: "prayer_time" };
		default:
			return { kind: "manual" };
	}
}

function defaultAction(kind: ActionKind): AutomationAction {
	switch (kind) {
		case "set_volume":
			return { kind: "set_volume", percent: 25 };
		case "set_brightness":
			return { kind: "set_brightness", percent: 40 };
		case "set_night_light":
			return { kind: "set_night_light", percent: 60 };
		case "set_keep_awake":
			return { kind: "set_keep_awake", enabled: true };
		case "set_dnd":
			return { kind: "set_dnd", enabled: true };
		case "notify_notch":
			return { kind: "notify_notch", title: "Zenith", message: "Automation ran" };
		case "open_url":
			return { kind: "open_url", url: "https://" };
		case "webhook_post":
			return { kind: "webhook_post", url: "https://" };
		case "launch_app":
			return { kind: "launch_app", path: "", name: "" };
		case "open_folder":
			return { kind: "open_folder", path: "" };
		case "media_play_pause":
			return { kind: "media_play_pause" };
		case "clear_clipboard":
			return { kind: "clear_clipboard" };
	}
}

export function AutomationsTab({
	automationsEnabled,
	toggleAutomationsEnabled
}: AutomationsTabProps) {
	const { lang } = useI18n();
	const isAr = lang === "ar";
	const [snapshot, setSnapshot] = useState<AutomationsSnapshot>({ rules: [], runs: [] });
	const [editorOpen, setEditorOpen] = useState(false);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [name, setName] = useState("");
	const [trigger, setTrigger] = useState<AutomationTrigger>({ kind: "manual" });
	const [actions, setActions] = useState<AutomationAction[]>([
		{ kind: "set_dnd", enabled: true }
	]);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [appPickerTarget, setAppPickerTarget] = useState<AppPickerTarget>(null);
	const [installedApps, setInstalledApps] = useState<InstalledAppItem[]>([]);
	const [loadingApps, setLoadingApps] = useState(false);
	const [appSearch, setAppSearch] = useState("");
	const [appIcons, setAppIcons] = useState<Record<string, string>>({});
	const attemptedIconsRef = useRef<Set<string>>(new Set());

	useEffect(() => {
		if (!appPickerTarget || installedApps.length > 0) return;
		let cancelled = false;
		setLoadingApps(true);
		Promise.all([
			invoke<InstalledAppItem[]>("get_active_windows").catch(() => [] as InstalledAppItem[]),
			invoke<InstalledAppItem[]>("get_installed_apps").catch(() => [] as InstalledAppItem[])
		])
			.then(([activeApps, installed]) => {
				if (cancelled) return;
				const seen = new Set<string>();
				const merged: InstalledAppItem[] = [];
				for (const app of [...activeApps, ...installed]) {
					const exe = exeFromPath(app.executable || app.path);
					if (!exe || exe === "zenith.exe" || seen.has(exe)) continue;
					seen.add(exe);
					merged.push({ name: app.name || exe, path: app.path, executable: exe });
				}
				merged.sort((a, b) => a.name.localeCompare(b.name));
				setInstalledApps(merged);
			})
			.finally(() => {
				if (!cancelled) setLoadingApps(false);
			});
		return () => {
			cancelled = true;
		};
	}, [appPickerTarget, installedApps.length]);

	const filteredApps = useMemo(() => {
		const q = appSearch.trim().toLowerCase();
		if (!q) return installedApps.slice(0, 60);
		return installedApps
			.filter(
				(a) =>
					a.name.toLowerCase().includes(q) ||
					(a.executable ?? "").toLowerCase().includes(q) ||
					a.path.toLowerCase().includes(q)
			)
			.slice(0, 60);
	}, [installedApps, appSearch]);

	useEffect(() => {
		if (!appPickerTarget) return;
		for (const app of filteredApps.slice(0, 24)) {
			if (!app.path || attemptedIconsRef.current.has(app.path)) continue;
			attemptedIconsRef.current.add(app.path);
			invoke<string | null>("get_app_icon", { path: app.path })
				.then((icon) => {
					if (icon) {
						setAppIcons((prev) => ({ ...prev, [app.path]: icon }));
					}
				})
				.catch(() => {});
		}
	}, [appPickerTarget, filteredApps]);

	useEffect(() => {
		invoke<AutomationsSnapshot>("automations_get_snapshot")
			.then(setSnapshot)
			.catch(() => {});
		let unlisten: (() => void) | undefined;
		listen<AutomationsSnapshot>("automations-updated", (ev) => {
			if (ev.payload) setSnapshot(ev.payload);
		})
			.then((fn) => {
				unlisten = fn;
			})
			.catch(() => {});
		return () => {
			unlisten?.();
		};
	}, []);

	const openNew = () => {
		setEditingId(null);
		setName("");
		setTrigger({ kind: "manual" });
		setActions([{ kind: "set_dnd", enabled: true }]);
		setErrorMsg(null);
		setEditorOpen(true);
	};

	const openEdit = (rule: LocalAutomationRule) => {
		setEditingId(rule.id);
		setName(rule.name);
		setTrigger(rule.trigger);
		setActions(rule.actions.length > 0 ? rule.actions : [{ kind: "set_dnd", enabled: true }]);
		setErrorMsg(null);
		setEditorOpen(true);
	};

	const handleSave = async () => {
		if (!name.trim()) {
			setErrorMsg(isAr ? "اكتب اسم القاعدة" : "Rule name is required");
			return;
		}
		setErrorMsg(null);
		try {
			const next = await invoke<AutomationsSnapshot>("automations_upsert_rule", {
				input: {
					id: editingId,
					name: name.trim(),
					enabled: true,
					cooldown_secs: 30,
					trigger,
					actions
				}
			});
			setSnapshot(next);
			setEditorOpen(false);
		} catch (e) {
			setErrorMsg(String(e));
		}
	};

	const addPreset = async (
		presetName: string,
		presetTrigger: AutomationTrigger,
		presetActions: AutomationAction[]
	) => {
		try {
			const next = await invoke<AutomationsSnapshot>("automations_upsert_rule", {
				input: {
					id: null,
					name: presetName,
					enabled: true,
					cooldown_secs: 30,
					trigger: presetTrigger,
					actions: presetActions
				}
			});
			setSnapshot(next);
		} catch {}
	};

	const triggerLabel = (tr: AutomationTrigger) => {
		switch (tr.kind) {
			case "manual":
				return isAr ? "تشغيل يدوي" : "Manual";
			case "app_focused":
				return isAr ? `عند فتح ${tr.exe}` : `When ${tr.exe} focused`;
			case "app_closed":
				return isAr ? `عند إغلاق ${tr.exe}` : `When ${tr.exe} closed`;
			case "daily":
				return isAr ? `يومياً ${tr.time_hhmm}` : `Daily ${tr.time_hhmm}`;
			case "startup":
				return isAr ? "عند بدء التشغيل" : "On Startup";
			case "interval":
				return isAr ? `كل ${tr.every_minutes} دقيقة` : `Every ${tr.every_minutes}m`;
			case "power_plugged":
				return isAr ? "توصيل الشاحن" : "Charger Plugged";
			case "power_unplugged":
				return isAr ? "فصل الشاحن" : "On Battery";
			case "idle":
				return isAr ? `خمول ${tr.minutes} دقيقة` : `Idle ${tr.minutes}m`;
			case "pomodoro_start":
				return isAr ? "بدء التركيز" : "Focus Start";
			case "pomodoro_complete":
				return isAr ? "انتهاء التركيز" : "Focus End";
			case "low_battery":
				return isAr ? "انخفاض البطارية" : "Low Battery";
			case "prayer_time":
				return isAr ? "وقت الصلاة" : "Prayer Time";
		}
	};

	const actionLabel = (a: AutomationAction) => {
		switch (a.kind) {
			case "set_volume":
				return isAr ? `الصوت ${a.percent}%` : `Volume ${a.percent}%`;
			case "set_brightness":
				return isAr ? `السطوع ${a.percent}%` : `Brightness ${a.percent}%`;
			case "set_night_light":
				return isAr ? `الوضع الليلي ${a.percent}%` : `Night Light ${a.percent}%`;
			case "set_keep_awake":
				return isAr
					? `منع السكون: ${a.enabled ? "تشغيل" : "إيقاف"}`
					: `Keep Awake: ${a.enabled ? "On" : "Off"}`;
			case "set_dnd":
				return isAr
					? `عدم الإزعاج: ${a.enabled ? "تشغيل" : "إيقاف"}`
					: `DND: ${a.enabled ? "On" : "Off"}`;
			case "notify_notch":
				return isAr ? "تنبيه النوتش" : "Notch Alert";
			case "open_url":
				return isAr ? "فتح رابط" : "Open URL";
			case "webhook_post":
				return "Webhook";
			case "launch_app":
				return isAr
					? `تشغيل ${a.name || exeFromPath(a.path) || "برنامج"}`
					: `Launch ${a.name || exeFromPath(a.path) || "App"}`;
			case "open_folder":
				return isAr ? "فتح مجلد" : "Open Folder";
			case "media_play_pause":
				return isAr ? "إيقاف/تشغيل الوسائط" : "Media Play/Pause";
			case "clear_clipboard":
				return isAr ? "مسح الحافظة" : "Clear Clipboard";
		}
	};

	const handlePickApp = (app: InstalledAppItem) => {
		const exe = exeFromPath(app.executable || app.path);
		if (appPickerTarget?.kind === "trigger") {
			if (trigger.kind === "app_focused" || trigger.kind === "app_closed") {
				setTrigger({ kind: trigger.kind, exe: exe || app.name });
			}
		} else if (appPickerTarget?.kind === "action") {
			const next = [...actions];
			next[appPickerTarget.index] = {
				kind: "launch_app",
				path: app.path,
				name: app.name
			};
			setActions(next);
		}
		setAppPickerTarget(null);
		setAppSearch("");
	};

	return (
		<>
			<div className="setting-group-label">{isAr ? "الأتمتة المحلية" : "Local Automations"}</div>
			<div className="setting-group">
				<SettingRow
					icon={Workflow}
					label={isAr ? "تفعيل الأتمتة المحلية" : "Enable Local Automations"}
					desc={
						isAr
							? "تشغيل القواعد تلقائياً داخل Zenith بدون خوادم خارجية"
							: "Run local rules automatically inside Zenith with no external servers"
					}
					divider={automationsEnabled}
				>
					<label className="toggle-switch">
						<input
							type="checkbox"
							checked={automationsEnabled}
							onChange={toggleAutomationsEnabled}
						/>
						<span className="slider"></span>
					</label>
				</SettingRow>

				{automationsEnabled && (
					<div className="local-auto-presets">
						<button
							type="button"
							className="local-auto-chip"
							onClick={() =>
								void addPreset(
									isAr ? "وضع التركيز" : "Focus Mode",
									{ kind: "pomodoro_start" },
									[
										{ kind: "set_dnd", enabled: true },
										{ kind: "set_keep_awake", enabled: true },
										{ kind: "set_volume", percent: 20 }
									]
								)
							}
						>
							<Plus size={12} />
							<span>{isAr ? "وضع التركيز" : "Focus Mode"}</span>
						</button>
						<button
							type="button"
							className="local-auto-chip"
							onClick={() =>
								void addPreset(
									isAr ? "وضع السهر" : "Night Mode",
									{ kind: "daily", time_hhmm: "22:00", weekdays: [] },
									[
										{ kind: "set_night_light", percent: 60 },
										{ kind: "set_brightness", percent: 40 }
									]
								)
							}
						>
							<Plus size={12} />
							<span>{isAr ? "وضع السهر" : "Night Mode"}</span>
						</button>
						<button
							type="button"
							className="local-auto-chip"
							onClick={() =>
								void addPreset(
									isAr ? "توفير البطارية" : "Battery Saver",
									{ kind: "low_battery" },
									[
										{ kind: "set_brightness", percent: 30 },
										{ kind: "set_keep_awake", enabled: false }
									]
								)
							}
						>
							<Plus size={12} />
							<span>{isAr ? "توفير البطارية" : "Battery Saver"}</span>
						</button>
						<button
							type="button"
							className="local-auto-chip"
							onClick={() =>
								void addPreset(
									isAr ? "وقت الصلاة" : "Prayer Mute",
									{ kind: "prayer_time" },
									[
										{ kind: "set_volume", percent: 0 },
										{ kind: "media_play_pause" },
										{
											kind: "notify_notch",
											title: isAr ? "وقت الصلاة" : "Prayer Time",
											message: isAr ? "تم كتم الصوت مؤقتاً" : "Audio muted"
										}
									]
								)
							}
						>
							<Plus size={12} />
							<span>{isAr ? "وقت الصلاة" : "Prayer Mute"}</span>
						</button>
						<button
							type="button"
							className="local-auto-chip"
							onClick={() =>
								void addPreset(
									isAr ? "روتين الصباح" : "Morning Workspace",
									{ kind: "startup" },
									[
										{ kind: "set_brightness", percent: 80 },
										{ kind: "set_night_light", percent: 0 },
										{
											kind: "notify_notch",
											title: isAr ? "صباح الخير" : "Good Morning",
											message: isAr ? "تم تجهيز بيئة العمل" : "Workspace ready"
										}
									]
								)
							}
						>
							<Plus size={12} />
							<span>{isAr ? "روتين الصباح" : "Morning Workspace"}</span>
						</button>
						<button
							type="button"
							className="local-auto-chip"
							onClick={() =>
								void addPreset(
									isAr ? "راحة العين (20-20-20)" : "Eye Break 20-20-20",
									{ kind: "interval", every_minutes: 30 },
									[
										{
											kind: "notify_notch",
											title: isAr ? "راحة العين" : "Eye Break",
											message: isAr
												? "انظر لمسافة 6 أمتار لمدة 20 ثانية"
												: "Look 20ft away for 20 seconds"
										}
									]
								)
							}
						>
							<Plus size={12} />
							<span>{isAr ? "راحة العين" : "Eye Break"}</span>
						</button>
						<button
							type="button"
							className="local-auto-chip"
							onClick={() =>
								void addPreset(
									isAr ? "تذكير شرب الماء" : "Hydration Reminder",
									{ kind: "interval", every_minutes: 60 },
									[
										{
											kind: "notify_notch",
											title: isAr ? "تذكير صحي" : "Hydration",
											message: isAr ? "حان وقت شرب الماء وتحريك الجسم" : "Time to drink water & stretch"
										}
									]
								)
							}
						>
							<Plus size={12} />
							<span>{isAr ? "شرب الماء" : "Hydration"}</span>
						</button>
						<button
							type="button"
							className="local-auto-chip"
							onClick={() =>
								void addPreset(
									isAr ? "أداء الشاحن" : "Plugged Performance",
									{ kind: "power_plugged" },
									[
										{ kind: "set_brightness", percent: 85 },
										{ kind: "set_keep_awake", enabled: true }
									]
								)
							}
						>
							<Plus size={12} />
							<span>{isAr ? "أداء الشاحن" : "Plugged In"}</span>
						</button>
						<button
							type="button"
							className="local-auto-chip"
							onClick={() =>
								void addPreset(
									isAr ? "وضع البطارية" : "Unplugged Saver",
									{ kind: "power_unplugged" },
									[
										{ kind: "set_brightness", percent: 40 },
										{ kind: "set_keep_awake", enabled: false }
									]
								)
							}
						>
							<Plus size={12} />
							<span>{isAr ? "وضع البطارية" : "On Battery"}</span>
						</button>
						<button
							type="button"
							className="local-auto-chip"
							onClick={() =>
								void addPreset(
									isAr ? "خصوصية الخمول" : "Away Privacy",
									{ kind: "idle", minutes: 10 },
									[
										{ kind: "set_brightness", percent: 15 },
										{ kind: "clear_clipboard" }
									]
								)
							}
						>
							<Plus size={12} />
							<span>{isAr ? "خصوصية الخمول" : "Away Privacy"}</span>
						</button>
						<button
							type="button"
							className="local-auto-chip"
							onClick={() =>
								void addPreset(
									isAr ? "نهاية الدوام" : "End of Day",
									{ kind: "daily", time_hhmm: "18:00", weekdays: [1, 2, 3, 4, 5] },
									[
										{ kind: "set_dnd", enabled: false },
										{ kind: "clear_clipboard" },
										{
											kind: "notify_notch",
											title: isAr ? "نهاية العمل" : "End of Day",
											message: isAr ? "تم إنهاء وضع العمل ومسح الحافظة" : "Work mode ended"
										}
									]
								)
							}
						>
							<Plus size={12} />
							<span>{isAr ? "نهاية الدوام" : "End of Day"}</span>
						</button>
					</div>
				)}
			</div>

			{automationsEnabled && (
				<>
					<div className="setting-group-label">{isAr ? "القواعد" : "Rules"}</div>
					<div className="setting-group">
						<SettingRow
							icon={Plus}
							label={isAr ? "قواعد الأتمتة" : "Automation Rules"}
							desc={
								isAr
									? "عند حدوث محفّز معيّن يتم تنفيذ الإجراءات المختارة"
									: "Trigger native actions automatically when conditions match"
							}
							divider={editorOpen || snapshot.rules.length > 0}
						>
							<button
								type="button"
								className="settings-btn-detect"
								onClick={() => (editorOpen ? setEditorOpen(false) : openNew())}
							>
								{editorOpen ? <X size={12} /> : <Plus size={12} />}
								<span>
									{editorOpen
										? isAr
											? "إغلاق"
											: "Close"
										: isAr
											? "قاعدة جديدة"
											: "New Rule"}
								</span>
							</button>
						</SettingRow>

						{editorOpen && (
							<div className="local-auto-editor">
								<div className="local-auto-field-row">
									<input
										type="text"
										className="local-auto-input"
										placeholder={isAr ? "اسم القاعدة..." : "Rule name..."}
										value={name}
										onChange={(e) => setName(e.target.value)}
									/>
									<ZenithSelect
										className="settings-select"
										value={trigger.kind}
										onChange={(e) => setTrigger(defaultTrigger(e.target.value as TriggerKind))}
									>
										<option value="manual">{isAr ? "تشغيل يدوي" : "Manual"}</option>
										<option value="app_focused">{isAr ? "عند فتح برنامج" : "App Focused"}</option>
										<option value="app_closed">{isAr ? "عند إغلاق برنامج" : "App Closed"}</option>
										<option value="daily">{isAr ? "وقت يومي" : "Daily Schedule"}</option>
										<option value="startup">{isAr ? "عند بدء التشغيل" : "On Startup"}</option>
										<option value="interval">{isAr ? "كل فترة زمنية" : "Every N Minutes"}</option>
										<option value="power_plugged">{isAr ? "عند توصيل الشاحن" : "Charger Plugged"}</option>
										<option value="power_unplugged">{isAr ? "عند فصل الشاحن" : "On Battery"}</option>
										<option value="idle">{isAr ? "عند خمول الجهاز" : "Device Idle"}</option>
										<option value="pomodoro_start">{isAr ? "بدء التركيز" : "Pomodoro Start"}</option>
										<option value="pomodoro_complete">{isAr ? "انتهاء التركيز" : "Pomodoro End"}</option>
										<option value="low_battery">{isAr ? "انخفاض البطارية" : "Low Battery"}</option>
										<option value="prayer_time">{isAr ? "وقت الصلاة" : "Prayer Time"}</option>
									</ZenithSelect>
									{(trigger.kind === "app_focused" || trigger.kind === "app_closed") && (
										<>
											<input
												type="text"
												className="local-auto-input"
												placeholder="acad.exe"
												value={trigger.exe}
												onChange={(e) =>
													setTrigger({ kind: trigger.kind, exe: e.target.value })
												}
											/>
											<button
												type="button"
												className="settings-btn-detect"
												onClick={() =>
													setAppPickerTarget(
														appPickerTarget?.kind === "trigger" ? null : { kind: "trigger" }
													)
												}
											>
												<AppWindow size={12} />
												<span>{isAr ? "اختر" : "Pick"}</span>
											</button>
										</>
									)}
									{trigger.kind === "daily" && (
										<input
											type="time"
											className="local-auto-input local-auto-num"
											style={{ flex: "0 0 110px", width: 110 }}
											value={trigger.time_hhmm}
											onChange={(e) =>
												setTrigger({
													kind: "daily",
													time_hhmm: e.target.value || "22:00",
													weekdays: trigger.weekdays
												})
											}
										/>
									)}
									{trigger.kind === "interval" && (
										<>
											<input
												type="number"
												min={5}
												max={480}
												className="local-auto-input local-auto-num"
												value={trigger.every_minutes}
												onChange={(e) =>
													setTrigger({
														kind: "interval",
														every_minutes: Math.max(5, Math.min(480, Number(e.target.value) || 30))
													})
												}
											/>
											<span className="local-auto-rule-meta">
												{isAr ? "دقيقة" : "min"}
											</span>
										</>
									)}
									{trigger.kind === "idle" && (
										<>
											<input
												type="number"
												min={1}
												max={240}
												className="local-auto-input local-auto-num"
												value={trigger.minutes}
												onChange={(e) =>
													setTrigger({
														kind: "idle",
														minutes: Math.max(1, Math.min(240, Number(e.target.value) || 10))
													})
												}
											/>
											<span className="local-auto-rule-meta">
												{isAr ? "دقيقة" : "min"}
											</span>
										</>
									)}
								</div>

								<div className="local-auto-actions-list">
									{actions.map((act, idx) => (
										<div key={idx} className="local-auto-action-row">
											<ZenithSelect
												className="settings-select"
												value={act.kind}
												onChange={(e) => {
													const next = [...actions];
													next[idx] = defaultAction(e.target.value as ActionKind);
													setActions(next);
												}}
											>
												<option value="set_volume">{isAr ? "ضبط الصوت" : "Set Volume"}</option>
												<option value="set_brightness">{isAr ? "ضبط السطوع" : "Set Brightness"}</option>
												<option value="set_night_light">{isAr ? "الوضع الليلي" : "Night Light"}</option>
												<option value="set_keep_awake">{isAr ? "منع السكون" : "Keep Awake"}</option>
												<option value="set_dnd">{isAr ? "عدم الإزعاج" : "Do Not Disturb"}</option>
												<option value="launch_app">{isAr ? "فتح برنامج" : "Launch App"}</option>
												<option value="open_folder">{isAr ? "فتح مجلد" : "Open Folder"}</option>
												<option value="media_play_pause">{isAr ? "إيقاف/تشغيل الوسائط" : "Media Play/Pause"}</option>
												<option value="clear_clipboard">{isAr ? "مسح الحافظة" : "Clear Clipboard"}</option>
												<option value="notify_notch">{isAr ? "تنبيه النوتش" : "Notch Alert"}</option>
												<option value="open_url">{isAr ? "فتح رابط HTTPS" : "Open HTTPS URL"}</option>
												<option value="webhook_post">Webhook POST</option>
											</ZenithSelect>

											{(act.kind === "set_volume" ||
												act.kind === "set_brightness" ||
												act.kind === "set_night_light") && (
												<input
													type="number"
													min={act.kind === "set_brightness" ? 5 : 0}
													max={100}
													className="local-auto-input local-auto-num"
													value={act.percent}
													onChange={(e) => {
														const next = [...actions];
														next[idx] = {
															...act,
															percent: Math.max(0, Math.min(100, Number(e.target.value) || 0))
														};
														setActions(next);
													}}
												/>
											)}

											{(act.kind === "set_keep_awake" || act.kind === "set_dnd") && (
												<ZenithSelect
													className="settings-select"
													value={act.enabled ? "true" : "false"}
													onChange={(e) => {
														const next = [...actions];
														next[idx] = { ...act, enabled: e.target.value === "true" };
														setActions(next);
													}}
												>
													<option value="true">{isAr ? "تشغيل" : "On"}</option>
													<option value="false">{isAr ? "إيقاف" : "Off"}</option>
												</ZenithSelect>
											)}

											{act.kind === "notify_notch" && (
												<input
													type="text"
													className="local-auto-input"
													placeholder={isAr ? "نص التنبيه..." : "Alert message..."}
													value={act.message}
													onChange={(e) => {
														const next = [...actions];
														next[idx] = { ...act, message: e.target.value };
														setActions(next);
													}}
												/>
											)}

											{(act.kind === "open_url" || act.kind === "webhook_post") && (
												<input
													type="text"
													className="local-auto-input"
													placeholder="https://..."
													value={act.url}
													onChange={(e) => {
														const next = [...actions];
														next[idx] = { ...act, url: e.target.value };
														setActions(next);
													}}
												/>
											)}

											{act.kind === "launch_app" && (
												<>
													<input
														type="text"
														className="local-auto-input"
														placeholder={isAr ? "مسار البرنامج (.exe أو .lnk)" : "App path (.exe or .lnk)"}
														value={act.path}
														onChange={(e) => {
															const next = [...actions];
															next[idx] = {
																...act,
																path: e.target.value,
																name: act.name || exeFromPath(e.target.value)
															};
															setActions(next);
														}}
													/>
													<button
														type="button"
														className="settings-btn-detect"
														onClick={() =>
															setAppPickerTarget(
																appPickerTarget?.kind === "action" && appPickerTarget.index === idx
																	? null
																	: { kind: "action", index: idx }
															)
														}
													>
														<AppWindow size={12} />
														<span>{isAr ? "اختر برنامج" : "Pick App"}</span>
													</button>
												</>
											)}

											{act.kind === "open_folder" && (
												<input
													type="text"
													className="local-auto-input"
													placeholder={isAr ? "مسار المجلد..." : "C:\\Users\\...\\Folder"}
													value={act.path}
													onChange={(e) => {
														const next = [...actions];
														next[idx] = { ...act, path: e.target.value };
														setActions(next);
													}}
												/>
											)}

											{actions.length > 1 && (
												<button
													type="button"
													className="local-auto-icon-btn"
													onClick={() => setActions(actions.filter((_, i) => i !== idx))}
												>
													<Trash2 size={13} />
												</button>
											)}
										</div>
									))}
								</div>

								{appPickerTarget && (
									<div className="local-auto-app-picker">
										<div className="local-auto-app-search">
											<Search size={13} />
											<input
												type="text"
												className="local-auto-input"
												placeholder={isAr ? "ابحث في البرامج المثبتة..." : "Search installed apps..."}
												value={appSearch}
												onChange={(e) => setAppSearch(e.target.value)}
											/>
											<button
												type="button"
												className="local-auto-icon-btn"
												onClick={() => setAppPickerTarget(null)}
											>
												<X size={13} />
											</button>
										</div>
										<div className="local-auto-app-list">
											{loadingApps ? (
												<div className="local-auto-empty">
													{isAr ? "جاري تحميل البرامج..." : "Loading apps..."}
												</div>
											) : filteredApps.length === 0 ? (
												<div className="local-auto-empty">
													{isAr ? "لا توجد نتائج مطابقة" : "No matching apps"}
												</div>
											) : (
												filteredApps.map((app) => (
													<button
														key={`${app.path}-${app.executable ?? ""}`}
														type="button"
														className="local-auto-app-item"
														onClick={() => handlePickApp(app)}
													>
														{appIcons[app.path] ? (
															<img src={appIcons[app.path]} alt="" className="local-auto-app-icon" />
														) : (
															<AppWindow size={14} />
														)}
														<span className="local-auto-app-name">{app.name}</span>
														<span className="local-auto-app-exe">{app.executable ?? ""}</span>
													</button>
												))
											)}
										</div>
									</div>
								)}

								{errorMsg && <div className="local-auto-rule-meta">{errorMsg}</div>}

								<div className="local-auto-editor-footer">
									<button
										type="button"
										className="settings-btn-detect"
										onClick={() => setActions([...actions, { kind: "set_dnd", enabled: true }])}
									>
										<Plus size={12} />
										<span>{isAr ? "إضافة إجراء" : "Add Action"}</span>
									</button>
									<button
										type="button"
										className="settings-btn-detect"
										onClick={() => void handleSave()}
									>
										<span>{isAr ? "حفظ القاعدة" : "Save Rule"}</span>
									</button>
								</div>
							</div>
						)}

						{snapshot.rules.length === 0 && !editorOpen && (
							<div className="local-auto-empty">
								{isAr
									? "لا توجد قواعد بعد. اختر قالباً جاهزاً بالأعلى أو أضف قاعدة جديدة."
									: "No rules yet. Pick a preset above or create a new rule."}
							</div>
						)}

						{snapshot.rules.map((rule, idx) => (
							<div
								key={rule.id}
								className={`local-auto-rule-row ${
									idx < snapshot.rules.length - 1 ? "has-divider" : ""
								}`}
							>
								<div className="local-auto-rule-info">
									<span className="local-auto-rule-name">{rule.name}</span>
									<span className="local-auto-rule-meta">
										{triggerLabel(rule.trigger)} →{" "}
										{rule.actions.map(actionLabel).join(" · ")}
									</span>
								</div>
								<div className="local-auto-rule-controls">
									<button
										type="button"
										className="local-auto-icon-btn"
										title={isAr ? "تشغيل الآن" : "Run now"}
										onClick={() => void invoke("automations_run_now", { ruleId: rule.id })}
									>
										<Play size={13} />
									</button>
									<button
										type="button"
										className="local-auto-icon-btn"
										title={isAr ? "تعديل" : "Edit"}
										onClick={() => openEdit(rule)}
									>
										<Pencil size={13} />
									</button>
									<label className="toggle-switch">
										<input
											type="checkbox"
											checked={rule.enabled}
											onChange={() =>
												void invoke("automations_toggle_rule", {
													ruleId: rule.id,
													enabled: !rule.enabled
												})
											}
										/>
										<span className="slider"></span>
									</label>
									<button
										type="button"
										className="local-auto-icon-btn"
										title={isAr ? "حذف" : "Delete"}
										onClick={() => void invoke("automations_delete_rule", { ruleId: rule.id })}
									>
										<Trash2 size={13} />
									</button>
								</div>
							</div>
						))}
					</div>

					{snapshot.runs.length > 0 && (
						<>
							<div className="setting-group-label">{isAr ? "السجل الأخير" : "Recent Runs"}</div>
							<div className="setting-group">
								<SettingRow
									icon={Workflow}
									label={isAr ? "سجل التنفيذ" : "Execution Log"}
									desc={isAr ? `آخر ${snapshot.runs.length} عمليات` : `Last ${snapshot.runs.length} runs`}
									divider
								>
									<button
										type="button"
										className="settings-btn-detect"
										onClick={() => void invoke("automations_clear_runs")}
									>
										<span>{isAr ? "مسح السجل" : "Clear"}</span>
									</button>
								</SettingRow>
								{snapshot.runs.slice(0, 6).map((run, idx, arr) => (
									<div
										key={run.id}
										className={`local-auto-rule-row ${idx < arr.length - 1 ? "has-divider" : ""}`}
									>
										<div className="local-auto-rule-info">
											<span className="local-auto-rule-name">{run.rule_name}</span>
											<span className="local-auto-rule-meta">
												{run.status} · {run.summary}
											</span>
										</div>
									</div>
								))}
							</div>
						</>
					)}
				</>
			)}
		</>
	);
}
