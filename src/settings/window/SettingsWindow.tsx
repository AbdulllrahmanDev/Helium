import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useReducer,
	useRef,
	useState,
	type KeyboardEvent as ReactKeyboardEvent,
	type ReactNode
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { subscribe } from "../../hooks/useTauriEvent";
import { useI18n } from "../../i18n";
import { initTheme } from "../../theme";
import { useSettings } from "../useSettings";
import { AboutCredits, AboutHero } from "./About";
import { AutomationsProvider } from "./Automations";
import { ConverterProvider } from "./useConverter";
import {
	dockTint,
	errorText,
	Icon,
	lookup,
	makeEnv,
	setSystemAccent,
	Switch,
	themeOf,
	useWin,
	WinContext,
	type GoOptions,
	type Text,
	type Win
} from "./core";
import { closeMenu, MenuHost } from "./menu";
import {
	ADVANCED,
	descOf,
	familyOf,
	HOTKEYS,
	isTabbed,
	labelOf,
	NAV,
	rowId,
	rowsOf,
	search,
	summaryOf,
	tabsOf,
	W2
} from "./meta";
import { useModel, type Value } from "./model";
import { ALL, BYID, type Page } from "./pages";
import { drawPreview } from "./previews";
import { RecorderProvider } from "./Recorder";
import { Alerts, clash, GroupView } from "./rows";
import sprite from "./sprite.svg?raw";
import "./window.css";

const appWindow = getCurrentWebviewWindow();
const WIDTH = 740;
const HEIGHT = 620;

/** Pages other windows ask for by the names they had before. */
const OLD_NAMES: Record<string, string> = {
	"notch-general": "notch",
	"notch-weather": "notch",
	mouse: "mouse-compass"
};

