import { motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { Check, Copy, X } from "lucide-react";
import { useI18n } from "../../i18n";
import type { NotchTranslationState } from "../types";

export interface NotchTranslatorCardProps {
	notchTranslation: NotchTranslationState;
	notchTranslationCopied: boolean;
	setNotchTranslationCopied: (copied: boolean) => void;
	notchTranslationRemainingPct: number;
	dismissNotchTranslation: () => void;
}

export function NotchTranslatorCard({
	notchTranslation,
	notchTranslationCopied,
	setNotchTranslationCopied,
	notchTranslationRemainingPct,
	dismissNotchTranslation
}: NotchTranslatorCardProps) {
	const { t } = useI18n();

	return (
		<motion.div
			key="translator-notch-view"
			className={`translator-notch-content ${notchTranslation.error ? "is-error" : ""}`}
			dir="rtl"
			onClick={(e) => e.stopPropagation()}
			initial={{ opacity: 0, y: -4 }}
			animate={{ opacity: 1, y: 0 }}
			exit={{
				opacity: 0,
				filter: "blur(4px)",
				transition: { duration: 0.1 }
			}}
			transition={{ type: "spring", stiffness: 420, damping: 32 }}
		>
			{notchTranslation.status === "loading" ? (
				<div className="translator-notch-loading">
					<span className="translator-notch-spinner" />
					<span>{notchTranslation.title}</span>
				</div>
			) : (
				<>
					<div
						className={`translator-notch-body ${notchTranslation.error ? "error" : ""}`}
						style={{ fontSize: `${notchTranslation.fontSize}px` }}
						dir="auto"
					>
						{notchTranslation.text}
					</div>
					<div className="translator-notch-footer">
						<div className="translator-notch-title-wrap">
							<span className="translator-notch-dot" />
							<span className="translator-notch-title">{notchTranslation.title}</span>
						</div>
						<div className="translator-notch-actions">
							<button
								type="button"
								className="translator-notch-ghost-btn"
								onClick={dismissNotchTranslation}
								title={t.common.dismiss}
								aria-label={t.common.dismiss}
							>
								<X size={13} strokeWidth={2.2} />
							</button>
							<button
								type="button"
								className={`translator-notch-copy-btn ${notchTranslationCopied ? "copied" : ""}`}
								onClick={() => {
									if (!notchTranslation.text) return;
									invoke("translator_copy_text", { text: notchTranslation.text }).catch(() => {});
									setNotchTranslationCopied(true);
									window.setTimeout(() => setNotchTranslationCopied(false), 1600);
								}}
							>
								{notchTranslationCopied ? <Check size={12} strokeWidth={2.5} /> : <Copy size={11} />}
								<span>{notchTranslationCopied ? "تم النسخ" : "نسخ"}</span>
							</button>
						</div>
					</div>
					<div className="translator-notch-progress">
						<div
							className="translator-notch-progress-fill"
							style={{ width: `${notchTranslationRemainingPct}%` }}
						/>
					</div>
				</>
			)}
		</motion.div>
	);
}
