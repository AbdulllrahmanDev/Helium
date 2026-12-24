import { createContext, useContext } from "react";
import { getTranslations, type AppLanguage } from "../../i18n";
import { hexToHsl } from "../../theme";
import type { Model, Settings, Value, Values } from "./model";

/** An i18n path such as "dock.enableDock", or its own pair of texts. */
export type Text = string | { en: string; ar: string };

/** What the page descriptions and previews need to turn settings into text. */
export interface Env {
	s: Values;
	lang: AppLanguage;
	L: (text: Text, ...args: unknown[]) => string;
	tr: (en: string, ar: string) => string;
	/** A setting without its "helium-" prefix. */
	sv: <T = unknown>(key: string) => T;
}

export function lookup(lang: AppLanguage, path: string, args: unknown[] = []): string | undefined {
	let node: unknown = getTranslations(lang);
	for (const part of path.split(".")) node = (node as Record<string, unknown> | undefined)?.[part];
	if (typeof node === "function") return String(node(...args));
	return typeof node === "string" ? node : undefined;
}

export function makeEnv(s: Values, lang: AppLanguage): Env {
	return {
		s,
		lang,
		L: (text, ...args) =>
			typeof text === "object"
				? text[lang]
				: (lookup(lang, text, args) ?? lookup("en", text, args) ?? text),
		tr: (en, ar) => (lang === "ar" ? ar : en),
		sv: <T,>(key: string) => s[`helium-${key}`] as T
	};
}

export interface GoOptions {
	row?: string;
	back?: boolean;
	focus?: "nav" | "h";
}

export interface Win extends Model {
	e: Env;
	settings: Settings;
	toast: (text: string, undo?: () => void) => void;
	undoLast: () => void;
	go: (id: string, options?: GoOptions) => void;
	openTab: (tab: string) => void;
}

export const WinContext = createContext<Win | null>(null);

export function useWin(): Win {
	const win = useContext(WinContext);
	if (!win) throw new Error("useWin must be used inside the settings window");
	return win;
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const errorText = (error: unknown) => {
	const text = error instanceof Error ? error.message : String(error);
	return text.replace(/^[A-Z0-9_]+:\s*/, "").trim() || text;
};

export const esc = (s: unknown) =>
	String(s).replace(
		/[&<>"]/g,
		(c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c
	);

/** An icon of the sprite, as markup for the drawn previews. */
export const ic = (name: string, cls = "") => `<svg class="i ${cls}"><use href="#${name}"/></svg>`;

/** The same icon as a component. */
export const Icon = ({ n, c = "" }: { n: string; c?: string }) => (
	<svg className={`i ${c}`} aria-hidden="true">
		<use href={`#${n}`} />
	</svg>
);

export const Keys = ({ combo }: { combo: string }) => (
	<span className="keys">
		{combo.split("+").map((key) => (
			<kbd key={key}>{key}</kbd>
		))}
	</span>
);

export function Switch({
	on,
	onChange,
	label,
	id,
	disabled,
	labelledBy,
	describedBy
}: {
	on: boolean;
	onChange: (on: boolean) => void;
	label?: string;
	id?: string;
	disabled?: boolean;
	labelledBy?: string;
	describedBy?: string;
}) {
	return (
		<input
			type="checkbox"
			role="switch"
			id={id}
			checked={on}
			disabled={disabled}
			aria-label={label}
			aria-labelledby={labelledBy}
			aria-describedby={describedBy}
			onChange={(ev) => onChange(ev.target.checked)}
		/>
	);
}

export function IconButton({
	n,
	label,
	onClick,
	c = "",
	iconClass,
	disabled
}: {
	n: string;
	label: string;
	onClick: () => void;
	c?: string;
	iconClass?: string;
	disabled?: boolean;
}) {
	return (
		<button
			type="button"
			className={`btn sq ${c}`}
			aria-label={label}
			title={label.split(":")[0]}
			disabled={disabled}
			onClick={onClick}
		>
			<Icon n={n} c={iconClass} />
		</button>
	);
}

/* ---------- Colours ---------- */
function hslToRgb(h: number, s: number, l: number): string {
	const f = (n: number) => {
		const k = (n + h / 30) % 12;
		return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
	};
	return [f(0), f(8), f(4)].join(",");
}

let systemAccent = "#0078D4";
export const setSystemAccent = (hex: string) => {
	systemAccent = hex;
};

const tintOf = (s: Values, mode: Value) =>
	mode === "custom" ? String(s["helium-theme-color"]) : systemAccent;

export function themeOf(
	s: Values,
	mode: Value = s["helium-theme-mode"]
): { tone: "light" | "dark"; bg: string } {
	if (mode === "light") return { tone: "light", bg: "255,255,255" };
	if (mode === "dark") return { tone: "dark", bg: "25,25,25" };
	const l = Number(s["helium-theme-brightness"]);
	const light = l > 0.55;
	// Keep out of the 35-72% band, where no text colour stays readable.
	const safe = light ? Math.max(l, 0.86) : Math.min(l, 0.2);
	return {
		tone: light ? "light" : "dark",
		bg: hslToRgb(hexToHsl(tintOf(s, mode)).h, Number(s["helium-theme-saturation"]), safe)
	};
}

export function dockTint(s: Values): string {
	const mode = s["helium-theme-mode"];
	const theme = themeOf(s);
	if (mode === "light" || mode === "dark") return theme.bg;
	return hslToRgb(
		hexToHsl(tintOf(s, mode)).h,
		Number(s["helium-theme-saturation"]),
		theme.tone === "light" ? 0.8 : 0.3
	);
}

export function clock(s: Values, at = new Date()): string {
	const h = at.getHours();
	const mm = String(at.getMinutes()).padStart(2, "0");
	const text = s["helium-time-format-24h"]
		? `${String(h).padStart(2, "0")}:${mm}`
		: `${h % 12 || 12}:${mm} ${h < 12 ? "AM" : "PM"}`;
	return `\u2066${text}\u2069`;
}
