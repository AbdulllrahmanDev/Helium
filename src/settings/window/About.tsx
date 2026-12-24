import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { errorText, useWin } from "./core";
import { HeliumLogo } from "./Logo";
import { Select } from "./menu";

const EMAIL = "hello@abdulllrahman.dev";
const DRIFT_Y = [-9, 7, -4, 10, -7, 5, -10];
const DRIFT_ANGLE = [-24, 18, -12, 26, -18, 14, -22];

export function AboutHero() {
	const { e, settings } = useWin();
	return (
		<div className="abt">
			<HeliumLogo />
			<h2>Helium</h2>
			<p className="ver">{e.L("about.version", settings.appVersion)}</p>
		</div>
	);
}

/** An icon-only link whose name condenses out of gas, letter by letter, on hover or focus. */
function GasLink({
	name,
	label = name,
	url,
	children
}: {
	name: string;
	label?: string;
	url: string;
	children: ReactNode;
}) {
	const letters = [...name];
	return (
		<a
			href={url}
			aria-label={label}
			onClick={(ev) => {
				ev.preventDefault();
				void openUrl(url).catch(console.error);
			}}
		>
			{children}
			<span className="gas" dir="ltr" aria-hidden="true">
				{[0, 1, 2].map((i) => (
					<i key={i} style={{ "--i": i } as CSSProperties} />
				))}
				{letters.map((letter, i) => (
					<b
						key={i}
						style={
							{
								"--i": (i * Math.min(1, 9 / letters.length)).toFixed(2),
								"--x": `${((i - (letters.length - 1) / 2) * 5).toFixed(1)}px`,
								"--y": `${DRIFT_Y[i % 7]}px`,
								"--a": `${DRIFT_ANGLE[i % 7]}deg`
							} as CSSProperties
						}
					>
						{letter}
					</b>
				))}
			</span>
		</a>
	);
}

export function AboutCredits() {
	const { e } = useWin();
	return (
		<div className="abt cred">
			<p className="by" dir="ltr" lang="en">
				Designed and built by <strong>Abdulrahman Hussein</strong>
			</p>
			<div className="lnk">
				<GasLink name="GitHub" url="https://github.com/AbdulllrahmanDev">
					<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
						<path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
					</svg>
				</GasLink>
				<GasLink name="Website" url="https://abdulllrahman.dev">
					<svg viewBox="-25 -25 550 550" aria-hidden="true">
						<path
							fill="url(#ahA)"
							d="M0,419c2.9-5.4,8.1-15,14.7-27c54.4-99,103-177.9,152.4-258.4c20.8-33.9,36.4-59,36.4-59c7.5-12.1,13.1-21,22.4-35.9C236.1,22.5,244.4,9,250,0c6.2,10,14.6,23.6,24.6,39.7c9.1,14.6,16.2,26.1,20.2,32.5c38.2,61.3,75.7,123,114.3,184c33.1,52.3,56.5,87.9,82.7,144.8c3.5,7.6,6.3,14,8.2,18.3C360.3,247.2,133.7,256.5,0,419z"
						/>
						<polygon fill="url(#ahB)" points="220.9,500 195.1,488.6 269.7,358.6 295.4,370.1" />
					</svg>
				</GasLink>
				<GasLink
					name={EMAIL}
					label={`${e.tr("Email", "البريد الإلكتروني")}: ${EMAIL}`}
					url={`mailto:${EMAIL}`}
				>
					<svg
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="2"
						strokeLinecap="round"
						strokeLinejoin="round"
						aria-hidden="true"
					>
						<rect x="2" y="4" width="20" height="16" rx="3" />
						<path d="m3 7 7.9 5.4a2 2 0 0 0 2.2 0L21 7" />
					</svg>
				</GasLink>
			</div>
		</div>
	);
}

/** A plain row with one button, for actions whose text depends on what is happening. */
export function ActionRow({
	label,
	desc,
	button,
	onClick,
	pri,
	disabled
}: {
	label: string;
	desc: string;
	button?: string;
	onClick?: () => void;
	pri?: boolean;
	disabled?: boolean;
}) {
	return (
		<div className="row">
			<div className="tx1">
				<span className="lb">{label}</span>
				{desc && <span className="ds">{desc}</span>}
			</div>
			<div className="ct">
				{button && (
					<button
						type="button"
						className={`btn ${pri ? "pri" : ""}`}
						disabled={disabled}
						onClick={onClick}
					>
						{button}
					</button>
				)}
			</div>
		</div>
	);
}

