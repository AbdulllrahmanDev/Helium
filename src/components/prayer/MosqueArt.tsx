/**
 * One illustrated mosque per prayer, each in its own architectural style and in
 * the light of its hour. Transparent around the drawing; the colours are mid-tones
 * that read on both light and dark notches.
 */
import React, { useId } from "react";
import type { PrayerKey } from "../../utils/prayerSchedule";
import { crescentPath, starPoints } from "./PrayerArt";

const GROUND = 130;

/** Pointed arch standing on `base`. */
const arch = (cx: number, base: number, w: number, h: number) => {
	const r = w / 2;
	const spring = base - h + w * 0.72;
	return `M${cx - r} ${base}V${spring}C${cx - r} ${spring - w * 0.42} ${cx - r * 0.35} ${base - h + w * 0.14} ${cx} ${base - h}C${cx + r * 0.35} ${base - h + w * 0.14} ${cx + r} ${spring - w * 0.42} ${cx + r} ${spring}V${base}Z`;
};

/** Horseshoe arch, narrower at the foot than at its middle. */
const horseshoe = (cx: number, base: number, w: number, h: number) => {
	const r = w / 2;
	const foot = r * 0.78;
	const y = base - h + r;
	return `M${cx - foot} ${base}V${y + r * 0.62}A${r} ${r} 0 1 1 ${cx + foot} ${y + r * 0.62}V${base}Z`;
};

/** Dome on `base`. `bulge` pushes the sides out (0 for a plain dome, 5+ for an onion). */
const dome = (cx: number, base: number, w: number, h: number, bulge = 0) => {
	const r = w / 2;
	const low = base - h * (bulge ? 0.5 : 0.6);
	const high = base - h * (bulge ? 0.72 : 0.94);
	const near = bulge ? 0.3 : 0.52;
	return `M${cx - r} ${base}C${cx - r - bulge} ${low} ${cx - r * near} ${high} ${cx} ${base - h}C${cx + r * near} ${high} ${cx + r + bulge} ${low} ${cx + r} ${base}Z`;
};

/** Ribs that follow a dome from its foot to its tip. */
const ribs = (cx: number, base: number, w: number, h: number, bulge = 0) =>
	[-0.62, -0.24, 0.24, 0.62]
		.map((k) => {
			const x = (w / 2) * k;
			return `M${cx + x} ${base}Q${cx + x * (bulge ? 1.35 : 1.05)} ${base - h * 0.62} ${cx} ${base - h}`;
		})
		.join("");

/** Dome with drawing on it that never leaves its outline. */
const Dome = ({ d, fill, children }: { d: string; fill: string; children: React.ReactNode }) => {
	const clip = useId();
	return (
		<>
			<clipPath id={clip}>
				<path d={d} />
			</clipPath>
			<path d={d} fill={fill} />
			<g clipPath={`url(#${clip})`} fill="none">
				{children}
			</g>
		</>
	);
};

const Finial = ({ x, y, fill, s = 1 }: { x: number; y: number; fill: string; s?: number }) => (
	<g transform={`translate(${x} ${y}) scale(${s})`} fill={fill}>
		<rect x="-0.7" y="-8" width="1.4" height="8.5" />
		<circle cy="-2.4" r="1.7" />
		<path d={crescentPath(3.3, 2.6, 1.35)} transform="translate(0 -11) rotate(-90)" />
	</g>
);

interface Shades {
	wall: [string, string];
	dome: [string, string];
	trim: string;
	shade: string;
	light: string;
	metal: string;
}

const SHADES: Record<PrayerKey, Shades> = {
	Fajr: {
		wall: ["#D9D0F5", "#8F85CB"],
		dome: ["#A79BE6", "#5F54AE"],
		trim: "#F6C6D6",
		shade: "#4B4192",
		light: "#FFE3A6",
		metal: "#FFD9B8"
	},
	Dhuhr: {
		wall: ["#FBF6EA", "#C9BDA4"],
		dome: ["#4CC68A", "#15734A"],
		trim: "#E3D6BB",
		shade: "#7D7260",
		light: "#5B7F8C",
		metal: "#EDB73C"
	},
	Asr: {
		wall: ["#F8D9A0", "#BF8344"],
		dome: ["#EDBE78", "#A3672F"],
		trim: "#EFCB8A",
		shade: "#7A4A22",
		light: "#6B4122",
		metal: "#F3B33E"
	},
	Maghrib: {
		wall: ["#F6A77C", "#A9463F"],
		dome: ["#4FAFA4", "#1D6664"],
		trim: "#FFD9A8",
		shade: "#6E2836",
		light: "#FFD07A",
		metal: "#FFC861"
	},
	Isha: {
		wall: ["#8CA2EA", "#3E519E"],
		dome: ["#6FE0E6", "#1F7FA8"],
		trim: "#B9C8FF",
		shade: "#273574",
		light: "#FFDB85",
		metal: "#FFD56E"
	}
};

