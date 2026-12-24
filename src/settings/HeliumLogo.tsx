import { useEffect, useRef } from "react";

const CENTER = { x: 129, y: 127 };
const DOT = { x: 190, y: 66 };
const RADIUS = Math.hypot(DOT.x - CENTER.x, DOT.y - CENTER.y);
const LAP_MS = 2900;
/** Share of each lap where the dot sits whole before it evaporates again. */
const REST = 0.1;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => {
	const c = clamp(v);
	return c * c * (3 - 2 * c);
};

/** Fixed pseudo-random cloud: the first 20 are soft mist, the rest are small drops. */
const PARTICLES = Array.from({ length: 54 }, (_, i) => {
	const rand = (n: number) => {
		const v = Math.sin((i + 1) * n) * 43758.5453;
		return v - Math.floor(v);
	};
	const soft = i < 20;
	return {
		soft,
		lag: rand(12.99) * 0.2,
		angle: rand(78.23) * 2 * Math.PI,
		spread: Math.sqrt(rand(37.72)) * 17,
		out: 14 + (rand(93.99) - 0.5) * (soft ? 24 : 18),
		wave: rand(51.3) * 6.28,
		size: soft ? 6 + rand(23.1) * 7 : 1.6 + rand(23.1) * 3.4,
		opacity: soft ? 0.42 : 0.92
	};
});

function drawFrame(svg: SVGSVGElement, t: number) {
	const u = t / (1 - REST);
	const whole = t <= 0 || u >= 1;
	const q = clamp((u - 0.8) / 0.2);
	const back = q ? 1 + 2.4 * (q - 1) ** 3 + 1.4 * (q - 1) ** 2 : 0;
	const scale = whole ? 1 : Math.max(0, 1 - smooth(u / 0.2), back);
	svg
		.querySelector(".logo-dot")
		?.setAttribute(
			"transform",
			`translate(${DOT.x} ${DOT.y}) scale(${scale.toFixed(3)}) translate(${-DOT.x} ${-DOT.y})`
		);
	svg.querySelectorAll(".logo-gas circle").forEach((circle, i) => {
		const part = PARTICLES[i];
		const p = clamp((u - 0.02 - part.lag) / 0.76);
		const eased = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
		const arc = Math.max(0, Math.sin(Math.PI * p));
		const angle = -Math.PI / 4 + eased * 2 * Math.PI;
		const r = RADIUS + arc ** 0.6 * (part.out + 3 * Math.sin(p * 9 + part.wave));
		const spread = part.spread * (1 - arc * 0.45);
		circle.setAttribute("cx", (CENTER.x + r * Math.cos(angle) + Math.cos(part.angle + p * 5) * spread).toFixed(2));
		circle.setAttribute("cy", (CENTER.y + r * Math.sin(angle) + Math.sin(part.angle + p * 5) * spread).toFixed(2));
		circle.setAttribute("r", (part.size * (0.55 + 0.45 * arc)).toFixed(2));
		circle.setAttribute(
			"opacity",
			whole ? "0" : (part.opacity * Math.min(smooth(u / 0.1), smooth((1 - u) / 0.12))).toFixed(3)
		);
	});
}

/**
 * The Helium mark. When `animated`, pointing at it makes the orange dot evaporate,
 * orbit the logo as gas and condense again, for as long as the pointer stays.
 */
export function HeliumLogo({ className, animated = false }: { className?: string; animated?: boolean }) {
	const svgRef = useRef<SVGSVGElement>(null);
	const hovered = useRef(false);
	const frame = useRef(0);
	const gradientId = animated ? "helium-logo-large" : "helium-logo-small";

	useEffect(() => () => cancelAnimationFrame(frame.current), []);

	const start = () => {
		hovered.current = true;
		if (frame.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		let t = 0;
		let last = performance.now();
		const step = (now: number) => {
			const svg = svgRef.current;
			if (!svg) return;
			// Once the pointer leaves, finish the lap faster instead of cutting it off.
			t += (Math.min(50, now - last) / LAP_MS) * (hovered.current ? 1 : 1.9);
			last = now;
			if (t >= 1 && !hovered.current) {
				drawFrame(svg, 0);
				frame.current = 0;
				return;
			}
			if (t >= 1) t -= 1;
			drawFrame(svg, t);
			frame.current = requestAnimationFrame(step);
		};
		frame.current = requestAnimationFrame(step);
	};

	return (
		<svg
			ref={svgRef}
			className={className}
			viewBox="34 32 190 190"
			role="img"
			aria-label="Helium"
			onPointerEnter={animated ? start : undefined}
			onPointerLeave={() => {
				hovered.current = false;
			}}
		>
			<defs>
				<linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="70" y1="195" x2="185" y2="65">
					<stop offset="0" stopColor="#2563EB" />
					<stop offset="1" stopColor="#38BDF8" />
				</linearGradient>
			</defs>
			<g fill={`url(#${gradientId})`}>
				<path d="M46.9 149.7 A84 84 0 0 1 142.6 45.3 A11 11 0 0 1 138.8 66.9 A62 62 0 0 0 68.1 144.0 A11 11 0 0 1 46.9 149.7 Z" />
				<path d="M210.7 113.4 A84 84 0 0 1 106.3 209.1 A11 11 0 0 1 112.0 187.9 A62 62 0 0 0 189.1 117.2 A11 11 0 0 1 210.7 113.4 Z" />
				<circle cx="76.4" cy="179.6" r="16" />
			</g>
			<circle className="logo-dot" cx={DOT.x} cy={DOT.y} r="24" fill="#F97316" />
			{animated && (
				<g className="logo-gas" fill="#F97316">
					{PARTICLES.map((p, i) => (
						<circle key={i} className={p.soft ? "is-mist" : undefined} opacity="0" />
					))}
				</g>
			)}
		</svg>
	);
}
