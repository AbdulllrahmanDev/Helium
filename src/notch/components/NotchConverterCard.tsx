import { motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { AlertCircle, CheckCircle2, FolderOpen, X } from "lucide-react";
import { useI18n } from "../../i18n";
import { converterBaseName, type NotchConverterToastState } from "../types";

export interface NotchConverterCardProps {
	dir: "ltr" | "rtl";
	notchConverterToast: NotchConverterToastState;
	dismissNotchConverterToast: () => void;
}

export function NotchConverterCard({
	dir,
	notchConverterToast,
	dismissNotchConverterToast
}: NotchConverterCardProps) {
	const { t } = useI18n();
	const nu = t.notchUi;

	return (
		<motion.div
			key="converter-notch-view"
			className={`converter-notch-content is-${notchConverterToast.status} ${
				notchConverterToast.status === "completed" &&
				notchConverterToast.outputs.length > 0
					? "is-clickable"
					: ""
			}`}
			dir={dir}
			onClick={(e) => {
				e.stopPropagation();
				if (
					notchConverterToast.status === "completed" &&
					notchConverterToast.outputs.length > 0
				) {
					invoke("converter_open_output", {
						path: notchConverterToast.outputs[0]
					}).catch(() => {});
					dismissNotchConverterToast();
				}
			}}
			initial={{ opacity: 0, y: -4 }}
			animate={{ opacity: 1, y: 0 }}
			exit={{
				opacity: 0,
				filter: "blur(4px)",
				transition: { duration: 0.1 }
			}}
			transition={{ type: "spring", stiffness: 420, damping: 32 }}
		>
			<div className="converter-notch-row">
				<div className={`converter-notch-badge is-${notchConverterToast.status}`}>
					{notchConverterToast.status === "completed" ? (
						<CheckCircle2 size={15} strokeWidth={2.2} />
					) : (
						<AlertCircle size={15} strokeWidth={2.2} />
					)}
				</div>

				<div className="converter-notch-meta">
					<div className="converter-notch-title-row">
						<span className="converter-notch-title">
							{notchConverterToast.status === "completed" ? nu.converterDone : nu.converterFailed}
						</span>
						{notchConverterToast.targetLabel && (
							<span className="converter-notch-format-pill" dir="ltr">
								{notchConverterToast.targetLabel}
							</span>
						)}
					</div>
					<div className="converter-notch-sub" dir="auto">
						{notchConverterToast.status === "completed"
							? notchConverterToast.outputs.length > 1
								? nu.converterFilesReady(notchConverterToast.outputs.length)
								: converterBaseName(
										notchConverterToast.outputs[0] ?? notchConverterToast.inputs[0] ?? ""
									) || nu.converterFilesReady(1)
							: notchConverterToast.error ||
								converterBaseName(notchConverterToast.inputs[0] ?? "")}
					</div>
				</div>

				<div className="converter-notch-actions">
					{notchConverterToast.status === "completed" &&
						notchConverterToast.outputs.length > 0 && (
							<>
								<button
									type="button"
									className="converter-notch-open-btn"
									onClick={(e) => {
										e.stopPropagation();
										invoke("converter_open_output", {
											path: notchConverterToast.outputs[0]
										}).catch(() => {});
										dismissNotchConverterToast();
									}}
									title={nu.converterOpen}
								>
									<span>{nu.converterOpen}</span>
								</button>
								<button
									type="button"
									className="converter-notch-ghost-btn"
									onClick={(e) => {
										e.stopPropagation();
										invoke("converter_open_output", {
											path: notchConverterToast.outputs[0],
											revealInFolder: true
										}).catch(() => {});
										dismissNotchConverterToast();
									}}
									title={nu.converterReveal}
									aria-label={nu.converterReveal}
								>
									<FolderOpen size={13} strokeWidth={2} />
								</button>
							</>
						)}
					<button
						type="button"
						className="converter-notch-ghost-btn"
						onClick={(e) => {
							e.stopPropagation();
							dismissNotchConverterToast();
						}}
						title={t.common.dismiss}
						aria-label={t.common.dismiss}
					>
						<X size={13} strokeWidth={2.2} />
					</button>
				</div>
			</div>
		</motion.div>
	);
}
