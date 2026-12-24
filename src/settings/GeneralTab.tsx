import { useState } from "react";
import { Power, Download, Clock, BatteryWarning, RefreshCw, RotateCcw, LogOut, Languages, Keyboard } from "lucide-react";
import { SettingRow } from "./SettingRow";
import { SettingsSlider } from "./SettingsSlider";
import { HotkeyRecorder } from "./HotkeyRecorder";
import { AppRulesSection } from "./AppRulesSection";
import { useI18n, type AppLanguage } from "../i18n";

const LANGUAGES: AppLanguage[] = ["en", "ar"];

interface GeneralTabProps {
	autostart: boolean;
	toggleAutostart: () => void;
	timeFormat24h: boolean;
	toggleTimeFormat24h: () => void;
	showUpdateIndicator: boolean;
	toggleUpdateIndicator: () => void;
	lowBatteryThreshold: number;
	handleThresholdChange: (val: number) => void;
	openSettingsHotkey: string;
	onOpenSettingsHotkeyChange: (combo: string) => void;
	appRulesJson: string;
	onAppRulesChange: (val: string) => void;
	restartHelium: () => void;
	resetToDefaults: () => void;
	quitHelium: () => void;
}

export function GeneralTab({
	autostart,
	toggleAutostart,
	timeFormat24h,
	toggleTimeFormat24h,
	showUpdateIndicator,
	toggleUpdateIndicator,
	lowBatteryThreshold,
	handleThresholdChange,
	openSettingsHotkey,
	onOpenSettingsHotkeyChange,
	appRulesJson,
	onAppRulesChange,
	restartHelium,
	resetToDefaults,
	quitHelium
}: GeneralTabProps) {
	const { lang, setLanguage, t } = useI18n();
	const g = t.general;
	const [recordingHotkey, setRecordingHotkey] = useState(false);

	return (
		<>
			<div className="setting-group-label">{g.systemGroup}</div>
			<div className="setting-group">
				<SettingRow icon={Languages} label={g.languageLabel} desc={g.languageDesc}>
					<div className="tr-segmented" role="group" aria-label={g.languageLabel}>
						{LANGUAGES.map((id) => (
							<button
								key={id}
								type="button"
								className={`tr-seg-btn ${lang === id ? "active" : ""}`}
								aria-pressed={lang === id}
								onClick={() => setLanguage(id)}
							>
								{id === "en" ? g.langEnglish : g.langArabic}
							</button>
						))}
					</div>
				</SettingRow>

				<SettingRow icon={Power} label={g.launchAtLogin} desc={g.launchAtLoginDesc}>
					<label className="toggle-switch">
						<input type="checkbox" checked={autostart} onChange={toggleAutostart} />
						<span className="slider"></span>
					</label>
				</SettingRow>

				<SettingRow
					icon={Download}
					label={g.updateIndicator}
					desc={g.updateIndicatorDesc}
				>
					<label className="toggle-switch">
						<input type="checkbox" checked={showUpdateIndicator} onChange={toggleUpdateIndicator} />
						<span className="slider"></span>
					</label>
				</SettingRow>

				<SettingRow icon={Clock} label={g.timeFormat24h} desc={g.timeFormat24hDesc}>
					<label className="toggle-switch">
						<input type="checkbox" checked={timeFormat24h} onChange={toggleTimeFormat24h} />
						<span className="slider"></span>
					</label>
				</SettingRow>

				<SettingRow
					icon={Keyboard}
					label={g.openSettingsHotkey}
					desc={g.openSettingsHotkeyDesc}
				>
					<HotkeyRecorder
						value={openSettingsHotkey}
						recording={recordingHotkey}
						onStart={() => setRecordingHotkey(true)}
						onCancel={() => setRecordingHotkey(false)}
						onSave={(combo) => {
							onOpenSettingsHotkeyChange(combo);
							setRecordingHotkey(false);
						}}
					/>
				</SettingRow>

				<SettingRow
					icon={BatteryWarning}
					label={g.lowBatteryAlert}
					desc={g.lowBatteryAlertDesc(lowBatteryThreshold)}
					divider={false}
				>
					<SettingsSlider
						min={5}
						max={50}
						step={5}
						value={lowBatteryThreshold}
						onChange={handleThresholdChange}
						formatValue={(v) => `${Math.round(v)}%`}
						ariaLabel={g.lowBatteryAlert}
					/>
				</SettingRow>
			</div>

			<AppRulesSection appRulesJson={appRulesJson} onChange={onAppRulesChange} />

			<div className="setting-group-label">{g.appGroup}</div>
			<div className="setting-group">
				<SettingRow
					icon={RotateCcw}
					label={g.resetToDefaults}
					desc={g.resetToDefaultsDesc}
					action
					danger
					onClick={resetToDefaults}
				/>
				<SettingRow
					icon={RefreshCw}
					label={g.restartHelium}
					desc={g.restartHeliumDesc}
					action
					onClick={restartHelium}
				/>
				<SettingRow
					icon={LogOut}
					label={g.quitHelium}
					desc={g.quitHeliumDesc}
					action
					danger
					onClick={quitHelium}
					divider={false}
				/>
			</div>
		</>
	);
}
