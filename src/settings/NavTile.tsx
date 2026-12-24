import type { ReactNode } from "react";

/** Sidebar and feature icons: an outline that fills in when its row is hovered or current. */
const ICONS: Record<string, [outline: ReactNode, solid: ReactNode]> = {
	"general": [
		<><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" /><circle cx="12" cy="12" r="3" /></>,
		<><mask id="nav-settings" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none" /><g stroke="#000" strokeLinecap="round" strokeLinejoin="round" strokeWidth="0.5"><circle cx="12" cy="12" r="3" fill="#000" /></g></mask><g mask="url(#nav-settings)"><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" fill="currentColor" /></g></>
	],
	"appearance": [
		<><path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z" /><circle cx="13.5" cy="6.5" r=".5" fill="currentColor" /><circle cx="17.5" cy="10.5" r=".5" fill="currentColor" /><circle cx="6.5" cy="12.5" r=".5" fill="currentColor" /><circle cx="8.5" cy="7.5" r=".5" fill="currentColor" /></>,
		<><mask id="nav-palette" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none" /><g stroke="#000" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9"><circle cx="13.5" cy="6.5" r=".5" fill="#000" /><circle cx="17.5" cy="10.5" r=".5" fill="#000" /><circle cx="6.5" cy="12.5" r=".5" fill="#000" /><circle cx="8.5" cy="7.5" r=".5" fill="#000" /></g></mask><g mask="url(#nav-palette)"><path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z" fill="currentColor" /></g></>
	],
	"shortcuts": [
		<><path d="M10 8h.01" /><path d="M12 12h.01" /><path d="M14 8h.01" /><path d="M16 12h.01" /><path d="M18 8h.01" /><path d="M6 8h.01" /><path d="M7 16h10" /><path d="M8 12h.01" /><rect width="20" height="16" x="2" y="4" rx="2" /></>,
		<><mask id="nav-keyboard" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none" /><g stroke="#000" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9"><path d="M10 8h.01" /><path d="M12 12h.01" /><path d="M14 8h.01" /><path d="M16 12h.01" /><path d="M18 8h.01" /><path d="M6 8h.01" /><path d="M7 16h10" /><path d="M8 12h.01" /></g></mask><g mask="url(#nav-keyboard)"><rect width="20" height="16" x="2" y="4" rx="2" fill="currentColor" /></g></>
	],
	"notch": [
		<><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M3 9h18" /></>,
		<><mask id="nav-panel-top" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none" /><g stroke="#000" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9"><path d="M3 9h18" /></g></mask><g mask="url(#nav-panel-top)"><rect width="18" height="18" x="3" y="3" rx="2" fill="currentColor" /></g></>
	],
	"dock": [
		<><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M3 15h18" /></>,
		<><mask id="nav-panel-bottom" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none" /><g stroke="#000" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9"><path d="M3 15h18" /></g></mask><g mask="url(#nav-panel-bottom)"><rect width="18" height="18" x="3" y="3" rx="2" fill="currentColor" /></g></>
	],
	"overlays": [
		<><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M15 3v18" /></>,
		<><mask id="nav-panel-right" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none" /><g stroke="#000" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9"><path d="M15 3v18" /></g></mask><g mask="url(#nav-panel-right)"><rect width="18" height="18" x="3" y="3" rx="2" fill="currentColor" /></g></>
	],
	"mouse": [
		<><path d="M12.79 14.52a3 3 0 0 1 1.73-1.73l4.98-1.92a1 1 0 0 0-.13-1.8l-15-6a1 1 0 0 0-1.3 1.3l6 15a1 1 0 0 0 1.86-.01z" /><path d="M13.47 13.47 21 21" /></>,
		<><path d="M12.79 14.52a3 3 0 0 1 1.73-1.73l4.98-1.92a1 1 0 0 0-.13-1.8l-15-6a1 1 0 0 0-1.3 1.3l6 15a1 1 0 0 0 1.86-.01z" fill="currentColor" /><path d="M13.47 13.47 21 21" /></>
	],
	"translator": [
		<><path d="m5 8 6 6" /><path d="m4 14 6-6 2-3" /><path d="M2 5h12" /><path d="M7 2h1" /><path d="m22 22-5-10-5 10" /><path d="M14 18h6" /></>,
		<><mask id="nav-languages" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none" /><g stroke="#000" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9"><g transform="translate(12 12) scale(.62) translate(-12 -12)" strokeWidth="2.7"><path d="m5 8 6 6" /><path d="m4 14 6-6 2-3" /><path d="M2 5h12" /><path d="M7 2h1" /><path d="m22 22-5-10-5 10" /><path d="M14 18h6" /></g></g></mask><g mask="url(#nav-languages)"><rect x="2" y="2" width="20" height="20" rx="5" fill="currentColor" /></g></>
	],
	"tasks": [
		<><rect width="18" height="18" x="3" y="3" rx="2" /><path d="m16 9-5.5 5.5L8 12" /></>,
		<><mask id="nav-square-check" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none" /><g stroke="#000" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9"><path d="m16 9-5.5 5.5L8 12" /></g></mask><g mask="url(#nav-square-check)"><rect width="18" height="18" x="3" y="3" rx="2" fill="currentColor" /></g></>
	],
	"automations": [
		<><rect width="8" height="8" x="3" y="3" rx="2" /><path d="M7 11v4a2 2 0 0 0 2 2h4" /><rect width="8" height="8" x="13" y="13" rx="2" /></>,
		<><rect width="8" height="8" x="3" y="3" rx="2" fill="currentColor" /><rect width="8" height="8" x="13" y="13" rx="2" fill="currentColor" /><path d="M7 11v4a2 2 0 0 0 2 2h4" /></>
	],
	"about": [
		<><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></>,
		<><path fill="currentColor" stroke="none" fillRule="evenodd" d="M12 1a11 11 0 1 0 0 22a11 11 0 1 0 0-22zM12 6.6a1.35 1.35 0 1 1 0 2.7a1.35 1.35 0 1 1 0-2.7zM10.9 11.9a1.1 1.1 0 0 1 2.2 0v4.4a1.1 1.1 0 0 1-2.2 0z" /></>
	],
	"notch-recording": [
		<><path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" /><rect x="2" y="6" width="14" height="12" rx="2" /></>,
		<><path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" fill="currentColor" /><rect x="2" y="6" width="14" height="12" rx="2" fill="currentColor" /></>
	],
	"notch-prayer": [
		<><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" /></>,
		<><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" fill="currentColor" /></>
	],
	"notch-media": [
		<><path d="M21 16V3a1 1 0 0 0-1.28-.96l-10 2.917a1 1 0 0 0-.72.96V19" /><circle cx="18" cy="16" r="3" /><circle cx="6" cy="19" r="3" /></>,
		<><circle cx="18" cy="16" r="3" fill="currentColor" /><circle cx="6" cy="19" r="3" fill="currentColor" /><path d="M21 16V3a1 1 0 0 0-1.28-.96l-10 2.917a1 1 0 0 0-.72.96V19" /></>
	],
	"notch-notifications": [
		<><path d="M10.268 21a2 2 0 0 0 3.464 0" /><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" /></>,
		<><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" fill="currentColor" /><path d="M10.268 21a2 2 0 0 0 3.464 0" /></>
	],
	"notch-clipboard": [
		<><rect width="8" height="4" x="8" y="2" rx="1" ry="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /></>,
		<><mask id="nav-clipboard" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none" /><g stroke="#000" strokeLinecap="round" strokeLinejoin="round" strokeWidth="4"><rect width="8" height="4" x="8" y="2" rx="1" ry="1" fill="#000" /></g></mask><g mask="url(#nav-clipboard)"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" fill="currentColor" /></g><rect width="8" height="4" x="8" y="2" rx="1" ry="1" fill="currentColor" /></>
	],
	"notch-vortex": [
		<><path d="M12 15V3" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /></>,
		<><mask id="nav-download" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none" /><g stroke="#000" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9"><path d="m7 10 5 5 5-5" /></g></mask><g mask="url(#nav-download)"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" fill="currentColor" /></g><path d="M12 15V3" /><path d="m7 10 5 5 5-5" /></>
	],
	"mouse-compass": [
		<><circle cx="12" cy="12" r="10" /><path d="m14.31 8 5.74 9.94" /><path d="M9.69 8h11.48" /><path d="m7.38 12 5.74-9.94" /><path d="M9.69 16 3.95 6.06" /><path d="M14.31 16H2.83" /><path d="m16.62 12-5.74 9.94" /></>,
		<><mask id="nav-aperture" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none" /><g stroke="#000" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9"><path d="m14.31 8 5.74 9.94" /><path d="M9.69 8h11.48" /><path d="m7.38 12 5.74-9.94" /><path d="M9.69 16 3.95 6.06" /><path d="M14.31 16H2.83" /><path d="m16.62 12-5.74 9.94" /></g></mask><g mask="url(#nav-aperture)"><circle cx="12" cy="12" r="10" fill="currentColor" /></g></>
	],
	"mouse-converter": [
		<><path d="m16 3 4 4-4 4" /><path d="M20 7H4" /><path d="m8 21-4-4 4-4" /><path d="M4 17h16" /></>,
		<><mask id="nav-arrow-right-left" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none" /><g stroke="#000" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9"><g transform="translate(12 12) scale(.62) translate(-12 -12)" strokeWidth="2.7"><path d="m16 3 4 4-4 4" /><path d="M20 7H4" /><path d="m8 21-4-4 4-4" /><path d="M4 17h16" /></g></g></mask><g mask="url(#nav-arrow-right-left)"><rect x="2" y="2" width="20" height="20" rx="5" fill="currentColor" /></g></>
	]
};

export function NavTile({ page }: { page: string }) {
	const icon = ICONS[page];
	return (
		<span className="nav-tile" aria-hidden="true">
			{icon ? (
				<>
					<svg className="out" viewBox="0 0 24 24">
						{icon[0]}
					</svg>
					<svg className="sol" viewBox="0 0 24 24">
						{icon[1]}
					</svg>
				</>
			) : (
				<>
					<b className="out">Ai</b>
					<b className="sol">Ai</b>
				</>
			)}
		</span>
	);
}
