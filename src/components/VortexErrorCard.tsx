import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertCircle, Download, Loader2, RotateCcw, Search } from "lucide-react";
import { useI18n } from "../i18n";
import { classifyVortexError, mayNeedToolUpdate } from "../notch/utils/vortexError";

interface VortexErrorCardProps {
	error: string;
	/** Missing when there is nothing to retry. */
	onRetry?: () => void;
	onSearch: () => void;
}

export function VortexErrorCard({ error, onRetry, onSearch }: VortexErrorCardProps) {
	const vp = useI18n().t.vortexPanel;
	const kind = classifyVortexError(error);
	const checkTool = mayNeedToolUpdate(kind);
	const [outdated, setOutdated] = useState(false);
	const [updating, setUpdating] = useState(false);
	const [updateFailed, setUpdateFailed] = useState(false);

	useEffect(() => {
		setOutdated(false);
		setUpdateFailed(false);
		if (!checkTool) return;
		let cancelled = false;
		void invoke<{ update_available: boolean }>("vortex_check_ytdlp_update")
			.then((res) => {
				if (!cancelled) setOutdated(res.update_available);
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	}, [error, checkTool]);

	const updateTool = async () => {
		setUpdating(true);
		setUpdateFailed(false);
		try {
			await invoke("vortex_update_ytdlp");
			// The settings page reads this to show its own update badge.
			localStorage.setItem("helium-vortex-ytdlp-update-available", "false");
			setOutdated(false);
			onRetry?.();
		} catch {
			setUpdateFailed(true);
		} finally {
			setUpdating(false);
		}
	};

	const text = {
		private: { title: vp.errPrivateTitle, tip: vp.errPrivateTip },
		blocked: { title: vp.errBlockedTitle, tip: vp.errBlockedTip },
		unsupported: { title: vp.errUnsupportedTitle, tip: vp.errUnsupportedTip },
		network: { title: vp.errNetworkTitle, tip: vp.errNetworkTip },
		generic: { title: vp.errGenericTitle, tip: vp.errGenericTip }
	}[kind];

	return (
		<div className="vortex-error-card">
			<div className="vortex-error-head">
				<AlertCircle size={16} className="vortex-error-icon" />
				<div className="vortex-error-title">{text.title}</div>
			</div>
			<div className="vortex-error-tip">{text.tip}</div>
			{outdated && (
				<div className="vortex-error-tip" role="status">
					{updateFailed ? vp.updateToolFailed : vp.errOutdatedTip}
				</div>
			)}
			<div className="vortex-error-actions">
				{outdated && (
					<button
						type="button"
						className="vortex-error-action"
						disabled={updating}
						onClick={() => void updateTool()}
					>
						{updating ? (
							<Loader2 size={12} className="vortex-spin" />
						) : (
							<Download size={12} />
						)}
						<span>{updating ? vp.updatingTool : vp.updateToolBtn}</span>
					</button>
				)}
				{onRetry && (
					<button
						type="button"
						className="vortex-error-action"
						disabled={updating}
						onClick={onRetry}
					>
						<RotateCcw size={12} />
						<span>{vp.retryBtn}</span>
					</button>
				)}
				<button
					type="button"
					className="vortex-error-action"
					disabled={updating}
					onClick={onSearch}
				>
					<Search size={12} />
					<span>{vp.trySearchBtn}</span>
				</button>
			</div>
		</div>
	);
}
