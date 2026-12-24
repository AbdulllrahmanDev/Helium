import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type PointerEvent,
	type ReactNode
} from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
	DEFAULT_PRESET_CATALOG,
	getCompatibleCatalogIdsForCategory
} from "../../converter/formats";
import type { RecentConversion, WatchRule } from "../../converter/types";
import { cap, errorText, Icon, IconButton, Switch, useWin } from "./core";
import { pickFolder } from "./controls";
import { closeMenu, menuKeys, openMenu, Select, useMenu, type Item } from "./menu";
import { W2 } from "./meta";
import {
	cleanFormat,
	useConverter,
	type Faces,
	type PresetDraft,
	type WatchDraft
} from "./useConverter";

const base = (path: string) => path.split(/[\\/]/).pop() || path;

/* ---------- Small pieces ---------- */
const Head = ({ title, desc, children }: { title: string; desc: string; children?: ReactNode }) => (
	<div className="cvh">
		<div className="gr">
			<h3>{title}</h3>
			<span className="ds">{desc}</span>
		</div>
		{children}
	</div>
);
const Field = ({ label, children }: { label: string; children: ReactNode }) => (
	<div className="pf">
		<span className="lb">{label}</span>
		{children}
	</div>
);
const Toggle = ({
	on,
	label,
	desc,
	onChange
}: {
	on: boolean;
	label: string;
	desc?: string;
	onChange: (on: boolean) => void;
}) => (
	<label className="ptg">
		<span className="gr">
			<span className="lb">{label}</span>
			{desc && <span className="ds">{desc}</span>}
		</span>
		<Switch on={on} onChange={onChange} label={label} />
	</label>
);
const Input = ({
	value,
	label,
	placeholder,
	onChange,
	dir = "ltr",
	id
}: {
	value: string;
	label: string;
	placeholder: string;
	onChange: (value: string) => void;
	dir?: "ltr" | "auto";
	id?: string;
}) => (
	<input
		id={id}
		className="tx"
		dir={dir}
		value={value}
		aria-label={label}
		placeholder={placeholder}
		autoComplete="off"
		onChange={(ev) => onChange(ev.target.value)}
	/>
);
const Button = ({
	children,
	onClick,
	icon,
	c = "",
	disabled,
	label
}: {
	children: ReactNode;
	onClick: () => void;
	icon?: string;
	c?: string;
	disabled?: boolean;
	label?: string;
}) => (
	<button
		type="button"
		className={`btn ${c}`}
		disabled={disabled}
		aria-label={label}
		onClick={onClick}
	>
		{icon && <Icon n={icon} />}
		{children}
	</button>
);
const Progress = ({ percent, label }: { percent: number; label?: string }) => (
	<div
		className="pbar"
		role="progressbar"
		aria-valuenow={percent}
		aria-valuemin={0}
		aria-valuemax={100}
		aria-label={label}
	>
		<i style={{ width: `${percent}%` }} />
	</div>
);
const Empty = ({ title, desc }: { title: string; desc: string }) => (
	<div className="aempty">
		<p>
			<span className="lb">{title}</span>
			<br />
			{desc}
		</p>
	</div>
);

/* ---------- Donut slices ---------- */
type Slot = [face: number, index: number];
const slotOf = (el: Element | null): Slot | null => {
	const at = el?.closest<HTMLElement>(".face [data-s]")?.dataset.s;
	return at ? (at.split(".").map(Number) as Slot) : null;
};

/** The ring exactly as it opens at the cursor, first slice at the top. */
function Ring({ names, face, hot }: { names: string[]; face: number; hot: string }) {
	const n = names.length;
	const at = (angle: number, r: number) =>
		`${(100 + r * Math.cos(angle)).toFixed(1)} ${(100 + r * Math.sin(angle)).toFixed(1)}`;
	return (
		<svg viewBox="0 0 200 200" aria-hidden="true">
			{names.map((name, i) => {
				const gap = n > 1 ? 0.02 : 0;
				const a = ((i - 0.5) / n) * 2 * Math.PI - Math.PI / 2 + gap;
				const b = ((i + 0.5) / n) * 2 * Math.PI - Math.PI / 2 - gap - (n > 1 ? 0 : 0.001);
				const big = b - a > Math.PI ? 1 : 0;
				const middle = (a + b) / 2;
				const words = name.split(" ");
				const slot = `${face}.${i}`;
				const cls = hot === slot ? "hot" : "";
				return [
					<path
						key={slot}
						data-s={slot}
						className={cls}
						d={`M${at(a, 96)}A96 96 0 ${big} 1 ${at(b, 96)}L${at(b, 42)}A42 42 0 ${big} 0 ${at(a, 42)}Z`}
					/>,
					<text key={`${slot}t`} data-s={slot} className={cls}>
						{words.map((word, j) => (
							<tspan
								key={j}
								x={(100 + 69 * Math.cos(middle)).toFixed(1)}
								y={(100 + 69 * Math.sin(middle) + (j - (words.length - 1) / 2) * 10).toFixed(1)}
							>
								{word.length > 10 ? `${word.slice(0, 9)}…` : word}
							</tspan>
						))}
					</text>
				];
			})}
			<text className="c" x="100" y="100">
				{face + 1} / 2
			</text>
		</svg>
	);
}

