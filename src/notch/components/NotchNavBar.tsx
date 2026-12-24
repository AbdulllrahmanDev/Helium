import { useId, type CSSProperties, type ReactNode, type RefObject, type WheelEvent } from "react";
import {
	CalendarClock,
	CheckSquare,
	ClipboardList,
	Download,
	Home,
	Moon,
	Share2,
	Workflow,
	type LucideIcon
} from "lucide-react";
import "./NotchNavBar.css";

export type NotchNavTabId =
	| "command-center"
	| "calendar"
	| "prayer"
	| "tasks"
	| "ai-chat"
	| "automations"
	| "clipboard"
	| "shelf"
	| "vortex";

export interface NotchNavItem {
	id: NotchNavTabId;
	label: string;
}

interface NotchNavBarProps {
	position: "integrated" | "right" | "left";
	activeMode: string;
	items: NotchNavItem[];
	onSelect: (id: NotchNavTabId) => void;
	dir: "rtl" | "ltr";
	railRef?: RefObject<HTMLDivElement | null>;
	onMouseEnter?: () => void;
	onMouseLeave?: () => void;
	/** The wheel moves between panels, over the rail as over the notch. */
	onWheel?: (e: WheelEvent) => void;
	style?: CSSProperties;
}

const OUTLINE: Record<Exclude<NotchNavTabId, "ai-chat">, LucideIcon> = {
	"command-center": Home,
	calendar: CalendarClock,
	prayer: Moon,
	tasks: CheckSquare,
	automations: Workflow,
	clipboard: ClipboardList,
	shelf: Share2,
	vortex: Download
};

/** A filled shape with its details cut out of it. */
function Cut({ id, width = 2, body, lines }: { id: string; width?: number; body: ReactNode; lines: ReactNode }) {
	const mask = `nav-cut-${id}`;
	return (
		<>
			<mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
				<rect width="24" height="24" fill="#fff" stroke="none" />
				<g stroke="#000" strokeWidth={width}>
					{lines}
				</g>
			</mask>
			<g mask={`url(#${mask})`} fill="currentColor">
				{body}
			</g>
		</>
	);
}

const filled = (id: Exclude<NotchNavTabId, "ai-chat">, uid: string): ReactNode => {
	switch (id) {
		case "command-center":
			return (
				<Cut
					id={uid}
					body={
						<path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
					}
					lines={
						<path
							fill="#000"
							stroke="none"
							d="M9.4 22v-8.4a1 1 0 0 1 1-1h3.2a1 1 0 0 1 1 1V22z"
						/>
					}
				/>
			);
		case "calendar":
			return (
				<>
					<Cut
						id={uid}
						body={<rect x="3" y="3" width="18" height="18" rx="2" />}
						lines={
							<>
								<path d="M3 9h18" />
								<circle cx="17" cy="17" r="6.6" fill="#000" stroke="none" />
							</>
						}
					/>
					<path d="M8 2v3M16 2v3" />
					<circle cx="17" cy="17" r="5" />
					<path d="M17 15v2.2l1.2.7" />
				</>
			);
		case "prayer":
			return (
				<path
					fill="currentColor"
					d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"
				/>
			);
		case "tasks":
			return (
				<Cut
					id={uid}
					width={2.4}
					body={<rect x="3" y="3" width="18" height="18" rx="2" />}
					lines={<path d="m8 12 3 3 5.5-6" />}
				/>
			);
		case "automations":
			return (
				<>
					<rect width="8" height="8" x="3" y="3" rx="2" fill="currentColor" />
					<path d="M7 11v4a2 2 0 0 0 2 2h4" />
					<rect width="8" height="8" x="13" y="13" rx="2" fill="currentColor" />
				</>
			);
		case "clipboard":
			return (
				<>
					<Cut
						id={uid}
						body={
							<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12" />
						}
						lines={
							<>
								<rect width="8" height="4" x="8" y="2" rx="1" strokeWidth="4" />
								<path d="M12 11.5h4M12 16.5h4M8 11.5h.01M8 16.5h.01" />
							</>
						}
					/>
					<rect width="8" height="4" x="8" y="2" rx="1" fill="currentColor" stroke="none" />
				</>
			);
		case "vortex":
			return (
				<>
					<path d="M12 11V3" />
					<path fill="currentColor" d="M7 10h10l-5 5z" />
					<path strokeWidth="3.4" d="M21 16v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3" />
				</>
			);
		case "shelf":
			return (
				<>
					<g fill="currentColor">
						<circle cx="18" cy="5" r="3" />
						<circle cx="6" cy="12" r="3" />
						<circle cx="18" cy="19" r="3" />
					</g>
					<path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
				</>
			);
	}
};

/** Outlined at rest, filled when pointed at or current. */
function NavIcon({ id }: { id: NotchNavTabId }) {
	const uid = useId();
	if (id === "ai-chat") {
		return (
			<span className="notch-nav-icon" aria-hidden="true">
				<b className="is-outline">Ai</b>
				<b className="is-filled">Ai</b>
			</span>
		);
	}
	const Outline = OUTLINE[id];
	return (
		<span className="notch-nav-icon" aria-hidden="true">
			<Outline className="is-outline" />
			<svg
				className="is-filled"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
				strokeLinejoin="round"
			>
				{filled(id, uid)}
			</svg>
		</span>
	);
}

export function NotchNavBar({
	position,
	activeMode,
	items,
	onSelect,
	dir,
	railRef,
	onMouseEnter,
	onMouseLeave,
	onWheel,
	style
}: NotchNavBarProps) {
	const normalizedActive =
		activeMode === "wifi" || activeMode === "bluetooth" || activeMode === "notifications"
			? "command-center"
			: activeMode;

	const className =
		position === "integrated"
			? "notch-nav-integrated"
			: `notch-nav-rail notch-nav-rail--${position}`;

	return (
		<div
			ref={railRef}
			className={className}
			dir={dir}
			style={style}
			onMouseEnter={onMouseEnter}
			onMouseLeave={onMouseLeave}
			onClick={(e) => e.stopPropagation()}
			onWheel={onWheel}
		>
			{items.map((item) => {
				const isActive = normalizedActive === item.id;
				return (
					<button
						key={item.id}
						type="button"
						className={`notch-nav-btn${isActive ? " active" : ""}`}
						onClick={(e) => {
							e.stopPropagation();
							onSelect(item.id);
						}}
						title={item.label}
						aria-label={item.label}
						aria-current={isActive ? "page" : undefined}
					>
						<NavIcon id={item.id} />
					</button>
				);
			})}
		</div>
	);
}
