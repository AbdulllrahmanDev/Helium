import type { SVGProps } from "react";

type HeliumAiIconProps = SVGProps<SVGSVGElement> & {
	size?: number | string;
	strokeWidth?: number | string;
};

/**
 * Helium AI mark: the He-2 Dual Arc frame with "Ai" inside.
 * Monochrome (currentColor) so it inherits text color everywhere.
 * Drop-in compatible with lucide-react icon props (size, strokeWidth).
 */
export function HeliumAiIcon({ size = 24, strokeWidth = 1.7, ...rest }: HeliumAiIconProps) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={strokeWidth}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			{...rest}
		>
			{/* Helium He-2 Dual Arc outer frame */}
			<path d="M3.1 14.2 A9.4 9.4 0 0 1 13.7 2.8" />
			<path d="M20.9 9.8 A9.4 9.4 0 0 1 10.3 21.2" />
			<circle cx="18.2" cy="5.8" r="1.6" fill="currentColor" stroke="none" />
			<circle cx="6.2" cy="17.9" r="1.15" fill="currentColor" stroke="none" />
			{/* 'A' */}
			<path d="M8.3 15.6 L10.5 8.8 L12.7 15.6" />
			<path d="M9.2 13.4 H11.8" />
			{/* 'i' */}
			<path d="M15.4 11.4 V15.6" />
			<path d="M15.4 8.9 h.01" />
		</svg>
	);
}
