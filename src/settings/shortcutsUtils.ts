import type { SettingsTab } from "./types";

export interface ShortcutEntry {
	id: string;
	label: string;
	combo: string;
	enabled: boolean;
	tab: SettingsTab;
	category: string;
}

const MODIFIER_ORDER = ["ctrl", "alt", "shift", "win"] as const;

const MODIFIER_ALIASES: Record<string, (typeof MODIFIER_ORDER)[number]> = {
	control: "ctrl",
	ctrl: "ctrl",
	alt: "alt",
	option: "alt",
	shift: "shift",
	win: "win",
	windows: "win",
	meta: "win",
	super: "win",
	command: "win",
	cmd: "win"
};

export function normalizeShortcut(combo: string): string {
	const raw = combo.trim().toLowerCase();
	if (!raw || raw === "off" || raw === "none") return "";

	const parts = raw
		.split("+")
		.map((part) => part.trim())
		.filter(Boolean);
	if (parts.length === 0) return "";

	const mods = new Set<(typeof MODIFIER_ORDER)[number]>();
	const keys: string[] = [];

	for (const part of parts) {
		const mod = MODIFIER_ALIASES[part];
		if (mod) {
			mods.add(mod);
		} else {
			keys.push(part);
		}
	}

	const orderedMods = MODIFIER_ORDER.filter((m) => mods.has(m));
	return [...orderedMods, ...keys].join("+");
}

export function detectShortcutConflicts(
	entries: ShortcutEntry[]
): Map<string, ShortcutEntry[]> {
	const groups = new Map<string, ShortcutEntry[]>();
	for (const entry of entries) {
		if (!entry.enabled) continue;
		const norm = normalizeShortcut(entry.combo);
		if (!norm) continue;
		const list = groups.get(norm);
		if (list) {
			list.push(entry);
		} else {
			groups.set(norm, [entry]);
		}
	}

	const conflicts = new Map<string, ShortcutEntry[]>();
	for (const [norm, list] of groups) {
		if (list.length > 1) {
			conflicts.set(norm, list);
		}
	}
	return conflicts;
}
