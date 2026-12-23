import type { MutableRefObject, PointerEvent as ReactPointerEvent, RefObject, WheelEvent as ReactWheelEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Check, Copy, FolderOpen, Globe, Inbox, QrCode, ShieldAlert, Type, Wifi, X } from "lucide-react";
import { useI18n } from "../../i18n";
import { ShelfTypeIcon } from "../../components/ShelfTypeIcon";
import type { LanDropSession, OnlineShareResult, ShelfItem, ShelfPreview } from "../types";

export interface QrSvgData {
	viewBoxSize: number;
	path: string;
}

export interface NotchShelfPanelProps {
	dir: "ltr" | "rtl";
	handleShelfWheel: (e: ReactWheelEvent<HTMLDivElement>) => void;
	shelfNotice: string | null;
	onlineShareStatus: string | null;
	onlineShareError: string | null;
	lanDropError: string | null;
	onlineShareResult: OnlineShareResult | null;
	onlineShareSvg: QrSvgData | null;
	onlineShareCopied: boolean;
	setOnlineShareCopied: (copied: boolean) => void;
	stopOnlineShare: () => void | Promise<void>;
	lanDropSession: LanDropSession | null;
	lanDropSvg: QrSvgData | null;
	lanDropConnected: boolean;
	lanDropRemaining: number;
	lanDropCopied: boolean;
	setLanDropCopied: (copied: boolean) => void;
	stopLanDrop: () => void | Promise<void>;
	lanDropFirewallStatus: "allowed" | "blocked" | "unknown";
	lanDropFirewallFixing: boolean;
	fixLanDropFirewall: () => void | Promise<void>;
	shelfShareView: "qr" | "files";
	setShelfShareView: (view: "qr" | "files") => void;
	shelfItems: ShelfItem[];
	lanDropLoading: boolean;
	onlineShareLoading: boolean;
	startLanDrop: () => void | Promise<void>;
	pickAndStartOnlineShare: () => void | Promise<void>;
	startOnlineShare: () => void | Promise<void>;
	shelfOverflowing: boolean;
	shelfGridRef: RefObject<HTMLDivElement | null>;
	measureShelfOverflow: () => void;
	shelfThumbs: Record<string, ShelfPreview>;
	shelfNewIdsRef: MutableRefObject<Set<string>>;
	handleShelfPointerDown: (e: ReactPointerEvent<HTMLDivElement>, item: ShelfItem) => void;
	handleShelfPointerMove: (e: ReactPointerEvent<HTMLDivElement>, item: ShelfItem) => void;
	handleShelfPointerUp: (e: ReactPointerEvent<HTMLDivElement>, item: ShelfItem) => void;
	handleShelfTileClick: (e: ReactPointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>, item: ShelfItem) => void;
	shelfDraggingId: string | null;
	shelfCopiedOutId: string | null;
	removeShelfItem: (id: string) => void;
}

