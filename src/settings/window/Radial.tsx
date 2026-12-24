import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getRadialIcon, RADIAL_ICON_NAMES } from "../../radial/iconMap";
import { SmartIcon } from "../../radial/SmartIcon";
import {
	DEFAULT_WORKSPACES,
	SYSTEM_ACTION_PRESETS,
	type RadialItem,
	type RadialItemType,
	type RadialWorkspace
} from "../../radial/types";
import { errorText, Icon, IconButton, useWin, type Text } from "./core";
import { menuKeys, openMenu, closeMenu, Select, useMenu, type Item } from "./menu";
import { W2 } from "./meta";

const KEY = "helium-mouse-workspaces";
type Kind = Exclude<RadialItemType, "command">;

const KINDS: Record<Kind, { name: Text; icon: string }> = {
	app: { name: { en: "App", ar: "برنامج" }, icon: "Sparkles" },
	system: { name: { en: "System action", ar: "إجراء للنظام" }, icon: "Settings" },
	folder: { name: { en: "Folder", ar: "مجلد" }, icon: "Folder" },
	file: { name: { en: "File", ar: "ملف" }, icon: "FileText" },
	url: { name: { en: "Website", ar: "موقع ويب" }, icon: "Globe" },
	submenu: { name: { en: "Submenu", ar: "قائمة فرعية" }, icon: "Layers" }
};
/** These show the icon Windows gives them, unless another one is chosen. */
const NATIVE = new Set<RadialItemType>(["app", "command", "folder", "file"]);
const FOLDERS = [
	"shell:Desktop",
	"shell:Downloads",
	"shell:Personal",
	"shell:My Pictures",
	"shell:My Video",
	"shell:My Music",
	"C:\\"
];

const nameFromPath = (path: string) =>
	(path.split(/[\\/]/).filter(Boolean).pop() ?? path).replace(/\.(exe|lnk|bat|cmd)$/i, "");
const newId = (prefix: string) => `${prefix}_${Date.now()}`;

function parse(stored: string): RadialWorkspace[] {
	try {
		const list = JSON.parse(stored);
		if (Array.isArray(list) && list.length > 0 && list.every((ws) => Array.isArray(ws?.items)))
			return list;
	} catch {
		// Falls through to the defaults, which are only saved once something is changed.
	}
	return DEFAULT_WORKSPACES;
}

interface App {
	name: string;
	path: string;
}
let appList: Promise<App[]> | null = null;
const loadApps = () =>
	(appList ??= invoke<App[]>("get_installed_apps")
		.then((apps) => [...apps].sort((a, b) => a.name.localeCompare(b.name)))
		.catch(() => {
			appList = null;
			return [];
		}));

async function pickPath(title: string, directory: boolean, extensions?: string[]) {
	const { open } = await import("@tauri-apps/plugin-dialog");
	const filters = extensions && [{ name: title, extensions }];
	const chosen = await open({ title, directory, multiple: false, filters });
	return typeof chosen === "string" ? chosen : null;
}

const Field = ({
	label,
	wide,
	children
}: {
	label: string;
	wide?: boolean;
	children: ReactNode;
}) => (
	<div className={`pf ${wide ? "wide" : ""}`}>
		<span className="lb">{label}</span>
		{children}
	</div>
);

