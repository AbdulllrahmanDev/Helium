import { useLayoutEffect, useState } from "react";
import { useSetting } from "../settings/settingsStore";
import { subscribeBarTheme, type BarTheme } from "../theme";
import { contrastRatio, luminance, toRgb, type Rgb } from "../utils/colorContrast";

export interface NotchLook {
	color: Rgb;
	/** Dark text on a light surface. */
	light: boolean;
	/** Strength of the background while resting, and while a panel is open. */
	pill: number;
	panel: number;
	/** So see-through that text needs its own shadow. */
	clear: boolean;
	/** A coloured surface: the usual blue accent would get lost on it. */
	tinted: boolean;
}

const LIGHT_TEXT = "#ffffff";
const DARK_TEXT = "#1c1c1e";

const hex = (rgb: Rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

/** The picked colour is shifted only as far as its text needs to stay readable. */
export function notchLook(theme: BarTheme, custom: string | null, transparency: number): NotchLook {
	let color = custom ? toRgb(custom) : theme.tint;
	const light = custom ? luminance(color) > 0.36 : theme.light;
	const target = light ? 255 : 0;
	const readable = () =>
		contrastRatio(hex(color), light ? DARK_TEXT : LIGHT_TEXT) >= (light ? 12 : 10.5);
	for (let i = 0; i < 30 && !readable(); i++) {
		color = color.map((v) => Math.round(v + (target - v) * 0.1)) as Rgb;
	}
	return {
		color,
		light,
		pill: 1 - transparency,
		panel: Math.max(0.82, 1 - transparency),
		clear: transparency > 0.65,
		tinted: Boolean(custom) || theme.colored
	};
}

/** Dresses the notch window in its own colour and transparency, on top of the theme. */
export function useNotchLook(open: boolean): NotchLook {
	const custom = useSetting("helium-notch-color-mode") === "custom";
	const color = useSetting("helium-notch-color");
	const transparency = useSetting("helium-notch-transparency");
	const [theme, setTheme] = useState<BarTheme>({ tint: [25, 25, 25], light: false, colored: false });
	useLayoutEffect(() => subscribeBarTheme(setTheme), []);

	const look = notchLook(theme, custom ? color : null, transparency);
	// Runs after every theme change too: `theme` is a new object each time.
	useLayoutEffect(() => {
		const root = document.documentElement;
		const { light, tinted } = look;
		const paint = (alpha: number) => `rgba(${look.color.join(", ")}, ${alpha.toFixed(3)})`;
		const accent = tinted ? (light ? "#232A3A" : "#E4E9F4") : light ? "#1D4ED8" : "#56B4FC";
		const vars: Record<string, string> = {
			bg: paint(open ? look.panel : look.pill),
			"bg-expanded": paint(open ? look.panel : Math.max(0.3, look.pill)),
			"bg-solid": light ? "#ffffff" : "#111113",
			text: light ? DARK_TEXT : LIGHT_TEXT,
			"text-muted": light ? "rgba(28, 28, 30, 0.82)" : "rgba(255, 255, 255, 0.82)",
			border: light ? "rgba(0, 0, 0, 0.13)" : "rgba(255, 255, 255, 0.14)",
			"group-bg": light ? "rgba(0, 0, 0, 0.05)" : "rgba(255, 255, 255, 0.07)",
			accent,
			"on-accent": light ? "#ffffff" : "#15181E"
		};
		for (const [key, value] of Object.entries(vars)) {
			root.style.setProperty(`--helium-${key}`, value);
		}
		root.classList.toggle("light-mode", light);
		root.classList.toggle("dark-mode", !light);
	}, [theme, custom, color, transparency, open]);
	return look;
}