export function Slices() {
	const { e, toast } = useWin();
	const c = useConverter();
	const { cv, profile, nameOf } = c;
	const [hot, setHot] = useState("");
	const [over, setOver] = useState("");
	const drag = useRef<{ from: Slot; x: number; y: number; moved: boolean } | null>(null);
	const box = useRef<HTMLDivElement>(null);
	/** The button to focus once the list has been redrawn. */
	const focus = useRef<{ kind: "up" | "down"; slot: string } | null>(null);
	const menu = useMenu();

	useLayoutEffect(() => {
		const next = focus.current;
		if (!next) return;
		focus.current = null;
		const button = (kind: string) =>
			box.current?.querySelector<HTMLButtonElement>(
				`li[data-s="${next.slot}"] [data-b="${kind}"] button`
			);
		const wanted = button(next.kind);
		(wanted?.disabled ? button(next.kind === "up" ? "down" : "up") : wanted)?.focus({
			preventScroll: true
		});
	});

	const copy = (): Faces => [[...profile.faces[0]], [...profile.faces[1]]];
	const move = ([a, i]: Slot, [b, j]: Slot) => {
		const faces = copy();
		const [id] = faces[a].splice(i, 1);
		if (!id || (a !== b && faces[b].includes(id)) || (a === b && i === j)) return;
		faces[b].splice(j, 0, id);
		c.putFaces(faces);
	};

	const under = (ev: PointerEvent) => document.elementFromPoint(ev.clientX, ev.clientY);
	const onDown = (ev: PointerEvent<HTMLDivElement>) => {
		const target = ev.target as Element;
		const from = target.closest("li") && !target.closest("button") ? slotOf(target) : null;
		if (ev.button !== 0 || !from) return;
		drag.current = { from, x: ev.clientX, y: ev.clientY, moved: false };
		ev.currentTarget.setPointerCapture(ev.pointerId);
		ev.preventDefault();
	};
	const onMove = (ev: PointerEvent<HTMLDivElement>) => {
		const el = under(ev);
		setHot(slotOf(el)?.join(".") ?? "");
		const d = drag.current;
		if (!d) return;
		d.moved ||= Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 4;
		if (d.moved) setOver(el?.closest("li") ? (slotOf(el)?.join(".") ?? "") : "");
	};
	const onEnd = (ev: PointerEvent<HTMLDivElement>) => {
		const d = drag.current;
		drag.current = null;
		setOver("");
		if (!d?.moved || ev.type !== "pointerup") return;
		const el = under(ev);
		const face = el?.closest<HTMLElement>(".face")?.dataset.face;
		if (face === undefined) return;
		const slot = el?.closest("li") ? slotOf(el) : null;
		const end = profile.faces[Number(face)].length - (Number(face) === d.from[0] ? 1 : 0);
		move(d.from, slot ?? [Number(face), end]);
	};

	const choices = (face: number): Item[] => {
		const custom = c.state.presets.map((p) => p.id).filter((id) => !DEFAULT_PRESET_CATALOG[id]);
		const ids = [
			...custom,
			...getCompatibleCatalogIdsForCategory(profile.category),
			...Object.keys(DEFAULT_PRESET_CATALOG)
		];
		return [...new Set(ids)]
			.filter((id) => !profile.faces[face].includes(id))
			.map((id) => [id, nameOf(id)]);
	};
	const add = (el: HTMLElement, face: number) =>
		openMenu(el, choices(face), null, (id) => {
			const faces = copy();
			faces[face].push(id);
			c.putFaces(faces);
		});

	return (
		<div>
			<Head title={cv("donutEditor.profilesLabel")} desc={cv("donutEditor.profilesDesc")} />
			<div className="cvb">
				<div className="acts2" style={{ marginBottom: 12 }}>
					<Select
						value={profile.category}
						items={c.profiles.map((p) => [
							p.category,
							cv(`donut.categories.${p.category}`) +
								(p.edited ? ` · ${cv("donutEditor.customizedBadge")}` : "")
						])}
						label={cv("donutEditor.profilesLabel")}
						onPick={(id) => c.setCategory(id as typeof profile.category)}
					/>
					<Button
						icon="rotate-ccw"
						disabled={!profile.edited}
						onClick={() => toast(e.L(W2.wasreset), c.resetFaces(false))}
					>
						{cv("donutEditor.resetCategory")}
					</Button>
					<Button
						disabled={!c.profiles.some((p) => p.edited)}
						onClick={() => toast(e.L(W2.wasreset), c.resetFaces(true))}
					>
						{cv("donutEditor.resetAll")}
					</Button>
				</div>
				<div
					className="faces"
					ref={box}
					onPointerDown={onDown}
					onPointerMove={onMove}
					onPointerUp={onEnd}
					onPointerCancel={onEnd}
					onPointerLeave={() => setHot("")}
				>
					{profile.faces.map((ids, face) => (
						<div key={face} className="face" data-face={face}>
							<h4>
								{cv(`donutEditor.face${face + 1}Title`)}
								<small>{ids.length}</small>
							</h4>
							{ids.length > 0 && <Ring names={ids.map(nameOf)} face={face} hot={hot} />}
							<ol>
								{ids.map((id, i) => {
									const name = nameOf(id);
									const slot = `${face}.${i}`;
									const step = (kind: "up" | "down") => {
										const to = i + (kind === "up" ? -1 : 1);
										focus.current = { kind, slot: `${face}.${to}` };
										move([face, i], [face, to]);
									};
									return (
										<li
											key={id}
											data-s={slot}
											className={over === slot ? "over" : ""}
											style={{ touchAction: "none" }}
										>
											<bdi>{name}</bdi>
											<span data-b="up" style={{ display: "contents" }}>
												<IconButton
													n="chevron-down"
													c="upi"
													label={`${cv("donutEditor.moveUp")}: ${name}`}
													disabled={i === 0}
													onClick={() => step("up")}
												/>
											</span>
											<span data-b="down" style={{ display: "contents" }}>
												<IconButton
													n="chevron-down"
													label={`${cv("donutEditor.moveDown")}: ${name}`}
													disabled={i === ids.length - 1}
													onClick={() => step("down")}
												/>
											</span>
											<IconButton
												n="pencil"
												label={`${cv("donutEditor.editPreset")}: ${name}`}
												onClick={() => {
													c.editPreset(id);
													const field = document.getElementById("preset-name");
													field?.scrollIntoView({ block: "center" });
													field?.focus({ preventScroll: true });
												}}
											/>
											<IconButton
												n="x"
												label={`${cv("donutEditor.removeSlice")}: ${name}`}
												onClick={() => {
													const faces = copy();
													faces[face].splice(i, 1);
													toast(`${cv("donutEditor.removeSlice")}: ${name}`, c.putFaces(faces));
												}}
											/>
										</li>
									);
								})}
								{ids.length === 0 && (
									<li className="none" style={{ cursor: "default" }}>
										{cv("donutEditor.emptyFace")}
									</li>
								)}
							</ol>
							<button
								type="button"
								className="btn"
								aria-haspopup="listbox"
								onClick={(ev) =>
									menu?.el === ev.currentTarget ? closeMenu() : add(ev.currentTarget, face)
								}
								onKeyDown={(ev) => {
									const el = ev.currentTarget;
									menuKeys(ev, true, () => add(el, face));
								}}
							>
								<Icon n="plus" />
								{cv("donutEditor.addSlicePlaceholder")}
							</button>
						</div>
					))}
				</div>
			</div>
		</div>
	);
}