interface SceneProps {
	c: Shades;
	wall: string;
	roof: string;
	/** Prefix for ids that only one scene needs. */
	uid: string;
}

/** Ottoman: a cascade of domes between pencil minarets, under the last star of the night. */
const Fajr = ({ c, wall, roof }: SceneProps) => (
	<>
		<path d={crescentPath(8, 7, 2.6)} transform="translate(187 20) rotate(200)" fill="#EDB55C" />
		<polygon points={starPoints(171, 14, 3.6, 1.1, 4)} fill="#EDB55C" />
		<polygon points={starPoints(26, 24, 2.6, 0.8, 4)} fill="#A79BE6" />
		{[
			[46, 26],
			[174, 26],
			[24, 48],
			[196, 48]
		].map(([x, top]) => (
			<g key={x}>
				<rect x={x - 3.4} y={top + 16} width="6.8" height={GROUND - top - 16} fill={wall} />
				<path d={`M${x - 4.2} ${top + 16}L${x} ${top}L${x + 4.2} ${top + 16}Z`} fill={roof} />
				<rect x={x - 0.6} y={top - 6} width="1.2" height="7" fill={c.metal} />
				{[top + 27, top + 45].map((y) => (
					<path key={y} d={`M${x - 5.8} ${y}h11.6l-1.7 4h-8.2Z`} fill={c.trim} />
				))}
				<rect x={x - 0.9} y={top + 18.5} width="1.8" height="5.5" rx="0.9" fill={c.light} />
			</g>
		))}
		<path d={dome(76, 88, 40, 20)} fill={roof} />
		<path d={dome(144, 88, 40, 20)} fill={roof} />
		<rect x="60" y="86" width="100" height="16" fill={wall} />
		<rect x="82" y="65" width="56" height="21" fill={wall} />
		<Dome d={dome(110, 66, 58, 33)} fill={roof}>
			<path d={ribs(110, 66, 58, 33)} stroke={c.trim} strokeOpacity="0.4" strokeWidth="0.8" />
		</Dome>
		<path
			d="M90 58c2-9 8-15 15-18"
			stroke="#fff"
			strokeOpacity="0.55"
			strokeWidth="1.8"
			strokeLinecap="round"
			fill="none"
		/>
		<Finial x={110} y={34} fill={c.metal} />
		<rect x="80" y="64.5" width="60" height="2.8" rx="1.2" fill={c.trim} />
		{[88, 95.3, 102.7, 110, 117.3, 124.7, 132].map((x) => (
			<path key={x} d={arch(x, 82, 3.8, 10.5)} fill={c.light} />
		))}
		<rect x="58" y="85" width="104" height="2.8" rx="1.2" fill={c.trim} />
		{[66, 78, 90, 130, 142, 154].map((x) => (
			<circle key={x} cx={x} cy="94" r="2.3" fill={c.light} />
		))}
		{[52, 168].map((x) => (
			<React.Fragment key={x}>
				<path d={dome(x, 103, 22, 12)} fill={roof} />
				<Finial x={x} y={92} fill={c.metal} s={0.6} />
			</React.Fragment>
		))}
		<rect x="38" y="102" width="144" height={GROUND - 102} fill={wall} />
		<rect x="36" y="100.6" width="148" height="3" rx="1.3" fill={c.trim} />
		{[50, 65, 80, 140, 155, 170].map((x) => (
			<path key={x} d={arch(x, GROUND, 9, 19)} fill={c.shade} />
		))}
		<path d={`M94 ${GROUND}V99h32v31Z`} fill={wall} />
		<path d="M92 98h36v3H92Z" fill={c.trim} />
		<path d={arch(110, GROUND, 20, 27)} fill={c.shade} />
		<path d={arch(110, GROUND, 11, 19)} fill={c.light} />
	</>
);

