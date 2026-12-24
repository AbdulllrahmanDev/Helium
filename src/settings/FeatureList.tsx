import { ChevronRight } from "lucide-react";
import { NavTile } from "./NavTile";
import type { SettingsTab } from "./types";

export interface FeatureItem {
	id: SettingsTab;
	label: string;
	desc: string;
	enabled?: boolean;
	onToggle?: () => void;
}

/** Rows that open a feature's page, with its on/off switch right there. */
export function FeatureList({ items, onOpen }: { items: FeatureItem[]; onOpen: (id: SettingsTab) => void }) {
	return (
		<div className="setting-group feature-list">
			{items.map((item) => (
				<div key={item.id} className="feature-row">
					<button type="button" className="feature-open" onClick={() => onOpen(item.id)}>
						<NavTile page={item.id} />
						<span className="setting-info">
							<span className="setting-label">{item.label}</span>
							<span className="setting-desc">{item.desc}</span>
						</span>
						<ChevronRight size={15} strokeWidth={1.8} className="feature-chevron" aria-hidden="true" />
					</button>
					{item.onToggle && (
						<label className="toggle-switch">
							<input type="checkbox" checked={item.enabled} onChange={item.onToggle} aria-label={item.label} />
							<span className="slider"></span>
						</label>
					)}
				</div>
			))}
		</div>
	);
}
