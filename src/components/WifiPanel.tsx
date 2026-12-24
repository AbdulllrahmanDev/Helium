import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Lock, Settings, Trash2 } from "lucide-react";
import { useTauriEvent } from "../hooks/useTauriEvent";
import { useI18n } from "../i18n";
import { QuickIconButton, QuickSwitch, QuickView } from "./QuickView";

interface WifiNetwork {
	ssid: string;
	signal: number;
	security: string;
	connected: boolean;
	saved: boolean;
}

interface WifiNetworkList {
	networks: WifiNetwork[];
	location_denied: boolean;
}

// Personal networks take a typed password; anything else that isn't open
// (work networks with sign-in, WEP) is handed to Windows Settings.
const PERSONAL = new Set(["wpa", "wpa2", "wpa3"]);
const MIN_PASSWORD = 8;
const RESCAN_MS = 15000;

function SignalIcon({ signal }: { signal: number }) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<path d="M12 20h.01" />
			<path d="M8.5 16.4a5 5 0 0 1 7 0" />
			<path d="M5 12.9a10 10 0 0 1 14 0" opacity={signal >= 40 ? 1 : 0.28} />
			<path d="M2 8.8a15 15 0 0 1 20 0" opacity={signal >= 70 ? 1 : 0.28} />
		</svg>
	);
}

interface WifiPanelProps {
	enabled: boolean;
	onToggle: () => void;
	onBack: () => void;
	/** Keeps the notch open while a password is being typed. */
	onPinChange: (pinned: boolean) => void;
}

