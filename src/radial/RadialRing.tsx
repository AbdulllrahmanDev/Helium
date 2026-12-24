import React from "react";
import { annularSectorPath, sectorBoundsDeg } from "./radialSectors";

export const RING_COLOR = "#17181C";
/** The hole takes this share of the wheel, as in the settings preview. */
const HOLE_SHARE = 0.39;
/** Space between two slices, in degrees. */
const GAP_DEG = 3.4;

/** Where the ring starts and ends, and the circle the icons sit on. */
export function computeRingGeometry(menuRadius: number, iconSize: number, hubDiameter: number) {
	const outer = Math.round(menuRadius + iconSize * 0.6);
	const inner = Math.round(Math.max(hubDiameter / 2 + 8, outer * HOLE_SHARE));
	return { inner, outer, iconRadius: (inner + outer) / 2 };
}

interface RadialRingProps {
	count: number;
	activeIndex: number | null;
	inner: number;
	outer: number;
	hoverColor: string;
	/** Without gaps the slices read as one solid ring. */
	gaps: boolean;
	visible: boolean;
	/** The slice that was just launched; the others fade away. */
	firedIndex: number | null;
	dwell: { index: number; key: number; ms: number } | null;
	onPick: (index: number) => void;
}

/** The wheel's body: one dark ring cut into slices, with the aimed slice filled in. */
export const RadialRing = React.memo(
	({
		count,
		activeIndex,
		inner,
		outer,
		hoverColor,
		gaps,
		visible,
		firedIndex,
		dwell,
		onPick
	}: RadialRingProps) => {
		const paths = React.useMemo(
			() =>
				Array.from({ length: count }, (_, index) => {
					const { startDeg, endDeg } = sectorBoundsDeg(index, count);
					const gap = gaps && count > 1 ? GAP_DEG / 2 : 0;
					return annularSectorPath(inner, outer, startDeg + gap, endDeg - gap);
				}),
			[count, inner, outer, gaps]
		);
		const size = outer * 2;
		const stop = (ev: React.MouseEvent) => ev.stopPropagation();

		return (
			<svg
				className="zn-radial-ring"
				width={size}
				height={size}
				viewBox={`0 0 ${size} ${size}`}
				shapeRendering="geometricPrecision"
				style={{
					["--zn-tf" as string]: `translate(-50%, -50%) scale(${visible ? 1 : 0.86})`,
					["--zn-op" as string]: visible ? 1 : 0
				}}
				aria-hidden
			>
				{paths.map((path, index) => {
					const fired = firedIndex === index;
					return (
						<path
							key={index}
							d={path}
							fillRule="evenodd"
							className={`zn-radial-wedge${fired ? " zn-launch-fade" : ""}`}
							style={{
								fill: index === activeIndex ? hoverColor : RING_COLOR,
								opacity: firedIndex !== null && !fired ? 0 : 1,
								pointerEvents: visible ? "auto" : "none"
							}}
							onMouseDown={stop}
							onMouseUp={stop}
							onClick={(ev) => {
								ev.stopPropagation();
								onPick(index);
							}}
						/>
					);
				})}
				{dwell && paths[dwell.index] && (
					<path
						key={`dwell-${dwell.key}`}
						className="zn-dwell-arc"
						d={paths[dwell.index]}
						fill="none"
						stroke="#FFFFFF"
						strokeWidth={3}
						pathLength={1}
						style={{ pointerEvents: "none", ["--zn-dwell-ms" as string]: `${dwell.ms}ms` }}
					/>
				)}
			</svg>
		);
	}
);
RadialRing.displayName = "RadialRing";
