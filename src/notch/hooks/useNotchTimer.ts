import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useI18n } from "../../i18n";
import {
	formatTimerDigits,
	getTimerChimeCtx,
	playTimerChime,
	timerDigitsToSeconds,
	timerSecondsToDigits
} from "../types";

export interface UseNotchTimerOptions {
	timeFormat24h: boolean;
	settingsTimerSoundEnabled: boolean;
	settingsTimerAutoDnd: boolean;
	notificationsSilent: boolean;
	setNotificationsSilentValue: (silent: boolean) => void;
	notchMode: string;
	triggerEventPeek: (durationMs?: number) => void;
}

export function useNotchTimer({
	timeFormat24h,
	settingsTimerSoundEnabled,
	settingsTimerAutoDnd,
	notificationsSilent,
	setNotificationsSilentValue,
	notchMode,
	triggerEventPeek
}: UseNotchTimerOptions) {
	const { t, lang } = useI18n();
	const nu = t.notchUi;

	const [timerSeconds, setTimerSeconds] = useState(0);
	const [isTimerRunning, setIsTimerRunning] = useState(false);
	const [isTimerFinished, setIsTimerFinished] = useState(false);
	const [isEditingTimer, setIsEditingTimer] = useState(false);
	const [timerEditDigits, setTimerEditDigits] = useState("");
	const [lastDurationSeconds, setLastDurationSeconds] = useState(() => {
		const stored = parseInt(localStorage.getItem("zenith-timer-last-duration") || "", 10);
		return Number.isFinite(stored) && stored > 0 ? stored : 25 * 60;
	});
	const timerInputRef = useRef<HTMLInputElement>(null);
	const timerEditActiveRef = useRef(false);
	const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
	const prevTimerFinishedRef = useRef(false);
	const autoDndEngagedRef = useRef(false);
	const prevSilentBeforeTimerRef = useRef(false);

	const formatTimerTime = (totalSeconds: number) => {
		const mins = Math.floor(Math.abs(totalSeconds) / 60);
		const secs = Math.abs(totalSeconds) % 60;
		return `${mins}:${secs.toString().padStart(2, "0")}`;
	};

	const startTimer = (seconds: number) => {
		// Unlock audio here (user gesture) so the completion chime can play later.
		getTimerChimeCtx();
		timerEditActiveRef.current = false;
		setIsEditingTimer(false);
		setTimerSeconds(seconds);
		setLastDurationSeconds(seconds);
		localStorage.setItem("zenith-timer-last-duration", String(seconds));
		setIsTimerRunning(true);
		setIsTimerFinished(false);
	};

	const resetTimer = () => {
		timerEditActiveRef.current = false;
		setIsEditingTimer(false);
		setIsTimerRunning(false);
		setTimerSeconds(0);
		setIsTimerFinished(false);
	};

	const commitTimerEdit = (start: boolean) => {
		if (!timerEditActiveRef.current) return;
		timerEditActiveRef.current = false;
		setIsEditingTimer(false);
		const total = timerDigitsToSeconds(timerEditDigits);
		if (total === null) return;
		const base = timerSeconds > 0 ? timerSeconds : lastDurationSeconds;
		// A tap that changes nothing (e.g. paused timer) must not reset the state.
		if (!start && total === base) return;
		localStorage.setItem("zenith-timer-last-duration", String(total));
		setLastDurationSeconds(total);
		setTimerSeconds(start ? total : 0);
		setIsTimerRunning(start);
		setIsTimerFinished(false);
		if (start) getTimerChimeCtx();
	};

	// Idle/finished play restarts the last duration; paused play resumes.
	const handlePrimaryTimerAction = () => {
		if (isEditingTimer) {
			commitTimerEdit(true);
		} else if (isTimerRunning) {
			setIsTimerRunning(false);
		} else if (timerSeconds > 0) {
			getTimerChimeCtx();
			setIsTimerRunning(true);
		} else {
			startTimer(lastDurationSeconds);
		}
	};

	// Clicking the big time turns it into a masked editor. Digits fill from the
	// right, so the colon never has to be typed.
	const beginTimerEdit = () => {
		if (isTimerRunning || isEditingTimer) return;
		if (isTimerFinished) resetTimer();
		const base = timerSeconds > 0 ? timerSeconds : lastDurationSeconds;
		setTimerEditDigits(timerSecondsToDigits(base));
		timerEditActiveRef.current = true;
		setIsEditingTimer(true);
	};

	useEffect(() => {
		if (!isEditingTimer) return;
		invoke("set_notch_keyboard_focus", { focused: true }).catch(() => {});
		timerInputRef.current?.focus();
		timerInputRef.current?.select();
		return () => {
			invoke("set_notch_keyboard_focus", { focused: false }).catch(() => {});
		};
	}, [isEditingTimer]);

	const timerEditValid = timerDigitsToSeconds(timerEditDigits) !== null;

	const timerState: "idle" | "running" | "paused" | "finished" = isEditingTimer
		? "idle"
		: isTimerFinished
			? "finished"
			: isTimerRunning
				? "running"
				: timerSeconds > 0
					? "paused"
					: "idle";
	const timerDisplaySeconds =
		timerSeconds > 0 || isTimerFinished ? timerSeconds : lastDurationSeconds;
	const primaryTimerLabel = isTimerRunning
		? nu.timerPause
		: timerSeconds > 0
			? nu.timerResume
			: isTimerFinished
				? nu.timerRestart
				: nu.timerStart;
	const timerEndTime =
		timerSeconds > 0 && !isTimerFinished
			? new Date(Date.now() + timerSeconds * 1000).toLocaleTimeString(lang === "ar" ? "ar-EG" : "en-US", {
					hour: "2-digit",
					minute: "2-digit",
					hour12: !timeFormat24h
				})
			: null;

	// Split the display time into individual flip-clock digits. Keys are counted
	// from the right so existing digits keep their identity when minutes grow
	// from two digits to three. While editing, the same clock renders the digits
	// being typed so the layout never changes.
	const clockText = isEditingTimer
		? formatTimerDigits(timerEditDigits)
		: formatTimerTime(timerDisplaySeconds);
	const [clockMinutesText, clockSecondsText] = clockText.split(":");
	const clockMinutesPadded = clockMinutesText.padStart(2, "0");
	const clockCompact = clockMinutesPadded.length > 2;
	const minuteDigitItems = clockMinutesPadded
		.split("")
		.map((digit, i, arr) => ({ digit, key: `m${arr.length - i}` }));
	const secondDigitItems = clockSecondsText
		.split("")
		.map((digit, i, arr) => ({ digit, key: `s${arr.length - i}` }));

	useEffect(() => {
		if (isTimerRunning && timerSeconds > 0) {
			timerIntervalRef.current = setInterval(() => {
				setTimerSeconds((s) => s - 1);
			}, 1000);
		} else if (isTimerRunning && timerSeconds === 0) {
			setIsTimerRunning(false);
			setIsTimerFinished(true);
		}
		return () => {
			if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
		};
	}, [isTimerRunning, timerSeconds === 0]);

	// Completion moment: chime once, fire event automations, and reveal the notch in peek mode.
	useEffect(() => {
		if (isTimerFinished && !prevTimerFinishedRef.current) {
			if (settingsTimerSoundEnabled) playTimerChime();
			if (notchMode === "peek") triggerEventPeek(6000);
			void invoke("automations_fire_event", { eventKind: "on_pomodoro_complete" }).catch(() => {});
		}
		prevTimerFinishedRef.current = isTimerFinished;
	}, [isTimerFinished, settingsTimerSoundEnabled, notchMode, triggerEventPeek]);

	// Auto Focus / Silent Mode while Pomodoro timer is running.
	useEffect(() => {
		if (settingsTimerAutoDnd && isTimerRunning) {
			if (!autoDndEngagedRef.current) {
				prevSilentBeforeTimerRef.current = notificationsSilent;
				autoDndEngagedRef.current = true;
				if (!notificationsSilent) {
					setNotificationsSilentValue(true);
				}
			}
		} else if (autoDndEngagedRef.current) {
			autoDndEngagedRef.current = false;
			setNotificationsSilentValue(prevSilentBeforeTimerRef.current);
		}
	}, [settingsTimerAutoDnd, isTimerRunning, notificationsSilent, setNotificationsSilentValue]);

	const timerActive = timerSeconds > 0 || isTimerFinished;

	return {
		timerSeconds,
		isTimerRunning,
		isTimerFinished,
		lastDurationSeconds,
		isEditingTimer,
		timerEditDigits,
		setTimerEditDigits,
		timerInputRef,
		timerEditValid,
		timerState,
		timerEndTime,
		minuteDigitItems,
		secondDigitItems,
		clockCompact,
		primaryTimerLabel,
		timerActive,
		startTimer,
		resetTimer,
		handlePrimaryTimerAction,
		beginTimerEdit,
		commitTimerEdit,
		formatTimerTime
	};
}