/* ---------- Presets ---------- */
export function Presets() {
	const { e, toast } = useWin();
	const c = useConverter();
	const { cv, draft: d, preset, profile, nameOf } = c;
	const text = (key: string) => cv(`presets.${key}`);
	const put = (next: Partial<PresetDraft>) => c.setDraft({ ...d, ...next });
	const isNew = preset === "";
	const saved = c.state.presets.map((p) => p.id);
	const builtIn = Boolean(DEFAULT_PRESET_CATALOG[preset]);
	const items: Item[] = [
		...(isNew ? [["", text("newPreset")] as Item] : []),
		...saved.map((id): Item => [
			id,
			DEFAULT_PRESET_CATALOG[id]
				? `${nameOf(id)} · ${text("builtInTag")} · ${cv("donutEditor.customizedBadge")}`
				: `${nameOf(id)} · ${text("customTag")}`
		]),
		...Object.entries(DEFAULT_PRESET_CATALOG)
			.filter(([id]) => !saved.includes(id))
			.map(([id, option]): Item => [id, option.label])
	];
	const addTo = (face: 0 | 1) => {
		const faces: Faces = [[...profile.faces[0]], [...profile.faces[1]]];
		faces[face].push(preset);
		toast(
			e.tr("Added to ", "أُضيف إلى ") + cv(`donutEditor.face${face + 1}Title`),
			c.putFaces(faces)
		);
	};
	return (
		<div>
			<Head title={text("groupLabel")} desc={text("groupDesc")}>
				<Button
					icon="plus"
					onClick={() => {
						c.editPreset("");
						document.getElementById("preset-name")?.focus();
					}}
				>
					{text("newPreset")}
				</Button>
			</Head>
			<div className="pform">
				<Field label={text("selectLabel")}>
					<Select value={preset} items={items} label={text("selectLabel")} onPick={c.editPreset} />
				</Field>
				<div className="pgrid">
					<Field label={text("nameLabel")}>
						<Input
							id="preset-name"
							dir="auto"
							value={d.name}
							label={text("nameLabel")}
							placeholder={text("namePlaceholder")}
							onChange={(name) => put({ name })}
						/>
					</Field>
					<Field label={text("targetFormatLabel")}>
						<Input
							value={d.fmt}
							label={text("targetFormatLabel")}
							placeholder={text("targetFormatPlaceholder")}
							onChange={(fmt) => put({ fmt })}
						/>
					</Field>
					<Field label={text("qualityLabel")}>
						<div className="pq">
							<Switch
								on={d.q > 0}
								label={text("qualityUseCustom")}
								onChange={(on) =>
									put({ q: on ? (DEFAULT_PRESET_CATALOG[preset]?.quality ?? 85) : 0 })
								}
							/>
							{d.q > 0 ? (
								<>
									<input
										type="range"
										min={1}
										max={100}
										value={d.q}
										aria-label={text("qualityLabel")}
										style={{ "--p": `${((d.q - 1) / 99) * 100}%` } as React.CSSProperties}
										onChange={(ev) => put({ q: Number(ev.target.value) })}
									/>
									<output id="cq">{d.q}</output>
								</>
							) : (
								<span className="ds">{text("qualityDefault")}</span>
							)}
						</div>
					</Field>
					<Field label={text("conflictLabel")}>
						<Select
							value={d.conflict}
							items={["rename", "overwrite", "skip"].map((id) => [id, text(`conflict${cap(id)}`)])}
							label={text("conflictLabel")}
							onPick={(conflict) => put({ conflict })}
						/>
					</Field>
					<Field label={text("pagesLabel")}>
						<Input
							value={d.pages}
							label={text("pagesLabel")}
							placeholder={text("pagesPlaceholder")}
							onChange={(pages) => put({ pages })}
						/>
					</Field>
					<Field label={text("splitModeLabel")}>
						<Select
							value={d.split}
							items={["none", "every", "parts"].map((id) => [id, text(`split${cap(id)}`)])}
							label={text("splitModeLabel")}
							onPick={(split) => put({ split: split as PresetDraft["split"] })}
						/>
						{d.split !== "none" && (
							<label className="pq">
								<span className="ds">
									{text(d.split === "every" ? "splitEveryLabel" : "splitPartsLabel")}
								</span>
								<input
									className="tx num"
									type="number"
									min={d.split === "parts" ? 2 : 1}
									value={d.n || ""}
									onChange={(ev) => put({ n: Number(ev.target.value) })}
								/>
							</label>
						)}
					</Field>
					{cleanFormat(d.fmt) === "iso" && (
						<>
							<Field label={text("isoFsLabel")}>
								<Select
									value={d.iso}
									items={[
										["", text("isoFsDefault")],
										["joliet", text("isoFsJoliet")],
										["udf201", text("isoFsUdf")]
									]}
									label={text("isoFsLabel")}
									onPick={(iso) => put({ iso })}
								/>
							</Field>
							<Field label={text("isoLabelField")}>
								<Input
									value={d.vol}
									label={text("isoLabelField")}
									placeholder={text("isoLabelPlaceholder")}
									onChange={(vol) => put({ vol })}
								/>
							</Field>
						</>
					)}
				</div>
				<Toggle
					on={d.dates}
					label={text("keepDatesLabel")}
					desc={text("keepDatesDesc")}
					onChange={(dates) => put({ dates })}
				/>
				<Toggle
					on={d.zip}
					label={text("zipLabel")}
					desc={text("zipDesc")}
					onChange={(zip) => put({ zip })}
				/>
				<p className="err" role="alert">
					{c.presetError}
				</p>
				<div className="pfoot">
					<Button c="pri" onClick={() => void c.savePreset()}>
						{text("savePreset")}
					</Button>
					{!isNew &&
						([0, 1] as const).map((face) => (
							<Button
								key={face}
								disabled={profile.faces[face].includes(preset)}
								onClick={() => addTo(face)}
							>
								{text(`addToFace${face + 1}`)}
							</Button>
						))}
					<span className="sp2" />
					{isNew ? (
						<Button onClick={() => c.editPreset("to-jpg")}>{cv("history.watchCancel")}</Button>
					) : (
						saved.includes(preset) && (
							<Button
								c={builtIn ? "" : "dng"}
								onClick={() =>
									void c.deletePreset({
										reset: e.L(W2.wasreset),
										deleted: e.tr("Preset deleted", "حُذف الإعداد")
									})
								}
							>
								{text(builtIn ? "resetOverride" : "deletePreset")}
							</Button>
						)
					)}
				</div>
			</div>
		</div>
	);
}

