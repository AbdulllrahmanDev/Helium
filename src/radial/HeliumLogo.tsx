import React from "react";

interface HeliumLogoProps {
	size?: number;
	className?: string;
	color?: string;
}

/**
 * Official Helium logo mark (He-2 Dual Arc) for the radial menu center hub and previews.
 */
export const HeliumLogo: React.FC<HeliumLogoProps> = ({
	size = 256,
	className = "",
	color = "#F4F2ED"
}) => {
	return (
		<svg
			width={size}
			height={size}
			viewBox="34 32 190 190"
			fill="none"
			xmlns="http://www.w3.org/2000/svg"
			className={className}
			aria-hidden="true"
		>
			<path
				d="M46.9 149.7 A84 84 0 0 1 142.6 45.3 A11 11 0 0 1 138.8 66.9 A62 62 0 0 0 68.1 144.0 A11 11 0 0 1 46.9 149.7 Z"
				fill={color}
			/>
			<path
				d="M210.7 113.4 A84 84 0 0 1 106.3 209.1 A11 11 0 0 1 112.0 187.9 A62 62 0 0 0 189.1 117.2 A11 11 0 0 1 210.7 113.4 Z"
				fill={color}
			/>
			<circle cx="190" cy="66" r="24" fill={color} />
			<circle cx="76.4" cy="179.6" r="16" fill={color} />
		</svg>
	);
};
