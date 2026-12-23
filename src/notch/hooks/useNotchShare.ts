import { useCallback, useEffect, useMemo, useState, type MutableRefObject } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { useI18n } from "../../i18n";
import { qrToSvgPaths } from "../../utils/qrCode";
import type { LanDropSession, OnlineShareResult, ShelfItem } from "../types";

export interface UseNotchShareOptions {
	windowLabel: string;
	shelfItems: ShelfItem[];
	shelfItemsRef: MutableRefObject<ShelfItem[]>;
	addShelfItemsRef: MutableRefObject<(paths: string[], source?: "local" | "lan-drop") => void>;
	showShelfNoticeRef: MutableRefObject<(message: string) => void>;
}

export function useNotchShare({
	windowLabel,
	shelfItems,
	shelfItemsRef,
	addShelfItemsRef,
	showShelfNoticeRef
}: UseNotchShareOptions) {
	const { t, lang } = useI18n();

	const [lanDropSession, setLanDropSession] = useState<LanDropSession | null>(null);
	const [lanDropRemaining, setLanDropRemaining] = useState(0);
	const [lanDropConnected, setLanDropConnected] = useState(false);
	const [lanDropError, setLanDropError] = useState<string | null>(null);
	const [lanDropCopied, setLanDropCopied] = useState(false);
	const [lanDropLoading, setLanDropLoading] = useState(false);
	const [lanDropFirewallStatus, setLanDropFirewallStatus] = useState<"allowed" | "blocked" | "unknown">("unknown");
	const [lanDropFirewallFixing, setLanDropFirewallFixing] = useState(false);

	const [onlineShareResult, setOnlineShareResult] = useState<OnlineShareResult | null>(null);
	const [onlineShareLoading, setOnlineShareLoading] = useState(false);
	const [onlineShareStatus, setOnlineShareStatus] = useState<string | null>(null);
	const [onlineShareError, setOnlineShareError] = useState<string | null>(null);
	const [onlineShareCopied, setOnlineShareCopied] = useState(false);

	const onlineShareSvg = useMemo(
		() => (onlineShareResult ? qrToSvgPaths(onlineShareResult.url, 4) : null),
		[onlineShareResult]
	);

	const stopOnlineShare = useCallback(async () => {
		const wasTunnel = onlineShareResult?.is_live_tunnel;
		setOnlineShareResult(null);
		setOnlineShareStatus(null);
		setOnlineShareError(null);
		setOnlineShareCopied(false);
		if (wasTunnel) {
			await invoke("online_share_stop_tunnel").catch(() => {});
		}
	}, [onlineShareResult]);

	const startOnlineShare = useCallback(
		async (overrideItems?: ShelfItem[]) => {
			const itemsToShare = overrideItems ?? shelfItemsRef.current;
			const provider = localStorage.getItem("helium-share-provider") || "tunnel";
			if (onlineShareLoading || (itemsToShare.length === 0 && provider !== "tunnel")) return;
			setOnlineShareLoading(true);
			setOnlineShareError(null);
			setOnlineShareStatus(t.notchUi.shelfOnlineSharePreparing);
			try {
				const payload = itemsToShare.map((item) => ({
					path: item.type === "file" ? (item.path ?? null) : null,
					name: item.name,
					text: item.type === "text" ? (item.text ?? "") : null
				}));
				const res = await invoke<OnlineShareResult>("online_share_items", {
					input: {
						items: payload,
						lang
					}
				});
				setOnlineShareResult(res);
				setOnlineShareStatus(null);
				const autoCopy = localStorage.getItem("helium-share-auto-copy") !== "false";
				if (autoCopy) {
					void writeText(res.url);
					setOnlineShareCopied(true);
					window.setTimeout(() => setOnlineShareCopied(false), 1800);
				}
			} catch (e: unknown) {
				const msg = typeof e === "string" ? e : t.notchUi.shelfOnlineShareError;
				setOnlineShareError(msg);
				setOnlineShareStatus(null);
			} finally {
				setOnlineShareLoading(false);
			}
		},
		[onlineShareLoading, lang, t.notchUi.shelfOnlineSharePreparing, t.notchUi.shelfOnlineShareError, shelfItemsRef]
	);

	const pickAndStartOnlineShare = useCallback(async () => {
		if (onlineShareLoading || lanDropLoading) return;
		const provider = localStorage.getItem("helium-share-provider") || "tunnel";
		if (provider === "tunnel") {
			await startOnlineShare([]);
			return;
		}
		try {
			const { open } = await import("@tauri-apps/plugin-dialog");
			const selected = await open({ multiple: true });
			const paths = Array.isArray(selected) ? selected : selected ? [selected] : [];
			if (paths.length === 0) return;
			addShelfItemsRef.current(paths, "local");
			const items: ShelfItem[] = paths.map((p) => ({
				id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
				type: "file",
				name: p.split("\\").pop()?.split("/").pop() || p,
				path: p,
				timestamp: Date.now(),
				source: "local"
			}));
			await startOnlineShare(items);
		} catch {}
	}, [onlineShareLoading, lanDropLoading, startOnlineShare, addShelfItemsRef]);

	useEffect(() => {
		if (windowLabel !== "main") return;
		const unsub = listen<{ stage: string; message: string }>("online-share-status", (e) => {
			if (e.payload?.stage === "ready") {
				setOnlineShareStatus(null);
			} else if (e.payload?.stage === "downloading_tool") {
				setOnlineShareStatus(t.notchUi.shelfOnlineShareDownloadingTool);
			} else if (e.payload?.stage === "starting_tunnel") {
				setOnlineShareStatus(t.notchUi.shelfOnlineShareStartingTunnel);
			} else if (e.payload?.stage === "uploading") {
				setOnlineShareStatus(t.notchUi.shelfOnlineShareUploading);
			}
		});
		return () => {
			void unsub.then((f) => f());
		};
	}, [windowLabel, t.notchUi]);

	const lanDropSvg = useMemo(
		() => (lanDropSession ? qrToSvgPaths(lanDropSession.url, 4) : null),
		[lanDropSession]
	);

	const stopLanDrop = useCallback(async () => {
		setLanDropSession(null);
		setLanDropRemaining(0);
		setLanDropConnected(false);
		setLanDropError(null);
		setLanDropFirewallStatus("unknown");
		await invoke("lan_drop_stop").catch(() => {});
	}, []);

	const startLanDrop = useCallback(async () => {
		if (lanDropLoading) return;
		setLanDropLoading(true);
		setLanDropError(null);
		setLanDropFirewallStatus("unknown");
		try {
			const payload = shelfItemsRef.current.map((item) => ({
				path: item.type === "file" ? (item.path ?? null) : null,
				name: item.name,
				text: item.type === "text" ? (item.text ?? "") : null
			}));
			const info = await invoke<LanDropSession>("lan_drop_start", {
				items: payload,
				lang
			});
			setLanDropSession(info);
			setLanDropRemaining(info.expires_in_secs);
			setLanDropConnected(Boolean(info.connected));
			void invoke<string>("lan_drop_check_firewall")
				.then((status) => {
					if (status === "allowed" || status === "blocked" || status === "unknown") {
						setLanDropFirewallStatus(status);
					}
				})
				.catch(() => {});
		} catch (e) {
			const msg = typeof e === "string" ? e : t.notchUi.shelfLanDropError;
			setLanDropError(msg);
		} finally {
			setLanDropLoading(false);
		}
	}, [lanDropLoading, lang, t.notchUi.shelfLanDropError, shelfItemsRef]);

	const fixLanDropFirewall = useCallback(async () => {
		if (lanDropFirewallFixing) return;
		setLanDropFirewallFixing(true);
		try {
			const status = await invoke<string>("lan_drop_allow_firewall");
			if (status === "allowed" || status === "blocked" || status === "unknown") {
				setLanDropFirewallStatus(status);
			}
			if (status === "allowed") {
				showShelfNoticeRef.current(t.notchUi.shelfLanDropFirewallFixed);
			}
		} catch {
			// User cancelled UAC or command failed; keep current status.
		} finally {
			setLanDropFirewallFixing(false);
		}
	}, [lanDropFirewallFixing, showShelfNoticeRef, t.notchUi.shelfLanDropFirewallFixed]);

	useEffect(() => {
		if (!lanDropSession || lanDropConnected) return;
		const timer = window.setInterval(() => {
			setLanDropRemaining((prev) => (prev <= 1 ? 0 : prev - 1));
		}, 1000);
		return () => window.clearInterval(timer);
	}, [lanDropSession, lanDropConnected]);

	// Keep active LAN Drop / Live Tunnel website in sync as shelf items change.
	useEffect(() => {
		if (!lanDropSession?.url && !onlineShareResult?.is_live_tunnel) return;
		const payload = shelfItems.map((item) => ({
			path: item.type === "file" ? (item.path ?? null) : null,
			name: item.name,
			text: item.type === "text" ? (item.text ?? "") : null
		}));
		let cancelled = false;
		invoke<number>("lan_drop_update_items", { items: payload })
			.then((count) => {
				if (cancelled) return;
				if (lanDropSession?.url) {
					setLanDropSession((prev) =>
						prev && prev.file_count !== count ? { ...prev, file_count: count } : prev
					);
				}
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	}, [shelfItems, lanDropSession?.url, onlineShareResult?.is_live_tunnel]);

	useEffect(() => {
		if (windowLabel !== "main") return;
		const unsubs = [
			listen<{ path: string; name: string; size: number }>("lan-drop-received", (e) => {
				if (e.payload?.path) {
					addShelfItemsRef.current([e.payload.path], "lan-drop");
					showShelfNoticeRef.current(t.notchUi.shelfLanDropReceived(e.payload.name));
				}
			}),
			listen<{ name: string }>("lan-drop-downloaded", (e) => {
				if (e.payload?.name) {
					showShelfNoticeRef.current(t.notchUi.shelfLanDropDownloaded(e.payload.name));
				}
			}),
			listen("lan-drop-connected", () => {
				setLanDropConnected(true);
			}),
			listen("lan-drop-closed", () => {
				setLanDropSession(null);
				setLanDropRemaining(0);
				setLanDropConnected(false);
				setLanDropFirewallStatus("unknown");
				setOnlineShareResult((prev) => (prev?.is_live_tunnel ? null : prev));
				setOnlineShareStatus(null);
			})
		];
		return () => {
			unsubs.forEach((p) => p.then((f) => f()));
		};
	}, [windowLabel, t.notchUi, addShelfItemsRef, showShelfNoticeRef]);

	return {
		lanDropSession,
		lanDropRemaining,
		lanDropConnected,
		lanDropError,
		lanDropCopied,
		setLanDropCopied,
		lanDropLoading,
		lanDropSvg,
		lanDropFirewallStatus,
		lanDropFirewallFixing,
		fixLanDropFirewall,
		startLanDrop,
		stopLanDrop,
		onlineShareResult,
		onlineShareLoading,
		onlineShareStatus,
		onlineShareError,
		onlineShareCopied,
		setOnlineShareCopied,
		onlineShareSvg,
		startOnlineShare,
		pickAndStartOnlineShare,
		stopOnlineShare
	};
}