/** The wheel as it opens at the cursor: first shortcut at the top, then clockwise. */
function Ring({
	items,
	title,
	hot,
	onHot,
	onPick
}: {
	items: RadialItem[];
	title: string;
	hot: number;
	onHot: (at: number) => void;
	onPick: (at: number) => void;
}) {
	const n = items.length;
	const at = (angle: number, r: number) =>
		`${(100 + r * Math.cos(angle)).toFixed(1)} ${(100 + r * Math.sin(angle)).toFixed(1)}`;
	const plate = Math.max(16, Math.min(34, (2 * Math.PI * 69) / Math.max(n, 1) - 6));
	return (
		<div className="rring" aria-hidden="true" onPointerLeave={() => onHot(-1)}>
			<svg viewBox="0 0 200 200">
				{items.map((item, i) => {
					const gap = n > 1 ? 0.02 : 0;
					const a = ((i - 0.5) / n) * 2 * Math.PI - Math.PI / 2 + gap;
					const b = ((i + 0.5) / n) * 2 * Math.PI - Math.PI / 2 - gap - (n > 1 ? 0 : 0.001);
					const big = b - a > Math.PI ? 1 : 0;
					return (
						<path
							key={item.id}
							className={hot === i ? "hot" : ""}
							d={`M${at(a, 97)}A97 97 0 ${big} 1 ${at(b, 97)}L${at(b, 42)}A42 42 0 ${big} 0 ${at(a, 42)}Z`}
							onPointerEnter={() => onHot(i)}
							onClick={() => onPick(i)}
						/>
					);
				})}
				{n === 0 && <circle cx="100" cy="100" r="69" />}
			</svg>
			{items.map((item, i) => {
				const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
				return (
					<span
						key={item.id}
						className={`rico ${hot === i ? "hot" : ""}`}
						style={{
							left: `${50 + 34.8 * Math.cos(angle)}%`,
							top: `${50 + 34.8 * Math.sin(angle)}%`,
							width: plate,
							height: plate
						}}
					>
						<SmartIcon item={item} size={plate * 1.15} displayScale={0.8} />
					</span>
				);
			})}
			<b dir="auto">{items[hot]?.label ?? title}</b>
		</div>
	);
}

/* ---------- Choosing an icon or an own picture ---------- */
interface Look {
	icon: string;
	image?: string;
	native: boolean;
}
function IconField({
	look,
	canBeNative,
	onChange
}: {
	look: Look;
	canBeNative: boolean;
	onChange: (look: Look) => void;
}) {
	const { e, toast } = useWin();
	const file = useRef<HTMLInputElement>(null);
	const read = (chosen: File) => {
		const reader = new FileReader();
		reader.onerror = () => toast(errorText(reader.error));
		reader.onload = async () => {
			const data = String(reader.result);
			const cacheKey = `radial_${Date.now()}_${chosen.name.replace(/[^\w-]/g, "_")}`;
			const image = await invoke<string>("set_custom_icon", { cacheKey, iconData: data }).catch(
				() => data
			);
			onChange({ ...look, image, native: false });
		};
		reader.readAsDataURL(chosen);
	};
	return (
		<Field label={e.tr("Icon", "الأيقونة")} wide>
			<div className="acts2">
				{canBeNative && (
					<button
						type="button"
						className="chip"
						aria-pressed={look.native && !look.image}
						onClick={() => onChange({ ...look, image: undefined, native: true })}
					>
						<Icon n="check" c="ok" />
						{e.tr("Its own icon", "أيقونته الأصلية")}
					</button>
				)}
				<button
					type="button"
					className="chip"
					aria-pressed={Boolean(look.image)}
					onClick={() => file.current?.click()}
				>
					{look.image ? <img src={look.image} alt="" /> : <Icon n="image" />}
					{e.L(look.image ? "mouse.changeImage" : "mouse.customImage")}
				</button>
				<input
					ref={file}
					type="file"
					hidden
					accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon"
					onChange={(ev) => {
						const chosen = ev.target.files?.[0];
						if (chosen) read(chosen);
						ev.target.value = "";
					}}
				/>
			</div>
			<div className="ricons">
				{RADIAL_ICON_NAMES.map((name) => {
					const Glyph = getRadialIcon(name);
					return (
						<button
							key={name}
							type="button"
							title={name}
							aria-label={name}
							aria-pressed={!look.image && !look.native && look.icon === name}
							onClick={() => onChange({ icon: name, image: undefined, native: false })}
						>
							<Glyph size={17} strokeWidth={1.9} />
						</button>
					);
				})}
			</div>
		</Field>
	);
}

