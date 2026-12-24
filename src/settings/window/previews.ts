import { cap, clock, esc, ic, type Env } from "./core";

/* A small working picture of what each page controls, redrawn on every change.
   Drawn as plain markup, the same as in design/settings-redesign/index.html. */

export const START_ICONS: Record<string, [ring: string, dot: string]> = {
	default: ["#fff", "#fff"],
	"helium-cobalt-orange": ["url(#heg)", "#F97316"],
	"helium-emerald": ["#34D399", "#FBBF24"],
	"helium-gold": ["#F2B632", "#fff"],
	"helium-iznik-blue": ["#2BA6D9", "#E4572E"],
	"helium-teal-coral": ["#2EC4B6", "#FF6B6B"]
};

const APP: Record<string, string[]> = {
	folder: ["#5BB5FF", "#1B74E4"],
	globe: ["#FFFFFF", "#DCE9FF", "#1667D9"],
	settings: ["#5A7BD8", "#2E47A3"],
	"hard-drive": ["#FFFFFF", "#DCE9FF", "#1D3E78"],
	"trash-2": ["#FFFFFF", "#E3EEF8", "#1D3E78"]
};
const app = (icon: string) => {
	const [a, b, glyph = "#fff"] = APP[icon];
	return `<span class="ap"><span class="app" style="--a1:${a};--a2:${b};--ag:${glyph}">${ic(icon)}</span></span>`;
};
const stroke = (paths: string) =>
	`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const WALL =
	'<svg class="wall2" viewBox="0 0 1280 720" preserveAspectRatio="xMidYMid slice"><use href="#wall"/></svg>';
const WINDOW = '<div class="mwin"><i></i><b></b><b></b></div>';
const STILL_WINDOW = WINDOW.replace("mwin", "mwin still");
const cue = (mode: string) =>
	mode === "work"
		? '<kbd class="cue">Ctrl</kbd>'
		: mode === "peek"
			? `<span class="cue">${ic("mouse-pointer")}</span>`
			: "";
const card = (body: string, cls = "") => `<div class="srf ${cls}">${body}</div>`;

const WIDGETS: Record<string, [string, string]> = {
	cpu: ["cpu", "18%"],
	ram: ["memory-stick", "54%"],
	net: ["arrow-up-down", "↑1.7K ↓24K"],
	battery: ["battery-medium", "82%"],
	weather: ["sun", "24°C"],
	disk: ["hard-drive", "182GB"]
};
const HUDS: Record<string, [string, number]> = {
	volume: ["volume-2", 62],
	brightness: ["sun", 80],
	mic: ["mic", 45],
	warmth: ["moon", 30],
	keyboard: ["keyboard", 100]
};

/** The dock sits on this side of the screen, so its edge sliders are paused. */
export const isPaused = (e: Env, side: string) =>
	Boolean(e.sv("dock-enabled")) && e.sv("dock-position") === side;

function statusArea(e: Env): string {
	const has = (key: string) => Boolean(e.sv(`dock-tray-${key}`));
	const parts = [
		has("apps") && stroke('<path d="m6 15 6-6 6 6"/>'),
		has("net") &&
			e.sv("notch-enabled") &&
			stroke(
				'<path d="M12 20h.01"/><path d="M8.5 16.4a5 5 0 0 1 7 0"/><path d="M5 12.9a10 10 0 0 1 14 0"/><path d="M2 8.8a15 15 0 0 1 20 0"/>'
			),
		has("sound") &&
			stroke(
				'<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>'
			),
		has("battery") &&
			stroke(
				'<rect x="2" y="7" width="16" height="10" rx="2.5"/><path d="M22 11v2"/><rect x="4.5" y="9.5" width="9" height="5" rx="1" fill="currentColor" stroke="none"/>'
			),
		has("clock") &&
			`<b dir="ltr">${
				clock(e.s)
					.replace(/[\u2066\u2069]/g, "")
					.split(" ")[0]
			}</b>`
	].filter(Boolean);
	return parts.length ? `<hr><span class="mtray">${parts.join("")}</span>` : "";
}

function dock(e: Env): Drawing {
	const { sv } = e;
	const pos = sv<string>("dock-position");
	const mode = sv<string>("dock-mode");
	const side = pos !== "bottom";
	const size = Math.round(sv<number>("dock-icon-size") * sv<number>("dock-scale") * 0.72);
	const [ring, dot] = START_ICONS[sv<string>("start-icon")] ?? START_ICONS.default;
	const full = mode === "fixed" && sv<boolean>("dock-full-width") && !side;
	const extras = sv<string>("dock-extras-position");
	const shortcuts =
		(sv("dock-extras-drives") ? app("hard-drive") : "") +
		(sv<string[]>("dock-extras-folders").length ? app("folder") : "") +
		(sv("dock-extras-recycle-bin") ? app("trash-2") : "");
	const solid = 1 - sv<number>("dock-transparency");
	const cls = [
		"mdock",
		pos,
		sv("dock-icon-only") && "bare",
		solid < 0.2 && "clear",
		sv("dock-style") === "simple" && "flat",
		!sv("dock-shadow") && "nosh"
	].filter(Boolean);
	const style = [
		`--z:${size}px`,
		`--ga:${(solid * 0.95).toFixed(3)}`,
		`--gk:${Math.min(1, solid * 2.2).toFixed(3)}`,
		sv("dock-floating") &&
			!full &&
			`margin:${side ? 6 : Math.round(sv<number>("dock-bottom-offset") * 0.4)}px;border-radius:12px`,
		full && "width:100%;justify-content:center;border-radius:0"
	].filter(Boolean);
	return [
		`dock${mode}${pos}`,
		`${WALL}${WINDOW}<div class="${cls.join(" ")}" style="${style.join(";")}">${
			extras === "left" && shortcuts ? `${shortcuts}<hr>` : ""
		}<span class="ap"><svg style="--h1:${ring};--h2:${dot}"><use href="#he"/></svg></span>${app("folder")}${app("globe")}${
			sv("dock-separator-enabled") ? "<hr>" : ""
		}${app("settings")}${extras === "right" && shortcuts ? `<hr>${shortcuts}` : ""}${side ? "" : statusArea(e)}</div>${cue(mode)}`,
		`scrn m-${mode} at-${pos}`
	];
}

function notch(e: Env, tab: string): Drawing {
	const { sv, L, tr } = e;
	const pos = sv<string>("notch-position");
	const mode = sv<string>("notch-mode");
	const wave = sv("music-mode-enabled")
		? '<span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>'
		: "";
	if (tab === "1") {
		const widgets = sv<string[]>("status-widgets").filter((id) => WIDGETS[id]);
		const half = Math.ceil(widgets.length / 2);
		const draw = (id: string) =>
			`<span class="st" title="${esc(L(`notch.widgetLabels.${id}`))}">${ic(WIDGETS[id][0])}<bdi>${WIDGETS[id][1]}</bdi></span>`;
		return [
			"",
			`<div class="mnotch big"><span class="ws">${widgets.slice(0, half).map(draw).join("")}</span><strong>${clock(e.s)}</strong><span class="ws">${widgets
				.slice(half)
				.map(draw)
				.join("")}</span></div><small class="cap">${tr(
				"They appear on both sides of the time when you point at the notch",
				"تظهر على جانبي الوقت عند الإشارة إلى النوتش"
			)}</small>`,
			"stk"
		];
	}
	return [
		`notch${mode}${pos}`,
		`${WALL}${WINDOW}<div class="mnotch ${pos} ${sv("notch-floating") ? "fl" : ""}">${wave}<strong>${clock(e.s)}</strong>${
			wave ? `<span class="nart">${ic("music")}</span>` : ""
		}</div>${mode === "peek" ? "" : cue(mode)}`,
		`scrn m-${mode} at-top at-n${pos}`
	];
}

function calendar({ lang, sv, tr }: Env): Drawing {
	const today = new Date();
	const name = new Intl.DateTimeFormat(lang === "ar" ? "ar-EG-u-nu-latn" : "en", {
		weekday: "short"
	});
	const days = [-2, -1, 0, 1, 2]
		.map((offset) => {
			const day = new Date(today);
			day.setDate(today.getDate() + offset);
			return `<span class="${offset ? "" : "on"}"><small>${name.format(day)}</small>${day.getDate()}</span>`;
		})
		.join("");
	return [
		"",
		card(
			`<div class="days">${days}</div><div class="vr"></div><div class="tm"><small>${tr("Focus timer", "مؤقت التركيز")}</small><strong>24:36</strong><small class="fx">${ic(
				sv("timer-sound-enabled") ? "volume-2" : "volume-x"
			)}${sv("timer-auto-dnd") ? ic("bell-off") : ""}</small></div>`,
			"rowy"
		)
	];
}

function prayer({ sv, tr }: Env): Drawing {
	const names: [string, number][] = [
		[tr("Fajr", "الفجر"), 312],
		[tr("Dhuhr", "الظهر"), 712],
		[tr("Asr", "العصر"), 881],
		[tr("Maghrib", "المغرب"), 1019],
		[tr("Isha", "العشاء"), 1101]
	];
	const time = (at: number) => {
		const minutes = (at + Number(sv("prayer-time-offset")) + 1440) % 1440;
		const h = Math.floor(minutes / 60);
		return `${sv("time-format-24h") ? h : h % 12 || 12}:${String(minutes % 60).padStart(2, "0")}`;
	};
	const alert = sv<string>("prayer-alert-type");
	const bell = alert === "off" ? "bell-off" : alert === "notification_only" ? "bell" : "volume-2";
	return [
		"",
		card(
			`<div class="rowy sp"><span>${tr("Maghrib in 1:12", "المغرب بعد 1:12")}</span><small class="fx">${tr(
				"Sample times",
				"أوقات للتوضيح"
			)}${ic(bell)}</small></div><div class="days pr">${names
				.map(
					([name, at], i) =>
						`<span class="${i === 3 ? "on" : ""}"><small>${name}</small>${time(at)}</span>`
				)
				.join("")}</div>`,
			"wide"
		)
	];
}

function media({ sv, tr }: Env): Drawing {
	const compact = sv("media-layout") === "compact";
	const glow = sv(compact ? "media-compact-glow-enabled" : "media-ambience-enabled") ? "glow" : "";
	return [
		"",
		card(
			`<span class="art">${ic("music")}</span><div class="gr"><strong>${tr("Track name", "اسم المقطع")}</strong>${
				compact
					? ""
					: `<small>${tr("Artist", "الفنان")}</small><div class="bar1"><i style="width:42%"></i></div>`
			}</div><span class="fx" dir="ltr">${compact ? "" : ic("skip-back")}${ic("pause")}${ic("skip-forward")}</span>`,
			`rowy ${compact ? "pill" : "wide"} ${glow}`
		)
	];
}

function notifications({ sv, tr }: Env): Drawing {
	const inNotch = sv("notifications-notch-enabled");
	return [
		"",
		STILL_WINDOW +
			card(
				`${ic(sv("notifications-silent") ? "bell-off" : "bell")}<div><strong>${tr("New message", "رسالة جديدة")}</strong><small>${
					inNotch
						? tr("Shown in the notch", "تظهر داخل النوتش")
						: tr("Shown by Windows", "تظهر من ويندوز")
				}</small></div>`,
				`rowy note ${inNotch ? "top" : "corner"}`
			),
		"scrn"
	];
}

function clipboard({ sv, tr }: Env): Drawing {
	const images = sv("clipboard-save-images");
	const ignore = sv("clipboard-ignore-passwords");
	const item = (icon: string, text: string, skipped = "") =>
		`<li class="${skipped ? "no" : ""}">${ic(icon)}<span>${text}</span><small>${skipped}</small></li>`;
	return [
		"",
		card(
			`<ul>${item("text", tr("Meeting moved to 4 PM", "الاجتماع انتقل إلى الساعة 4"))}${item(
				"image",
				tr("Screenshot", "لقطة شاشة"),
				images ? "" : tr("not saved", "لا تُحفظ")
			)}${item("lock", "••••••••", ignore ? tr("ignored", "يُتجاهل") : "")}</ul>`,
			"wide"
		)
	];
}

const file = (icon: string, name: string) =>
	`<span class="file">${ic(icon)}<small>${name}</small></span>`;

function shelf({ sv, tr, L }: Env): Drawing {
	const provider = sv<string>("share-provider");
	return [
		"",
		card(
			`${file("file-text", "report.pdf")}${file("image", "photo.png")}<div class="vr"></div><div><span class="fx">${ic("link")}<strong>${L(
				`notch.onlineShareProvider${cap(provider)}`
			).replace(/\s*\(.*\)/, "")}</strong></span><small>${
				sv("share-auto-copy")
					? tr("Link copied for you", "يُنسخ الرابط تلقائيًا")
					: tr("Copy the link yourself", "تنسخ الرابط بنفسك")
			}${provider === "temp" ? ` · ${esc(sv("share-temp-expiry"))}` : ""}</small></div>`,
			"rowy"
		)
	];
}

function vortex({ sv, tr, L }: Env): Drawing {
	const audio = sv("vortex-default-type") === "audio";
	const quality = sv<string>(
		audio ? "vortex-default-audio-quality" : "vortex-default-video-quality"
	);
	const name = audio
		? L(`vortexSettings.audio${cap(quality)}`)
		: quality === "high"
			? L("vortexSettings.qualityBest")
			: quality;
	return [
		"",
		card(
			`<span class="art wd">${ic(audio ? "music" : "play")}</span><div class="gr"><strong>${
				audio ? tr("Podcast episode", "حلقة بودكاست") : tr("Video title", "عنوان الفيديو")
			}</strong><small>${esc(name)}</small><div class="bar1"><i style="width:68%"></i></div></div><strong>68%</strong>`,
			"rowy wide"
		)
	];
}

function overlays(e: Env): Drawing {
	const sides = ["left", "right"].map((side) => {
		if (isPaused(e, side)) return "";
		const shown = Object.keys(HUDS).filter(
			(id) => e.sv(`${id}-overlay-enabled`) && e.sv(`${id}-overlay-side`) === side
		);
		return `<div class="mh ${side}">${shown
			.map((id) => `<span style="--v:${HUDS[id][1]}%"><b></b>${ic(HUDS[id][0])}</span>`)
			.join("")}</div>`;
	});
	return ["", STILL_WINDOW + sides.join(""), "scrn"];
}

function wheel({ sv }: Env): string {
	const outer = 34 + sv<number>("mouse-menu-radius") / 9 + 10;
	const at = (angle: number, r: number) => [70 + r * Math.cos(angle), 70 + r * Math.sin(angle)];
	const slices = ["folder", "globe", "terminal", "music", "code", "camera"].map((icon, i) => {
		const a = ((i - 0.5) / 6) * 2 * Math.PI - Math.PI / 2 + 0.03;
		const b = ((i + 0.5) / 6) * 2 * Math.PI - Math.PI / 2 - 0.03;
		const [x1, y1] = at(a, outer);
		const [x2, y2] = at(b, outer);
		const [x3, y3] = at(b, 24);
		const [x4, y4] = at(a, 24);
		const [x, y] = at((a + b) / 2, (outer + 24) / 2);
		const lit = i === 1;
		return `<path d="M${x1} ${y1}A${outer} ${outer} 0 0 1 ${x2} ${y2}L${x3} ${y3}A24 24 0 0 0 ${x4} ${y4}Z" fill="${
			lit ? esc(sv("mouse-hover-color")) : "#17181C"
		}"/><use href="#${icon}" x="${x - 7}" y="${y - 7}" width="14" height="14" fill="none" stroke="${lit ? "#0D1220" : "#ECEEF2"}" stroke-width="2"/>`;
	});
	return `<svg viewBox="0 0 140 140" width="138" height="138">${slices.join("")}</svg>`;
}