/* ---------- The look of the whole window follows the theme settings ---------- */
function useLook(win: Win, accentVersion: number) {
	const { e } = win;
	const { s, lang } = e;
	useLayoutEffect(() => {
		const root = document.documentElement;
		const theme = themeOf(s);
		root.dataset.tone = theme.tone;
		root.lang = lang;
		root.dir = lang === "ar" ? "rtl" : "ltr";
		root.style.setProperty("--bg", theme.bg);
		root.style.setProperty("--dt", dockTint(s));
		const own = s["helium-notch-color-mode"] === "custom" ? String(s["helium-notch-color"]) : "";
		const rgb = own
			? [1, 3, 5].map((at) => parseInt(own.slice(at, at + 2), 16))
			: theme.bg.split(",").map(Number);
		const bright = (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000 > 140;
		root.style.setProperty("--nt", rgb.join(","));
		root.style.setProperty("--na", String(1 - Number(s["helium-notch-transparency"])));
		root.style.setProperty("--nx", bright ? "#17181C" : "#F2F2F2");
	}, [s, lang, accentVersion]);
	const title = e.L("settingsWindow.title");
	useEffect(() => {
		document.title = title;
	}, [title]);
}

function useMaximized(): [boolean, () => void] {
	const [maximized, setMaximized] = useState(false);
	useEffect(() => {
		let active = true;
		let stop: (() => void) | undefined;
		const sync = () =>
			void appWindow
				.isMaximized()
				.then((next) => active && setMaximized(next))
				.catch(() => {});
		sync();
		appWindow
			.onResized(sync)
			.then((unlisten) => {
				if (active) stop = unlisten;
				else unlisten();
			})
			.catch(() => {});
		return () => {
			active = false;
			stop?.();
		};
	}, []);
	const toggle = () =>
		void invoke<boolean>("toggle_maximize_settings_window")
			.catch(async () => {
				await appWindow.toggleMaximize();
				return appWindow.isMaximized();
			})
			.then(setMaximized)
			.catch(console.error);
	return [maximized, toggle];
}

interface Place {
	page: string;
	options: GoOptions;
	from: string;
	/** Tells two visits to the same place apart. */
	visit: number;
}
interface Toast {
	text: string;
	undo?: () => void;
}

export function SettingsWindow() {
	const settings = useSettings();
	const { lang, setLanguage } = useI18n();
	const model = useModel(settings, lang, setLanguage);
	const e = useMemo(() => makeEnv(model.values, lang), [model.values, lang]);
	const [maximized, toggleMaximized] = useMaximized();
	const [place, setPlace] = useState<Place>({ page: "general", options: {}, from: "", visit: 0 });
	const [tabs, setTabs] = useState<Record<string, string>>({});
	const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
	const [toastNow, setToast] = useState<Toast | null>(null);
	const main = useRef<HTMLDivElement>(null);

	/* ---------- Undo: one drag of a slider is one step ---------- */
	const latest = useRef(model.values);
	latest.current = model.values;
	const history = useRef<{ key: string; value: Value }[]>([]);
	const dragging = useRef<string | null>(null);
	useEffect(() => {
		const release = () => {
			dragging.current = null;
		};
		document.addEventListener("change", release);
		return () => document.removeEventListener("change", release);
	}, []);
	const change = model.set;
	const set = useCallback(
		(key: string, value: Value, live = false) => {
			if (dragging.current !== key) history.current.push({ key, value: latest.current[key] });
			dragging.current = live ? key : null;
			change(key, value);
		},
		[change]
	);

	const toastTimer = useRef(0);
	const toast = useCallback((text: string, undo?: () => void) => {
		setToast({ text, undo });
		window.clearTimeout(toastTimer.current);
		toastTimer.current = window.setTimeout(() => setToast(null), undo ? 6000 : 2600);
	}, []);
	const env = useRef(e);
	env.current = e;
	const undoLast = useCallback(() => {
		const last = history.current.pop();
		if (!last) return;
		dragging.current = null;
		change(last.key, last.value);
		const row = ALL.flatMap(rowsOf).find((r) => (r.ck ?? r.k) === last.key);
		const { L } = env.current;
		toast(L(W2.undid) + (row ? `: ${labelOf(env.current, row)}` : ""));
	}, [change, toast]);

	/* ---------- Moving between pages ---------- */
	const page = BYID[place.page];
	const go = useCallback((wanted: string, options: GoOptions = {}) => {
		const id = BYID[wanted] ? wanted : "general";
		const next = BYID[id];
		closeMenu();
		if (options.row) {
			const at = (next.g ?? []).findIndex(([, ...rows]) =>
				rows.some((r) => rowId(r) === options.row)
			);
			const row = rowsOf(next).find((r) => rowId(r) === options.row);
			if (row && row.k !== next.m) setTabs((prev) => ({ ...prev, [id]: String(at) }));
			if (row && ADVANCED.has(row.k)) setExpanded((prev) => new Set(prev).add(id + at));
		}
		if (options.back && next.g) setTabs((prev) => ({ ...prev, [id]: "kids" }));
		setPlace((prev) => ({ page: id, options, from: prev.page, visit: prev.visit + 1 }));
	}, []);
	useEffect(
		() =>
			subscribe<string>("open-settings-tab", (name) => go(OLD_NAMES[name] ?? name, { focus: "h" })),
		[go]
	);

	const off = Boolean(page.m) && !e.s[page.m as string];
	const pageTabs = off ? [] : tabsOf(e, page);
	const tab = pageTabs.some((t) => t.id === tabs[page.id])
		? tabs[page.id]
		: (pageTabs[0]?.id ?? "");
	const openTab = (id: string) => {
		setTabs((prev) => ({ ...prev, [page.id]: id }));
		main.current?.scrollTo(0, 0);
	};

	useLayoutEffect(() => {
		main.current?.scrollTo(0, 0);
		const { row, back, focus } = place.options;
		if (row) {
			const master = document.getElementById(`${row}-row`) ? null : document.getElementById("mst");
			master?.focus({ focusVisible: true } as FocusOptions);
		} else if (back) {
			const link = document.querySelector<HTMLElement>(`#kids [data-go="${place.from}"]`);
			link?.scrollIntoView({ block: "center" });
			link?.focus();
		} else if (focus === "nav")
			document.querySelector<HTMLElement>(`#nav [data-go="${place.page}"]`)?.focus();
		else if (focus) document.getElementById("h")?.focus();
	}, [place]);

	/* ---------- Window ---------- */
	const [accentVersion, accentLoaded] = useReducer((n: number) => n + 1, 0);
	const mode = e.s["helium-theme-mode"];
	useEffect(() => {
		if (mode !== "adaptive") return;
		invoke<string>("get_system_accent_color")
			.then((hex) => {
				setSystemAccent(hex);
				accentLoaded();
			})
			.catch(console.error);
	}, [mode]);
	useEffect(() => initTheme(), []);

	const scale = Number(e.s["helium-scale"]) || 1;
	const appliedScale = useRef(1);
	useEffect(() => {
		if (maximized || Math.abs(scale - appliedScale.current) < 0.001) return;
		appliedScale.current = scale;
		invoke("resize_settings_window", { width: WIDTH * scale, height: HEIGHT * scale }).catch(
			console.error
		);
		// Only a new scale resizes the window; leaving full size keeps what Windows restores.
	}, [scale]);

	const { exportStatus, importStatus } = settings;
	useEffect(() => {
		const said: Record<string, Text> = {
			success: exportStatus === "success" ? "about.exported" : "about.imported",
			error: exportStatus === "error" ? "about.exportFailed" : "about.importFailed"
		};
		const text = said[exportStatus] ?? said[importStatus];
		if (text) toast(env.current.L(text));
	}, [exportStatus, importStatus, toast]);

	useEffect(() => {
		const onKeyDown = (ev: KeyboardEvent) => {
			const typing = (ev.target as Element).matches?.(
				"input:not([type=checkbox],[type=range]),textarea"
			);
			const parent = BYID[place.page].parent;
			if ((ev.ctrlKey || ev.metaKey) && /^Key[KF]$/.test(ev.code)) {
				ev.preventDefault();
				const box = document.getElementById("q") as HTMLInputElement | null;
				box?.focus();
				box?.select();
			} else if (ev.ctrlKey && ev.code === "KeyZ" && !typing) {
				ev.preventDefault();
				undoLast();
			} else if (ev.altKey && ev.key === "ArrowLeft" && parent) {
				ev.preventDefault();
				go(parent.id, { back: true });
			}
		};
		const noMenu = (ev: MouseEvent) => ev.preventDefault();
		window.addEventListener("keydown", onKeyDown);
		document.addEventListener("contextmenu", noMenu);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			document.removeEventListener("contextmenu", noMenu);
		};
	}, [go, undoLast, place.page]);

	const win: Win = { ...model, set, e, settings, toast, undoLast, go, openTab };
	useLook(win, accentVersion);

	const flip = (key: string) =>
		setExpanded((prev) => {
			const next = new Set(prev);
			if (!next.delete(key)) next.add(key);
			return next;
		});

	const wall = (
		<main
			className={`win ${maximized ? "max" : ""}`}
			id="win"
			style={{ "--op": e.s["helium-theme-opacity"], zoom: scale } as React.CSSProperties}
		>
			<TitleBar maximized={maximized} onMaximize={toggleMaximized} />
			<div className="body">
				<Side page={page} />
				<div className="col" id="col" data-fam={familyOf(page)}>
					<Head page={page} off={off} tabs={pageTabs} tab={tab} />
					<div className="main" id="main" ref={main}>
						<div className="page" id="page">
							{settings.saveError && (
								<div className="alert" role="alert">
									<Icon n="triangle-alert" />
									<span>{e.L("settingsWindow.saveError")}</span>
									<button type="button" onClick={settings.dismissSaveError}>
										{e.L("settingsWindow.dismissSaveError")}
									</button>
								</div>
							)}
							<Alerts page={page} />
							{off && (
								<div className="off" id="offm">
									<p>{e.L(W2.off)}</p>
									<button
										type="button"
										className="btn pri"
										onClick={() => {
											set(page.m as string, true);
											document.getElementById("mst")?.focus();
										}}
									>
										{e.L(W2.on)}
									</button>
								</div>
							)}
							<Preview page={page} tab={tab} off={off} />
							{page.id === "about" && <AboutHero />}
							{!off && (
								<PageProvider key={page.id} id={page.id}>
									{(page.g ?? []).map((group, i) =>
										pageTabs.length > 0 && tab !== String(i) ? null : (
											<GroupView
												key={i}
												page={page}
												group={group}
												heading={
													!isTabbed(page) &&
													(page.g?.length ?? 0) > 1 &&
													e.L(group[0]) !== e.L(page.t)
												}
												expanded={expanded.has(page.id + i)}
												onExpand={() => flip(page.id + i)}
												hit={place.options.row ?? null}
											/>
										)
									)}
									{page.kids && (pageTabs.length === 0 || tab === "kids") && <Kids page={page} />}
								</PageProvider>
							)}
							{page.id === "about" && <AboutCredits />}
						</div>
					</div>
				</div>
			</div>
			<div className="toast" id="toast" role="status" hidden={!toastNow}>
				{toastNow && (
					<>
						<span>{toastNow.text}</span>
						{toastNow.undo && (
							<button
								type="button"
								onClick={() => {
									setToast(null);
									toastNow.undo?.();
								}}
							>
								{e.L(W2.undo)}
							</button>
						)}
					</>
				)}
			</div>
		</main>
	);
	return (
		<WinContext.Provider value={win}>
			<div style={{ display: "contents" }} dangerouslySetInnerHTML={SPRITE} />
			{wall}
			<MenuHost zoom={scale} />
			<ResetDialog />
		</WinContext.Provider>
	);
}
const SPRITE = { __html: sprite };

