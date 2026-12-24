import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
	type KeyboardEvent
} from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { Icon, useWin } from "./core";

/* One dropdown for every list, so it looks and behaves the same everywhere. */
export type Item = [value: string, label: string];

interface Menu {
	el: HTMLElement;
	items: Item[];
	value: string | null;
	pick: (value: string) => void;
	/** Only a keyboard move or the first draw scrolls the list. */
	at: number;
	center: boolean;
}

let menu: Menu | null = null;
const listeners = new Set<() => void>();
const publish = (next: Menu | null) => {
	menu = next;
	listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};
export const useMenu = () => useSyncExternalStore(subscribe, () => menu);

export function openMenu(
	el: HTMLElement,
	items: Item[],
	value: string | null,
	pick: (value: string) => void
) {
	const at = items.length
		? Math.max(
				0,
				items.findIndex((item) => item[0] === value)
			)
		: -1;
	publish({ el, items, value, pick, at, center: true });
}
export const closeMenu = () => {
	if (menu) publish(null);
};
const mark = (at: number) => {
	if (menu && at >= 0 && at !== menu.at) publish({ ...menu, at, center: false });
};
const pickMarked = () => {
	const chosen = menu?.items[menu.at];
	const pick = menu?.pick;
	closeMenu();
	if (chosen) pick?.(chosen[0]);
};