/** The Prophet's Mosque: the green dome and tiered white minarets in full noon sun. */
const Dhuhr = ({ c, wall, roof }: SceneProps) => (
	<>
		<g transform="translate(176 25)">
			<polygon points={starPoints(0, 0, 19, 12.4, 16)} fill="#FFC93F" fillOpacity="0.45" />
			<circle r="10.5" fill="#FFC93F" />
			<circle r="7.4" fill="#FFE07A" />
		</g>
		{[
			[40, 20],
			[190, 58]
		].map(([x, top]) => (
			<g key={x}>
				<path d={dome(x, top + 10, 7, 10, 1.6)} fill={c.metal} />
				<Finial x={x} y={top + 1} fill={c.metal} s={0.7} />
				<rect x={x - 3} y={top + 10} width="6" height="15" fill={wall} />
				<path d={`M${x - 6.5} ${top + 24}h13l-2.2 4.4h-8.6Z`} fill={c.trim} />
				<rect x={x - 4.3} y={top + 28} width="8.6" height="22" fill={wall} />
				<path d={arch(x, top + 45, 3.6, 12)} fill={c.light} />
				<path d={`M${x - 8.5} ${top + 49}h17l-2.8 5h-11.4Z`} fill={c.trim} />
				<rect x={x - 6} y={top + 54} width="12" height={GROUND - top - 54} fill={wall} />
				{top < 50 && <path d={arch(x, 96, 5, 15)} fill={c.light} />}
			</g>
		))}
		<rect x="90" y="64" width="46" height="24" fill={wall} />
		<Dome d={dome(113, 65, 46, 43, 3)} fill={roof}>
			<path d={ribs(113, 65, 46, 43, 3)} stroke="#0D5A39" strokeOpacity="0.45" strokeWidth="0.9" />
		</Dome>
		<path
			d="M95 52c1-8 5-14 11-19"
			stroke="#fff"
			strokeOpacity="0.55"
			strokeWidth="2"
			strokeLinecap="round"
			fill="none"
		/>
		<Finial x={113} y={23} fill={c.metal} />
		<rect x="88" y="63.4" width="50" height="3.4" rx="1.4" fill={c.trim} />
		{[95, 104, 113, 122, 131].map((x) => (
			<path key={x} d={arch(x, 81, 4.6, 11)} fill={c.light} />
		))}
		{[66, 156, 174].map((x) => (
			<React.Fragment key={x}>
				<path d={dome(x, 88, 17, 11)} fill={wall} />
				<Finial x={x} y={78} fill={c.metal} s={0.6} />
			</React.Fragment>
		))}
		<rect x="52" y="88" width="132" height={GROUND - 88} fill={wall} />
		<path d={`M50 89v-5${"h4v3h4v-3".repeat(17)}v5Z`} fill={c.trim} />
		{[62, 78, 94, 132, 148, 164].map((x) => (
			<g key={x}>
				<path d={arch(x, GROUND, 13, 31)} fill={c.trim} />
				<path d={arch(x, GROUND, 9.4, 27)} fill={c.light} />
			</g>
		))}
		<rect
			x="101"
			y="90"
			width="24"
			height={GROUND - 90}
			fill={wall}
			stroke={c.trim}
			strokeWidth="1.4"
		/>
		<path d={arch(113, GROUND, 17, 34)} fill={c.metal} />
		<path d={arch(113, GROUND, 13, 29)} fill="#1C6C4A" />
	</>
);