/* These pages load live data that all their tabs share. */
function PageProvider({ id, children }: { id: string; children: ReactNode }) {
	if (id === "mouse-converter") return <ConverterProvider>{children}</ConverterProvider>;
	if (id === "automations") return <AutomationsProvider>{children}</AutomationsProvider>;
	if (id === "notch-recording") return <RecorderProvider>{children}</RecorderProvider>;
	return children;
}

function TitleBar({ maximized, onMaximize }: { maximized: boolean; onMaximize: () => void }) {
	const { L } = useWin().e;
	const button = (icon: string, key: string, run: () => void, cls = "") => (
		<button
			type="button"
			className={cls}
			aria-label={L(`settingsWindow.${key}`)}
			title={L(`settingsWindow.${key}`)}
			onClick={run}
		>
			<Icon n={icon} />
		</button>
	);
	return (
		<div
			className="bar"
			id="bar"
			data-tauri-drag-region
			onDoubleClick={(ev) => !(ev.target as Element).closest("button") && onMaximize()}
		>
			<div className="nm" data-tauri-drag-region>
				<svg style={{ pointerEvents: "none" }}>
					<use href="#he" />
				</svg>
				<span id="wt" data-tauri-drag-region>
					Helium
				</span>
			</div>
			<div className="wc" id="wc">
				{button(
					"minus",
					"minimize",
					() =>
						void appWindow
							.minimize()
							.catch(() => invoke("minimize_settings_window").catch(console.error))
				)}
				{button("square", maximized ? "restore" : "maximize", onMaximize)}
				{button("x", "close", () => void appWindow.hide().catch(console.error), "x")}
			</div>
		</div>
	);
}

