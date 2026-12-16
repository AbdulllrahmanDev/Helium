import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AppWindow, Plus, Search, Shield, Trash2, X } from "lucide-react";
import { SettingRow } from "./SettingRow";
import { ZenithSelect } from "../components/ZenithSelect";
import { useI18n } from "../i18n";

export interface AppSuppressionRule {
	exe: string;
	name: string;
	path?: string;
	when: "focused" | "fullscreen";
	disableNotch: boolean;
	disableDock: boolean;
	disableOverlays: boolean;
	disableMouse: boolean;
}

interface InstalledAppItem {
	name: string;
	path: string;
	executable?: string | null;
}

interface AppRulesSectionProps {
	appRulesJson: string;
	onChange: (val: string) => void;
}

function parseRules(raw: string): AppSuppressionRule[] {
	try {
		const parsed = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		return parsed
			.filter((r) => r && typeof r.exe === "string" && r.exe.trim().length > 0)
			.map((r) => ({
				exe: String(r.exe).trim(),
				name: typeof r.name === "string" && r.name.trim() ? r.name.trim() : String(r.exe).trim(),
				path: typeof r.path === "string" && r.path.trim() ? r.path.trim() : undefined,
				when: r.when === "fullscreen" ? "fullscreen" : "focused",
				disableNotch: Boolean(r.disableNotch),
				disableDock: Boolean(r.disableDock),
				disableOverlays: Boolean(r.disableOverlays),
				disableMouse: Boolean(r.disableMouse)
			}));
	} catch {
		return [];
	}
}

function exeFromPath(path: string): string {
	const base = path.trim().split(/[/\\]/).pop() ?? "";
	return base.toLowerCase();
}

