export type VortexErrorKind = "private" | "blocked" | "unsupported" | "network" | "generic";

const has = (text: string, needles: string[]) => needles.some((needle) => text.includes(needle));

/**
 * Sorts a yt-dlp error by what the user can do about it. Order matters: sites
 * word a temporary refusal ("Sign in to confirm you're not a bot") much like a
 * real sign-in wall, so the specific phrases are checked before the loose ones.
 */
export function classifyVortexError(raw: string): VortexErrorKind {
	const low = raw.toLowerCase().replace(/’/g, "'");
	if (
		has(low, [
			"private video",
			"video is private",
			"confirm your age",
			"age-restricted",
			"members-only",
			"available to this channel's members",
			"login required",
			"requires login"
		])
	) {
		return "private";
	}
	if (
		has(low, [
			"not a bot",
			"http error 403",
			"403: forbidden",
			"http error 429",
			"too many requests",
			"rate-limit",
			"rate limit",
			"page needs to be reloaded",
			"try again later"
		])
	) {
		return "blocked";
	}
	if (
		has(low, ["unsupported url", "no video formats", "unable to extract", "not a valid url"])
	) {
		return "unsupported";
	}
	if (has(low, ["private", "sign in", "login", "log in", "cookies"])) return "private";
	if (
		has(low, [
			"timed out",
			"timeout",
			"getaddrinfo",
			"unable to download webpage",
			"network",
			"connection"
		])
	) {
		return "network";
	}
	return "generic";
}

/** Failures an out-of-date yt-dlp can cause, so an update is worth offering. */
export function mayNeedToolUpdate(kind: VortexErrorKind): boolean {
	return kind === "blocked" || kind === "unsupported" || kind === "generic";
}