function Tile({ page }: { page: Page }) {
	return (
		<span className="tile" data-fam={familyOf(page)} aria-hidden="true">
			{page.id === "ai" ? (
				<>
					<b className="out">Ai</b>
					<b className="sol">Ai</b>
				</>
			) : (
				<>
					<Icon n={page.icon} c="out" />
					<Icon n={`${page.icon}-solid`} c="sol" />
				</>
			)}
		</span>
	);
}

/* ---------- Sidebar: search and pages ---------- */
function Side({ page }: { page: Page }) {
	const { e, go } = useWin();
	const { L } = e;
	const [query, setQuery] = useState("");
	const [open, setOpen] = useState(false);
	const side = useRef<HTMLDivElement>(null);
	const top = (page.parent ?? page).id;
	const placeholder = L("settingsWindow.searchPlaceholder");
	const both = (text: Text) =>
		typeof text === "object"
			? `${text.en} ${text.ar}`
			: `${lookup("en", text) ?? ""} ${lookup("ar", text) ?? ""}`;
	const hits = query.trim() ? search(e, both, query) : null;
	const shortcutsClash = Object.keys(HOTKEYS).some((key) => clash(e, key));

	useEffect(() => {
		if (!open) return;
		const outside = (ev: PointerEvent) =>
			!side.current?.contains(ev.target as Node) && setOpen(false);
		document.addEventListener("pointerdown", outside);
		return () => document.removeEventListener("pointerdown", outside);
	}, [open]);

	const visit = (id: string, options: GoOptions) => {
		setQuery("");
		setOpen(false);
		go(id, options);
	};
	const arrows = (ev: ReactKeyboardEvent) => {
		if (!/^Arrow(Up|Down)$/.test(ev.key)) return;
		ev.preventDefault();
		const all = [...(side.current?.querySelectorAll<HTMLElement>("#nav button") ?? [])];
		const at = all.indexOf(ev.target as HTMLElement) + (ev.key === "ArrowDown" ? 1 : -1);
		all[Math.max(0, Math.min(all.length - 1, at))]?.focus();
	};

	return (
		<div className={`side ${open ? "open" : ""}`} id="side" ref={side} onKeyDown={arrows}>
			<div className="find">
				<Icon n="search" />
				<input
					id="q"
					type="search"
					autoComplete="off"
					value={query}
					placeholder={placeholder.replace(/(\.\.\.)?\s*\([^)]*\)/, "")}
					title={placeholder}
					aria-label={placeholder}
					onFocus={() => setOpen(true)}
					onChange={(ev) => setQuery(ev.target.value)}
					onKeyDown={(ev) => {
						if (ev.key === "Escape") {
							setQuery("");
							setOpen(false);
						} else if (ev.key === "Enter" && hits?.[0])
							visit(hits[0].page.id, { row: hits[0].row && rowId(hits[0].row), focus: "h" });
					}}
				/>
			</div>
			<nav className="nav" id="nav" aria-label={L("settingsWindow.title")}>
				{hits
					? hits.map(({ page: found, row }, i) => {
							const parent = found.parent && L(found.parent.t);
							const where = row
								? [parent, L(found.t)].filter(Boolean).join(" · ")
								: (parent ?? L("settingsWindow.title"));
							return (
								<button
									key={found.id + (row ? rowId(row) : "")}
									type="button"
									className={`res ${i ? "" : "first"}`}
									onClick={() => visit(found.id, { row: row && rowId(row), focus: "h" })}
								>
									<span className="lb">{row ? labelOf(e, row) : L(found.t)}</span>
									<small>{where}</small>
								</button>
							);
						})
					: NAV.map(({ heading, ids }, group) => {
							const items = ids.map((id) => (
								<button
									key={id}
									type="button"
									data-go={id}
									title={L(BYID[id].t)}
									aria-current={id === top ? "page" : undefined}
									onClick={() => visit(id, { focus: "nav" })}
								>
									<Tile page={BYID[id]} />
									<span>{L(BYID[id].t)}</span>
									{id === "shortcuts" && shortcutsClash && (
										<b className="bad" title={L("shortcutsTab.conflictBadge")}>
											<Icon n="triangle-alert" />
										</b>
									)}
								</button>
							));
							if (group === NAV.length - 1)
								return (
									<div key={group} className="foot">
										{items}
									</div>
								);
							return heading ? [<h2 key={group}>{L(heading)}</h2>, ...items] : items;
						})}
				{hits?.length === 0 && <div className="none">{L("settingsWindow.searchNoResults")}</div>}
			</nav>
		</div>
	);
}

