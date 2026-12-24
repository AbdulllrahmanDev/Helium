import type { CSSProperties, ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";

const DRIFT_Y = [-9, 7, -4, 10, -7, 5, -10];
const DRIFT_ANGLE = [-24, 18, -12, 26, -18, 14, -22];

/** An icon-only link whose name condenses out of gas, letter by letter, on hover or focus. */
export function AboutLink({
	name,
	label = name,
	url,
	children
}: {
	name: string;
	label?: string;
	url: string;
	children: ReactNode;
}) {
	return (
		<button type="button" className="about-link" aria-label={label} onClick={() => void openUrl(url).catch(console.error)}>
			{children}
			<span className="about-gas" dir="ltr" aria-hidden="true">
				{[0, 1, 2].map((i) => (
					<i key={i} style={{ "--i": i } as CSSProperties} />
				))}
				{[...name].map((char, i) => (
					<b
						key={i}
						style={
							{
								"--i": (i * Math.min(1, 9 / name.length)).toFixed(2),
								"--x": `${((i - (name.length - 1) / 2) * 5).toFixed(1)}px`,
								"--y": `${DRIFT_Y[i % 7]}px`,
								"--a": `${DRIFT_ANGLE[i % 7]}deg`
							} as CSSProperties
						}
					>
						{char}
					</b>
				))}
			</span>
		</button>
	);
}

/** The developer's own mark, from the portfolio site. */
export function PersonalLogo() {
	return (
		<svg width={20} height={20} viewBox="-25 -25 550 550" aria-hidden="true">
			<defs>
				<linearGradient id="personal-logo-a" gradientUnits="userSpaceOnUse" x1="0" y1="209.7" x2="500" y2="209.7">
					<stop offset="0" stopColor="#46C8F5" />
					<stop offset=".13" stopColor="#48BEEE" />
					<stop offset=".36" stopColor="#47A9DF" />
					<stop offset=".61" stopColor="#488FCD" />
				</linearGradient>
				<radialGradient id="personal-logo-b" cx="241.7" cy="431" r="78.3" gradientUnits="userSpaceOnUse">
					<stop offset="0" stopColor="#34C6F4" />
					<stop offset="1" stopColor="#0099CD" />
				</radialGradient>
			</defs>
			<path
				fill="url(#personal-logo-a)"
				d="M0,419c2.9-5.4,8.1-15,14.7-27c54.4-99,103-177.9,152.4-258.4c20.8-33.9,36.4-59,36.4-59c7.5-12.1,13.1-21,22.4-35.9C236.1,22.5,244.4,9,250,0c6.2,10,14.6,23.6,24.6,39.7c9.1,14.6,16.2,26.1,20.2,32.5c38.2,61.3,75.7,123,114.3,184c33.1,52.3,56.5,87.9,82.7,144.8c3.5,7.6,6.3,14,8.2,18.3C360.3,247.2,133.7,256.5,0,419z"
			/>
			<polygon fill="url(#personal-logo-b)" points="220.9,500 195.1,488.6 269.7,358.6 295.4,370.1" />
		</svg>
	);
}
