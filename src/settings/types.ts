import type { ComponentType, SVGProps } from "react";

export interface WidgetConfig {
	left: string[];
	right: string[];
}

export type NotchSettingsTab =
	| "notch-general"
	| "notch-recording"
	| "notch-prayer"
	| "notch-media"
	| "notch-notifications"
	| "notch-clipboard"
	| "notch-vortex";

export type SettingsTab =
	| "general"
	| "appearance"
	| NotchSettingsTab
	| "tasks"
	| "ai"
	| "automations"
	| "dock"
	| "overlays"
	| "mouse-compass"
	| "mouse-converter"
	| "translator"
	| "shortcuts"
	| "about";

export interface SettingRowProps {
	icon: ComponentType<SVGProps<SVGSVGElement> & { size?: number; strokeWidth?: number }>;
	label: string;
	desc?: string;
	action?: boolean;
	danger?: boolean;
	divider?: boolean;
	onClick?: () => void;
	children?: React.ReactNode;
}
