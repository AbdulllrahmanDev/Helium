import { AlertTriangle, ArrowUpRight, BadgeCheck, Keyboard } from "lucide-react";
import { useI18n } from "../i18n";
import {
	detectShortcutConflicts,
	normalizeShortcut,
	type ShortcutEntry
} from "./shortcutsUtils";
import type { SettingsTab } from "./types";

interface ShortcutsTabProps {
	entries: ShortcutEntry[];
	onNavigateTab: (tab: SettingsTab) => void;
}

export function ShortcutsTab({ entries, onNavigateTab }: ShortcutsTabProps) {
	const { t } = useI18n();
	const st = t.shortcutsTab;
	const conflicts = detectShortcutConflicts(entries);
	const conflictCount = conflicts.size;

	return (
		<>
			<div className="settings-section-title">{st.title}</div>
			<div className="shortcuts-subtitle">{st.subtitle}</div>

			<div
				className={`shortcuts-status-banner ${conflictCount > 0 ? "has-conflict" : "is-clean"}`}
			>
				{conflictCount > 0 ? (
					<AlertTriangle size={15} strokeWidth={2} />
				) : (
					<BadgeCheck size={16} strokeWidth={1.9} />
				)}
				<span>
					{conflictCount > 0 ? st.conflictsFound(conflictCount) : st.noConflicts}
				</span>
			</div>

			<div className="settings-group">
				{entries.map((entry, idx) => {
					const norm = normalizeShortcut(entry.combo);
					const isConflicting =
						entry.enabled && norm !== "" && conflicts.has(norm);
					return (
						<div key={entry.id}>
							{idx > 0 && <div className="setting-divider" />}
							<div
								className={`setting-row shortcut-row ${isConflicting ? "is-conflicting" : ""}`}
							>
								<div className="setting-icon-bg">
									<Keyboard size={14} strokeWidth={1.75} />
								</div>
								<div className="setting-info">
									<div className="setting-label">
										<span>{entry.label}</span>
										<span className="shortcut-cat-pill">{entry.category}</span>
										{isConflicting && (
											<span className="shortcut-conflict-pill">
												{st.conflictBadge}
											</span>
										)}
									</div>
								</div>
								<div className="shortcut-row-actions">
									<kbd className="shortcut-kbd" dir="ltr">
										{entry.combo || "—"}
									</kbd>
									<span
										className={`shortcut-state-icon ${entry.enabled ? "is-active" : "is-disabled"}`}
										title={entry.enabled ? st.active : st.disabled}
										aria-label={entry.enabled ? st.active : st.disabled}
									>
										{entry.enabled ? (
											<BadgeCheck size={15} strokeWidth={1.9} />
										) : (
											"—"
										)}
									</span>
									<button
										type="button"
										className="shortcut-jump-btn"
										onClick={() => onNavigateTab(entry.tab)}
										title={st.goToSetting}
										aria-label={st.goToSetting}
									>
										<ArrowUpRight size={13} strokeWidth={2} />
									</button>
								</div>
							</div>
						</div>
					);
				})}
			</div>
		</>
	);
}