/* ---------- Header: title, on/off switch and tabs ---------- */
function Head({
	page,
	off,
	tabs,
	tab
}: {
	page: Page;
	off: boolean;
	tabs: ReturnType<typeof tabsOf>;
	tab: string;
}) {
	const { e, set, go } = useWin();
	const { L } = e;
	const master = rowsOf(page).find((r) => r.k && r.k === page.m);
	const lead = master ? descOf(e, master) : page.lead ? L(page.lead) : "";
	const back = page.parent && L(W2.back) + L(page.parent.t);
	return (
		<header className="head" id="head">
			<div className="top">
				{page.parent && (
					<button
						type="button"
						className="back"
						aria-label={back}
						title={back}
						onClick={() => go((page.parent as Page).id, { back: true })}
					>
						<Icon n="arrow-left" c="flip" />
					</button>
				)}
				<div className="ttl">
					<h1 id="h" tabIndex={-1}>
						{L(page.t)}
					</h1>
					{lead && <span className="ds">{lead}</span>}
				</div>
				{page.m && (
					<Switch
						id="mst"
						on={!off}
						label={L(page.t)}
						onChange={(on) => set(page.m as string, on)}
					/>
				)}
			</div>
			<Tabs key={page.id} tabs={tabs} tab={tab} />
		</header>
	);
}

