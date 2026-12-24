import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Pause, Play, SkipForward } from "lucide-react";
import "./DockFixedWings.css";

interface MediaPayload {
	has_media?: boolean;
	is_playing?: boolean;
	title?: string;
	artist?: string;
}

interface DockFixedWingsProps {
	showMedia: boolean;
	fullWidth: boolean;
	scale: number;
	labels: { playPause: string; next: string };
	onMouseEnter: () => void;
	onMouseLeave: () => void;
}

export function DockFixedWings({
	showMedia,
	fullWidth,
	scale,
	labels,
	onMouseEnter,
	onMouseLeave
}: DockFixedWingsProps) {
	const [media, setMedia] = useState<MediaPayload | null>(null);

	useEffect(() => {
		if (!showMedia) {
			setMedia(null);
			return;
		}
		let cancelled = false;
		let unlisten: (() => void) | undefined;
		listen<MediaPayload>("media-update", (event) => {
			if (!cancelled) setMedia(event.payload);
		})
			.then((fn) => {
				if (cancelled) fn();
				else unlisten = fn;
			})
			.catch(() => {});
		return () => {
			cancelled = true;
			unlisten?.();
		};
	}, [showMedia]);

	const wingClass = `dock-fixed-wing${fullWidth ? " is-full-width" : ""}`;

	return (
		<>
			{showMedia && media?.has_media && media.title && (
				<div
					className={`${wingClass} dock-fixed-wing--media`}
					style={{ transform: `scale(${scale})`, transformOrigin: "left bottom" }}
					onMouseEnter={onMouseEnter}
					onMouseLeave={onMouseLeave}
					onClick={(e) => e.stopPropagation()}
				>
					<span className="dock-wing-media-title" title={media.artist ? `${media.title} — ${media.artist}` : media.title}>
						{media.title}
					</span>
					<div className="dock-wing-actions">
						<button
							type="button"
							className="dock-wing-btn"
							title={labels.playPause}
							aria-label={labels.playPause}
							onClick={() => invoke("media_play_pause").catch(() => {})}
						>
							{media.is_playing ? <Pause size={12} strokeWidth={2} /> : <Play size={12} strokeWidth={2} />}
						</button>
						<button
							type="button"
							className="dock-wing-btn"
							title={labels.next}
							aria-label={labels.next}
							onClick={() => invoke("media_next").catch(() => {})}
						>
							<SkipForward size={12} strokeWidth={2} />
						</button>
					</div>
				</div>
			)}
		</>
	);
}