export function AppRulesSection({ appRulesJson, onChange }: AppRulesSectionProps) {
	const { t } = useI18n();
	const g = t.general;
	const [pickerOpen, setPickerOpen] = useState(false);
	const [installedApps, setInstalledApps] = useState<InstalledAppItem[]>([]);
	const [loadingApps, setLoadingApps] = useState(false);
	const [search, setSearch] = useState("");
	const [manualExe, setManualExe] = useState("");
	const [appIcons, setAppIcons] = useState<Record<string, string>>({});
	const attemptedIconsRef = useRef<Set<string>>(new Set());

	const rules = useMemo(() => parseRules(appRulesJson), [appRulesJson]);

	useEffect(() => {
		if (!pickerOpen) return;
		let cancelled = false;
		setLoadingApps(true);
		Promise.all([
			invoke<InstalledAppItem[]>("get_active_windows").catch(() => [] as InstalledAppItem[]),
			invoke<InstalledAppItem[]>("get_installed_apps").catch(() => [] as InstalledAppItem[])
		])
			.then(([activeApps, installed]) => {
				if (cancelled) return;
				const seen = new Set<string>();
				const runningList: InstalledAppItem[] = [];
				for (const app of activeApps) {
					const exe = exeFromPath(app.executable || app.path);
					if (!exe || !exe.endsWith(".exe") || exe === "zenith.exe" || seen.has(exe)) continue;
					seen.add(exe);
					runningList.push({ name: app.name || exe, path: app.path, executable: exe });
				}
				runningList.sort((a, b) => a.name.localeCompare(b.name));

				const installedList: InstalledAppItem[] = [];
				for (const app of installed) {
					const exe = exeFromPath(app.executable || app.path);
					if (!exe || !exe.endsWith(".exe") || exe === "zenith.exe" || seen.has(exe)) continue;
					seen.add(exe);
					installedList.push({ name: app.name || exe, path: app.path, executable: exe });
				}
				installedList.sort((a, b) => a.name.localeCompare(b.name));

				setInstalledApps([...runningList, ...installedList]);
			})
			.finally(() => {
				if (!cancelled) setLoadingApps(false);
			});
		return () => {
			cancelled = true;
		};
	}, [pickerOpen]);

	const saveRules = (next: AppSuppressionRule[]) => {
		onChange(JSON.stringify(next));
	};

	const addRule = (exeRaw: string, displayName?: string, appPath?: string) => {
		const exe = exeFromPath(exeRaw);
		if (!exe) return;
		const normalizedExe = exe.endsWith(".exe") ? exe : `${exe}.exe`;
		if (rules.some((r) => r.exe.toLowerCase() === normalizedExe)) {
			setPickerOpen(false);
			setManualExe("");
			setSearch("");
			return;
		}
		const next: AppSuppressionRule[] = [
			...rules,
			{
				exe: normalizedExe,
				name: displayName?.trim() || normalizedExe,
				path: appPath,
				when: "focused",
				disableNotch: false,
				disableDock: false,
				disableOverlays: false,
				disableMouse: false
			}
		];
		saveRules(next);
		setPickerOpen(false);
		setManualExe("");
		setSearch("");
	};

	const updateRule = (exe: string, patch: Partial<AppSuppressionRule>) => {
		const next = rules.map((r) => (r.exe === exe ? { ...r, ...patch } : r));
		saveRules(next);
	};

	const removeRule = (exe: string) => {
		saveRules(rules.filter((r) => r.exe !== exe));
	};

	const filteredApps = useMemo(() => {
		const q = search.trim().toLowerCase();
		const existing = new Set(rules.map((r) => r.exe.toLowerCase()));
		return installedApps.filter((a) => {
			const exe = exeFromPath(a.path);
			if (existing.has(exe)) return false;
			if (!q) return true;
			return a.name.toLowerCase().includes(q) || exe.includes(q);
		});
	}, [installedApps, rules, search]);

	useEffect(() => {
		const targets: Array<{ exe: string; path: string; name: string }> = [];
		for (const app of filteredApps) {
			const exe = exeFromPath(app.path);
			if (exe && !attemptedIconsRef.current.has(exe)) {
				targets.push({ exe, path: app.path, name: app.name });
			}
		}
		for (const rule of rules) {
			const exe = rule.exe.toLowerCase();
			if (rule.path && !attemptedIconsRef.current.has(exe)) {
				targets.push({ exe, path: rule.path, name: rule.name });
			}
		}
		if (targets.length === 0) return;

		let cancelled = false;
		for (const tItem of targets) {
			attemptedIconsRef.current.add(tItem.exe);
		}

		void (async () => {
			for (let i = 0; i < targets.length; i += 10) {
				if (cancelled) return;
				const batch = targets.slice(i, i + 10);
				const updates: Record<string, string> = {};
				await Promise.all(
					batch.map(async (tItem) => {
						try {
							const icon = await invoke<string | null>("get_app_icon", {
								path: tItem.path,
								name: tItem.name,
								hwnd: null
							});
							if (icon) updates[tItem.exe] = icon;
						} catch {}
					})
				);
				if (!cancelled && Object.keys(updates).length > 0) {
					setAppIcons((prev) => ({ ...prev, ...updates }));
				}
			}
		})();

		return () => {
			cancelled = true;
		};
	}, [filteredApps, rules]);

	return (
		<>
			<div className="setting-group-label">{g.appRulesGroup}</div>
			<div className="setting-group">
				<SettingRow
					icon={Shield}
					label={g.appRulesTitle}
					desc={g.appRulesDesc}
					divider={pickerOpen || rules.length > 0}
				>
					<button
						type="button"
						className="settings-btn-detect"
						onClick={() => setPickerOpen((v) => !v)}
					>
						{pickerOpen ? <X size={12} /> : <Plus size={12} />}
						<span>{pickerOpen ? t.common.close : g.appRulesAddBtn}</span>
					</button>
				</SettingRow>

				{pickerOpen && (
					<div className="app-rules-picker">
						<div className="app-rules-manual-row">
							<input
								type="text"
								className="settings-text-input app-rules-input"
								value={manualExe}
								onChange={(e) => setManualExe(e.target.value)}
								placeholder={g.appRulesManualPlaceholder}
								onKeyDown={(e) => {
									if (e.key === "Enter" && manualExe.trim()) {
										e.preventDefault();
										addRule(manualExe);
									}
								}}
							/>
							<button
								type="button"
								className="settings-btn-detect"
								disabled={!manualExe.trim()}
								onClick={() => addRule(manualExe)}
							>
								<span>{g.appRulesManualAdd}</span>
							</button>
						</div>

						<div className="app-rules-search-row">
							<Search size={12} className="app-rules-search-icon" />
							<input
								type="text"
								className="app-rules-search-input"
								value={search}
								onChange={(e) => setSearch(e.target.value)}
								placeholder={g.appRulesSearchPlaceholder}
							/>
						</div>

						<div className="app-rules-app-list">
							{loadingApps ? (
								<div className="app-rules-empty">{t.common.loading}</div>
							) : filteredApps.length === 0 ? (
								<div className="app-rules-empty">{t.settingsWindow.searchNoResults}</div>
							) : (
								filteredApps.map((app) => {
									const exe = exeFromPath(app.path);
									const icon = appIcons[exe];
									return (
										<button
											key={exe}
											type="button"
											className="app-rules-app-item"
											onClick={() => addRule(exe, app.name, app.path)}
										>
											<span className="app-rules-app-main">
												<span className="app-rules-icon">
													{icon ? <img src={icon} alt="" /> : <AppWindow size={14} />}
												</span>
												<span className="app-rules-app-name">{app.name}</span>
											</span>
											<span className="app-rules-app-exe">{exe}</span>
										</button>
									);
								})
							)}
						</div>
					</div>
				)}

				{rules.length === 0 && !pickerOpen && (
					<div className="app-rules-empty-row">{g.appRulesEmpty}</div>
				)}

				{rules.map((rule, idx) => (
					<div
						key={rule.exe}
						className={`app-rules-row ${idx < rules.length - 1 ? "has-divider" : ""}`}
					>
						<div className="app-rules-row-top">
							<div className="app-rules-row-title">
								<span className="app-rules-icon">
									{appIcons[rule.exe.toLowerCase()] ? (
										<img src={appIcons[rule.exe.toLowerCase()]} alt="" />
									) : (
										<AppWindow size={14} />
									)}
								</span>
								<span className="app-rules-row-name">{rule.name}</span>
								{rule.name.toLowerCase() !== rule.exe.toLowerCase() && (
									<span className="app-rules-row-exe">{rule.exe}</span>
								)}
							</div>
							<div className="app-rules-row-controls">
								<ZenithSelect
									className="settings-select"
									value={rule.when}
									onChange={(e) =>
										updateRule(rule.exe, {
											when: e.target.value === "fullscreen" ? "fullscreen" : "focused"
										})
									}
								>
									<option value="focused">{g.appRulesWhenFocused}</option>
									<option value="fullscreen">{g.appRulesWhenFullscreen}</option>
								</ZenithSelect>
								<button
									type="button"
									className="app-rules-remove-btn"
									title={g.appRulesRemove}
									aria-label={g.appRulesRemove}
									onClick={() => removeRule(rule.exe)}
								>
									<Trash2 size={13} />
								</button>
							</div>
						</div>

						<div className="app-rules-chips">
							{(
								[
									["disableNotch", g.appRulesFeatureNotch],
									["disableDock", g.appRulesFeatureDock],
									["disableOverlays", g.appRulesFeatureOverlays],
									["disableMouse", g.appRulesFeatureMouse]
								] as const
							).map(([field, label]) => {
								const isEnabled = !rule[field];
								return (
									<button
										key={field}
										type="button"
										className={`app-rule-chip ${isEnabled ? "is-enabled-feature" : "is-off-feature"}`}
										aria-pressed={isEnabled}
										onClick={() => updateRule(rule.exe, { [field]: isEnabled })}
									>
										{label}
									</button>
								);
							})}
						</div>
					</div>
				))}
			</div>
		</>
	);
}