/* ---------- Engine packs ---------- */
const PACK_ICONS: Record<string, string> = {
	libreoffice: "file-text",
	ffmpeg: "video",
	pandoc: "code",
	calibre: "layers",
	tesseract: "search",
	ghostscript: "cpu",
	weasyprint: "globe",
	whisper: "mic",
	"upscayl-bin": "sparkles",
	exiftool: "info"
};
const size = (bytes: number) =>
	bytes >= 1e9
		? `${(bytes / 1e9).toFixed(1)} GB`
		: `${bytes > 0 ? Math.max(1, Math.round(bytes / 1e6)) : 0} MB`;
const percentOf = (fraction: number | undefined) =>
	Math.round(Math.max(0, Math.min(1, fraction ?? 0)) * 100);

function Core() {
	const c = useConverter();
	const { cv, core } = c;
	if (!core && !c.coreError) return null;
	const percent = percentOf(c.coreProgress?.fraction);
	const ready = core?.core_installed && !c.coreBusy;
	const title = c.coreBusy
		? "installingTitle"
		: ready
			? "readyTitle"
			: core
				? "missingTitle"
				: "statusCheckFailedTitle";
	return (
		<div className="arule pk">
			<Icon n={ready ? "check" : "download"} />
			<div className="gr">
				<span className="lb">{cv(`runtime.${title}`)}</span>
				<span className={`ds ${c.coreError && !c.coreBusy ? "warn" : ""}`}>
					{ready
						? cv("runtime.readyDesc", core?.version ?? null)
						: c.coreBusy
							? c.coreProgress?.message || cv("runtime.checking")
							: c.coreError || cv("runtime.missingDesc")}
				</span>
				{c.coreBusy && <Progress percent={percent} label={cv("runtime.installingTitle")} />}
			</div>
			{!ready && (
				<div className="ab">
					{c.coreBusy ? (
						<span className="ds" role="status">
							{percent}%
						</span>
					) : (
						<Button c="pri" onClick={() => void (core ? c.ensureCore() : c.refresh())}>
							{cv(
								`runtime.${!core ? "retryCheckButton" : c.coreError ? "retryButton" : "setupButton"}`
							)}
						</Button>
					)}
				</div>
			)}
		</div>
	);
}