export function NotchShelfPanel({
	dir,
	handleShelfWheel,
	shelfNotice,
	onlineShareStatus,
	onlineShareError,
	lanDropError,
	onlineShareResult,
	onlineShareSvg,
	onlineShareCopied,
	setOnlineShareCopied,
	stopOnlineShare,
	lanDropSession,
	lanDropSvg,
	lanDropConnected,
	lanDropRemaining,
	lanDropCopied,
	setLanDropCopied,
	stopLanDrop,
	lanDropFirewallStatus,
	lanDropFirewallFixing,
	fixLanDropFirewall,
	shelfShareView,
	setShelfShareView,
	shelfItems,
	lanDropLoading,
	onlineShareLoading,
	startLanDrop,
	pickAndStartOnlineShare,
	startOnlineShare,
	shelfOverflowing,
	shelfGridRef,
	measureShelfOverflow,
	shelfThumbs,
	shelfNewIdsRef,
	handleShelfPointerDown,
	handleShelfPointerMove,
	handleShelfPointerUp,
	handleShelfTileClick,
	shelfDraggingId,
	shelfCopiedOutId,
	removeShelfItem
}: NotchShelfPanelProps) {
	const { t } = useI18n();
	const nu = t.notchUi;
	const hasLiveShare = Boolean(onlineShareResult || lanDropSession);
	const showQrCard = hasLiveShare && shelfShareView === "qr";

	const renderLiveShareBar = () => {
		const stopLabel = onlineShareResult
			? onlineShareResult.is_live_tunnel
				? nu.shelfLanDropStop
				: nu.shelfOnlineShareClose
			: nu.shelfLanDropStop;
		return (
			<div className="shelf-header-bar">
				<button
					type="button"
					className="shelf-landrop-trigger is-live-qr"
					title={nu.shelfLanDropShowQr}
					aria-label={nu.shelfLanDropShowQr}
					onClick={(e) => {
						e.stopPropagation();
						setShelfShareView("qr");
					}}
				>
					<QrCode size={15} />
				</button>
				<button
					type="button"
					className="shelf-landrop-trigger is-live-stop"
					title={stopLabel}
					aria-label={stopLabel}
					onClick={(e) => {
						e.stopPropagation();
						if (onlineShareResult) {
							void stopOnlineShare();
						} else {
							void stopLanDrop();
						}
					}}
				>
					<span className="shelf-live-stop-icon" aria-hidden="true">
						<X size={15} />
					</span>
					<span className="shelf-live-stop-label">{stopLabel}</span>
				</button>
			</div>
		);
	};

	return (
		<motion.div
			className={`shelf-content${showQrCard ? " is-landrop" : ""}`}
			dir={dir}
			onClick={(e) => e.stopPropagation()}
			onWheel={handleShelfWheel}
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.1 } }}
			transition={{ type: "spring", stiffness: 400, damping: 30 }}
		>
			{shelfNotice && <div className="shelf-notice">{shelfNotice}</div>}
			{onlineShareStatus && !onlineShareResult && (
				<div className="shelf-notice">{onlineShareStatus}</div>
			)}
			{onlineShareError && !onlineShareResult && (
				<div className="shelf-notice">{onlineShareError}</div>
			)}
			{lanDropError && !lanDropSession && <div className="shelf-notice">{lanDropError}</div>}
			{showQrCard && onlineShareResult && onlineShareSvg ? (
				<div className="shelf-landrop-card">
					<div className="shelf-landrop-qr-wrap">
						<svg
							className="shelf-landrop-qr"
							viewBox={`0 0 ${onlineShareSvg.viewBoxSize} ${onlineShareSvg.viewBoxSize}`}
							shapeRendering="crispEdges"
						>
							<rect
								width={onlineShareSvg.viewBoxSize}
								height={onlineShareSvg.viewBoxSize}
								fill="#ffffff"
							/>
							<path d={onlineShareSvg.path} fill="#090b10" />
						</svg>
					</div>
					<div className="shelf-landrop-info">
						<div className="shelf-landrop-head">
							<span className="shelf-landrop-title">
								<span className="shelf-landrop-dot" />
								{nu.shelfOnlineShareTitle}
							</span>
							<span className="shelf-landrop-ttl">
								{onlineShareResult.expires_label === "live"
									? nu.shelfOnlineShareLive
									: onlineShareResult.expires_label}
							</span>
						</div>
						<div className="shelf-landrop-sub">
							{onlineShareResult.provider === "tunnel"
								? nu.shelfOnlineShareTunnelDesc
								: onlineShareResult.provider === "temp"
									? nu.shelfOnlineShareTempDesc
									: nu.shelfOnlineShareCustomDesc}
						</div>
						<button
							type="button"
							className="shelf-landrop-url"
							title={onlineShareResult.url}
							onClick={(e) => {
								e.stopPropagation();
								void writeText(onlineShareResult.url);
								setOnlineShareCopied(true);
								window.setTimeout(() => setOnlineShareCopied(false), 1500);
							}}
						>
							{onlineShareResult.url}
						</button>
						<div className="shelf-landrop-actions">
							<button
								type="button"
								className="shelf-landrop-btn is-primary"
								onClick={(e) => {
									e.stopPropagation();
									void writeText(onlineShareResult.url);
									setOnlineShareCopied(true);
									window.setTimeout(() => setOnlineShareCopied(false), 1500);
								}}
							>
								<span className="shelf-landrop-btn-label">
									{onlineShareCopied ? nu.shelfLanDropCopied : nu.shelfLanDropCopyUrl}
								</span>
								<span className="shelf-landrop-btn-icon" aria-hidden="true">
									{onlineShareCopied ? <Check size={14} /> : <Copy size={14} />}
								</span>
							</button>
							<button
								type="button"
								className="shelf-landrop-btn is-files"
								title={nu.shelfLanDropViewFiles(shelfItems.length)}
								onClick={(e) => {
									e.stopPropagation();
									setShelfShareView("files");
								}}
							>
								<span className="shelf-landrop-btn-label">
									{nu.shelfLanDropViewFiles(shelfItems.length)}
								</span>
								<span className="shelf-landrop-btn-icon" aria-hidden="true">
									<Inbox size={14} />
									{shelfItems.length > 0 && (
										<span className="shelf-files-count">{shelfItems.length}</span>
									)}
								</span>
							</button>
							<button
								type="button"
								className="shelf-landrop-btn is-stop"
								onClick={(e) => {
									e.stopPropagation();
									void stopOnlineShare();
								}}
							>
								<span className="shelf-landrop-btn-label">
									{onlineShareResult.is_live_tunnel
										? nu.shelfLanDropStop
										: nu.shelfOnlineShareClose}
								</span>
								<span className="shelf-landrop-btn-icon" aria-hidden="true">
									<X size={15} />
								</span>
							</button>
						</div>
					</div>
				</div>
			) : showQrCard && lanDropSession && lanDropSvg ? (
				<div className="shelf-landrop-card">
					<div className="shelf-landrop-qr-wrap">
						<svg
							className="shelf-landrop-qr"
							viewBox={`0 0 ${lanDropSvg.viewBoxSize} ${lanDropSvg.viewBoxSize}`}
							shapeRendering="crispEdges"
						>
							<rect
								width={lanDropSvg.viewBoxSize}
								height={lanDropSvg.viewBoxSize}
								fill="#ffffff"
							/>
							<path d={lanDropSvg.path} fill="#090b10" />
						</svg>
					</div>
					<div className="shelf-landrop-info">
						<div className="shelf-landrop-head">
							<span className="shelf-landrop-title">
								<span className="shelf-landrop-dot" />
								{nu.shelfLanDropTitle}
							</span>
							<span className="shelf-landrop-ttl">
								{lanDropConnected
									? nu.shelfLanDropConnected
									: `${Math.floor(lanDropRemaining / 60)}:${String(lanDropRemaining % 60).padStart(2, "0")}`}
							</span>
						</div>
						{!lanDropConnected && lanDropFirewallStatus !== "allowed" ? (
							<button
								type="button"
								className={`shelf-landrop-firewall-btn ${lanDropFirewallStatus === "blocked" ? "is-blocked" : "is-hint"}`}
								disabled={lanDropFirewallFixing}
								onClick={(e) => {
									e.stopPropagation();
									void fixLanDropFirewall();
								}}
							>
								<ShieldAlert size={12} />
								<span>
									{lanDropFirewallFixing
										? nu.shelfLanDropFirewallFixing
										: lanDropFirewallStatus === "blocked"
											? nu.shelfLanDropFirewallBlocked
											: nu.shelfLanDropFirewallAllow}
								</span>
							</button>
						) : (
							<div className="shelf-landrop-sub">
								{nu.shelfLanDropSubtitle(lanDropSession.file_count)}
							</div>
						)}
						<button
							type="button"
							className="shelf-landrop-url"
							title={lanDropSession.url}
							onClick={(e) => {
								e.stopPropagation();
								void writeText(lanDropSession.url);
								setLanDropCopied(true);
								window.setTimeout(() => setLanDropCopied(false), 1500);
							}}
						>
							{lanDropSession.ip}:{lanDropSession.port}
						</button>
						<div className="shelf-landrop-actions">
							<button
								type="button"
								className="shelf-landrop-btn is-primary"
								onClick={(e) => {
									e.stopPropagation();
									void writeText(lanDropSession.url);
									setLanDropCopied(true);
									window.setTimeout(() => setLanDropCopied(false), 1500);
								}}
							>
								<span className="shelf-landrop-btn-label">
									{lanDropCopied ? nu.shelfLanDropCopied : nu.shelfLanDropCopyUrl}
								</span>
								<span className="shelf-landrop-btn-icon" aria-hidden="true">
									{lanDropCopied ? <Check size={14} /> : <Copy size={14} />}
								</span>
							</button>
							<button
								type="button"
								className="shelf-landrop-btn is-files"
								title={nu.shelfLanDropViewFiles(shelfItems.length)}
								onClick={(e) => {
									e.stopPropagation();
									setShelfShareView("files");
								}}
							>
								<span className="shelf-landrop-btn-label">
									{nu.shelfLanDropViewFiles(shelfItems.length)}
								</span>
								<span className="shelf-landrop-btn-icon" aria-hidden="true">
									<Inbox size={14} />
									{shelfItems.length > 0 && (
										<span className="shelf-files-count">{shelfItems.length}</span>
									)}
								</span>
							</button>
							<button
								type="button"
								className="shelf-landrop-btn is-stop"
								onClick={(e) => {
									e.stopPropagation();
									void stopLanDrop();
								}}
							>
								<span className="shelf-landrop-btn-label">{nu.shelfLanDropStop}</span>
								<span className="shelf-landrop-btn-icon" aria-hidden="true">
									<X size={15} />
								</span>
							</button>
						</div>
					</div>
				</div>
			) : shelfItems.length === 0 ? (
				hasLiveShare ? (
					<>
						{renderLiveShareBar()}
						<div className="shelf-empty">
							<span>{nu.shelfEmpty}</span>
						</div>
					</>
				) : (
				<div className="shelf-empty">
					<span>{nu.shelfEmpty}</span>
					<div className="shelf-empty-actions">
						<button
							type="button"
							className="shelf-landrop-trigger"
							disabled={lanDropLoading || onlineShareLoading}
							onClick={(e) => {
								e.stopPropagation();
								void startLanDrop();
							}}
						>
							<Wifi size={13} />
							<span>{nu.shelfLanDropBtn}</span>
						</button>
						<button
							type="button"
							className="shelf-landrop-trigger"
							disabled={onlineShareLoading || lanDropLoading}
							onClick={(e) => {
								e.stopPropagation();
								void pickAndStartOnlineShare();
							}}
						>
							<Globe size={13} />
							<span>
								{onlineShareLoading ? nu.shelfOnlineShareWorking : nu.shelfOnlineShareBtn}
							</span>
						</button>
					</div>
				</div>
				)
			) : (
				<>
					{hasLiveShare ? (
						renderLiveShareBar()
					) : (
					<div className="shelf-header-bar">
						<button
							type="button"
							className={`shelf-landrop-trigger is-pill-expand is-expand-left${lanDropLoading ? " is-expanded" : ""}`}
							disabled={lanDropLoading || onlineShareLoading}
							title={nu.shelfLanDropBtn}
							onClick={(e) => {
								e.stopPropagation();
								void startLanDrop();
							}}
						>
							<Wifi size={14} />
							<span className="shelf-trigger-label" dir={dir}>
								{nu.shelfLanDropBtn}
							</span>
						</button>
						<button
							type="button"
							className={`shelf-landrop-trigger is-pill-expand is-expand-right${onlineShareLoading ? " is-expanded" : ""}`}
							disabled={onlineShareLoading || lanDropLoading}
							title={nu.shelfOnlineShareBtn}
							onClick={(e) => {
								e.stopPropagation();
								void startOnlineShare();
							}}
						>
							<Globe size={14} />
							<span className="shelf-trigger-label" dir={dir}>
								{onlineShareLoading ? nu.shelfOnlineShareWorking : nu.shelfOnlineShareBtn}
							</span>
						</button>
					</div>
					)}
					<div
						className={`shelf-items-grid ${shelfOverflowing ? "overflowing" : ""}`}
						ref={shelfGridRef}
					>
						<AnimatePresence mode="popLayout" onExitComplete={measureShelfOverflow}>
							{shelfItems.map((item) => {
								const preview = item.path ? shelfThumbs[item.path] : undefined;
								const thumb = preview?.thumb;
								return (
									<motion.div
										key={item.id}
										layout
										initial={
											shelfNewIdsRef.current.has(item.id) ? { opacity: 0, scale: 0.82 } : false
										}
										animate={{ opacity: 1, scale: 1 }}
										exit={{
											opacity: 0,
											scale: 0.82,
											transition: { duration: 0.16, ease: "easeOut" }
										}}
										transition={{
											type: "spring",
											stiffness: 520,
											damping: 38,
											mass: 0.7
										}}
										data-shelf-id={item.id}
										className={`shelf-tile ${item.type === "text" || (!thumb && preview?.text) ? "is-text" : ""} ${item.source === "lan-drop" ? "is-received" : ""}${shelfDraggingId === item.id ? " is-dragging" : ""}${shelfCopiedOutId === item.id ? " is-copied-out" : ""}`}
										title={item.type === "text" ? item.text?.slice(0, 1000) : item.path}
										onPointerDown={(e) => handleShelfPointerDown(e, item)}
										onPointerMove={(e) => handleShelfPointerMove(e, item)}
										onPointerUp={(e) => handleShelfPointerUp(e, item)}
										onPointerCancel={(e) => handleShelfPointerUp(e, item)}
										onClick={(e) => handleShelfTileClick(e, item)}
									>
										<div className="shelf-tile-preview">
											{item.source === "lan-drop" && (
												<span className="shelf-tile-received-badge">
													{nu.shelfLanDropReceivedBadge}
												</span>
											)}
											{item.type === "text" ? (
												<div className="shelf-tile-text">
													<Type size={11} strokeWidth={2} className="shelf-tile-text-icon" />
													<span className="shelf-tile-text-body">{item.text}</span>
												</div>
											) : !thumb && preview?.text ? (
												// A document or text file: its opening text,
												// marked with its type's icon.
												<div className="shelf-tile-text">
													<ShelfTypeIcon
														name={item.name}
														folder={false}
														size={11}
														className="shelf-tile-text-icon"
													/>
													<span className="shelf-tile-text-body">{preview.text}</span>
												</div>
											) : (
												<>
													<div className="shelf-tile-placeholder">
														{preview && !thumb ? (
															<ShelfTypeIcon name={item.name} folder={preview.folder} />
														) : null}
													</div>
													{thumb ? <img src={thumb} alt="" draggable={false} /> : null}
												</>
											)}
										</div>
										<span className="shelf-tile-name">
											{item.type === "text"
												? nu.shelfTextChars(item.text?.length ?? 0)
												: item.name}
										</span>
										{item.source === "lan-drop" && item.path && (
											<button
												className="shelf-tile-reveal"
												title={nu.shelfLanDropRevealTitle}
												onClick={(e) => {
													e.stopPropagation();
													void invoke("lan_drop_reveal", { path: item.path }).catch(() => {});
												}}
											>
												<FolderOpen size={11} strokeWidth={2.3} />
											</button>
										)}
										<button
											className="shelf-tile-remove"
											title={nu.shelfRemoveTitle}
											onClick={(e) => {
												e.stopPropagation();
												removeShelfItem(item.id);
											}}
										>
											<X size={11} strokeWidth={2.5} />
										</button>
									</motion.div>
								);
							})}
						</AnimatePresence>
					</div>
				</>
			)}
		</motion.div>
	);
}
