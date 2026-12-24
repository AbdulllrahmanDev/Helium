import {
	createContext,
	useContext,
	useEffect,
	useState,
	type FormEvent,
	type ReactNode
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import type {
	AutomationAction,
	AutomationTrigger,
	AutomationsSnapshot,
	LocalAutomationRule
} from "../../types/automations";
import { clock, errorText, Icon, IconButton, Switch, useWin, type Env, type Text } from "./core";
import { AppInput, Select } from "./menu";
import { W2 } from "./meta";

type TriggerKind = AutomationTrigger["kind"];
type ActionKind = AutomationAction["kind"];

const TRIGGERS: Record<
	TriggerKind,
	{ icon: string; en: string; ar: string; make: AutomationTrigger }
> = {
	manual: { icon: "play", en: "Manual", ar: "تشغيل يدوي", make: { kind: "manual" } },
	app_focused: {
		icon: "monitor",
		en: "App opened",
		ar: "عند فتح برنامج",
		make: { kind: "app_focused", exe: "acad.exe" }
	},
	app_closed: {
		icon: "x",
		en: "App closed",
		ar: "عند إغلاق برنامج",
		make: { kind: "app_closed", exe: "acad.exe" }
	},
	daily: {
		icon: "clock",
		en: "Daily at a set time",
		ar: "وقت يومي",
		make: { kind: "daily", time_hhmm: "22:00", weekdays: [] }
	},
	startup: { icon: "rocket", en: "On startup", ar: "عند بدء التشغيل", make: { kind: "startup" } },
	interval: {
		icon: "timer",
		en: "Every few minutes",
		ar: "كل فترة زمنية",
		make: { kind: "interval", every_minutes: 30 }
	},
	power_plugged: {
		icon: "plug",
		en: "Charger plugged in",
		ar: "عند توصيل الشاحن",
		make: { kind: "power_plugged" }
	},
	power_unplugged: {
		icon: "battery-medium",
		en: "Charger unplugged",
		ar: "عند فصل الشاحن",
		make: { kind: "power_unplugged" }
	},
	idle: {
		icon: "moon",
		en: "PC is idle",
		ar: "عند خمول الجهاز",
		make: { kind: "idle", minutes: 10 }
	},
	pomodoro_start: {
		icon: "target",
		en: "Focus timer starts",
		ar: "عند بدء التركيز",
		make: { kind: "pomodoro_start" }
	},
	pomodoro_complete: {
		icon: "check",
		en: "Focus timer ends",
		ar: "عند انتهاء التركيز",
		make: { kind: "pomodoro_complete" }
	},
	low_battery: {
		icon: "battery-low",
		en: "Low battery",
		ar: "عند انخفاض البطارية",
		make: { kind: "low_battery" }
	},
	prayer_time: { icon: "bell", en: "Prayer time", ar: "وقت الصلاة", make: { kind: "prayer_time" } }
};

const ACTIONS: Record<ActionKind, { en: string; ar: string; make: AutomationAction }> = {
	set_volume: { en: "Set volume", ar: "ضبط الصوت", make: { kind: "set_volume", percent: 25 } },
	set_brightness: {
		en: "Set brightness",
		ar: "ضبط السطوع",
		make: { kind: "set_brightness", percent: 40 }
	},
	set_night_light: {
		en: "Night light",
		ar: "الوضع الليلي",
		make: { kind: "set_night_light", percent: 60 }
	},
	set_keep_awake: {
		en: "Keep awake",
		ar: "منع السكون",
		make: { kind: "set_keep_awake", enabled: true }
	},
	set_dnd: { en: "Do not disturb", ar: "عدم الإزعاج", make: { kind: "set_dnd", enabled: true } },
	launch_app: {
		en: "Open an app",
		ar: "فتح برنامج",
		make: { kind: "launch_app", path: "", name: "" }
	},
	open_folder: { en: "Open a folder", ar: "فتح مجلد", make: { kind: "open_folder", path: "" } },
	media_play_pause: {
		en: "Play or pause media",
		ar: "إيقاف/تشغيل الوسائط",
		make: { kind: "media_play_pause" }
	},
	clear_clipboard: { en: "Clear clipboard", ar: "مسح الحافظة", make: { kind: "clear_clipboard" } },
	notify_notch: {
		en: "Alert in the notch",
		ar: "تنبيه في النوتش",
		make: { kind: "notify_notch", title: "Helium", message: "" }
	},
	open_url: {
		en: "Open a link (HTTPS)",
		ar: "فتح رابط HTTPS",
		make: { kind: "open_url", url: "https://" }
	},
	webhook_post: {
		en: "Webhook POST",
		ar: "Webhook POST",
		make: { kind: "webhook_post", url: "https://" }
	}
};

const volume = (percent: number): AutomationAction => ({ kind: "set_volume", percent });
const brightness = (percent: number): AutomationAction => ({ kind: "set_brightness", percent });
const night = (percent: number): AutomationAction => ({ kind: "set_night_light", percent });
const awake = (enabled: boolean): AutomationAction => ({ kind: "set_keep_awake", enabled });
const dnd = (enabled: boolean): AutomationAction => ({ kind: "set_dnd", enabled });
const alert = (message: string): AutomationAction => ({
	kind: "notify_notch",
	title: "Helium",
	message
});

interface Template {
	name: { en: string; ar: string };
	trigger: AutomationTrigger;
	actions: (tr: Env["tr"]) => AutomationAction[];
}
const TEMPLATES: Template[] = [
	{
		name: { en: "Focus Mode", ar: "وضع التركيز" },
		trigger: { kind: "pomodoro_start" },
		actions: () => [dnd(true), awake(true), volume(20)]
	},
	{
		name: { en: "Night Mode", ar: "وضع السهر" },
		trigger: { kind: "daily", time_hhmm: "22:00", weekdays: [] },
		actions: () => [night(60), brightness(40)]
	},
	{
		name: { en: "Battery Saver", ar: "توفير البطارية" },
		trigger: { kind: "low_battery" },
		actions: () => [brightness(30), awake(false)]
	},
	{
		name: { en: "Prayer Mute", ar: "وقت الصلاة" },
		trigger: { kind: "prayer_time" },
		actions: (tr) => [
			volume(0),
			{ kind: "media_play_pause" },
			alert(tr("Audio muted", "تم كتم الصوت مؤقتًا"))
		]
	},
	{
		name: { en: "Morning Workspace", ar: "روتين الصباح" },
		trigger: { kind: "startup" },
		actions: (tr) => [brightness(80), night(0), alert(tr("Workspace ready", "تم تجهيز بيئة العمل"))]
	},
	{
		name: { en: "Eye Break", ar: "راحة العين" },
		trigger: { kind: "interval", every_minutes: 30 },
		actions: (tr) => [
			alert(tr("Look 20 ft away for 20 seconds", "انظر لمسافة 6 أمتار لمدة 20 ثانية"))
		]
	},
	{
		name: { en: "Hydration", ar: "شرب الماء" },
		trigger: { kind: "interval", every_minutes: 60 },
		actions: (tr) => [
			alert(tr("Time to drink water and stretch", "حان وقت شرب الماء وتحريك الجسم"))
		]
	},
	{
		name: { en: "Plugged In", ar: "أداء الشاحن" },
		trigger: { kind: "power_plugged" },
		actions: () => [brightness(85), awake(true)]
	},
	{
		name: { en: "On Battery", ar: "وضع البطارية" },
		trigger: { kind: "power_unplugged" },
		actions: () => [brightness(40), awake(false)]
	},
	{
		name: { en: "Away Privacy", ar: "خصوصية الخمول" },
		trigger: { kind: "idle", minutes: 10 },
		actions: () => [brightness(15), { kind: "clear_clipboard" }]
	},
	{
		name: { en: "End of Day", ar: "نهاية الدوام" },
		trigger: { kind: "daily", time_hhmm: "18:00", weekdays: [1, 2, 3, 4, 5] },
		actions: (tr) => [
			dnd(false),
			{ kind: "clear_clipboard" },
			alert(tr("Work mode ended", "تم إنهاء وضع العمل"))
		]
	}
];

const DAYS = [0, 1, 2, 3, 4, 5, 6];
// 1 February 2026 is a Sunday.
const dayName = (e: Env, day: number) =>
	new Intl.DateTimeFormat(e.lang, { weekday: "short" }).format(new Date(2026, 1, 1 + day));
const base = (path: string) => path.split(/[\\/]/).pop() ?? "";

function triggerText(e: Env, t: AutomationTrigger): string {
	const { tr } = e;
	switch (t.kind) {
		case "app_focused":
			return tr(`When ${t.exe} opens`, `عند فتح ${t.exe}`);
		case "app_closed":
			return tr(`When ${t.exe} closes`, `عند إغلاق ${t.exe}`);
		case "daily": {
			const some = t.weekdays.length > 0 && t.weekdays.length < 7;
			const days = some
				? ` (${t.weekdays.map((day) => dayName(e, day)).join(tr(", ", "، "))})`
				: "";
			return tr("Daily at ", "يوميًا ") + t.time_hhmm + days;
		}
		case "interval":
			return tr(`Every ${t.every_minutes} min`, `كل ${t.every_minutes} دقيقة`);
		case "idle":
			return tr(`After ${t.minutes} min idle`, `بعد خمول ${t.minutes} دقيقة`);
		default:
			return e.L(TRIGGERS[t.kind]);
	}
}

function actionText(e: Env, a: AutomationAction): string {
	const { tr } = e;
	switch (a.kind) {
		case "set_volume":
			return `${tr("Volume ", "الصوت ")}${a.percent}%`;
		case "set_brightness":
			return `${tr("Brightness ", "السطوع ")}${a.percent}%`;
		case "set_night_light":
			return `${tr("Night light ", "الوضع الليلي ")}${a.percent}%`;
		case "set_keep_awake":
		case "set_dnd":
			return `${e.L(ACTIONS[a.kind])}: ${a.enabled ? tr("on", "تشغيل") : tr("off", "إيقاف")}`;
		case "launch_app":
			return tr("Open ", "فتح ") + (a.name || base(a.path) || tr("an app", "برنامج"));
		case "open_folder":
			return tr("Open folder ", "فتح مجلد ") + base(a.path);
		case "notify_notch":
			return tr("Alert: ", "تنبيه: ") + a.message;
		default:
			return e.L(ACTIONS[a.kind]);
	}
}

/* ---------- Shared by the three tabs ---------- */
interface Draft {
	id: string | null;
	name: string;
	enabled: boolean;
	cooldown: number;
	trigger: AutomationTrigger;
	actions: AutomationAction[];
}
interface Automations {
	snapshot: AutomationsSnapshot;
	draft: Draft | null;
	setDraft: (draft: Draft | null) => void;
	call: (command: string, args?: Record<string, unknown>) => Promise<boolean>;
}
const AutomationsContext = createContext<Automations | null>(null);
const useAutomations = () => {
	const value = useContext(AutomationsContext);
	if (!value) throw new Error("Automations are only available on their own page");
	return value;
};

export function AutomationsProvider({ children }: { children: ReactNode }) {
	const { toast } = useWin();
	const [snapshot, setSnapshot] = useState<AutomationsSnapshot>({ rules: [], runs: [] });
	const [draft, setDraft] = useState<Draft | null>(null);
	useEffect(() => {
		invoke<AutomationsSnapshot>("automations_get_snapshot").then(setSnapshot).catch(console.error);
	}, []);
	useTauriEvent<AutomationsSnapshot>("automations-updated", (next) => next && setSnapshot(next));
	const call = async (command: string, args?: Record<string, unknown>) => {
		try {
			// Every change comes back through the event above.
			await invoke(command, args);
			return true;
		} catch (error) {
			toast(errorText(error));
			return false;
		}
	};
	return (
		<AutomationsContext.Provider value={{ snapshot, draft, setDraft, call }}>
			{children}
		</AutomationsContext.Provider>
	);
}

const inputOf = (rule: Omit<Draft, "id"> & { id: string | null }) => ({
	input: {
		id: rule.id,
		name: rule.name.trim(),
		enabled: rule.enabled,
		cooldown_secs: rule.cooldown,
		trigger: rule.trigger,
		actions: rule.actions
	}
});
const draftOf = (rule: LocalAutomationRule): Draft => ({
	id: rule.id,
	name: rule.name,
	enabled: rule.enabled,
	cooldown: rule.cooldown_secs,
	trigger: rule.trigger,
	actions: rule.actions
});

function Flow({ trigger, actions }: { trigger: AutomationTrigger; actions: AutomationAction[] }) {
	const { e } = useWin();
	return (
		<span className="flow">
			<span className="wh">
				<Icon n={TRIGGERS[trigger.kind].icon} />
				{triggerText(e, trigger)}
			</span>
			<Icon n="arrow-right" c="flip" />
			<span>{actions.map((action) => actionText(e, action)).join(" · ")}</span>
		</span>
	);
}

export function AutomationRules() {
	const { e, toast, openTab } = useWin();
	const { snapshot, draft, setDraft, call } = useAutomations();
	const { tr } = e;
	if (draft) return <Editor key={draft.id ?? "new"} start={draft} />;
	return (
		<>
			<div className="atop">
				<p>
					{tr(
						"When something happens, Helium does what you chose.",
						"عندما يحدث شيء تختاره، ينفّذ Helium ما تحدده."
					)}
				</p>
				<button
					type="button"
					className="btn pri"
					onClick={() =>
						setDraft({
							id: null,
							name: "",
							enabled: true,
							cooldown: 30,
							trigger: { kind: "app_focused", exe: "" },
							actions: [dnd(true)]
						})
					}
				>
					<Icon n="plus" /> {tr("New rule", "قاعدة جديدة")}
				</button>
			</div>
			{snapshot.rules.map((rule) => (
				<div key={rule.id} className={`arule ${rule.enabled ? "" : "dim"}`}>
					<div className="gr">
						<span className="lb">{rule.name}</span>
						<Flow trigger={rule.trigger} actions={rule.actions} />
					</div>
					<div className="ab">
						<IconButton
							n="play"
							label={`${tr("Run now", "تشغيل الآن")}: ${rule.name}`}
							onClick={() =>
								void call("automations_run_now", { ruleId: rule.id }).then(
									(ok) => ok && toast(tr("Ran: ", "نُفّذت: ") + rule.name)
								)
							}
						/>
						<IconButton
							n="pencil"
							label={`${tr("Edit", "تعديل")}: ${rule.name}`}
							onClick={() => setDraft(draftOf(rule))}
						/>
						<IconButton
							n="trash-2"
							label={`${tr("Delete", "حذف")}: ${rule.name}`}
							onClick={() =>
								void call("automations_delete_rule", { ruleId: rule.id }).then(
									(ok) =>
										ok &&
										toast(
											e.L(W2.removed),
											() =>
												void call(
													"automations_upsert_rule",
													inputOf({ ...draftOf(rule), id: null })
												)
										)
								)
							}
						/>
						<Switch
							on={rule.enabled}
							label={rule.name}
							onChange={(enabled) =>
								void call("automations_toggle_rule", { ruleId: rule.id, enabled })
							}
						/>
					</div>
				</div>
			))}
			{snapshot.rules.length === 0 && (
				<div className="aempty">
					<p>
						{tr(
							"No rules yet. Start from a template or write your own.",
							"لا توجد قواعد بعد. ابدأ من قالب جاهز أو اكتب قاعدتك."
						)}
					</p>
					<button type="button" className="btn" onClick={() => openTab("2")}>
						{tr("See templates", "عرض القوالب")}
					</button>
				</div>
			)}
		</>
	);
}

export function AutomationTemplates() {
	const { e, toast } = useWin();
	const { snapshot, call } = useAutomations();
	return TEMPLATES.map(({ name, trigger, actions }) => {
		const title = e.L(name);
		const has = snapshot.rules.some((rule) => rule.name === name.en || rule.name === name.ar);
		const label = has ? e.tr("Added", "مُضاف") : e.tr("Add", "إضافة");
		const rule: Draft = {
			id: null,
			name: title,
			enabled: true,
			cooldown: 30,
			trigger,
			actions: actions(e.tr)
		};
		return (
			<div key={name.en} className="arule">
				<div className="gr">
					<span className="lb">{title}</span>
					<Flow trigger={trigger} actions={rule.actions} />
				</div>
				<button
					type="button"
					className="btn"
					disabled={has}
					aria-label={`${label}: ${title}`}
					onClick={() =>
						void call("automations_upsert_rule", inputOf(rule)).then(
							(ok) => ok && toast(e.tr("Added to your rules: ", "أُضيفت إلى قواعدك: ") + title)
						)
					}
				>
					<Icon n={has ? "check" : "plus"} /> {label}
				</button>
			</div>
		);
	});
}

export function AutomationLog() {
	const { e, toast } = useWin();
	const { snapshot, call } = useAutomations();
	const { tr } = e;
	if (snapshot.runs.length === 0)
		return (
			<div className="aempty">
				<p>
					{tr(
						"Nothing has run yet. Every rule that runs is listed here with its time and result.",
						"لم تعمل أي قاعدة بعد. كل قاعدة تُنفَّذ تظهر هنا مع وقتها ونتيجتها."
					)}
				</p>
			</div>
		);
	return (
		<>
			<div className="atop">
				<p>{tr("Latest runs, newest first", "آخر عمليات التنفيذ، الأحدث أولًا")}</p>
				<button
					type="button"
					className="btn"
					onClick={() =>
						void call("automations_clear_runs").then(
							(ok) => ok && toast(tr("Log cleared", "مُسح السجل"))
						)
					}
				>
					{tr("Clear log", "مسح السجل")}
				</button>
			</div>
			{snapshot.runs.map((run) => {
				const kind = run.trigger.split(":")[0] as TriggerKind;
				const why =
					kind === "manual"
						? tr("Run by you", "شغّلتها يدويًا")
						: TRIGGERS[kind]
							? e.L(TRIGGERS[kind] as Text)
							: run.trigger;
				return (
					<div key={run.id} className="arule">
						<span className="okc">
							<Icon n={run.status === "error" ? "triangle-alert" : "check"} />
						</span>
						<div className="gr">
							<span className="lb">{run.rule_name}</span>
							<span className={`ds ${run.status === "error" ? "warn" : ""}`}>
								{why} · {run.summary}
							</span>
						</div>
						<time>{clock(e.s, new Date(run.created_at))}</time>
					</div>
				);
			})}
		</>
	);
}

/* ---------- Writing a rule ---------- */
const clamp = (value: string, min: number, max: number) =>
	Math.max(min, Math.min(max, Number(value) || 0));

function NumberInput({
	value,
	min,
	max,
	label,
	onChange
}: {
	value: number;
	min: number;
	max: number;
	label: string;
	onChange: (value: number) => void;
}) {
	const [text, setText] = useState(String(value));
	return (
		<input
			className="tx num"
			type="number"
			min={min}
			max={max}
			value={text}
			aria-label={label}
			onChange={(ev) => {
				setText(ev.target.value);
				onChange(clamp(ev.target.value, min, max));
			}}
			onBlur={() => setText(String(value))}
		/>
	);
}

function Editor({ start }: { start: Draft }) {
	const { e, toast } = useWin();
	const { setDraft } = useAutomations();
	const { tr } = e;
	const [rule, setRule] = useState(start);
	const [error, setError] = useState("");
	const { trigger, actions } = rule;
	const setTrigger = (next: AutomationTrigger) => setRule({ ...rule, trigger: next });
	const setAction = (at: number, next: AutomationAction) =>
		setRule({ ...rule, actions: actions.map((action, i) => (i === at ? next : action)) });

	const problem = (): string => {
		if (!rule.name.trim()) return tr("Give the rule a name.", "اكتب اسمًا للقاعدة.");
		if ("exe" in trigger && !trigger.exe.trim())
			return tr("Choose the app that starts this rule.", "اختر البرنامج الذي يشغّل القاعدة.");
		for (const action of actions) {
			if ("url" in action && !/^https:\/\/\S+\.\S+/.test(action.url))
				return tr(
					"Write a full link that starts with https://",
					"اكتب رابطًا كاملًا يبدأ بـ https://"
				);
			if (
				("path" in action && !action.path.trim()) ||
				("message" in action && !action.message.trim())
			)
				return tr("Fill in the empty action.", "أكمل الإجراء الفارغ.");
		}
		return "";
	};
	const save = async (ev: FormEvent) => {
		ev.preventDefault();
		const found = problem();
		setError(found);
		if (found) return;
		try {
			await invoke("automations_upsert_rule", inputOf(rule));
			setDraft(null);
			toast(`${tr("Saved: ", "حُفظت: ")}${rule.name.trim()}`);
		} catch (err) {
			setError(errorText(err));
		}
	};

	const typed = (
		value: string,
		label: string,
		onChange: (text: string) => void,
		dir: "ltr" | "auto" = "ltr"
	) => (
		<input
			className="tx"
			dir={dir}
			value={value}
			aria-label={label}
			placeholder={label}
			autoComplete="off"
			onChange={(ev) => onChange(ev.target.value)}
		/>
	);

	const triggerField = () => {
		switch (trigger.kind) {
			case "app_focused":
			case "app_closed":
				return (
					<AppInput
						value={trigger.exe}
						label={tr("Pick an app", "اختر برنامجًا")}
						onType={(exe) => setTrigger({ ...trigger, exe })}
						onPick={(app) => setTrigger({ ...trigger, exe: app.exe })}
					/>
				);
			case "daily": {
				const days = trigger.weekdays.length ? trigger.weekdays : DAYS;
				return (
					<>
						<input
							className="tx num"
							type="time"
							value={trigger.time_hhmm}
							aria-label={tr("Time", "الوقت")}
							onChange={(ev) => setTrigger({ ...trigger, time_hhmm: ev.target.value || "22:00" })}
						/>
						<div className="wd" role="group" aria-label={tr("Days", "الأيام")}>
							{DAYS.map((day) => (
								<button
									key={day}
									type="button"
									className="chip"
									aria-pressed={days.includes(day)}
									onClick={() => {
										const next = days.includes(day)
											? days.filter((d) => d !== day)
											: [...days, day].sort();
										// An empty list means every day.
										setTrigger({ ...trigger, weekdays: next.length === 7 ? [] : next });
									}}
								>
									{dayName(e, day)}
								</button>
							))}
						</div>
					</>
				);
			}
			case "interval":
				return (
					<>
						<NumberInput
							value={trigger.every_minutes}
							min={5}
							max={480}
							label={tr("Minutes", "الدقائق")}
							onChange={(every_minutes) => setTrigger({ ...trigger, every_minutes })}
						/>
						<span>{tr("min", "دقيقة")}</span>
					</>
				);
			case "idle":
				return (
					<>
						<NumberInput
							value={trigger.minutes}
							min={1}
							max={240}
							label={tr("Minutes", "الدقائق")}
							onChange={(minutes) => setTrigger({ ...trigger, minutes })}
						/>
						<span>{tr("min", "دقيقة")}</span>
					</>
				);
			default:
				return null;
		}
	};

	const actionField = (action: AutomationAction, at: number) => {
		switch (action.kind) {
			case "set_volume":
			case "set_brightness":
			case "set_night_light":
				return (
					<>
						<NumberInput
							value={action.percent}
							min={action.kind === "set_brightness" ? 5 : 0}
							max={100}
							label={tr("Percent", "النسبة")}
							onChange={(percent) => setAction(at, { ...action, percent })}
						/>
						<span>%</span>
					</>
				);
			case "set_keep_awake":
			case "set_dnd":
				return (
					<Select
						value={action.enabled ? "1" : "0"}
						items={[
							["1", tr("On", "تشغيل")],
							["0", tr("Off", "إيقاف")]
						]}
						label={tr("State", "الحالة")}
						onPick={(value) => setAction(at, { ...action, enabled: value === "1" })}
					/>
				);
			case "launch_app":
				return (
					<AppInput
						value={action.path}
						label={tr("App or path", "برنامج أو مسار")}
						onType={(path) => setAction(at, { ...action, path, name: base(path) })}
						onPick={(app) => setAction(at, { ...action, path: app.path, name: app.name })}
					/>
				);
			case "open_folder":
				return typed(action.path, tr("Folder path", "مسار المجلد"), (path) =>
					setAction(at, { ...action, path })
				);
			case "notify_notch":
				return typed(
					action.message,
					tr("Alert text", "نص التنبيه"),
					(message) => setAction(at, { ...action, message }),
					"auto"
				);
			case "open_url":
			case "webhook_post":
				return typed(action.url, "https://…", (url) => setAction(at, { ...action, url }));
			default:
				return null;
		}
	};

	return (
		<form className="aed" id="aed" noValidate onSubmit={(ev) => void save(ev)}>
			<h2>{rule.id ? tr("Edit rule", "تعديل القاعدة") : tr("New rule", "قاعدة جديدة")}</h2>
			<label className="ef">
				<span>{tr("Name", "الاسم")}</span>
				<input
					className="tx"
					autoFocus
					value={rule.name}
					placeholder={tr("For example: Meeting", "مثال: وقت الاجتماع")}
					autoComplete="off"
					onChange={(ev) => setRule({ ...rule, name: ev.target.value })}
				/>
			</label>
			<div className="ef">
				<span>{tr("When", "عندما")}</span>
				<div className="eact">
					<Select
						value={trigger.kind}
						items={Object.entries(TRIGGERS).map(([kind, text]) => [kind, e.L(text)])}
						label={tr("Trigger", "المحفّز")}
						onPick={(kind) => setTrigger(TRIGGERS[kind as TriggerKind].make)}
					/>
					<Keyed id={trigger.kind}>{triggerField()}</Keyed>
				</div>
			</div>
			<div className="ef">
				<span>{tr("Do", "نفّذ")}</span>
				<div className="elist">
					{actions.map((action, i) => (
						<div key={i} className="eact">
							<Select
								value={action.kind}
								items={Object.entries(ACTIONS).map(([kind, text]) => [kind, e.L(text)])}
								label={`${tr("Action", "الإجراء")} ${i + 1}`}
								onPick={(kind) => setAction(i, ACTIONS[kind as ActionKind].make)}
							/>
							<Keyed id={`${action.kind}-${actions.length}`}>{actionField(action, i)}</Keyed>
							{actions.length > 1 && (
								<IconButton
									n="x"
									c="end"
									label={`${tr("Remove action", "إزالة الإجراء")}: ${i + 1}`}
									onClick={() => setRule({ ...rule, actions: actions.filter((_, j) => j !== i) })}
								/>
							)}
						</div>
					))}
					<button
						type="button"
						className="btn add"
						onClick={() => setRule({ ...rule, actions: [...actions, volume(25)] })}
					>
						<Icon n="plus" /> {tr("Add another action", "إضافة إجراء آخر")}
					</button>
				</div>
			</div>
			<p className="err" role="alert">
				{error}
			</p>
			<div className="efoot">
				<button type="submit" className="btn pri">
					{tr("Save rule", "حفظ القاعدة")}
				</button>
				<button type="button" className="btn" onClick={() => setDraft(null)}>
					{tr("Cancel", "إلغاء")}
				</button>
			</div>
		</form>
	);
}

/** Starts its fields afresh when the kind of trigger or action changes. */
const Keyed = ({ id, children }: { id: string; children: ReactNode }) => (
	<Fresh key={id}>{children}</Fresh>
);
const Fresh = ({ children }: { children: ReactNode }) => <>{children}</>;