/** Type to search the installed apps by name, or write a path or a command. */
function AppField({
	value,
	onType,
	onPick
}: {
	value: string;
	onType: (value: string) => void;
	onPick: (app: App) => void;
}) {
	const { e } = useWin();
	const ref = useRef<HTMLInputElement>(null);
	const [apps, setApps] = useState<App[]>([]);
	const menu = useMenu();
	const open = menu !== null && menu.el === ref.current;
	useEffect(() => void loadApps().then(setApps), []);
	const show = (query: string) => {
		if (!ref.current || apps.length === 0) return;
		const q = query.trim().toLowerCase();
		const found = apps.filter((app) => app.name.toLowerCase().includes(q));
		openMenu(
			ref.current,
			found.slice(0, 80).map((app): Item => [app.path, app.name]),
			value,
			(path) => {
				const app = apps.find((item) => item.path === path);
				if (app) onPick(app);
			}
		);
	};
	const label = e.tr("Search your apps, or type a path", "ابحث في برامجك أو اكتب مسارًا");
	return (
		<input
			ref={ref}
			id="rad-target"
			className="tx"
			dir="ltr"
			role="combobox"
			aria-autocomplete="list"
			aria-expanded={open}
			aria-controls="ddm"
			aria-label={label}
			placeholder={label}
			autoComplete="off"
			value={value}
			onChange={(ev) => {
				onType(ev.target.value);
				show(ev.target.value);
			}}
			onClick={() => !open && show("")}
			onKeyDown={(ev) => menuKeys(ev, false, () => show(""))}
			onBlur={closeMenu}
		/>
	);
}

/* ---------- Adding or changing one shortcut ---------- */
interface Draft extends Look {
	/** Missing while the shortcut is new. */
	id?: string;
	type: RadialItemType;
	label: string;
	target: string;
}
const kindOf = (type: RadialItemType): Kind => (type === "command" ? "app" : type);
const draftOf = (item: RadialItem): Draft => ({
	id: item.id,
	type: item.type,
	label: item.label,
	target: item.target,
	icon: item.icon,
	image: item.customIconUrl,
	native: NATIVE.has(item.type) && item.useNativeIcon !== false && !item.customIconUrl
});