/** Tabs that always fit: what has no room goes into a "More" menu, never the open tab. */
function Tabs({ tabs, tab }: { tabs: ReturnType<typeof tabsOf>; tab: string }) {
	const { e, openTab } = useWin();
	const bar = useRef<HTMLDivElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const more = useRef<HTMLButtonElement>(null);
	const menu = useRef<HTMLDivElement>(null);
	const [hidden, setHidden] = useState<string[]>([]);
	const [open, setOpen] = useState(false);
	const few = tabs.length < 2;

	const fit = useCallback(() => {
		if (!bar.current || !list.current || !more.current || few) return;
		const buttons = [...list.current.children] as HTMLElement[];
		buttons.forEach((b) => (b.hidden = false));
		more.current.hidden = false;
		const gap = 22;
		const style = getComputedStyle(bar.current);
		const room =
			bar.current.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
		const widths = buttons.map((b) => b.offsetWidth + gap);
		const over: string[] = [];
		if (widths.reduce((sum, w) => sum + w, 0) - gap > room) {
			const left = room - more.current.offsetWidth;
			const current = Math.max(
				0,
				buttons.findIndex((b) => b.dataset.tab === tab)
			);
			let used = widths[current];
			let full = false;
			buttons.forEach((b, i) => {
				if (i === current) return;
				full ||= used + widths[i] > left;
				if (full) over.push(b.dataset.tab as string);
				else used += widths[i];
			});
		}
		buttons.forEach((b) => (b.hidden = over.includes(b.dataset.tab as string)));
		more.current.hidden = over.length === 0;
		setHidden((prev) => (prev.join() === over.join() ? prev : over));
	}, [few, tab]);

	const names = tabs.map((t) => t.name).join("|");
	useLayoutEffect(fit, [fit, names]);
	useEffect(() => {
		if (!bar.current) return;
		const watch = new ResizeObserver(fit);
		watch.observe(bar.current);
		void document.fonts.ready.then(fit);
		return () => watch.disconnect();
	}, [fit]);
	useEffect(() => {
		if (!open) return;
		(menu.current?.firstElementChild as HTMLElement | null)?.focus();
		const outside = (ev: PointerEvent) =>
			!bar.current?.contains(ev.target as Node) && setOpen(false);
		document.addEventListener("pointerdown", outside);
		return () => document.removeEventListener("pointerdown", outside);
	}, [open]);

	const choose = (id: string) => {
		setOpen(false);
		openTab(id);
		requestAnimationFrame(() =>
			list.current?.querySelector<HTMLElement>(`[data-tab="${id}"]`)?.focus()
		);
	};
	const step = (el: Element, forward: boolean) => {
		const all = [...(el.parentElement?.children ?? [])] as HTMLElement[];
		return all[(all.indexOf(el as HTMLElement) + (forward ? 1 : -1) + all.length) % all.length];
	};

	return (
		<div className="tabbar" ref={bar}>
			<div className="tabs" role="tablist" id="tabs" ref={list} hidden={few}>
				{tabs.map((t) => (
					<button
						key={t.id}
						type="button"
						role="tab"
						data-tab={t.id}
						aria-selected={t.id === tab}
						tabIndex={t.id === tab ? 0 : -1}
						title={t.title}
						hidden={hidden.includes(t.id)}
						onClick={() => choose(t.id)}
						onKeyDown={(ev) => {
							if (!/^Arrow(Left|Right)$/.test(ev.key) || ev.altKey) return;
							ev.preventDefault();
							const forward =
								(ev.key === "ArrowRight") !== (document.documentElement.dir === "rtl");
							choose(step(ev.currentTarget, forward).dataset.tab as string);
						}}
					>
						{t.name}
					</button>
				))}
			</div>
			<button
				type="button"
				id="more"
				ref={more}
				aria-haspopup="menu"
				aria-expanded={open}
				hidden={few || hidden.length === 0}
				onClick={() => setOpen(!open)}
			>
				{e.tr("More", "المزيد")}
				<Icon n="chevron-down" />
			</button>
			<div
				id="tabmenu"
				role="menu"
				ref={menu}
				hidden={!open || hidden.length === 0}
				onKeyDown={(ev) => {
					if (/^Arrow(Up|Down)$/.test(ev.key)) {
						ev.preventDefault();
						step(ev.target as Element, ev.key === "ArrowDown").focus();
					} else if (ev.key === "Escape") {
						setOpen(false);
						more.current?.focus();
					}
				}}
			>
				{tabs
					.filter((t) => hidden.includes(t.id))
					.map((t) => (
						<button key={t.id} type="button" role="menuitem" onClick={() => choose(t.id)}>
							{t.name}
						</button>
					))}
			</div>
		</div>
	);
}

