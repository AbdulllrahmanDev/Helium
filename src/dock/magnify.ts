/** How much larger the icon right under the pointer gets. */
const GROWTH = 0.62;
/** How far the wave reaches, in icon sizes. */
const REACH = 2.6;

export interface Swell {
	/** Size of each item: 1 at rest. */
	scale: number[];
	/** How far each item moves aside, in the same unit as `size`. */
	shift: number[];
	/** How far the bar extends at each end. */
	grow: number;
}

/**
 * Icons swell towards the pointer like a wave and push the rest aside.
 * `centres` are the resting positions along the bar, so nothing jitters.
 * Items that are not icons only move.
 */
export function swell(centres: number[], isIcon: boolean[], size: number, at: number): Swell {
	const scale = centres.map((centre, i) => {
		const near = isIcon[i] ? Math.max(0, 1 - Math.abs(at - centre) / (size * REACH)) : 0;
		return 1 + (GROWTH * (1 - Math.cos(Math.PI * near))) / 2;
	});
	const extra = scale.map((s) => size * (s - 1));
	const grow = extra.reduce((sum, e) => sum + e, 0) / 2;
	let before = 0;
	const shift = extra.map((e) => {
		const moved = before + e / 2 - grow;
		before += e;
		return moved;
	});
	return { scale, shift, grow };
}