export function Packs() {
	const { e } = useWin();
	const c = useConverter();
	const { cv } = c;
	const [spinning, setSpinning] = useState(false);
	const order = Object.keys(PACK_ICONS);
	const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
	const packs = [...c.engines].sort((a, b) => rank(a.id) - rank(b.id));
	return (
		<div>
			<Core />
			<Head title={cv("packs.groupLabel")} desc={cv("packs.intro")}>
				<Button
					icon="rotate-cw"
					c={spinning ? "spin" : ""}
					onClick={() => {
						setSpinning(true);
						void c.refresh().finally(() => window.setTimeout(() => setSpinning(false), 700));
					}}
				>
					{cv("packs.refresh")}
				</Button>
			</Head>
			{c.enginesError && <p className="err">{`${cv("packs.loadError")} ${c.enginesError}`}</p>}
			{packs.map((pack) => {
				const name = c.packName(pack.id);
				const about = (key: string) => {
					const path = `packs.catalog.${pack.id}.${key}`;
					const text = cv(path);
					return text === `converter.${path}` ? "" : text;
				};
				const op = c.busy[pack.id];
				const percent = percentOf(c.engineProgress[pack.id]?.fraction);
				const missing = pack.status === "notinstalled";
				const own = pack.status === "owncopy";
				const status = missing
					? "statusNotInstalled"
					: own
						? pack.from_system
							? "statusSystemCopy"
							: "statusCustomCopy"
						: pack.outdated
							? "statusOutdated"
							: "statusInstalled";
				const verb = missing ? "install" : "update";
				const error =
					c.engineErrors[pack.id] ||
					(missing && !pack.downloadable
						? pack.unavailable_reason || cv("donut.unavailablePack")
						: "");
				return (
					<div key={pack.id} className="arule pk">
						<Icon n={PACK_ICONS[pack.id] ?? "package"} />
						<div className="gr">
							<span className="lb">{name}</span>
							<span className={`tagx ${!missing && !pack.outdated ? "on" : ""}`}>
								{cv(`packs.${status}`)}
							</span>
							<span className="ds">{about("desc")}</span>
							<span className="ds">
								<bdi className="fm">{about("formats") || pack.converters.join(" · ")}</bdi>
							</span>
							<span className="ds">
								{missing &&
									pack.download_size > 0 &&
									`${e.tr(`${size(pack.download_size)} download`, `تنزيل \u2066${size(pack.download_size)}\u2069`)} · `}
								{pack.installed_size > 0 &&
									e.tr(
										`${size(pack.installed_size)} on disk`,
										`\u2066${size(pack.installed_size)}\u2069 على القرص`
									)}
							</span>
							{error && <span className="ds warn">{error}</span>}
							{op === "installing" && <Progress percent={percent} label={name} />}
						</div>
						<div className="ab">
							{op ? (
								<span className="ds" role="status">
									{cv(`packs.${op}`)}
									{op === "installing" && ` ${percent}%`}
								</span>
							) : (
								<>
									{(missing || pack.outdated) && (
										<Button
											c={missing ? "" : "pri"}
											disabled={!pack.downloadable}
											label={`${cv(`packs.${verb}`)}: ${name}`}
											onClick={() => void c.installPack(pack.id)}
										>
											{cv(`packs.${verb}`)}
										</Button>
									)}
									{!missing && !own && (
										<IconButton
											n="trash-2"
											label={`${cv("packs.remove")}: ${name}`}
											onClick={() => void c.removePack(pack.id)}
										/>
									)}
								</>
							)}
						</div>
					</div>
				);
			})}
		</div>
	);
}