function converter({ sv, tr }: Env): Drawing {
	const key = sv<string>("converter-trigger-key");
	const note =
		sv("converter-output-mode") === "folder"
			? tr("Saved in your folder", "يُحفظ في مجلدك")
			: tr("Saved next to the original", "يُحفظ بجانب الأصل");
	const arrow = ic("arrow-right", "flip");
	return [
		"",
		`${card(
			`${file("image", "photo.png")}<span class="stp">${
				key === "right-drag"
					? `<kbd>${tr("Right-drag", "سحب يمين")}</kbd>`
					: `<kbd>${cap(key)}</kbd><small>${tr("+ drag", "+ سحب")}</small>`
			}${arrow}</span><span class="fmt"><b>JPG</b><b class="on">WEBP</b><b>PDF</b></span><span class="stp">${arrow}</span>${file(
				"image",
				"photo.webp"
			)}`,
			"rowy"
		)}<small class="cap">${note}</small>`,
		"stk"
	];
}

function tasks({ sv, tr }: Env): Drawing {
	const item = (done: boolean, text: string, source: string) =>
		`<li class="${done ? "dn" : ""}">${ic(done ? "square-check" : "square")}<span>${text}</span>${
			sv("tasks-show-source-badge") ? `<small>${source}</small>` : ""
		}</li>`;
	return [
		"",
		card(
			`<ul class="${sv("tasks-density")}">${
				sv("tasks-show-quick-add")
					? `<li class="qa">${ic("plus")}<span>${tr("Add a task", "أضف مهمة")}</span></li>`
					: ""
			}${item(false, tr("Send the report", "إرسال التقرير"), "Google")}${
				sv("tasks-show-completed") ? item(true, tr("Book the flight", "حجز الرحلة"), "Notion") : ""
			}</ul>`,
			"wide"
		)
	];
}