/** Mamluk Cairo: striped stone, a carved dome and a tiered minaret in slanting light. */
const Asr = ({ c, wall, roof }: SceneProps) => (
	<>
		<circle cx="31" cy="53" r="16" fill="#FFB53C" fillOpacity="0.28" />
		<circle cx="31" cy="53" r="10.5" fill="#FFBE4A" />
		{/* minaret */}
		<path d={dome(158, 25, 9, 12, 1.8)} fill={roof} />
		<Finial x={158} y={14} fill={c.metal} s={0.75} />
		{[153.8, 158, 162.2].map((x) => (
			<rect key={x} x={x - 0.8} y="24" width="1.6" height="11" fill={c.trim} />
		))}
		<path d="M150.5 34h15l-2.4 4.6h-10.2Z" fill={c.trim} />
		<rect x="153" y="38" width="10" height="21" fill={wall} />
		<path
			d="M153 43.5l5-3 5 3M153 49.5l5-3 5 3M153 55.5l5-3 5 3"
			stroke={c.shade}
			strokeOpacity="0.5"
			strokeWidth="1"
			fill="none"
		/>
		<path d="M147.5 58h21l-3.2 5.6h-14.6Z" fill={c.trim} />
		<rect x="150.5" y="63" width="15" height="25" fill={wall} />
		<path d={arch(158, 82, 5.6, 14)} fill={c.light} />
		<path d="M145 87h26l-3.4 5h-19.2Z" fill={c.trim} />
		<rect x="148" y="92" width="20" height={GROUND - 92} fill={wall} />
		{/* carved dome on its tall drum */}
		<rect x="66" y="64" width="42" height="26" fill={wall} />
		<Dome d={dome(87, 65, 42, 44, 1.5)} fill={roof}>
			<g stroke={c.trim} strokeOpacity="0.6" strokeWidth="1">
				<path d="M66.4 57l5.2-5 5.2 5 5.1-5 5.1 5 5.1-5 5.1 5 5.2-5 5.2 5" />
				<path d="M68.6 47l4.6-4.6 4.6 4.6 4.6-4.6 4.6 4.6 4.6-4.6 4.6 4.6 4.6-4.6 4.6 4.6" />
				<path d="M73.8 37.5l4.4-4 4.4 4 4.4-4 4.4 4 4.4-4 4.4 4" />
			</g>
		</Dome>
		<Finial x={87} y={22} fill={c.metal} />
		<rect x="64" y="63.4" width="46" height="3.2" rx="1.3" fill={c.trim} />
		{[73, 82.3, 91.7, 101].map((x) => (
			<path key={x} d={arch(x, 85, 5, 13)} fill={c.light} />
		))}
		{/* striped hall */}
		<rect x="44" y="89" width="104" height={GROUND - 89} fill={wall} />
		{[95, 105, 115, 125].map((y) => (
			<rect key={y} x="44" y={y} width="104" height="4.6" fill={c.shade} fillOpacity="0.2" />
		))}
		<path
			d="M43 90v-3l3.3-4.5 3.3 4.5 3.4-4.5 3.3 4.5 3.4-4.5 3.3 4.5 3.4-4.5 3.3 4.5 3.3-4.5 3.4 4.5 3.3-4.5 3.4 4.5 3.3-4.5 3.4 4.5 3.3-4.5 3.4 4.5 3.3-4.5 3.3 4.5 3.4-4.5 3.3 4.5 3.4-4.5 3.3 4.5 3.4-4.5 3.3 4.5 3.4-4.5 3.3 4.5 3.4-4.5 3.3 4.5 3.3-4.5 3.3 4.5v3Z"
			fill={c.trim}
		/>
		{[56, 71].map((x) => (
			<g key={x}>
				<path d={arch(x, 124, 10.5, 27)} fill={c.trim} />
				<path d={arch(x, 124, 7, 23)} fill={c.light} />
			</g>
		))}
		<path d={arch(136, 124, 10.5, 27)} fill={c.trim} />
		<path d={arch(136, 124, 7, 23)} fill={c.light} />
		<rect x="86" y="84" width="38" height={GROUND - 84} fill={wall} />
		<path d="M84 82h42v4H84Z" fill={c.trim} />
		<path d={arch(105, GROUND, 25, 39)} fill={c.trim} />
		<path d={arch(105, GROUND, 20, 34)} fill={c.shade} />
		<path d={arch(105, GROUND, 10, 19)} fill={c.metal} />
	</>
);