/* ---------- Quick convert ---------- */
export function QuickConvert() {
	const { e } = useWin();
	const c = useConverter();
	const { cv, queue, job, targets } = c;
	const [over, setOver] = useState(false);
	const text = (key: string) => cv(`dropZone.${key}`);
	const n = queue.length;
	const running = job?.status === "converting" || job?.status === "installing";

	const add = useRef(c.addFiles);
	add.current = c.addFiles;
	useEffect(() => {
		let stop: (() => void) | undefined;
		let gone = false;
		getCurrentWebview()
			.onDragDropEvent(({ payload }) => {
				if (gone) return;
				setOver(payload.type === "enter" || payload.type === "over");
				if (payload.type === "drop") add.current(payload.paths ?? []);
			})
			.then((unlisten) => {
				if (gone) unlisten();
				else stop = unlisten;
			})
			.catch(() => {});
		return () => {
			gone = true;
			stop?.();
		};
	}, []);

	const pick = async () => {
		try {
			const { open } = await import("@tauri-apps/plugin-dialog");
			const chosen = await open({ multiple: true });
			if (Array.isArray(chosen)) c.addFiles(chosen);
		} catch (error) {
			c.fail(errorText(error));
		}
	};
	const count =
		n === 1
			? e.tr("1 file ready", "ملف واحد جاهز")
			: n === 2
				? e.tr("2 files ready", "ملفان جاهزان")
				: e.tr(`${n} files ready`, `${n} ملفات جاهزة`);

	const jobText = () => {
		if (!job) return "";
		if (job.error) return job.error;
		if (job.status === "need" || job.status === "installing")
			return job.engine
				? e.tr(
						`Requires the optional ${c.packName(job.engine)} pack.`,
						`يتطلب حزمة ${c.packName(job.engine)} الاختيارية.`
					)
				: text("requiresCoreNotice");
		return job.status === "done"
			? `${text("doneTitle")} · ${job.option.label}`
			: `${text("converting")} ${job.option.label} · ${percentOf(job.fraction)}%`;
	};

	return (
		<div>
			<Head
				title={text("groupLabel")}
				desc={
					targets
						? `${count} · ${cv(`donut.categories.${targets.detectedCategory}`)}`
						: text("desc")
				}
			>
				{n > 0 && <Button onClick={() => c.removeFile(null)}>{text("clearFiles")}</Button>}
			</Head>
			<div className="cvb">
				{targets ? (
					<>
						<div className="qf">
							{queue.map((path) => (
								<span key={path} title={path}>
									{base(path)}
									<button
										type="button"
										aria-label={`${cv("history.watchDelete")}: ${base(path)}`}
										onClick={() => c.removeFile(path)}
									>
										<Icon n="x" />
									</button>
								</span>
							))}
						</div>
						{(["primary", "secondary"] as const).map(
							(side) =>
								targets[side].length > 0 && (
									<div key={side} style={{ display: "contents" }}>
										<div className="tgl">{text(`${side}Targets`)}</div>
										<div className="tgs">
											{targets[side].map((option, i) => (
												<Button
													key={`${option.presetId ?? option.format}-${i}`}
													disabled={running}
													onClick={() => void c.convert(option)}
												>
													{option.label}
												</Button>
											))}
										</div>
									</div>
								)
						)}
					</>
				) : (
					<div className={`dz ${over ? "over" : ""}`}>
						<Icon n="download" />
						<span className="lb">{text(over ? "activeTitle" : "title")}</span>
						<Button icon="folder" c="pri" onClick={() => void pick()}>
							{text("browseFiles")}
						</Button>
					</div>
				)}
				{job && (
					<div className="jobx" role="status">
						<div className="rowy">
							<span className="gr">
								<span className={`lb ${job.error ? "warn" : ""}`}>{jobText()}</span>
							</span>
							{(job.status === "need" || job.status === "installing") && (
								<Button
									c="pri"
									disabled={job.status === "installing"}
									onClick={() => void c.installAndConvert()}
								>
									{job.status === "installing"
										? cv("packs.installing")
										: job.engine
											? e.tr(
													`Install ${c.packName(job.engine)} & convert`,
													`تثبيت ${c.packName(job.engine)} والتحويل`
												)
											: text("setupCoreAction")}
								</Button>
							)}
							{job.status === "converting" && (
								<Button onClick={c.cancelJob}>{text("cancel")}</Button>
							)}
							{job.status === "done" && job.outputs[0] && (
								<>
									<Button onClick={() => c.open(job.outputs[0], false)}>
										{text("openOutput")}
									</Button>
									<Button icon="folder" onClick={() => c.open(job.outputs[0], true)}>
										{text("showInFolder")}
									</Button>
								</>
							)}
						</div>
						{(job.status === "converting" || job.status === "done") && (
							<Progress percent={percentOf(job.fraction)} />
						)}
					</div>
				)}
			</div>
		</div>
	);
}