/* ---------- Preview at the top of a page ---------- */
function Preview({ page, tab, off }: { page: Page; tab: string; off: boolean }) {
	const { e } = useWin();
	const last = useRef({ key: "", drawn: "", count: 0, play: false });
	const drawing = off ? null : drawPreview(e, page.id, tab);
	if (!drawing) {
		last.current = { key: "", drawn: "", count: last.current.count, play: false };
		return null;
	}
	const [key, html, cls = ""] = drawing;
	const drawn = html + cls;
	if (drawn !== last.current.drawn) {
		// The behaviour is acted out only when it is new, never while a slider moves.
		last.current = {
			key,
			drawn,
			count: last.current.count + 1,
			play: key !== "" && key !== last.current.key
		};
	}
	return (
		<div id="pv">
			<div
				key={last.current.count}
				className={`stage ${cls} ${last.current.play ? "play" : ""}`}
				role="img"
				aria-label={`${e.tr("Preview: ", "معاينة: ")}${e.L(page.t)}`}
				dangerouslySetInnerHTML={{ __html: html }}
			/>
		</div>
	);
}

/* ---------- Features inside a page ---------- */
function Kids({ page }: { page: Page }) {
	const { e, set, go } = useWin();
	const { L, tr } = e;
	const kids = page.kids ?? [];
	if (page.g)
		return (
			<section id="kids">
				<div className="panel">
					<div>
						{kids.map((kid) => (
							<div key={kid.id} className="feat">
								<button
									type="button"
									data-go={kid.id}
									aria-label={tr("Settings: ", "إعدادات: ") + L(kid.t)}
									onClick={() => go(kid.id, { focus: "h" })}
								>
									<Tile page={kid} />
									<span className="nm2">
										<span className="lb">{L(kid.t)}</span>
										<span className="ds">{summaryOf(e, kid.id)}</span>
									</span>
									<span className="opn">
										{tr("Settings", "الإعدادات")}
										<Icon n="chevron-right" c="go flip" />
									</span>
								</button>
								{kid.m ? (
									<Switch
										on={Boolean(e.s[kid.m])}
										label={L(kid.t)}
										onChange={(on) => set(kid.m as string, on)}
									/>
								) : (
									<span className="nosw" />
								)}
							</div>
						))}
					</div>
				</div>
			</section>
		);
	const about: Record<string, [desc: string, link: string]> = {
		"mouse-compass": [
			tr(
				"A wheel of your apps, opened at the cursor with: ",
				"عجلة من تطبيقاتك تفتح عند المؤشر بواسطة: "
			) + L(`mouse.triggers.${e.s["helium-mouse-trigger-button"]}`),
			tr(
				"Radial menu settings: button, look and sound",
				"إعدادات القائمة الدائرية: الزر والمظهر والصوت"
			)
		],
		"mouse-converter": [
			tr(
				"Hold the trigger key while dragging a file to convert it on your PC",
				"اضغط مفتاح التشغيل أثناء سحب الملف لتحويله على جهازك"
			),
			tr(
				"Converter settings: key, formats, packs and watch folders",
				"إعدادات المحوّل: التشغيل والصيغ والحزم والمراقبة"
			)
		]
	};
	return (
		<section id="kids">
			{kids.map((kid) => {
				const on = Boolean(kid.m && e.s[kid.m]);
				return (
					<div key={kid.id} className={`panel fcard ${on ? "" : "dim"}`}>
						<div
							className="stage"
							aria-hidden="true"
							dangerouslySetInnerHTML={{ __html: drawPreview(e, kid.id, "")?.[1] ?? "" }}
						/>
						<div className="fc">
							<div className="gr">
								<h2>{L(kid.t)}</h2>
								<span className="ds">{about[kid.id][0]}</span>
							</div>
							<Switch on={on} label={L(kid.t)} onChange={(next) => kid.m && set(kid.m, next)} />
						</div>
						<button
							type="button"
							className="fgo"
							data-go={kid.id}
							onClick={() => go(kid.id, { focus: "h" })}
						>
							<span>{about[kid.id][1]}</span>
							<Icon n="chevron-right" c="flip" />
						</button>
					</div>
				);
			})}
		</section>
	);
}

/* ---------- Reset everything ---------- */
function ResetDialog() {
	const { e, toast } = useWin();
	const reset = async () => {
		try {
			await invoke("reset_settings");
			const keep = new Set(["helium-first-run", "helium-app-version"]);
			for (const key of Object.keys(localStorage))
				if (/^(helium|bloom)-/.test(key) && !keep.has(key)) localStorage.removeItem(key);
			await invoke("restart_helium");
		} catch (error) {
			toast(errorText(error));
		}
	};
	return (
		<dialog
			id="dlg"
			onClose={(ev) => {
				const { returnValue } = ev.currentTarget;
				ev.currentTarget.returnValue = "";
				if (returnValue === "ok") void reset();
			}}
		>
			<h2 id="dt">{e.L("general.resetConfirmTitle")}</h2>
			<p id="dp">{e.L("general.resetConfirmMessage")}</p>
			<form method="dialog">
				<button type="submit" className="btn" value="no">
					{e.L("general.resetConfirmCancel")}
				</button>
				<button type="submit" className="btn pri" value="ok">
					{e.L("general.resetConfirmOk")}
				</button>
			</form>
		</dialog>
	);
}