export function WifiPanel({ enabled, onToggle, onBack, onPinChange }: WifiPanelProps) {
	const { t, dir } = useI18n();
	const w = t.quickPanels.wifi;
	const [list, setList] = useState<WifiNetworkList | null>(null);
	/** The network whose password is being asked for. */
	const [asking, setAsking] = useState<string | null>(null);
	const [password, setPassword] = useState("");
	const [busy, setBusy] = useState<string | null>(null);
	const [error, setError] = useState<{ ssid: string; text: string } | null>(null);
	const settle = useRef(0);
	const askingRow = useRef<HTMLLIElement>(null);

	// The password field and its error open below the row, often past the list's edge.
	useEffect(() => {
		askingRow.current?.scrollIntoView({ block: "nearest" });
	}, [asking, error]);

	const refresh = useCallback(async () => {
		try {
			setList(await invoke<WifiNetworkList>("wifi_list_networks"));
		} catch (e) {
			console.error("[wifi] list failed:", e);
			setList({ networks: [], location_denied: false });
		}
	}, []);

	useEffect(() => {
		if (!enabled) return;
		// Results arrive as a wifi-changed event.
		const scan = () =>
			void invoke("wifi_scan").catch((e) => console.error("[wifi] scan failed:", e));
		void refresh();
		scan();
		const timer = window.setInterval(scan, RESCAN_MS);
		return () => window.clearInterval(timer);
	}, [enabled, refresh]);

	useTauriEvent("wifi-changed", () => {
		window.clearTimeout(settle.current);
		settle.current = window.setTimeout(() => void refresh(), 250);
	});

	const typing = useCallback(
		(active: boolean) => {
			onPinChange(active);
			invoke("set_notch_keyboard_focus", { focused: active }).catch(() => {});
		},
		[onPinChange]
	);
	useEffect(
		() => () => {
			window.clearTimeout(settle.current);
			typing(false);
		},
		[typing]
	);

	const ask = (ssid: string | null) => {
		setAsking(ssid);
		setPassword("");
		if (!ssid) typing(false);
	};

	const run = async (network: WifiNetwork, command: string, args?: Record<string, unknown>) => {
		setBusy(network.ssid);
		setError(null);
		try {
			await invoke(command, args);
			ask(null);
		} catch (e) {
			const code = String(e);
			// A saved network whose stored password stopped working gets a field too.
			if (command === "wifi_connect" && PERSONAL.has(network.security) && asking !== network.ssid) {
				ask(network.ssid);
			}
			const known: Record<string, string> = w.errors;
			setError({ ssid: network.ssid, text: known[code] ?? code });
		} finally {
			setBusy(null);
			void refresh();
		}
	};
	const connect = (n: WifiNetwork, typed: string | null) =>
		run(n, "wifi_connect", { ssid: n.ssid, password: typed });

	const pick = (n: WifiNetwork) => {
		setError(null);
		if (asking === n.ssid) return ask(null);
		if (n.saved || n.security === "open") {
			ask(null);
			return void connect(n, null);
		}
		if (PERSONAL.has(n.security)) return ask(n.ssid);
		invoke("wifi_open_settings", { page: "wifi" }).catch(() => {});
	};

	const status = (n: WifiNetwork) => {
		if (busy === n.ssid) return w.connecting;
		if (n.connected) return w.connected;
		if (n.security === "open") return w.open;
		return n.saved || PERSONAL.has(n.security) ? w.secured : w.portalNote;
	};

	const row = (n: WifiNetwork) => {
		const body = (
			<>
				<span className="q-ico">
					<SignalIcon signal={n.signal} />
				</span>
				<span className="q-txt">
					<b>
						<bdi>{n.ssid}</bdi>
					</b>
					<span>{status(n)}</span>
				</span>
			</>
		);
		const isBusy = busy === n.ssid;
		return (
			<li
				key={n.ssid}
				ref={asking === n.ssid || error?.ssid === n.ssid ? askingRow : undefined}
				className={`q-row${n.connected ? " on" : ""}${isBusy ? " busy" : ""}`}
			>
				{n.connected ? (
					<div className="q-rm">{body}</div>
				) : (
					<button
						type="button"
						className="q-rm"
						disabled={busy !== null}
						aria-expanded={asking === n.ssid}
						onClick={() => pick(n)}
					>
						{body}
						{n.security !== "open" && <Lock className="q-lock" aria-hidden="true" />}
					</button>
				)}
				{n.saved && !isBusy && (
					<QuickIconButton
						className="q-quiet"
						label={`${w.forget}: ${n.ssid}`}
						onClick={() => void run(n, "wifi_forget", { ssid: n.ssid })}
					>
						<Trash2 aria-hidden="true" />
					</QuickIconButton>
				)}
				{n.connected && (
					<button
						type="button"
						className="q-btn"
						disabled={isBusy}
						aria-label={`${w.disconnect}: ${n.ssid}`}
						onClick={() => void run(n, "wifi_disconnect")}
					>
						{w.disconnect}
					</button>
				)}
				{asking === n.ssid && !n.connected && (
					<form
						className="q-more-row"
						onSubmit={(e) => {
							e.preventDefault();
							void connect(n, password);
						}}
					>
						<input
							type="password"
							dir="ltr"
							autoFocus
							autoComplete="off"
							placeholder={w.passwordPlaceholder}
							aria-label={`${w.passwordPlaceholder}: ${n.ssid}`}
							value={password}
							disabled={isBusy}
							onChange={(e) => setPassword(e.target.value)}
							onFocus={() => typing(true)}
							onBlur={() => typing(false)}
							onKeyDown={(e) => {
								e.stopPropagation();
								if (e.key === "Escape") ask(null);
							}}
						/>
						<button
							type="submit"
							className="q-btn pri"
							disabled={isBusy || password.length < MIN_PASSWORD}
						>
							{w.connect}
						</button>
					</form>
				)}
				{error?.ssid === n.ssid && (
					<div className="q-error" role="alert">
						{error.text}
					</div>
				)}
			</li>
		);
	};

	const section = (title: string, networks: WifiNetwork[]) =>
		networks.length > 0 && (
			<>
				<h3>{title}</h3>
				<ul>{networks.map(row)}</ul>
			</>
		);

	const known = (n: WifiNetwork) => n.saved || n.connected;
	const networks = list?.networks ?? [];

	return (
		<QuickView
			dir={dir}
			title={w.title}
			backLabel={t.quickPanels.backToControls}
			onBack={onBack}
			actions={
				<>
					<QuickIconButton
						label={w.moreSettings}
						onClick={() => void invoke("wifi_open_settings", { page: "wifi" }).catch(() => {})}
					>
						<Settings aria-hidden="true" />
					</QuickIconButton>
					<QuickSwitch on={enabled} label={w.title} onToggle={onToggle} />
				</>
			}
		>
			{!enabled ? (
				<p className="q-none">{w.off}</p>
			) : list?.location_denied ? (
				<div className="q-none">
					<span>{w.locationDenied}</span>
					<button
						type="button"
						className="q-btn"
						onClick={() => void invoke("wifi_open_settings", { page: "location" }).catch(() => {})}
					>
						{w.openLocationSettings}
					</button>
				</div>
			) : networks.length === 0 ? (
				<p className="q-none">{list === null ? w.looking : w.noNetworks}</p>
			) : (
				<div className="q-list">
					{section(
						t.quickPanels.usedBefore,
						networks.filter(known).sort((a, b) => Number(b.connected) - Number(a.connected))
					)}
					{section(
						w.available,
						networks.filter((n) => !known(n))
					)}
				</div>
			)}
		</QuickView>
	);
}