/* ---------- Watched folders ---------- */
const NOT_FOR_WATCHING =
	/^tool-|^(pdf-edit|crop-video|pdf-nup|rotate|flip|extract|zip-all|merge-pdf|merge-images|merge-videos|merge-audio|translate)$/;

const watchDraftOf = (rule?: WatchRule): WatchDraft => ({
	id: rule?.id ?? null,
	folder: rule?.folder ?? "",
	target: rule ? (rule.preset_id ?? "*") : "to-pdf",
	fmt: rule && !rule.preset_id ? rule.target_format : "",
	out: rule?.output_folder ?? "",
	sub: rule?.recursive ?? false,
	move: rule?.move_originals ?? false,
	dates: rule?.keep_dates ?? false,
	on: rule?.enabled ?? true,
	err: ""
});

export function WatchFolders() {
	const { e } = useWin();
	const c = useConverter();
	const { cv, nameOf, state } = c;
	const text = (key: string) => cv(`history.${key}`);
	if (c.watchDraft) return <WatchForm draft={c.watchDraft} />;
	const rules = state.watch_rules;
	return (
		<div>
			<Head title={text("watchTitle")} desc={text("watchDesc")}>
				<Button icon="plus" onClick={() => c.setWatchDraft(watchDraftOf())}>
					{text("watchAdd")}
				</Button>
			</Head>
			{rules.map((rule) => {
				const status = c.watchStatuses.find((s) => s.id === rule.id);
				const running = rule.enabled && (status?.running ?? true);
				const done = status?.converted_count ?? 0;
				const facts = [
					e.tr("To ", "إلى ") +
						(rule.preset_id ? nameOf(rule.preset_id) : rule.target_format.toUpperCase()),
					e.tr(`${done} converted`, `حُوّل: ${done}`),
					rule.output_folder ? `\u2066${rule.output_folder}\u2069` : text("watchDefaultOutputTag"),
					rule.recursive && text("watchRecursiveTag"),
					rule.move_originals && text("watchMoveOriginalsTag"),
					rule.keep_dates && text("watchKeepDatesTag")
				].filter(Boolean);
				return (
					<div key={rule.id} className={`arule ${rule.enabled ? "" : "dim"}`}>
						<div className="gr">
							<span className="lb">
								<bdi dir="ltr">{rule.folder}</bdi>
							</span>
							<span className={`tagx ${running ? "on" : ""}`}>
								{text(running ? "watchStatusRunning" : "watchStatusStopped")}
							</span>
							<span className="ds">{facts.join(" · ")}</span>
							{status?.last_error && (
								<span className="ds warn">{errorText(status.last_error)}</span>
							)}
						</div>
						<div className="ab">
							<IconButton
								n="pencil"
								label={`${text("watchEdit")}: ${rule.folder}`}
								onClick={() => c.setWatchDraft(watchDraftOf(rule))}
							/>
							<IconButton
								n="trash-2"
								label={`${text("watchDelete")}: ${rule.folder}`}
								onClick={() =>
									void c.putWatch(
										rules.filter((r) => r.id !== rule.id),
										e.tr("Watch folder removed", "أُزيل المجلد المراقَب")
									)
								}
							/>
							<Switch
								on={rule.enabled}
								label={rule.folder}
								onChange={(enabled) =>
									void c.putWatch(rules.map((r) => (r.id === rule.id ? { ...r, enabled } : r)))
								}
							/>
						</div>
					</div>
				);
			})}
			{rules.length === 0 && (
				<Empty title={text("watchEmptyTitle")} desc={text("watchEmptyDesc")} />
			)}
		</div>
	);
}

