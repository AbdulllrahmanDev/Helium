import { useState, type RefObject } from "react";
import { motion } from "framer-motion";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useI18n } from "../../i18n";
import { formatTimerDigits } from "../types";
import { RollDigit } from "./NotchAtoms";

export interface NotchCalendarTimerPanelProps {
	dir: "ltr" | "rtl";
	timerState: "idle" | "running" | "paused" | "finished";
	isEditingTimer: boolean;
	isTimerFinished: boolean;
	isTimerRunning: boolean;
	timerEndTime: string | null;
	timerEditValid: boolean;
	beginTimerEdit: () => void;
	minuteDigitItems: Array<{ digit: string; key: string }>;
	secondDigitItems: Array<{ digit: string; key: string }>;
	clockCompact: boolean;
	timerInputRef: RefObject<HTMLInputElement | null>;
	timerEditDigits: string;
	setTimerEditDigits: (digits: string) => void;
	commitTimerEdit: (startAfter: boolean) => void;
	handlePrimaryTimerAction: () => void;
	primaryTimerLabel: string;
	resetTimer: () => void;
	timerSeconds: number;
	startTimer: (seconds: number) => void;
	lastDurationSeconds: number;
}

export function NotchCalendarTimerPanel({
	dir,
	timerState,
	isEditingTimer,
	isTimerFinished,
	isTimerRunning,
	timerEndTime,
	timerEditValid,
	beginTimerEdit,
	minuteDigitItems,
	secondDigitItems,
	clockCompact,
	timerInputRef,
	timerEditDigits,
	setTimerEditDigits,
	commitTimerEdit,
	handlePrimaryTimerAction,
	primaryTimerLabel,
	resetTimer,
	timerSeconds,
	startTimer,
	lastDurationSeconds
}: NotchCalendarTimerPanelProps) {
	const { t } = useI18n();
	const nu = t.notchUi;

	return (
		<motion.div
			className="calendar-timer-content split-view"
			dir={dir}
			onClick={(e) => e.stopPropagation()} /* Block mode switches when clicking inside */
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.1 } }}
			transition={{ type: "spring", stiffness: 400, damping: 30 }}
		>
			<div className="calendar-column">
				<Calendar />
			</div>

			<div className="timer-column">
				<div className={`timer-section-new state-${timerState}`}>
					<div className="timer-main">
						<div className="timer-status">
							{isEditingTimer
								? nu.timerSetDuration
								: isTimerFinished
									? nu.timerTimesUp
									: timerEndTime
										? timerState === "paused"
											? nu.timerPausedEnds(timerEndTime)
											: nu.timerEnds(timerEndTime)
										: nu.timerClickToEdit}
						</div>

						<div className={`timer-clock-row ${isEditingTimer ? "editing" : ""}`}>
							<div
								className={`timer-clock ${isEditingTimer && !timerEditValid ? "invalid" : ""}`}
								onClick={beginTimerEdit}
								title={isTimerRunning ? undefined : nu.timerClickToEdit}
							>
								{minuteDigitItems.map(({ digit, key }) => (
									<RollDigit key={key} value={digit} compact={clockCompact} />
								))}
								<span className="timer-colon">:</span>
								{secondDigitItems.map(({ digit, key }) => (
									<RollDigit key={key} value={digit} compact={clockCompact} />
								))}
							</div>
							<span className="timer-edit-underline" aria-hidden="true" />
							{isEditingTimer && (
								<input
									ref={timerInputRef}
									className="timer-edit-input"
									type="text"
									inputMode="numeric"
									aria-label={nu.timerAriaLabel}
									value={formatTimerDigits(timerEditDigits)}
									onChange={(e) =>
										setTimerEditDigits(e.target.value.replace(/\D/g, "").slice(0, 5))
									}
									onKeyDown={(e) => {
										if (e.key === "Enter") commitTimerEdit(true);
									}}
									onBlur={() => commitTimerEdit(false)}
									onWheel={(e) => e.stopPropagation()}
								/>
							)}
						</div>
					</div>

					<div className="timer-controls-row">
						<span className="timer-controls-spacer" aria-hidden="true" />
						<button
							onClick={handlePrimaryTimerAction}
							onMouseDown={(e) => e.preventDefault()}
							className="timer-btn-play"
							title={primaryTimerLabel}
						>
							{isTimerRunning ? (
								<Pause size={14} strokeWidth={2} fill="currentColor" />
							) : (
								<Play size={14} strokeWidth={2} fill="currentColor" />
							)}
							<span>{primaryTimerLabel}</span>
						</button>
						<button
							onClick={resetTimer}
							className="timer-btn-reset"
							disabled={timerSeconds === 0 && !isTimerFinished}
							title={nu.timerReset}
						>
							<RotateCcw size={14} strokeWidth={2.5} />
						</button>
					</div>

					<div className="timer-preset-group">
						{[5, 15, 25, 50].map((mins) => (
							<button
								key={mins}
								onClick={() => startTimer(mins * 60)}
								className={`timer-preset-segment ${lastDurationSeconds === mins * 60 && !isTimerFinished ? "active" : ""}`}
							>
								{mins}m
							</button>
						))}
					</div>
				</div>
			</div>
		</motion.div>
	);
}

function Calendar() {
	const { t, lang } = useI18n();
	const [date] = useState(new Date());

	const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
	const firstDayOfMonth = (year: number, month: number) => new Date(year, month, 1).getDay();

	const currentMonth = date.getMonth();
	const currentYear = date.getFullYear();
	const monthName = date.toLocaleString(lang === "ar" ? "ar-EG" : "en-US", { month: "long" });

	const totalDays = daysInMonth(currentYear, currentMonth);
	const startDay = firstDayOfMonth(currentYear, currentMonth);
	const days = [];

	// Padding for start of month
	for (let i = 0; i < startDay; i++) {
		days.push(<div key={`empty-${i}`} className="calendar-day empty" />);
	}

	// Actual days
	const today = new Date().getDate();
	const isCurrentMonth =
		new Date().getMonth() === currentMonth && new Date().getFullYear() === currentYear;

	for (let i = 1; i <= totalDays; i++) {
		days.push(
			<div key={i} className={`calendar-day ${isCurrentMonth && i === today ? "today" : ""}`}>
				{i}
			</div>
		);
	}

	return (
		<div className="calendar-container">
			<div className="calendar-header">
				<span className="month-year">
					{monthName} {currentYear}
				</span>
			</div>
			<div className="calendar-grid">
				{t.notchUi.calendarWeekdays.map((d, i) => (
					<div key={`${d}-${i}`} className="day-name">
						{d}
					</div>
				))}
				{days}
			</div>
		</div>
	);
}
