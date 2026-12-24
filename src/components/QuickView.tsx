import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import "./QuickPanel.css";

interface QuickIconButtonProps {
	label: string;
	onClick: () => void;
	pressed?: boolean;
	className?: string;
	children: ReactNode;
}

export function QuickIconButton({ label, onClick, pressed, className = "", children }: QuickIconButtonProps) {
	return (
		<button
			type="button"
			className={`q-back ${className}`}
			aria-label={label}
			title={label}
			aria-pressed={pressed}
			onClick={onClick}
		>
			{children}
		</button>
	);
}

interface QuickSwitchProps {
	on: boolean;
	label: string;
	disabled?: boolean;
	onToggle: () => void;
}

export function QuickSwitch({ on, label, disabled, onToggle }: QuickSwitchProps) {
	return (
		<button
			type="button"
			className="q-sw"
			role="switch"
			aria-checked={on}
			aria-label={label}
			disabled={disabled}
			onClick={onToggle}
		/>
	);
}

interface QuickViewProps {
	dir: "ltr" | "rtl";
	title: string;
	backLabel: string;
	onBack: () => void;
	/** Controls at the end of the header. */
	actions?: ReactNode;
	children: ReactNode;
}

/** A list that takes over the notch's whole home panel, like Windows' quick settings. */
export function QuickView({ dir, title, backLabel, onBack, actions, children }: QuickViewProps) {
	return (
		<div
			className="command-center-content-minimal quick q-view"
			dir={dir}
			onClick={(e) => e.stopPropagation()}
		>
			<div className="q-head">
				<QuickIconButton label={backLabel} onClick={onBack}>
					<ChevronLeft className="q-flip" aria-hidden="true" />
				</QuickIconButton>
				<h2>{title}</h2>
				{actions}
			</div>
			{children}
		</div>
	);
}