function ai({ sv, tr }: Env, tab: string): Drawing | null {
	if (tab === "0") {
		const cloud = sv("translator-engine") === "cloud";
		const providers: Record<string, string> = {
			gemini: "Gemini",
			groq: "Groq",
			openai: "OpenAI",
			custom: tr("Your server", "خادمك")
		};
		return [
			"",
			`${card(
				file("monitor", tr("This PC", "جهازك")) +
					(cloud
						? `<span class="wire"></span>${file("cloud", providers[sv<string>("translator-provider")] ?? "")}`
						: `<div class="gr"><span class="fx">${ic("lock")}<strong>${tr("Stays on this PC", "يبقى على جهازك")}</strong></span><small>${tr(
								"Works offline",
								"يعمل بدون إنترنت"
							)}</small></div>`),
				"rowy"
			)}<small class="cap">${
				cloud
					? tr(
							"Your text is sent to the provider for an answer",
							"يُرسل نصك إلى المزوّد للحصول على الرد"
						)
					: tr("Nothing is sent to the internet", "لا يُرسل شيء إلى الإنترنت")
			}</small>`,
			"stk"
		];
	}
	if (tab === "1") {
		if (!sv("ai-chat-enabled")) return null;
		return [
			"",
			card(
				`<p class="me">${tr("Summarise this page", "لخّص هذه الصفحة")}</p><p>${tr(
					"Here are the three main points…",
					"إليك النقاط الثلاث الأهم…"
				)}</p>`,
				"wide chat"
			)
		];
	}
	if (!sv("voice-enabled")) return null;
	const goes: Record<string, string> = {
		paste: tr("Typed where the cursor is", "يُكتب مكان المؤشر"),
		shelf: tr("Saved to the shelf", "يُحفظ في الرف"),
		note: tr("Saved as a note", "يُحفظ كملاحظة"),
		task: tr("Saved as a task", "يُحفظ كمهمة")
	};
	return [
		"",
		card(
			`<span class="keys">${sv<string>("voice-hotkey")
				.split("+")
				.map((key) => `<kbd>${esc(key)}</kbd>`)
				.join("")}</span><span class="wave">${[5, 11, 18, 9, 22, 14, 20, 8, 15, 6]
				.map((h) => `<i style="height:${h}px"></i>`)
				.join(
					""
				)}</span>${ic("arrow-right", "flip")}<strong>${goes[sv<string>("voice-output-mode")] ?? ""}</strong>`,
			"rowy"
		)
	];
}

