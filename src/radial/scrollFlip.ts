/** One wheel event: when it came and which way it went. */
export interface ScrollMark {
	at: number;
	down: boolean;
}

/** Events closer together than this belong to one spin of the wheel. */
export const SCROLL_BURST_MS = 60;

/**
 * Whether a scroll event should switch lists. One spin switches once however many
 * events it sends; turning back switches at once. Mirrors `scroll_flips` in
 * `src-tauri/src/converter/overlay.rs`, which handles scrolling during a drag.
 */
export function scrollFlips(previous: ScrollMark | null, next: ScrollMark): boolean {
	return (
		previous === null || previous.down !== next.down || next.at - previous.at >= SCROLL_BURST_MS
	);
}
