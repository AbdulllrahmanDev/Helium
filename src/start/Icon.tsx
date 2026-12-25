/** Line icons (Lucide), and two-tone ones drawn for Helium's own tools (`t-…`). */
const PATHS = {
	"arrow-right": (
		<>
			<path d="M5 12h14" />
			<path d="m12 5 7 7-7 7" />
		</>
	),
	plus: (
		<>
			<path d="M5 12h14" />
			<path d="M12 5v14" />
		</>
	),
	"rotate-cw": (
		<>
			<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
			<path d="M21 3v5h-5" />
		</>
	),
	"volume-2": (
		<>
			<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" />
			<path d="M16 9a5 5 0 0 1 0 6" />
			<path d="M19.364 18.364a9 9 0 0 0 0-12.728" />
		</>
	),
	monitor: (
		<>
			<rect width="20" height="14" x="2" y="3" rx="2" />
			<line x1="8" x2="16" y1="21" y2="21" />
			<line x1="12" x2="12" y1="17" y2="21" />
		</>
	),
	settings: (
		<>
			<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" />
			<circle cx="12" cy="12" r="3" />
		</>
	),
	palette: (
		<>
			<path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z" />
			<circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
			<circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
			<circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
			<circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
		</>
	),
	moon: (
		<>
			<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" />
		</>
	),
	lock: (
		<>
			<rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
			<path d="M7 11V7a5 5 0 0 1 10 0v4" />
		</>
	),
	"panel-bottom": (
		<>
			<rect width="18" height="18" x="3" y="3" rx="2" />
			<path d="M3 15h18" />
		</>
	),
	"square-check": (
		<>
			<rect width="18" height="18" x="3" y="3" rx="2" />
			<path d="m16 9-5.5 5.5L8 12" />
		</>
	),
	keyboard: (
		<>
			<path d="M10 8h.01" />
			<path d="M12 12h.01" />
			<path d="M14 8h.01" />
			<path d="M16 12h.01" />
			<path d="M18 8h.01" />
			<path d="M6 8h.01" />
			<path d="M7 16h10" />
			<path d="M8 12h.01" />
			<rect width="20" height="16" x="2" y="4" rx="2" />
		</>
	),
	search: (
		<>
			<path d="m21 21-4.34-4.34" />
			<circle cx="11" cy="11" r="8" />
		</>
	),
	folder: (
		<>
			<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
		</>
	),
	globe: (
		<>
			<circle cx="12" cy="12" r="10" />
			<path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
			<path d="M2 12h20" />
		</>
	),
	layers: (
		<>
			<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" />
			<path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" />
			<path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" />
		</>
	),
	"trash-2": (
		<>
			<path d="M10 11v6" />
			<path d="M14 11v6" />
			<path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
			<path d="M3 6h18" />
			<path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
		</>
	),
	"battery-medium": (
		<>
			<path d="M10 14v-4" />
			<path d="M22 14v-4" />
			<path d="M6 14v-4" />
			<rect x="2" y="6" width="16" height="12" rx="2" />
		</>
	),
	wifi: (
		<>
			<path d="M12 20h.01" />
			<path d="M2 8.82a15 15 0 0 1 20 0" />
			<path d="M5 12.859a10 10 0 0 1 14 0" />
			<path d="M8.5 16.429a5 5 0 0 1 7 0" />
		</>
	),
	bluetooth: (
		<>
			<path d="m7 7 10 10-5 5V2l5 5L7 17" />
		</>
	),
	power: (
		<>
			<path d="M12 2v10" />
			<path d="M18.4 6.6a9 9 0 1 1-12.77.04" />
		</>
	),
	pin: (
		<>
			<path d="M12 17v5" />
			<path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
		</>
	),
	check: (
		<>
			<path d="M20 6 9 17l-5-5" />
		</>
	),
	"arrow-left": (
		<>
			<path d="m12 19-7-7 7-7" />
			<path d="M19 12H5" />
		</>
	),
	pencil: (
		<>
			<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
			<path d="m15 5 4 4" />
		</>
	),
	x: (
		<>
			<path d="M18 6 6 18" />
			<path d="m6 6 12 12" />
		</>
	),
	"t-screen": (
		<>
			<rect
				x="5"
				y="5"
				width="14"
				height="14"
				rx="1"
				fill="currentColor"
				fillOpacity=".2"
				stroke="none"
			/>
			<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
			<path d="m8.5 16 3.5-8.5 3.5 8.5M9.7 13.2h4.6" />
		</>
	),
	"t-mic": (
		<>
			<rect x="9" y="2" width="6" height="13" rx="3" fill="currentColor" fillOpacity=".2" />
			<path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3M8.5 22h7" />
		</>
	),
	"t-rec": (
		<>
			<rect x="2" y="3" width="20" height="14" rx="2" fill="currentColor" fillOpacity=".2" />
			<circle cx="12" cy="10" r="3" fill="currentColor" stroke="none" />
			<path d="M8 21h8M12 17v4" />
		</>
	),
	"t-clip": (
		<>
			<path
				fill="currentColor"
				fillOpacity=".2"
				d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"
			/>
			<rect x="8" y="2" width="8" height="4" rx="1" />
			<path d="M8.5 11h7M8.5 14.5h7M8.5 18h4" />
		</>
	),
	"t-note": (
		<>
			<path
				fill="currentColor"
				fillOpacity=".2"
				d="M15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9z"
			/>
			<path d="M15 3v4a2 2 0 0 0 2 2h4M8 14.5h7M11.5 11v7" />
		</>
	),
	"t-conv": (
		<>
			<path
				fill="currentColor"
				fillOpacity=".2"
				d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8l6 6v12a2 2 0 0 1-2 2z"
			/>
			<path d="M14 2v4a2 2 0 0 0 2 2h4M8.5 13H16l-2-2M15.5 17H8l2 2" />
		</>
	),
	"t-shield": (
		<>
			<path
				fill="currentColor"
				fillOpacity=".2"
				d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"
			/>
			<path d="m9 12 2 2 4-4" />
		</>
	),
	"t-group": (
		<>
			<g fill="currentColor" fillOpacity=".2">
				<rect x="3" y="3" width="7.5" height="7.5" rx="2" />
				<rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
				<rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
				<rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
			</g>
		</>
	)
};

export type IconName = keyof typeof PATHS | "ai";

/** AI is the text "Ai", as in the rest of Helium. */
export function Icon({ name, flip }: { name: IconName; flip?: boolean }) {
	if (name === "ai") {
		return (
			<b className="ai" aria-hidden="true">
				Ai
			</b>
		);
	}
	return (
		<svg className={flip ? "i flip" : "i"} viewBox="0 0 24 24" aria-hidden="true">
			{PATHS[name]}
		</svg>
	);
}
