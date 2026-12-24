/**
 * Original vector art for the prayer features. Everything draws with
 * `currentColor` (text) and `var(--helium-accent)`, so it follows the app theme in
 * dark, light, custom and adaptive modes. No raster images are used.
 */
import React, { useId } from "react";
import type { PrayerKey } from "../../utils/prayerSchedule";

const rad = (deg: number) => (deg * Math.PI) / 180;
const fmt = (n: number) => Number(n.toFixed(2));

/** Points of a regular star polygon, first tip pointing up. */
export function starPoints(cx: number, cy: number, outer: number, inner: number, tips: number): string {
	const points: string[] = [];
	for (let i = 0; i < tips * 2; i++) {
		const radius = i % 2 === 0 ? outer : inner;
		const angle = rad(-90 + (i * 180) / tips);
		points.push(`${fmt(cx + radius * Math.cos(angle))},${fmt(cy + radius * Math.sin(angle))}`);
	}
	return points.join(" ");
}

/** Eight-pointed star (khatim): two squares turned 45 degrees against each other. */
const octagram = (cx: number, cy: number, outer: number) => starPoints(cx, cy, outer, outer * 0.765, 8);

/** Crescent opening to the right: a circle of radius R minus one of radius r2 shifted by d. */
export function crescentPath(R: number, r2: number, d: number): string {
	const x = (d * d + R * R - r2 * r2) / (2 * d);
	const y = Math.sqrt(R * R - x * x);
	return `M ${fmt(x)} ${fmt(-y)} A ${R} ${R} 0 1 0 ${fmt(x)} ${fmt(y)} A ${r2} ${r2} 0 1 1 ${fmt(x)} ${fmt(-y)} Z`;
}

const CRESCENT = crescentPath(9.5, 7.7, 4);

interface SvgProps {
	size?: number;
	className?: string;
}

/** The prayer mark: a crescent and star inside an eight-pointed star. */
export const PrayerEmblem: React.FC<SvgProps> = ({ size = 24, className }) => (
	<svg
		className={className}
		width={size}
		height={size}
		viewBox="0 0 48 48"
		fill="none"
		aria-hidden="true"
		focusable="false"
	>
		<polygon
			points={octagram(24, 24, 22.5)}
			fill="currentColor"
			fillOpacity="0.08"
			stroke="currentColor"
			strokeOpacity="0.3"
			strokeWidth="1.2"
			strokeLinejoin="round"
		/>
		<g fill="currentColor">
			<path d={CRESCENT} transform="translate(21.2 24.4)" />
			<polygon points={starPoints(31.2, 23.4, 4.3, 1.75, 5)} />
		</g>
	</svg>
);

interface IconProps {
	size?: number;
	strokeWidth?: number;
	className?: string;
}

const Line: React.FC<IconProps & { children: React.ReactNode }> = ({
	size = 16,
	strokeWidth = 1.7,
	className,
	children
}) => (
	<svg
		className={className}
		width={size}
		height={size}
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		strokeWidth={strokeWidth}
		strokeLinecap="round"
		strokeLinejoin="round"
		aria-hidden="true"
		focusable="false"
	>
		{children}
	</svg>
);

/** Half sun on the horizon with rays, and an arrow for the direction it travels. */
const HorizonSun: React.FC<IconProps & { rising: boolean }> = ({ rising, ...props }) => (
	<Line {...props}>
		<path d="M4 18h16" />
		<path d="M7.5 18a4.5 4.5 0 0 1 9 0" />
		<path d="M12 8.2v1.6M6.1 11.2l1.1 1.1M17.9 11.2l-1.1 1.1" />
		{rising ? <path d="M10 5.5 12 3.5l2 2" /> : <path d="M10 3.5 12 5.5l2-2" />}
	</Line>
);

const ICONS: Record<PrayerKey, React.FC<IconProps>> = {
	Fajr: (props) => <HorizonSun rising {...props} />,
	Dhuhr: (props) => (
		<Line {...props}>
			<circle cx="12" cy="12" r="3.8" />
			<path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M18 6l-1.4 1.4M7.4 16.6 6 18" />
		</Line>
	),
	Asr: (props) => (
		<Line {...props}>
			<circle cx="12" cy="10.5" r="3.6" />
			<path d="M12 3.6v1.5M5.1 10.5h1.5M17.4 10.5h1.5M7.1 5.6l1.1 1.1M16.9 5.6l-1.1 1.1" />
			<path d="M4 19.5h16" />
			<path d="M8 16.2h8" strokeDasharray="1.6 2.4" />
		</Line>
	),
	Maghrib: (props) => <HorizonSun rising={false} {...props} />,
	Isha: (props) => (
		<Line {...props}>
			<path d="M19.5 14.6A7.6 7.6 0 0 1 9.4 4.5a7.6 7.6 0 1 0 10.1 10.1Z" />
			<path d="M17.2 3.5v3M15.7 5h3" />
		</Line>
	)
};

export const PrayerIcon: React.FC<IconProps & { prayer: PrayerKey }> = ({ prayer, ...props }) => {
	const Icon = ICONS[prayer];
	return <Icon {...props} />;
};

/** Faint repeating star lattice for backgrounds. Size and fade are set in CSS. */
export const GeometricPattern: React.FC<{ className?: string }> = ({ className }) => {
	const id = useId();
	return (
		<svg className={className} width="100%" height="100%" aria-hidden="true" focusable="false">
			<defs>
				<pattern id={id} width="36" height="36" patternUnits="userSpaceOnUse">
					<polygon
						points={octagram(18, 18, 13)}
						fill="none"
						stroke="currentColor"
						strokeWidth="0.9"
						strokeLinejoin="round"
					/>
					<polygon points={octagram(18, 18, 6.2)} fill="none" stroke="currentColor" strokeWidth="0.7" />
					<path d="M0 0l3 3M36 0l-3 3M0 36l3-3M36 36l-3-3" stroke="currentColor" strokeWidth="0.9" />
				</pattern>
			</defs>
			<rect width="100%" height="100%" fill={`url(#${id})`} />
		</svg>
	);
};

/** A thin rule with a small star in the middle. Line colour comes from CSS. */
export const OrnamentRule: React.FC<{ className?: string }> = ({ className }) => (
	<div className={className} aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: 6 }}>
		<span style={{ flex: 1, height: 1, background: "currentColor" }} />
		<svg width="9" height="9" viewBox="0 0 9 9" focusable="false">
			<polygon points={octagram(4.5, 4.5, 4.2)} fill="currentColor" />
		</svg>
		<span style={{ flex: 1, height: 1, background: "currentColor" }} />
	</div>
);
