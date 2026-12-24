import { useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { cap, errorText, Icon, IconButton, themeOf, useWin, type Text } from "./core";
import { AppInput } from "./menu";
import { W2 } from "./meta";
import { START_ICONS } from "./previews";

interface Choice {
	value: string;
	body?: ReactNode;
	name?: string;
}

/** Arrow keys move between the choices of a group, as in any radio group. */
export function Radios({
	k,
	cls,
	label,
	choices
}: {
	k: string;
	cls: string;
	label: string;
	choices: Choice[];
}) {
	const { e, set } = useWin();
	const onKeyDown = (ev: KeyboardEvent<HTMLButtonElement>) => {
		if (!/^Arrow/.test(ev.key)) return;
		ev.preventDefault();
		const all = [...(ev.currentTarget.parentElement?.children ?? [])] as HTMLElement[];
		const rtl = getComputedStyle(ev.currentTarget.parentElement as Element).direction === "rtl";
		const forward = ev.key === "ArrowDown" || ev.key === (rtl ? "ArrowLeft" : "ArrowRight");
		const at = (all.indexOf(ev.currentTarget) + (forward ? 1 : -1) + all.length) % all.length;
		set(k, choices[at].value);
		all[at].focus();
	};
	const known = choices.some((choice) => choice.value === e.s[k]);
	return (
		<div className={cls} role="radiogroup" aria-label={label}>
			{choices.map(({ value, body, name }, i) => {
				const on = e.s[k] === value;
				return (
					<button
						key={value}
						type="button"
						role="radio"
						className={name ? value : ""}
						aria-label={name}
						title={name}
						aria-checked={on}
						tabIndex={on || (!known && i === 0) ? 0 : -1}
						onClick={() => set(k, value)}
						onKeyDown={onKeyDown}
					>
						{body}
					</button>
				);
			})}
		</div>
	);
}

/* Left/right are places on the screen, so they keep their side in Arabic too. */
export function Segments({
	k,
	opts,
	label,
	disabled
}: {
	k: string;
	opts: [string, Text][];
	label: string;
	disabled?: boolean;
}) {
	const { e, set } = useWin();
	return (
		<div
			className="seg"
			role="group"
			aria-label={label}
			style={opts.some(([value]) => value === "left") ? { direction: "ltr" } : undefined}
		>
			{opts.map(([value, text]) => (
				<button
					key={value}
					type="button"
					aria-pressed={e.s[k] === value}
					disabled={disabled}
					onClick={() => set(k, value)}
				>
					{e.L(text)}
				</button>
			))}
		</div>
	);
}

export function Themes() {
	const { e } = useWin();
	return (
		<Radios
			k="helium-theme-mode"
			cls="radios four"
			label={e.L("appearance.themeMode")}
			choices={["dark", "light", "custom", "adaptive"].map((mode) => ({
				value: mode,
				body: (
					<>
						<span className="sw" style={{ background: `rgb(${themeOf(e.s, mode).bg})` }} />
						{e.L(`appearance.theme${cap(mode)}`).replace(/\s*\(.*\)/, "")}
					</>
				)
			}))}
		/>
	);
}

const MODES: Record<"dock" | "notch", Record<string, Text>> = {
	dock: {
		fixed: { en: "Always visible, like the taskbar", ar: "ظاهر دائمًا، مثل شريط المهام" },
		smart: { en: "Hides when an app fills the screen", ar: "يختفي عندما يملأ تطبيق الشاشة" },
		work: {
			en: "Stays hidden until you hold Ctrl at the edge",
			ar: "يبقى مخفيًا حتى تضغط Ctrl عند الحافة"
		},
		peek: {
			en: "Slides out when the cursor nears the edge",
			ar: "يظهر عند اقتراب المؤشر من الحافة"
		}
	},
	notch: {
		fixed: { en: "Always visible at the top", ar: "ظاهر دائمًا أعلى الشاشة" },
		smart: {
			en: "Hides under windows, returns at the top edge",
			ar: "يختفي خلف النوافذ ويعود عند الحافة العلوية"
		},
		work: {
			en: "Stays hidden until you hold Ctrl at the top",
			ar: "يبقى مخفيًا حتى تضغط Ctrl عند الأعلى"
		},
		peek: { en: "Appears briefly for media and alerts", ar: "يظهر لحظات عند الوسائط والتنبيهات" }
	}
};

export function Modes({ w }: { w: "dock" | "notch" }) {
	const { e } = useWin();
	return (
		<Radios
			k={`helium-${w}-mode`}
			cls="radios"
			label={e.L(w === "dock" ? "dock.behavior" : "notch.notchBehavior")}
			choices={Object.entries(MODES[w]).map(([mode, desc]) => ({
				value: mode,
				body: (
					<span>
						<span className="lb">{e.L(`${w}.mode${cap(mode)}`).replace(/\s*\(.*\)/, "")}</span>
						<span className="ds">{e.L(desc)}</span>
					</span>
				)
			}))}
		/>
	);
}

export function Sides({ w, sides }: { w: "dock" | "notch"; sides: string[] }) {
	const { e } = useWin();
	return (
		<Radios
			k={`helium-${w}-position`}
			cls={`scr ${w === "notch" ? "n" : ""}`}
			label={e.L(w === "dock" ? "dock.position" : "notch.notchPosition")}
			choices={sides.map((side) => ({ value: side, name: e.L(`${w}.position${cap(side)}`) }))}
		/>
	);
}

export function Chips({ k, ids, prefix }: { k: string; ids: string[]; prefix: string }) {
	const { e, set } = useWin();
	const on = e.s[k] as string[];
	return ids.map((id) => (
		<button
			key={id}
			type="button"
			className="chip"
			aria-pressed={on.includes(id)}
			onClick={() => set(k, on.includes(id) ? on.filter((x) => x !== id) : [...on, id])}
		>
			<Icon n="check" c="ok" />
			{e.L(prefix + id)}
		</button>
	));
}

export function StartIcons() {
	const { e, set } = useWin();
	return (
		<div className="icons">
			{Object.entries(START_ICONS).map(([id, [ring, dot]]) => {
				const name = e.L(`dock.startPresets.${id}`);
				return (
					<button
						key={id}
						type="button"
						aria-pressed={e.s["helium-start-icon"] === id}
						aria-label={name}
						title={name}
						onClick={() => set("helium-start-icon", id)}
					>
						<svg style={{ "--h1": ring, "--h2": dot } as React.CSSProperties}>
							<use href="#he" />
						</svg>
					</button>
				);
			})}
		</div>
	);
}

export function HoverColors() {
	const { e, set } = useWin();
	const k = "helium-mouse-hover-color";
	return (
		<div className="dots">
			{["#FFFFFF", "#38BDF8", "#EC4899", "#34D399", "#FBBF24", "#F87171"].map((color) => {
				const name = e.L(`mouse.hoverColors.${color}`);
				return (
					<button
						key={color}
						type="button"
						style={{ background: color }}
						aria-pressed={String(e.s[k]).toUpperCase() === color}
						aria-label={name}
						title={name}
						onClick={() => set(k, color)}
					/>
				);
			})}
		</div>
	);
}

export function OutputFolder() {
	const { e, set } = useWin();
	const k = "helium-converter-output-folder";
	const title = e.L("converter.browseFolderTitle");
	return (
		<>
			<input
				className="tx"
				dir="ltr"
				value={String(e.s[k])}
				placeholder={e.L("converter.outputFolderPlaceholder")}
				aria-label={e.L("converter.outputFolderPath")}
				onChange={(ev) => set(k, ev.target.value)}
			/>
			<IconButton
				n="folder"
				label={title}
				onClick={() => void pickFolder(title).then((path) => path && set(k, path))}
			/>
		</>
	);
}

export async function pickFolder(title?: string): Promise<string | null> {
	try {
		const { open } = await import("@tauri-apps/plugin-dialog");
		const chosen = await open({ title, directory: true, multiple: false });
		return typeof chosen === "string" && chosen.trim() ? chosen : null;
	} catch (error) {
		console.error("Folder picker failed:", errorText(error));
		return null;
	}
}

/* ---------- Turn features off in chosen apps ---------- */
interface AppRule {
	exe: string;
	name: string;
	path?: string;
	when: "focused" | "fullscreen";
	disableNotch: boolean;
	disableDock: boolean;
	disableOverlays: boolean;
	disableMouse: boolean;
}
const FEATURES = ["Notch", "Dock", "Overlays", "Mouse"] as const;

export function AppRules() {
	const { e, set, toast } = useWin();
	const [exe, setExe] = useState("");
	const stored = String(e.s["helium-app-rules"]);
	const rules = useMemo<AppRule[]>(() => {
		try {
			const list = JSON.parse(stored);
			return Array.isArray(list) ? list.filter((rule) => typeof rule?.exe === "string") : [];
		} catch {
			return [];
		}
	}, [stored]);
	const save = (next: AppRule[]) => set("helium-app-rules", JSON.stringify(next));
	const add = (typed: string, name?: string, path?: string) => {
		const file = (typed.trim().split(/[/\\]/).pop() ?? "").toLowerCase();
		if (!file) return;
		const full = file.endsWith(".exe") ? file : `${file}.exe`;
		setExe("");
		if (rules.some((rule) => rule.exe.toLowerCase() === full)) return;
		save([
			...rules,
			{
				exe: full,
				name: name ?? full,
				path,
				when: "focused",
				disableNotch: true,
				disableDock: false,
				disableOverlays: false,
				disableMouse: false
			}
		]);
	};
	const hint = e.L("general.appRulesManualPlaceholder");
	return (
		<>
			{rules.length === 0 && (
				<span className="ds" style={{ width: "100%" }}>
					{e.L("general.appRulesEmpty")}
				</span>
			)}
			{rules.map((rule, i) => (
				<div
					key={rule.exe}
					style={{ width: "100%", display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}
				>
					<b style={{ flex: 1, minWidth: 110, direction: "ltr", textAlign: "start" }}>{rule.exe}</b>
					{FEATURES.map((feature) => (
						<button
							key={feature}
							type="button"
							className="chip"
							aria-pressed={Boolean(rule[`disable${feature}`])}
							onClick={() =>
								save(
									rules.map((r, j) =>
										j === i ? { ...r, [`disable${feature}`]: !r[`disable${feature}`] } : r
									)
								)
							}
						>
							<Icon n="eye-off" c="ok" />
							{e.L(`general.appRulesFeature${feature}`)}
						</button>
					))}
					<IconButton
						n="x"
						label={e.L("general.appRulesRemove")}
						onClick={() => {
							save(rules.filter((_, j) => j !== i));
							toast(e.L(W2.removed), () => save(rules));
						}}
					/>
				</div>
			))}
			<form
				style={{ display: "contents" }}
				onSubmit={(ev) => {
					ev.preventDefault();
					add(exe);
				}}
			>
				<AppInput
					id="exe"
					style={{ flex: 1 }}
					value={exe}
					label={hint}
					onType={setExe}
					onPick={(app) => add(app.exe, app.name, app.path)}
				/>
				<button type="submit" className="btn">
					{e.L("general.appRulesAddBtn")}
				</button>
			</form>
		</>
	);
}