const SAMPLES: Record<string, Record<string, string>> = {
	full: {
		en: "The meeting starts at four",
		ar: "الاجتماع يبدأ الساعة الرابعة",
		fr: "La réunion commence à quatre heures"
	},
	explain: {
		en: "It tells you when the meeting begins",
		ar: "الجملة تخبرك بموعد بداية الاجتماع",
		fr: "La phrase indique l’heure de la réunion"
	},
	summarize: { en: "Meeting at four", ar: "اجتماع الساعة الرابعة", fr: "Réunion à quatre heures" }
};

function translator({ sv, tr, L }: Env, tab: string): Drawing | null {
	if (tab === "1") return null;
	const target = { Arabic: "ar", French: "fr" }[sv<string>("translator-target-language")] ?? "en";
	const source = target === "ar" ? "The meeting starts at four" : "الاجتماع يبدأ الساعة الرابعة";
	const inNotch = sv("translator-display-target") === "notch";
	return [
		"",
		`<p class="srct ${inNotch ? "lo" : ""}" dir="auto"><mark>${source}</mark></p>${card(
			`<small class="fx">${ic("languages")}${L(`translatorTab.languages.${target}`)} · ${sv("translator-card-timeout-sec")} ${tr(
				"s",
				"ث"
			)}</small><p dir="auto" style="font-size:${sv("translator-font-size")}px">${
				(SAMPLES[sv<string>("translator-output-mode")] ?? SAMPLES.full)[target]
			}</p>`,
			`trc ${inNotch ? "top" : ""}`
		)}`,
		"scrn"
	];
}

/** `key` names the behaviour being shown; it is acted out only when that changes. */
type Drawing = [key: string, html: string, cls?: string];

const PREVIEWS: Record<string, (e: Env, tab: string) => Drawing | null> = {
	dock,
	notch,
	"notch-calendar": calendar,
	"notch-prayer": prayer,
	"notch-media": media,
	"notch-notifications": notifications,
	"notch-clipboard": clipboard,
	"notch-shelf": shelf,
	"notch-vortex": vortex,
	overlays,
	"mouse-compass": (e, tab) => (tab === "0" || tab === "3" ? null : ["", wheel(e)]),
	"mouse-converter": (e, tab) => (tab && tab !== "0" ? null : converter(e)),
	tasks: (e, tab) => (tab === "0" ? tasks(e) : null),
	ai,
	translator
};

export const drawPreview = (e: Env, page: string, tab: string): Drawing | null =>
	PREVIEWS[page]?.(e, tab) ?? null;
