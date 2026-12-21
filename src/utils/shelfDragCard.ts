const CARD_SIZE = 96;
const MAX_CACHE_ENTRIES = 40;
const cardCache = new Map<string, string>();

function roundedRect(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number
) {
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.lineTo(x + w - r, y);
	ctx.quadraticCurveTo(x + w, y, x + w, y + r);
	ctx.lineTo(x + w, y + h - r);
	ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
	ctx.lineTo(x + r, y + h);
	ctx.quadraticCurveTo(x, y + h, x, y + h - r);
	ctx.lineTo(x, y + r);
	ctx.quadraticCurveTo(x, y, x + r, y);
	ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
	return new Promise((resolve) => {
		const img = new Image();
		img.crossOrigin = "anonymous";
		img.onload = () => resolve(img);
		img.onerror = () => resolve(null);
		img.src = src;
	});
}

function truncateLabel(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
	if (ctx.measureText(text).width <= maxWidth) return text;
	let trimmed = text;
	while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
		trimmed = trimmed.slice(0, -1);
	}
	return `${trimmed}…`;
}

/**
 * Generates a crisp 96x96 rounded-square card PNG data URL for native OS drag previews.
 */
export async function buildShelfDragCardPng(item: {
	name: string;
	thumb?: string | null;
	isDark?: boolean;
}): Promise<string | null> {
	const isDark = item.isDark !== false;
	const cacheKey = `${item.name}|${item.thumb ?? ""}|${isDark ? "d" : "l"}`;
	const cached = cardCache.get(cacheKey);
	if (cached) return cached;

	const canvas = document.createElement("canvas");
	canvas.width = CARD_SIZE;
	canvas.height = CARD_SIZE;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;

	// Outer rounded-square card
	roundedRect(ctx, 2, 2, CARD_SIZE - 4, CARD_SIZE - 4, 16);
	ctx.fillStyle = isDark ? "#15171d" : "#f8fafc";
	ctx.fill();
	ctx.lineWidth = 1.5;
	ctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.16)" : "rgba(15, 23, 42, 0.14)";
	ctx.stroke();

	// Inner preview box
	const px = 10;
	const py = 9;
	const pw = 76;
	const ph = 60;
	const img = item.thumb ? await loadImage(item.thumb) : null;

	if (img) {
		ctx.save();
		roundedRect(ctx, px, py, pw, ph, 10);
		ctx.clip();
		const scale = Math.max(pw / img.width, ph / img.height);
		const dw = img.width * scale;
		const dh = img.height * scale;
		ctx.drawImage(img, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh);
		ctx.restore();
		roundedRect(ctx, px, py, pw, ph, 10);
		ctx.lineWidth = 1;
		ctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.08)";
		ctx.stroke();
	} else {
		roundedRect(ctx, px, py, pw, ph, 10);
		ctx.fillStyle = isDark ? "rgba(255, 255, 255, 0.06)" : "rgba(15, 23, 42, 0.06)";
		ctx.fill();

		// Extension pill inside fallback preview
		const ext = (item.name.split(".").pop() || "FILE").slice(0, 5).toUpperCase();
		ctx.font = "700 13px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillStyle = isDark ? "rgba(241, 245, 249, 0.9)" : "#0f172a";
		ctx.fillText(ext, px + pw / 2, py + ph / 2);
	}

	// Bottom filename label
	ctx.font = "600 10px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.fillStyle = isDark ? "rgba(241, 245, 249, 0.92)" : "#0f172a";
	const label = truncateLabel(ctx, item.name, CARD_SIZE - 18);
	ctx.fillText(label, CARD_SIZE / 2, 81);

	const dataUrl = canvas.toDataURL("image/png");
	if (cardCache.size >= MAX_CACHE_ENTRIES) {
		const firstKey = cardCache.keys().next().value;
		if (firstKey) cardCache.delete(firstKey);
	}
	cardCache.set(cacheKey, dataUrl);
	return dataUrl;
}