function WatchForm({ draft: d }: { draft: WatchDraft }) {
	const c = useConverter();
	const { cv, nameOf, state } = c;
	const text = (key: string) => cv(`history.${key}`);
	const put = (next: Partial<WatchDraft>) => c.setWatchDraft({ ...d, ...next });
	const custom = state.presets.map((p) => p.id).filter((id) => !DEFAULT_PRESET_CATALOG[id]);
	const targets: Item[] = [
		...Object.keys(DEFAULT_PRESET_CATALOG).filter((id) => !NOT_FOR_WATCHING.test(id)),
		...custom
	].map((id) => [id, nameOf(id)]);
	const folderField = (key: "folder" | "out", label: string, placeholder: string) => (
		<Field label={text(label)}>
			<div className="acts2">
				<Input
					value={d[key]}
					label={text(label)}
					placeholder={text(placeholder)}
					onChange={(path) => put({ [key]: path })}
				/>
				<IconButton
					n="folder"
					label={text("watchFolderPlaceholder")}
					onClick={() => void pickFolder(text(label)).then((path) => path && put({ [key]: path }))}
				/>
			</div>
		</Field>
	);
	const save = async () => {
		const typed = cleanFormat(d.fmt);
		if (!d.folder.trim()) return put({ err: text("watchValidationFolder") });
		if (d.target === "*" && !typed) return put({ err: text("watchValidationTarget") });
		// A built-in preset whose format was changed is watched by that format.
		const saved = state.presets.find((p) => p.id === d.target);
		const builtIn = DEFAULT_PRESET_CATALOG[d.target];
		const changed =
			saved && builtIn && cleanFormat(saved.target_format) !== builtIn.format.toLowerCase();
		const rule: WatchRule = {
			id: d.id ?? `watch-${Date.now()}`,
			folder: d.folder.trim(),
			target_format:
				d.target === "*" ? typed : cleanFormat(saved?.target_format || builtIn?.format || ""),
			preset_id: d.target === "*" || changed ? null : d.target,
			output_folder: d.out.trim(),
			recursive: d.sub,
			move_originals: d.move,
			keep_dates: d.dates,
			enabled: d.on
		};
		const rules = state.watch_rules;
		const next = d.id ? rules.map((r) => (r.id === d.id ? rule : r)) : [...rules, rule];
		if (await c.putWatch(next, cv("donutEditor.saved"))) c.setWatchDraft(null);
	};
	return (
		<div className="pform" style={{ paddingTop: 14 }}>
			<h3 style={{ margin: 0 }}>{text(d.id ? "watchEdit" : "watchAdd")}</h3>
			<div className="pgrid">
				{folderField("folder", "watchFolderLabel", "watchFolderPlaceholder")}
				<Field label={text("watchTargetLabel")}>
					<Select
						value={d.target}
						items={[...targets, ["*", text("watchTargetCustomOption")]]}
						label={text("watchTargetLabel")}
						onPick={(target) => put({ target })}
					/>
					{d.target === "*" && (
						<Input
							value={d.fmt}
							label={cv("presets.targetFormatLabel")}
							placeholder={text("watchCustomFormatPlaceholder")}
							onChange={(fmt) => put({ fmt })}
						/>
					)}
				</Field>
				{folderField("out", "watchOutputLabel", "watchOutputPlaceholder")}
			</div>
			<Toggle on={d.sub} label={text("watchRecursive")} onChange={(sub) => put({ sub })} />
			<Toggle on={d.move} label={text("watchMoveOriginals")} onChange={(move) => put({ move })} />
			<Toggle on={d.dates} label={text("watchKeepDates")} onChange={(dates) => put({ dates })} />
			<Toggle on={d.on} label={text("watchEnabledLabel")} onChange={(on) => put({ on })} />
			<p className="err" role="alert">
				{d.err}
			</p>
			<div className="pfoot">
				<Button c="pri" onClick={() => void save()}>
					{text("watchSave")}
				</Button>
				<Button onClick={() => c.setWatchDraft(null)}>{text("watchCancel")}</Button>
			</div>
		</div>
	);
}

/* ---------- Recent conversions ---------- */
export function RecentConversions() {
	const { e } = useWin();
	const c = useConverter();
	const { cv } = c;
	const text = (key: string) => cv(`history.${key}`);
	const list = c.state.recent;
	const ago = (at: number) => {
		const m = Math.floor((Date.now() - at) / 60000);
		if (m < 1) return text("justNow");
		if (m < 60) return e.tr(`${m}m ago`, `منذ ${m} د`);
		if (m < 1440) return e.tr(`${Math.floor(m / 60)}h ago`, `منذ ${Math.floor(m / 60)} س`);
		return e.tr(`${Math.floor(m / 1440)}d ago`, `منذ ${Math.floor(m / 1440)} ي`);
	};
	const line = (item: RecentConversion) => {
		const name = base(item.output_path) || item.source_name;
		return (
			<div key={item.id} className="arule">
				<div className="gr">
					<span className="lb">
						<bdi dir="ltr">{name}</bdi>
					</span>
					<span className={`ds ${item.status === "failed" ? "warn" : ""}`}>
						{text(`status${cap(item.status)}`)} · {e.tr("from", "من")}{" "}
						<bdi dir="ltr">{item.source_name}</bdi> · {ago(item.timestamp_ms)}
					</span>
				</div>
				{item.status === "done" && (
					<div className="ab">
						<IconButton
							n="file-text"
							label={`${text("openFile")}: ${name}`}
							onClick={() => c.open(item.output_path, false)}
						/>
						<IconButton
							n="folder"
							label={`${text("revealInFolder")}: ${name}`}
							onClick={() => c.open(item.output_path, true)}
						/>
					</div>
				)}
			</div>
		);
	};
	return (
		<div>
			<Head title={text("recentGroupLabel")} desc="">
				{list.length > 0 && (
					<Button icon="trash-2" onClick={() => void c.clearHistory()}>
						{text("clearHistory")}
					</Button>
				)}
			</Head>
			{list.map(line)}
			{list.length === 0 && <Empty title={text("emptyTitle")} desc={text("emptyDesc")} />}
		</div>
	);
}
