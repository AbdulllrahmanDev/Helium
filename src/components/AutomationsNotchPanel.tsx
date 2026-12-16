import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Play, Settings2, Workflow } from "lucide-react";
import { useI18n } from "../i18n";
import type { AutomationsSnapshot } from "../types/automations";
import "./AutomationsNotchPanel.css";

interface AutomationsNotchPanelProps {
	lang?: string;
	onPinChange?: (pinned: boolean) => void;
}

export function AutomationsNotchPanel({ lang: langProp }: AutomationsNotchPanelProps) {
	const { lang: i18nLang } = useI18n();
	const isAr = (langProp ?? i18nLang) === "ar";
	const [snapshot, setSnapshot] = useState<AutomationsSnapshot>({ rules: [], runs: [] });
	const [runningId, setRunningId] = useState<string | null>(null);

	useEffect(() => {
		invoke<AutomationsSnapshot>("automations_get_snapshot")
			.then(setSnapshot)
			.catch(() => {});
		let unlisten: (() => void) | undefined;
		listen<AutomationsSnapshot>("automations-updated", (ev) => {
			if (ev.payload) setSnapshot(ev.payload);
		})
			.then((fn) => {
				unlisten = fn;
			})
			.catch(() => {});
		return () => {
			unlisten?.();
		};
	}, []);

	const handleRunNow = async (ruleId: string) => {
		setRunningId(ruleId);
		try {
			await invoke("automations_run_now", { ruleId });
		} catch {}
		setRunningId(null);
	};

	const formatTrigger = (kind: string) => {
		if (!isAr) return kind.replace(/_/g, " ");
		switch (kind) {
			case "manual":
				return "يدوي";
			case "app_focused":
				return "عند فتح برنامج";
			case "app_closed":
				return "عند إغلاق برنامج";
			case "daily":
				return "مجدول يومياً";
			case "startup":
				return "عند بدء التشغيل";
			case "interval":
				return "كل فترة زمنية";
			case "power_plugged":
				return "توصيل الشاحن";
			case "power_unplugged":
				return "فصل الشاحن";
			case "idle":
				return "خمول الجهاز";
			case "low_battery":
				return "انخفاض البطارية";
			case "prayer_time":
				return "وقت الصلاة";
			case "pomodoro_start":
				return "بدء التركيز";
			case "pomodoro_complete":
				return "انتهاء التركيز";
			default:
				return kind;
		}
	};

	return (
		<div className="notch-automations-panel" dir={isAr ? "rtl" : "ltr"}>
			<div className="notch-automations-header">
				<div className="notch-automations-title">
					<Workflow size={14} />
					<span>{isAr ? "الأتمتة المحلية" : "Local Automations"}</span>
				</div>
				<button
					type="button"
					className="notch-auto-icon-btn"
					onClick={() => void invoke("automations_open_settings")}
					title={isAr ? "فتح إعدادات الأتمتة" : "Open Automations Settings"}
				>
					<Settings2 size={13} />
				</button>
			</div>

			{snapshot.rules.length === 0 ? (
				<div className="notch-auto-empty">
					<span>
						{isAr
							? "لا توجد قواعد بعد. أضف قاعدة من الإعدادات."
							: "No rules yet. Add one in Settings."}
					</span>
					<button
						type="button"
						className="notch-auto-empty-btn"
						onClick={() => void invoke("automations_open_settings")}
					>
						<Settings2 size={12} />
						<span>{isAr ? "فتح الإعدادات" : "Open Settings"}</span>
					</button>
				</div>
			) : (
				<div className="notch-auto-tasks">
					{snapshot.rules.slice(0, 5).map((rule) => (
						<div key={rule.id} className="notch-auto-task-row">
							<div className="notch-auto-task-info">
								<span className="notch-auto-task-name">{rule.name}</span>
								<span className="notch-auto-task-meta">
									{formatTrigger(rule.trigger.kind)}
									{rule.last_run_summary ? ` · ${rule.last_run_summary}` : ""}
								</span>
							</div>
							<button
								type="button"
								className="notch-auto-run-btn"
								disabled={runningId === rule.id}
								onClick={() => void handleRunNow(rule.id)}
								title={isAr ? "تشغيل الآن" : "Run now"}
							>
								<Play size={11} />
							</button>
						</div>
					))}
				</div>
			)}
		</div>
	);
}