/** Moroccan: a square minaret and green-tiled roofs against the setting sun. */
const Maghrib = ({ c, wall, roof, uid }: SceneProps) => (
	<>
		<defs>
			<linearGradient id={`${uid}-sun`} x1="0" y1="0" x2="0" y2="1">
				<stop offset="0" stopColor="#FFD36B" />
				<stop offset="1" stopColor="#FF6A4D" />
			</linearGradient>
		</defs>
		<path d="M76 102a43 43 0 0 1 86 0Z" fill={`url(#${uid}-sun)`} />
		<g stroke="#E98F5F" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
			<path d="M172 40q3-3.4 5.4 0q3-3.4 5.6 0" />
			<path d="M187 52q2.3-2.6 4.2 0q2.3-2.6 4.3 0" />
			<path d="M166 55q1.9-2.2 3.5 0q1.9-2.2 3.6 0" />
		</g>
		{/* minaret */}
		<g fill={c.metal}>
			<rect x="59.4" y="8" width="1.2" height="13" />
			<circle cx="60" cy="17.6" r="2.4" />
			<circle cx="60" cy="13" r="1.8" />
			<circle cx="60" cy="9.4" r="1.3" />
		</g>
		<path d={dome(60, 28, 12, 8)} fill={roof} />
		<rect x="53" y="28" width="14" height="15" fill={wall} />
		<path d={horseshoe(60, 43, 6, 10)} fill={c.light} />
		<path d="M46 46v-5h4v2.6h4v-2.6h4v2.6h4v-2.6h4v2.6h4v-2.6h4v5Z" fill={c.trim} />
		<rect x="47" y="46" width="26" height={GROUND - 46} fill={wall} />
		<rect x="47" y="48.5" width="26" height="4.4" fill={roof} />
		<g stroke={c.trim} strokeOpacity="0.75" strokeWidth="1.1" fill="none">
			<path d="M50 60l5-4.6 5 4.6 5-4.6 5 4.6M50 66l5-4.6 5 4.6 5-4.6 5 4.6M50 72l5-4.6 5 4.6 5-4.6 5 4.6" />
			<path d="M50 58v16h20V58" />
		</g>
		<path d={horseshoe(55, 92, 6, 13)} fill={c.light} />
		<path d={horseshoe(65, 92, 6, 13)} fill={c.light} />
		{/* halls with hipped tile roofs */}
		<path d="M92 78l10-14h36l10 14Z" fill={roof} />
		<path
			d="M100 78l6-14M108 78l4-14M116 78l1.6-14M124 78l-1.6-14M132 78l-4-14M140 78l-6-14"
			stroke={c.trim}
			strokeOpacity="0.32"
			strokeWidth="0.9"
		/>
		<Finial x={120} y={64} fill={c.metal} s={0.85} />
		<rect x="96" y="78" width="48" height="20" fill={wall} />
		{[105, 115, 125, 135].map((x) => (
			<path key={x} d={horseshoe(x, 93, 5.6, 11)} fill={c.light} />
		))}
		<path d="M73 104l7-9h104l8 9Z" fill={roof} />
		<path
			d="M84 104l3-9M96 104l2-9M108 104l1-9M120 104v-9M132 104l-1-9M144 104l-2-9M156 104l-3-9M168 104l-4-9M180 104l-5-9"
			stroke={c.trim}
			strokeOpacity="0.32"
			strokeWidth="0.9"
		/>
		<rect x="73" y="104" width="115" height={GROUND - 104} fill={wall} />
		<rect x="71" y="103" width="121" height="2.8" rx="1.2" fill={c.trim} />
		{[84, 98, 146, 160, 175].map((x) => (
			<path key={x} d={horseshoe(x, GROUND, 10.5, 19)} fill={c.shade} />
		))}
		<rect x="107" y="99" width="30" height={GROUND - 99} fill={wall} />
		<path d="M104 100l4-6h28l4 6Z" fill={roof} />
		<path d={horseshoe(122, GROUND, 23, 27)} fill={c.trim} />
		<path d={horseshoe(122, GROUND, 18, 23)} fill={c.shade} />
		<path d={horseshoe(122, GROUND, 9.5, 15)} fill={c.light} />
	</>
);