export function UpdateRow() {
	const { e, settings, toast } = useWin();
	const { updateStatus: status, updateVersion, appVersion } = settings;
	const text = (key: string, ...args: unknown[]) => e.L(`about.${key}`, ...args);
	const asked = useRef(false);
	const toastRef = useRef(toast);
	toastRef.current = toast;
	useEffect(() => {
		if (!asked.current || (status !== "uptodate" && status !== "error")) return;
		asked.current = false;
		toastRef.current(e.L(status === "uptodate" ? "about.upToDate" : "about.noUpdatesFound"));
	}, [status, e]);

	const busy: Record<string, string> = {
		checking: text("checking"),
		downloading: `${text("downloadingUpdate")} ${Math.round(settings.updateProgress ?? 0)}%`,
		installing: text("installing")
	};
	const available = status === "available";
	return (
		<ActionRow
			label={available ? text("updateAvailable", updateVersion) : text("checkForUpdates")}
			desc={text("currentlyRunning", appVersion)}
			button={busy[status] ?? text(available ? "clickToInstall" : "checkForUpdates")}
			pri
			disabled={status in busy}
			onClick={() => {
				if (available) return settings.installUpdate();
				asked.current = true;
				settings.checkForUpdates();
			}}
		/>
	);
}

interface Backup {
	file_name: string;
	slot: number;
	modified_ms: number;
}

const BACKUP_NAMES: Record<string, [en: string, ar: string]> = {
	"settings.json": ["Settings", "الإعدادات"],
	"tasks_store.json": ["Tasks and notes", "المهام والملاحظات"],
	"ai_chats.json": ["AI chats", "محادثات الذكاء الاصطناعي"]
};

/** One row per backed-up file; its versions are picked by date from a list. */
export function Backups() {
	const { e, toast } = useWin();
	const [list, setList] = useState<Backup[] | null>(null);
	const [picked, setPicked] = useState<Record<string, string>>({});
	const [busy, setBusy] = useState(false);
	useEffect(() => {
		invoke<Backup[]>("list_auto_backups").then(setList).catch(console.error);
	}, []);
	if (!list) return null;
	if (list.length === 0) return <ActionRow label={e.L("about.noBackups")} desc="" />;

	const locale = e.lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB";
	const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" });
	const clock = new Intl.DateTimeFormat(locale, {
		hour: "numeric",
		minute: "2-digit",
		hour12: !e.s["helium-time-format-24h"]
	});
	const yesterday = new Date();
	yesterday.setDate(yesterday.getDate() - 1);
	const when = ({ modified_ms: ms, slot }: Backup) => {
		if (!ms) return e.tr(`Backup #${slot}`, `نسخة #${slot}`);
		const date = day.format(ms);
		const name =
			date === day.format(Date.now())
				? e.tr("Today", "اليوم")
				: date === day.format(yesterday)
					? e.tr("Yesterday", "أمس")
					: date;
		const time = clock.format(ms).replace(/\b[ap]m\b/, (half) => half.toUpperCase());
		return `${name}${e.tr(", ", "، ")}${time}`;
	};
	const restore = (backup: Backup) => {
		setBusy(true);
		invoke("restore_auto_backup", { fileName: backup.file_name, slot: backup.slot })
			.then(() => toast(e.L("about.backupRestored")))
			.catch((error) => toast(errorText(error)))
			.finally(() => setBusy(false));
	};

	return [...new Set(list.map((backup) => backup.file_name))].map((file) => {
		const versions = list
			.filter((backup) => backup.file_name === file)
			.sort((a, b) => a.slot - b.slot);
		const chosen = versions.find((v) => String(v.slot) === picked[file]) ?? versions[0];
		const names = BACKUP_NAMES[file];
		const name = names ? e.tr(...names) : file;
		return (
			<div className="row" key={file}>
				<div className="tx1">
					<span className="lb">{name}</span>
				</div>
				<div className="ct">
					<Select
						value={String(chosen.slot)}
						items={versions.map((v) => [String(v.slot), when(v)])}
						label={`${e.tr("Backup date", "تاريخ النسخة")}: ${name}`}
						onPick={(slot) => setPicked((now) => ({ ...now, [file]: slot }))}
					/>
					<button
						type="button"
						className="btn"
						disabled={busy}
						aria-label={`${e.L("about.restoreBackup")}: ${name}`}
						onClick={() => restore(chosen)}
					>
						{e.L("about.restoreBackup")}
					</button>
				</div>
			</div>
		);
	});
}

interface Diagnostics {
	version: string;
	autostart_enabled: boolean;
	notifications_enabled: boolean;
	mouse_hook_active: boolean;
	local_ai_installed: boolean;
	recent_logs: string[];
}

export async function copyReport() {
	const d = await invoke<Diagnostics>("get_system_diagnostics");
	await navigator.clipboard.writeText(
		[
			`Helium v${d.version}`,
			`Autostart: ${d.autostart_enabled}`,
			`Notifications: ${d.notifications_enabled}`,
			`MouseHook: ${d.mouse_hook_active}`,
			`LocalAI: ${d.local_ai_installed}`,
			"",
			"--- Recent Logs ---",
			...d.recent_logs
		].join("\n")
	);
}