function ItemForm({
	draft: d,
	onChange,
	onSave,
	onClose
}: {
	draft: Draft;
	onChange: (draft: Draft) => void;
	onSave: () => void;
	onClose: () => void;
}) {
	const { e, toast } = useWin();
	const { L, tr } = e;
	const kind = kindOf(d.type);
	const form = useRef<HTMLFormElement>(null);
	useEffect(() => {
		form.current?.scrollIntoView({ block: "nearest" });
		(form.current?.querySelector("input.tx") as HTMLElement | null)?.focus({ preventScroll: true });
	}, []);
	const put = (next: Partial<Draft>) => onChange({ ...d, ...next });
	const browse = async (directory: boolean) => {
		try {
			const app = kind === "app";
			const title = L(
				app
					? "mouse.dialogSelectApp"
					: directory
						? "mouse.dialogSelectFolder"
						: "mouse.dialogSelectFile"
			);
			const path = await pickPath(title, directory, app ? ["exe", "lnk", "bat", "cmd"] : undefined);
			if (path) put({ type: kind, target: path, label: d.label.trim() || nameFromPath(path) });
		} catch (error) {
			toast(errorText(error));
		}
	};
	const actionName = (target: string) =>
		L(`mouse.systemActions.${target}`).replace(/^mouse\.systemActions\./, "");
	const ready = d.label.trim() !== "" && (kind === "submenu" || d.target.trim() !== "");

	return (
		<form
			className="pform"
			id="rad-form"
			ref={form}
			onSubmit={(ev) => {
				ev.preventDefault();
				if (ready) onSave();
			}}
		>
			<h3>
				{d.id ? L("mouse.editShortcut") : tr("New shortcut", "اختصار جديد")} · {L(KINDS[kind].name)}
			</h3>
			<div className="pgrid">
				{kind !== "submenu" && (
					<Field
						label={L(
							kind === "url"
								? "mouse.targetWebAddress"
								: kind === "system"
									? "mouse.kindSystem"
									: "mouse.targetPathCommand"
						)}
					>
						{kind === "system" ? (
							<Select
								value={d.target}
								items={SYSTEM_ACTION_PRESETS.map((p) => [p.target, actionName(p.target)])}
								label={L("mouse.kindSystem")}
								onPick={(target) =>
									put({
										target,
										label: actionName(target),
										icon: SYSTEM_ACTION_PRESETS.find((p) => p.target === target)?.icon ?? d.icon
									})
								}
							/>
						) : (
							<div className="pq">
								{kind === "app" ? (
									<AppField
										value={d.target}
										onType={(target) => put({ target })}
										onPick={(app) => put({ type: "app", target: app.path, label: app.name })}
									/>
								) : (
									<input
										className="tx"
										dir="ltr"
										id="rad-target"
										aria-label={L(
											kind === "url" ? "mouse.targetWebAddress" : "mouse.targetPathCommand"
										)}
										placeholder={L(
											kind === "url" ? "mouse.targetUrlPlaceholder" : "mouse.targetPathPlaceholder"
										)}
										autoComplete="off"
										value={d.target}
										onChange={(ev) => put({ target: ev.target.value })}
									/>
								)}
								{kind !== "url" && (
									<IconButton
										n="folder"
										label={tr("Browse", "استعراض")}
										onClick={() => void browse(kind === "folder")}
									/>
								)}
							</div>
						)}
					</Field>
				)}
				<Field label={L("mouse.labelOnWheel")}>
					<input
						className="tx"
						dir="auto"
						id="rad-label"
						aria-label={L("mouse.labelOnWheel")}
						placeholder={L("mouse.labelPlaceholder")}
						autoComplete="off"
						value={d.label}
						onChange={(ev) => put({ label: ev.target.value })}
					/>
				</Field>
				{kind === "folder" && (
					<Field label={L("mouse.quickFoldersTitle")} wide>
						<div className="acts2">
							{FOLDERS.map((target) => {
								const label = L(`mouse.quickFolders.${target}`);
								return (
									<button
										key={target}
										type="button"
										className="chip"
										aria-pressed={d.target === target}
										onClick={() => put({ target, label })}
									>
										<Icon n="check" c="ok" />
										{label}
									</button>
								);
							})}
						</div>
					</Field>
				)}
				<IconField look={d} canBeNative={NATIVE.has(d.type)} onChange={put} />
			</div>
			{kind === "submenu" && !d.id && (
				<p className="ds" style={{ marginBottom: 12 }}>
					{tr(
						"Opens its own wheel. You add its shortcuts right after this.",
						"تفتح عجلة خاصة بها. ستضيف اختصاراتها بعد هذه الخطوة مباشرة."
					)}
				</p>
			)}
			<div className="pfoot">
				<button type="submit" className="btn pri" disabled={!ready}>
					{L(d.id ? "mouse.saveChanges" : "mouse.addToWheel")}
				</button>
				<button type="button" className="btn" onClick={onClose}>
					{tr("Cancel", "إلغاء")}
				</button>
			</div>
		</form>
	);
}