export function MenuHost({ zoom }: { zoom: number }) {
	const { e } = useWin();
	const current = useMenu();
	const ref = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		const box = ref.current;
		if (!box || !current) return;
		const r = current.el.getBoundingClientRect();
		box.style.minWidth = `${r.width / zoom}px`;
		box.style.maxHeight = "";
		const wanted = box.offsetHeight * zoom;
		const below = innerHeight - r.bottom - 14;
		const above = r.top - 14;
		const up = wanted > below && above > below;
		box.classList.toggle("up", up);
		box.style.maxHeight = `${Math.min(300, (up ? above : below) / zoom)}px`;
		const h = box.offsetHeight * zoom;
		const w = box.offsetWidth * zoom;
		const start = document.documentElement.dir === "rtl" ? r.right - w : r.left;
		box.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, start)) / zoom}px`;
		box.style.top = `${(up ? r.top - h - 5 : r.bottom + 5) / zoom}px`;
	}, [current?.el, current?.items, zoom]);

	useLayoutEffect(() => {
		const box = ref.current;
		const option = current && (box?.children[current.at] as HTMLElement | undefined);
		if (!box || !option) return;
		if (current.center) box.scrollTop = option.offsetTop - box.clientHeight / 2;
		else option.scrollIntoView({ block: "nearest" });
	}, [current]);

	const open = current !== null;
	useEffect(() => {
		if (!open) return;
		const outside = (ev: PointerEvent) => {
			const target = ev.target as Node;
			if (!ref.current?.contains(target) && !menu?.el.contains(target)) closeMenu();
		};
		const scrolled = (ev: Event) => {
			if (ev.target !== ref.current) closeMenu();
		};
		document.addEventListener("pointerdown", outside);
		document.addEventListener("scroll", scrolled, true);
		window.addEventListener("resize", closeMenu);
		return () => {
			document.removeEventListener("pointerdown", outside);
			document.removeEventListener("scroll", scrolled, true);
			window.removeEventListener("resize", closeMenu);
		};
	}, [open]);

	if (!current) return null;
	return createPortal(
		<div
			id="ddm"
			role="listbox"
			ref={ref}
			style={{ zoom }}
			onPointerDown={(ev) => ev.preventDefault()}
		>
			{current.items.map(([value, label], i) => (
				<div
					key={value}
					role="option"
					id={`ddo${i}`}
					className={i === current.at ? "at" : ""}
					aria-selected={value === current.value}
					onPointerMove={() => mark(i)}
					onClick={() => {
						mark(i);
						pickMarked();
					}}
				>
					<span dir={/^[\w. -]+$/.test(label) ? "ltr" : undefined}>{label}</span>
					<Icon n="check" />
				</div>
			))}
			{current.items.length === 0 && (
				<p>{e.tr("No match. What you typed will be used.", "لا نتيجة. سيُستخدم ما كتبته.")}</p>
			)}
		</div>,
		document.body
	);
}

let typed = "";
let typedAt = 0;

/** Arrow keys, Enter, Escape and, on buttons, jumping by typed letters. */
export function menuKeys(ev: KeyboardEvent, isButton: boolean, open: () => void) {
	const key = ev.key;
	const mine = menu?.el === ev.currentTarget;
	const stop = () => {
		ev.preventDefault();
		ev.stopPropagation();
	};
	const letter =
		isButton && key.length === 1 && key !== " " && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
	if (!mine) {
		if (/^Arrow(Up|Down)$/.test(key) || (isButton && (key === "Enter" || key === " "))) {
			stop();
			open();
			return;
		}
		if (!letter) return;
		open();
	} else if (key === "Escape") {
		stop();
		return closeMenu();
	} else if (key === "Tab") return closeMenu();
	else if (key === "Enter" || (isButton && key === " ")) {
		stop();
		return pickMarked();
	} else if (key === "ArrowDown") {
		stop();
		return mark(Math.min((menu?.items.length ?? 0) - 1, (menu?.at ?? 0) + 1));
	} else if (key === "ArrowUp") {
		stop();
		return mark(Math.max(0, (menu?.at ?? 0) - 1));
	} else if (isButton && (key === "Home" || key === "End")) {
		stop();
		return mark(key === "Home" ? 0 : (menu?.items.length ?? 1) - 1);
	}
	if (!letter) return;
	const now = Date.now();
	typed = (now - typedAt > 700 ? "" : typed) + key.toLowerCase();
	typedAt = now;
	mark(menu?.items.findIndex((item) => item[1].trim().toLowerCase().startsWith(typed)) ?? -1);
}

const closeOnBlur = (el: HTMLElement) =>
	setTimeout(() => {
		if (menu?.el === el && document.activeElement !== el) closeMenu();
	});

export function Select({
	value,
	items,
	label,
	onPick,
	disabled
}: {
	value: string;
	items: Item[];
	label: string;
	onPick: (value: string) => void;
	disabled?: boolean;
}) {
	const ref = useRef<HTMLButtonElement>(null);
	const current = useMenu();
	const open = current !== null && current.el === ref.current;
	// A value the list does not offer still shows, rather than looking like the first choice.
	const all: Item[] = items.some((item) => item[0] === value) ? items : [...items, [value, value]];
	const text = all.find((item) => item[0] === value)?.[1] ?? "";
	const show = () =>
		ref.current && openMenu(ref.current, all, value, (next) => next !== value && onPick(next));
	return (
		<span className="sel">
			<button
				ref={ref}
				type="button"
				className="ddb"
				role="combobox"
				aria-haspopup="listbox"
				aria-expanded={open}
				aria-controls="ddm"
				aria-activedescendant={open ? `ddo${current.at}` : undefined}
				aria-label={`${label}: ${text}`}
				disabled={disabled}
				onClick={() => (open ? closeMenu() : show())}
				onKeyDown={(ev) => menuKeys(ev, true, show)}
				onBlur={(ev) => closeOnBlur(ev.currentTarget)}
			>
				<span>{text}</span>
				<Icon n="chevron-down" />
			</button>
		</span>
	);
}

/* ---------- Text field with the installed apps as suggestions ---------- */
export interface AppItem {
	name: string;
	path: string;
	exe: string;
}
interface RawApp {
	name: string;
	path: string;
	executable?: string | null;
}
const exeOf = (path: string) => (path.trim().split(/[/\\]/).pop() ?? "").toLowerCase();

let appList: Promise<AppItem[]> | null = null;
function loadApps(): Promise<AppItem[]> {
	appList ??= Promise.all(
		["get_active_windows", "get_installed_apps"].map((command) =>
			invoke<RawApp[]>(command).catch(() => [])
		)
	).then((lists) => {
		const seen = new Set<string>();
		const out: AppItem[] = [];
		for (const app of lists.flat()) {
			const exe = exeOf(app.executable || app.path);
			if (!exe.endsWith(".exe") || exe === "helium.exe" || seen.has(exe)) continue;
			seen.add(exe);
			out.push({ name: app.name || exe, path: app.path, exe });
		}
		return out.sort((a, b) => a.exe.localeCompare(b.exe));
	});
	return appList;
}

export function AppInput({
	value,
	label,
	placeholder = label,
	onType,
	onPick,
	id,
	style
}: {
	value: string;
	label: string;
	placeholder?: string;
	onType: (text: string) => void;
	onPick: (app: AppItem) => void;
	id?: string;
	style?: React.CSSProperties;
}) {
	const ref = useRef<HTMLInputElement>(null);
	const [apps, setApps] = useState<AppItem[]>([]);
	const current = useMenu();
	const open = current !== null && current.el === ref.current;
	useEffect(() => {
		void loadApps().then(setApps);
	}, []);
	const show = (query: string) => {
		if (!ref.current || apps.length === 0) return;
		const q = query.trim().toLowerCase();
		const found = apps.filter((app) => app.exe.includes(q) || app.name.toLowerCase().includes(q));
		openMenu(
			ref.current,
			found.slice(0, 60).map((app) => [app.exe, app.exe]),
			exeOf(value),
			(exe) => {
				const app = apps.find((item) => item.exe === exe);
				if (app) onPick(app);
				ref.current?.focus();
			}
		);
	};
	return (
		<input
			ref={ref}
			id={id}
			className="tx"
			style={style}
			dir="ltr"
			role="combobox"
			aria-autocomplete="list"
			aria-expanded={open}
			aria-controls="ddm"
			aria-label={label}
			placeholder={placeholder}
			autoComplete="off"
			value={value}
			onChange={(ev) => {
				onType(ev.target.value);
				show(ev.target.value);
			}}
			onClick={() => !open && show("")}
			onKeyDown={(ev) => menuKeys(ev, false, () => show(""))}
			onBlur={(ev) => closeOnBlur(ev.currentTarget)}
		/>
	);
}
