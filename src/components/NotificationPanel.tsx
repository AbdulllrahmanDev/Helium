import { Fragment, useCallback, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import { BellOff, Settings, X } from "lucide-react";
import { useI18n } from "../i18n";
import { settingsStore, useSetting } from "../settings/settingsStore";
import type {
	WindowsNotificationAction,
	WindowsNotificationItem
} from "../notch/hooks/useWindowsNotifications";
import { formatNotificationRelativeTime } from "../notch/components/NotchNotificationBanner";
import { QuickIconButton, QuickView } from "./QuickView";

interface NotificationPanelProps {
	onBack: () => void;
	openSettingsWindow: () => void;
	notificationsEnabled: boolean;
	notificationsSilent: boolean;
	onToggleSilent: () => void;
	notifications: WindowsNotificationItem[];
	onDismissNotification: (id: number) => void;
	onClearAllNotifications: () => void;
	onActivateNotification: (item: WindowsNotificationItem, action?: WindowsNotificationAction) => void;
}

export function NotificationPanel({
	onBack,
	openSettingsWindow,
	notificationsEnabled,
	notificationsSilent,
	onToggleSilent,
	notifications,
	onDismissNotification,
	onClearAllNotifications,
	onActivateNotification
}: NotificationPanelProps) {
	const { t, dir } = useI18n();
	const n = t.quickPanels.notifications;
	const mutedAppsJson = useSetting("helium-notifications-muted-apps");

	const mutedApps = useMemo(() => {
		try {
			const parsed = JSON.parse(mutedAppsJson);
			return Array.isArray(parsed)
				? parsed.map((s) => String(s).trim().toLowerCase()).filter(Boolean)
				: [];
		} catch {
			return [] as string[];
		}
	}, [mutedAppsJson]);

	const mutedSet = useMemo(() => new Set(mutedApps), [mutedApps]);

	const toggleMuteApp = useCallback(
		(appName: string) => {
			const norm = appName.trim().toLowerCase();
			if (!norm) return;
			const next = mutedSet.has(norm)
				? mutedApps.filter((a) => a !== norm)
				: [...mutedApps, norm];
			const serialized = JSON.stringify(next);
			try {
				localStorage.setItem("helium-notifications-muted-apps", serialized);
			} catch {}
			settingsStore.setLocal("helium-notifications-muted-apps", serialized);
			invoke("save_setting", {
				key: "helium-notifications-muted-apps",
				value: serialized
			}).catch(() => {});
		},
		[mutedApps, mutedSet]
	);

	const groupedNotifications = useMemo(() => {
		const map = new Map<string, WindowsNotificationItem[]>();
		for (const item of notifications) {
			const key = item.appName || "App";
			const list = map.get(key);
			if (list) list.push(item);
			else map.set(key, [item]);
		}
		return Array.from(map.entries()).map(([appName, items]) => ({ appName, items }));
	}, [notifications]);

	return (
		<QuickView
			dir={dir}
			title={n.title}
			backLabel={t.quickPanels.backToControls}
			onBack={onBack}
			actions={
				<>
					{notificationsEnabled && (
						<QuickIconButton
							label={n.silentMode}
							pressed={notificationsSilent}
							onClick={onToggleSilent}
						>
							<BellOff aria-hidden="true" />
						</QuickIconButton>
					)}
					<QuickIconButton label={n.moreSettings} onClick={openSettingsWindow}>
						<Settings aria-hidden="true" />
					</QuickIconButton>
					{notificationsEnabled && notifications.length > 0 && (
						<button type="button" className="q-btn" onClick={onClearAllNotifications}>
							{n.clearAll}
						</button>
					)}
				</>
			}
		>
			{!notificationsEnabled || notifications.length === 0 ? (
				<p className="q-none">{notificationsEnabled ? n.noNotifications : n.offState}</p>
			) : (
				<div className="q-list">
					{groupedNotifications.map(({ appName, items }) => {
						const muted = mutedSet.has(appName.trim().toLowerCase());
						return (
							<Fragment key={appName}>
								<h3>
									<i aria-hidden="true">{(appName.trim()[0] || "?").toUpperCase()}</i>
									<bdi>{appName}</bdi>
									<QuickIconButton
										label={`${muted ? n.unmuteApp : n.muteApp}: ${appName}`}
										pressed={muted}
										onClick={() => toggleMuteApp(appName)}
									>
										<BellOff aria-hidden="true" />
									</QuickIconButton>
								</h3>
								<ul>
									{items.map((item) => (
										<li key={item.id} className="q-row">
											<button
												type="button"
												className="q-rm"
												onClick={() => onActivateNotification(item)}
											>
												<span className="q-txt">
													<b>
														<bdi>{item.title}</bdi>
													</b>
													{item.body && (
														<span title={item.body}>
															<bdi>{item.body}</bdi>
														</span>
													)}
												</span>
												<span className="q-ago">
													{formatNotificationRelativeTime(item.arrivalTimeMs, n)}
												</span>
											</button>
											<QuickIconButton
												label={`${n.dismiss}: ${item.title}`}
												onClick={() => onDismissNotification(item.id)}
											>
												<X aria-hidden="true" />
											</QuickIconButton>
											{item.actions.length > 0 && (
												<div className="q-more-row">
													{item.actions.slice(0, 3).map((action, i) => (
														<button
															key={i}
															type="button"
															className="q-btn"
															dir="auto"
															onClick={() => onActivateNotification(item, action)}
														>
															{action.label}
														</button>
													))}
												</div>
											)}
										</li>
									))}
								</ul>
							</Fragment>
						);
					})}
				</div>
			)}
		</QuickView>
	);
}