/* ---------- The editor ---------- */
export function RadialShortcuts() {
	const { e, set, toast, undoLast } = useWin();
	const { L, tr } = e;
	const stored = String(e.s[KEY]);
	const workspaces = useMemo(() => parse(stored), [stored]);
	const [wsId, setWsId] = useState("");
	const [subId, setSubId] = useState<string | null>(null);
	const [draft, setDraft] = useState<Draft | null>(null);
	const [naming, setNaming] = useState<(Look & { name: string }) | null>(null);
	const [hot, setHot] = useState(-1);
	const [over, setOver] = useState(-1);
	const drag = useRef<{ from: number; y: number; moved: boolean } | null>(null);
	const list = useRef<HTMLOListElement>(null);
	const focus = useRef<{ kind: string; at: number } | null>(null);
	const menu = useMenu();

	const ws = workspaces.find((item) => item.id === wsId) ?? workspaces[0];
	const sub = ws.items.find((item) => item.id === subId && item.type === "submenu");
	const items = sub ? (sub.children ?? []) : ws.items;

	useEffect(() => {
		const next = focus.current;
		if (!next) return;
		focus.current = null;
		const button = (kind: string) =>
			list.current?.children[next.at]?.querySelector<HTMLButtonElement>(
				`[data-b="${kind}"] button`
			);
		const wanted = button(next.kind);
		(wanted?.disabled ? button(next.kind === "up" ? "down" : "up") : wanted)?.focus({
			preventScroll: true
		});
	});

	const save = (next: RadialWorkspace[]) => set(KEY, JSON.stringify(next));
	const saveWorkspace = (next: RadialWorkspace) =>
		save(workspaces.map((item) => (item.id === ws.id ? next : item)));
	const saveItems = (next: RadialItem[]) =>
		saveWorkspace({
			...ws,
			items: sub
				? ws.items.map((item) => (item.id === sub.id ? { ...item, children: next } : item))
				: next
		});
	const close = () => {
		setDraft(null);
		setNaming(null);
		setHot(-1);
	};
	const openForm = (next: Draft) => {
		setNaming(null);
		setDraft(next);
	};
	const move = (from: number, to: number) => {
		if (from === to || to < 0 || to >= items.length) return;
		const next = [...items];
		next.splice(to, 0, ...next.splice(from, 1));
		saveItems(next);
	};
	const add = (el: HTMLElement) =>
		openMenu(
			el,
			(Object.keys(KINDS) as Kind[])
				// A submenu cannot hold another one.
				.filter((kind) => !sub || kind !== "submenu")
				.map((kind): Item => [kind, L(KINDS[kind].name)]),
			null,
			(value) => {
				const kind = value as Kind;
				openForm({
					type: kind,
					label: "",
					target: kind === "submenu" ? "submenu" : "",
					icon: KINDS[kind].icon,
					native: NATIVE.has(kind)
				});
			}
		);
	const saveDraft = () => {
		if (!draft) return;
		const typed = draft.target.trim();
		const before = items.find((item) => item.id === draft.id);
		const item: RadialItem = {
			...before,
			id: before?.id ?? newId("item"),
			label: draft.label.trim(),
			target: draft.type === "url" && !/^[a-z][\w+.-]*:/i.test(typed) ? `https://${typed}` : typed,
			type: draft.type,
			icon: draft.icon,
			customIconUrl: draft.image,
			useNativeIcon: NATIVE.has(draft.type) && draft.native,
			...(draft.type === "submenu" ? { children: before?.children ?? [] } : null)
		};
		saveItems(before ? items.map((old) => (old === before ? item : old)) : [...items, item]);
		close();
		if (!before && item.type === "submenu") setSubId(item.id);
		toast(`${tr("Saved", "تم الحفظ")}: ${item.label}`, undoLast);
	};

	const rowAt = (y: number) => {
		const rows = [...(list.current?.children ?? [])];
		return rows.findIndex((row) => {
			const r = row.getBoundingClientRect();
			return y >= r.top && y < r.bottom;
		});
	};
	const onDown = (ev: PointerEvent<HTMLOListElement>) => {
		if (ev.button !== 0 || (ev.target as Element).closest("button")) return;
		const from = rowAt(ev.clientY);
		if (from < 0 || from >= items.length) return;
		drag.current = { from, y: ev.clientY, moved: false };
		ev.currentTarget.setPointerCapture(ev.pointerId);
		ev.preventDefault();
	};
	const onMove = (ev: PointerEvent<HTMLOListElement>) => {
		const at = rowAt(ev.clientY);
		setHot(at < items.length ? at : -1);
		if (!drag.current) return;
		drag.current.moved ||= Math.abs(ev.clientY - drag.current.y) > 4;
		if (drag.current.moved) setOver(at);
	};
	const onEnd = (ev: PointerEvent<HTMLOListElement>) => {
		const d = drag.current;
		drag.current = null;
		setOver(-1);
		if (d?.moved && ev.type === "pointerup") move(d.from, rowAt(ev.clientY));
	};

	const title = sub?.label ?? ws.name;
	const step = (at: number, kind: "up" | "down") => {
		const to = at + (kind === "up" ? -1 : 1);
		focus.current = { kind, at: to };
		move(at, to);
	};
	return (
		<div>
			<div className="cvh">
				<div className="gr">
					<h3>{L("mouse.subtabs.workspaces")}</h3>
					<span className="ds">
						{tr(
							"Each one is a separate wheel. Switch between them while it is open.",
							"كل مساحة عجلة مستقلة، وتتنقل بينها أثناء فتح القائمة."
						)}
					</span>
				</div>
			</div>
			<div className="cvb">
				<div className="acts2" style={{ marginBottom: 12 }}>
					<Select
						value={ws.id}
						items={workspaces.map((item) => [item.id, item.name])}
						label={L("mouse.subtabs.workspaces")}
						onPick={(id) => {
							close();
							setSubId(null);
							setWsId(id);
						}}
					/>
					<IconButton
						n="pencil"
						label={L("mouse.renameWorkspaceTitle")}
						onClick={() => {
							setDraft(null);
							setNaming({ name: ws.name, icon: ws.icon, image: ws.customIconUrl, native: false });
						}}
					/>
					<IconButton
						n="trash-2"
						label={L("mouse.deleteWorkspaceTitle")}
						disabled={workspaces.length < 2}
						onClick={() => {
							close();
							setSubId(null);
							save(workspaces.filter((item) => item !== ws));
							toast(`${tr("Deleted", "تم الحذف")}: ${ws.name}`, undoLast);
						}}
					/>
					<button
						type="button"
						className="btn"
						onClick={() => {
							const next: RadialWorkspace = {
								id: newId("ws"),
								name: L("mouse.newWorkspaceName", workspaces.length + 1),
								icon: "Layers",
								enabled: true,
								items: []
							};
							save([...workspaces, next]);
							setSubId(null);
							setWsId(next.id);
							setDraft(null);
							setNaming({ name: next.name, icon: next.icon, native: false });
						}}
					>
						<Icon n="plus" />
						{tr("New workspace", "مساحة جديدة")}
					</button>
					<button
						type="button"
						className="btn"
						title={L("mouse.resetWorkspacesTitle")}
						disabled={stored === JSON.stringify(DEFAULT_WORKSPACES)}
						onClick={() => {
							close();
							setSubId(null);
							save(DEFAULT_WORKSPACES);
							toast(e.L(W2.wasreset), undoLast);
						}}
					>
						<Icon n="rotate-ccw" />
						{tr("Reset all", "إعادة الكل")}
					</button>
				</div>
				{naming && (
					<form
						className="pform rname"
						onSubmit={(ev) => {
							ev.preventDefault();
							const name = naming.name.trim();
							if (!name) return;
							saveWorkspace({ ...ws, name, icon: naming.icon, customIconUrl: naming.image });
							close();
						}}
					>
						<div className="pgrid">
							<Field label={tr("Workspace name", "اسم المساحة")} wide>
								<input
									className="tx"
									dir="auto"
									autoFocus
									aria-label={tr("Workspace name", "اسم المساحة")}
									value={naming.name}
									onChange={(ev) => setNaming({ ...naming, name: ev.target.value })}
								/>
							</Field>
							<IconField
								look={naming}
								canBeNative={false}
								onChange={(look) => setNaming({ ...naming, ...look })}
							/>
						</div>
						<div className="pfoot">
							<button type="submit" className="btn pri" disabled={!naming.name.trim()}>
								{L("mouse.saveChanges")}
							</button>
							<button type="button" className="btn" onClick={() => setNaming(null)}>
								{tr("Cancel", "إلغاء")}
							</button>
						</div>
					</form>
				)}
				<div className="rad">
					<Ring
						items={items}
						title={title}
						hot={hot}
						onHot={setHot}
						onPick={(at) => openForm(draftOf(items[at]))}
					/>
					<div className="face">
						<h4>
							{sub ? (
								<button
									type="button"
									className="rback"
									onClick={() => {
										close();
										setSubId(null);
									}}
								>
									<Icon n="arrow-left" c="flip" />
									{L("mouse.backToWs", ws.name)}
								</button>
							) : (
								tr("Shortcuts", "الاختصارات")
							)}
							<small>{items.length}</small>
						</h4>
						<ol
							ref={list}
							onPointerDown={onDown}
							onPointerMove={onMove}
							onPointerUp={onEnd}
							onPointerCancel={onEnd}
							onPointerLeave={() => !drag.current && setHot(-1)}
						>
							{items.map((item, i) => (
								<li
									key={item.id}
									className={`${over === i ? "over" : ""} ${hot === i ? "hot" : ""}`}
									style={{ touchAction: "none" }}
								>
									<span className="lico">
										<SmartIcon item={item} size={30} displayScale={1} />
									</span>
									<bdi title={item.type === "submenu" ? undefined : item.target}>{item.label}</bdi>
									{item.type === "submenu" && (
										<IconButton
											n="chevron-right"
											iconClass="flip"
											label={`${L("mouse.editFolderContents")}: ${item.label}`}
											onClick={() => {
												close();
												setSubId(item.id);
											}}
										/>
									)}
									<span data-b="up" style={{ display: "contents" }}>
										<IconButton
											n="chevron-down"
											c="upi"
											label={`${L("mouse.moveUp")}: ${item.label}`}
											disabled={i === 0}
											onClick={() => step(i, "up")}
										/>
									</span>
									<span data-b="down" style={{ display: "contents" }}>
										<IconButton
											n="chevron-down"
											label={`${L("mouse.moveDown")}: ${item.label}`}
											disabled={i === items.length - 1}
											onClick={() => step(i, "down")}
										/>
									</span>
									<IconButton
										n="pencil"
										label={`${L("mouse.editShortcut")}: ${item.label}`}
										onClick={() => openForm(draftOf(item))}
									/>
									<IconButton
										n="x"
										label={`${L("mouse.removeShortcut")}: ${item.label}`}
										onClick={() => {
											close();
											saveItems(items.filter((other) => other !== item));
											toast(`${L("mouse.removeShortcut")}: ${item.label}`, undoLast);
										}}
									/>
								</li>
							))}
							{items.length === 0 && (
								<li className="none" style={{ cursor: "default" }}>
									{tr(
										"Nothing here yet. Add the first shortcut.",
										"لا شيء هنا بعد. أضف أول اختصار."
									)}
								</li>
							)}
						</ol>
						<button
							type="button"
							className="btn"
							aria-haspopup="listbox"
							onClick={(ev) =>
								menu?.el === ev.currentTarget ? closeMenu() : add(ev.currentTarget)
							}
							onKeyDown={(ev) => {
								const el = ev.currentTarget;
								menuKeys(ev, true, () => add(el));
							}}
						>
							<Icon n="plus" />
							{tr("Add a shortcut", "إضافة اختصار")}
						</button>
					</div>
				</div>
			</div>
			{draft && (
				<ItemForm
					key={draft.id ?? draft.type}
					draft={draft}
					onChange={setDraft}
					onSave={saveDraft}
					onClose={close}
				/>
			)}
		</div>
	);
}
