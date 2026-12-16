export interface LocalModelCatalogEntry {
	id: string;
	name: string;
	filename: string;
	approx_mb: number;
	min_ram_gb: number;
	recommended_ram_gb: number;
	tier: "light" | "balanced" | "smart" | "pro";
	arabic_quality: string;
	summary_en: string;
	summary_ar: string;
	downloaded: boolean;
	active: boolean;
}

export type AutomationTrigger =
	| { kind: "manual" }
	| { kind: "app_focused"; exe: string }
	| { kind: "app_closed"; exe: string }
	| { kind: "daily"; time_hhmm: string; weekdays: number[] }
	| { kind: "startup" }
	| { kind: "interval"; every_minutes: number }
	| { kind: "power_plugged" }
	| { kind: "power_unplugged" }
	| { kind: "idle"; minutes: number }
	| { kind: "pomodoro_start" }
	| { kind: "pomodoro_complete" }
	| { kind: "low_battery" }
	| { kind: "prayer_time" };

export type AutomationAction =
	| { kind: "set_volume"; percent: number }
	| { kind: "set_brightness"; percent: number }
	| { kind: "set_night_light"; percent: number }
	| { kind: "set_keep_awake"; enabled: boolean }
	| { kind: "set_dnd"; enabled: boolean }
	| { kind: "notify_notch"; title: string; message: string }
	| { kind: "open_url"; url: string }
	| { kind: "webhook_post"; url: string }
	| { kind: "launch_app"; path: string; name: string }
	| { kind: "open_folder"; path: string }
	| { kind: "media_play_pause" }
	| { kind: "clear_clipboard" };

export interface LocalAutomationRule {
	id: string;
	name: string;
	enabled: boolean;
	cooldown_secs: number;
	trigger: AutomationTrigger;
	actions: AutomationAction[];
	created_at: number;
	updated_at: number;
	last_run_at: number | null;
	last_run_status: "success" | "error" | null;
	last_run_summary: string | null;
}

export interface AutomationRunLog {
	id: string;
	rule_id: string;
	rule_name: string;
	trigger: string;
	status: "success" | "error";
	summary: string;
	created_at: number;
}

export interface AutomationsSnapshot {
	rules: LocalAutomationRule[];
	runs: AutomationRunLog[];
}