/** Persian: turquoise onion domes and a tall lit portal under the crescent. */
const Isha = ({ c, wall, roof, uid }: SceneProps) => (
	<>
		<defs>
			<linearGradient id={`${uid}-lit`} x1="0" y1="0" x2="0" y2="1">
				<stop offset="0" stopColor="#FFB84D" />
				<stop offset="1" stopColor="#FFEDB0" />
			</linearGradient>
		</defs>
		<path d={crescentPath(12, 9.8, 4.6)} transform="translate(30 28) rotate(-28)" fill="#EDB84A" />
		<g fill="#EDB84A">
			<polygon points={starPoints(47, 19, 3.4, 1, 4)} />
			<polygon points={starPoints(164, 13, 3, 0.9, 4)} />
			<polygon points={starPoints(196, 34, 3.8, 1.1, 4)} />
			<polygon points={starPoints(18, 58, 2.4, 0.8, 4)} />
			<circle cx="182" cy="20" r="1" />
			<circle cx="54" cy="36" r="0.9" />
			<circle cx="205" cy="54" r="1" />
		</g>
		<Dome d={dome(110, 60, 44, 44, 6)} fill={roof}>
			<path d={ribs(110, 60, 44, 44, 6)} stroke="#D8FBFF" strokeOpacity="0.42" strokeWidth="0.9" />
		</Dome>
		<path
			d="M92 47c0-7 4-12 10-18"
			stroke="#fff"
			strokeOpacity="0.6"
			strokeWidth="2"
			strokeLinecap="round"
			fill="none"
		/>
		<Finial x={110} y={17} fill={c.metal} />
		<rect x="89" y="59" width="42" height="16" fill={wall} />
		<path d="M87 58h46v3.2H87Z" fill={c.metal} />
		<path
			d="M89 67l4-4 4 4 4-4 4 4 5-4 5 4 4-4 4 4 4-4 4 4"
			stroke={c.dome[0]}
			strokeWidth="1.2"
			fill="none"
		/>
		{[59, 161].map((x) => (
			<React.Fragment key={x}>
				<Dome d={dome(x, 87, 25, 25, 3.4)} fill={roof}>
					<path
						d={ribs(x, 87, 25, 25, 3.4)}
						stroke="#D8FBFF"
						strokeOpacity="0.36"
						strokeWidth="0.8"
					/>
				</Dome>
				<Finial x={x} y={63} fill={c.metal} s={0.7} />
				<rect x={x - 12.5} y="86" width="25" height="12" fill={wall} />
				<rect x={x - 13.5} y="85.4" width="27" height="2.4" fill={c.metal} />
			</React.Fragment>
		))}
		<rect x="38" y="96" width="144" height={GROUND - 96} fill={wall} />
		<rect x="36" y="94.6" width="148" height="3" rx="1.3" fill={c.trim} />
		{[46, 59, 72, 148, 161, 174].map((x) => (
			<g key={x}>
				<path d={arch(x, 126, 10, 25)} fill={c.shade} />
				<path d={arch(x, 126, 6, 19)} fill={`url(#${uid}-lit)`} />
			</g>
		))}
		{[83, 137].map((x) => (
			<g key={x}>
				<path d={dome(x, 45, 8, 9, 1.6)} fill={roof} />
				<rect x={x - 0.6} y="31" width="1.2" height="6" fill={c.metal} />
				<rect x={x - 3} y="45" width="6" height="7" fill={`url(#${uid}-lit)`} />
				<path d={`M${x - 5.6} 51h11.2l-1.8 4.4h-7.6Z`} fill={c.trim} />
				<rect x={x - 3.6} y="55" width="7.2" height={GROUND - 55} fill={wall} />
				<path
					d={`M${x - 3.6} 64l7.2-4M${x - 3.6} 72l7.2-4M${x - 3.6} 80l7.2-4`}
					stroke={c.dome[0]}
					strokeWidth="1.2"
				/>
			</g>
		))}
		<rect x="87" y="72" width="46" height={GROUND - 72} fill={wall} />
		<rect
			x="90"
			y="75"
			width="40"
			height={GROUND - 75}
			fill="none"
			stroke={c.dome[0]}
			strokeWidth="1.5"
		/>
		<path d="M85 70h50v3.4H85Z" fill={c.trim} />
		<path d={arch(110, GROUND, 31, 49)} fill={c.shade} />
		<path d={arch(110, GROUND, 25, 42)} fill={c.dome[1]} />
		<path d={arch(110, GROUND, 14, 27)} fill={`url(#${uid}-lit)`} />
	</>
);

const SCENES: Record<PrayerKey, React.FC<SceneProps>> = { Fajr, Dhuhr, Asr, Maghrib, Isha };

export const MosqueArt: React.FC<{ prayer: PrayerKey; className?: string }> = ({
	prayer,
	className
}) => {
	const uid = useId();
	const Scene = SCENES[prayer];
	const c = SHADES[prayer];
	return (
		<svg className={className} viewBox="0 0 220 138" aria-hidden="true" focusable="false">
			<defs>
				{(["wall", "dome"] as const).map((part) => (
					<linearGradient key={part} id={`${uid}-${part}`} x1="0" y1="0" x2="1" y2="0.35">
						<stop offset="0.1" stopColor={c[part][0]} />
						<stop offset="1" stopColor={c[part][1]} />
					</linearGradient>
				))}
			</defs>
			<Scene c={c} wall={`url(#${uid}-wall)`} roof={`url(#${uid}-dome)`} uid={uid} />
			<rect x="22" y={GROUND - 1} width="176" height="3.4" rx="1.7" fill={c.trim} />
			<rect x="12" y={GROUND + 2.4} width="196" height="3.4" rx="1.7" fill={c.wall[1]} />
		</svg>
	);
};
