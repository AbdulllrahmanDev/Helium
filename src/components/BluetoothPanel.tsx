import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
	Bluetooth,
	Gamepad2,
	Headphones,
	Keyboard,
	Laptop,
	Mouse,
	Settings,
	Smartphone,
	Trash2,
	Watch
} from "lucide-react";
import { useTauriEvent } from "../hooks/useTauriEvent";
import { useI18n } from "../i18n";
import { QuickIconButton, QuickSwitch, QuickView } from "./QuickView";

interface BtDevice {
	id: string;
	name: string;
	kind: string;
	connected: boolean;
	battery: number | null;
	can_connect: boolean;
}

interface BtNearbyDevice {
	id: string;
	name: string;
	kind: string;
}

interface BtPairingRequest {
	id: string;
	kind: "confirm" | "display" | "provide";
	pin: string | null;
}

function KindIcon({ kind }: { kind: string }) {
	switch (kind) {
		case "audio":
			return <Headphones />;
		case "phone":
			return <Smartphone />;
		case "computer":
			return <Laptop />;
		case "keyboard":
			return <Keyboard />;
		case "mouse":
			return <Mouse />;
		case "gamepad":
			return <Gamepad2 />;
		case "wearable":
			return <Watch />;
		default:
			return <Bluetooth />;
	}
}

interface BluetoothPanelProps {
	enabled: boolean;
	busy?: boolean;
	onToggle: () => void;
	onBack: () => void;
	/** Keeps the notch open while a pairing is in progress. */
	onPinChange: (pinned: boolean) => void;
}

export function BluetoothPanel({
	enabled,
	busy: toggleBusy = false,
	onToggle,
	onBack,
	onPinChange
}: BluetoothPanelProps) {
	const { t, dir } = useI18n();
	const b = t.quickPanels.bluetooth;
	const [devices, setDevices] = useState<BtDevice[] | null>(null);
	const [nearby, setNearby] = useState<BtNearbyDevice[]>([]);
	const [busy, setBusy] = useState<string | null>(null);
	/** A device that only connects by itself: its row explains that. */
	const [explained, setExplained] = useState<string | null>(null);
	const [error, setError] = useState<{ id: string; text: string } | null>(null);
	const [prompt, setPrompt] = useState<BtPairingRequest | null>(null);
	const [pin, setPin] = useState("");
	const settle = useRef(0);

	const refresh = useCallback(async () => {
		try {
			setDevices(await invoke<BtDevice[]>("bluetooth_list_devices"));
		} catch (e) {
			console.error("[bluetooth] list failed:", e);
			setDevices([]);
		}
	}, []);

	// Nearby devices are looked for only while this list is showing.
	useEffect(() => {
		if (!enabled) return;
		void refresh();
		setNearby([]);
		invoke("bluetooth_discovery", { active: true }).catch((e) =>
			console.error("[bluetooth] discovery failed:", e)
		);
		return () => {
			invoke("bluetooth_discovery", { active: false }).catch(() => {});
		};
	}, [enabled, refresh]);

	useTauriEvent("bluetooth-changed", () => {
		window.clearTimeout(settle.current);
		settle.current = window.setTimeout(() => void refresh(), 300);
	});
	useTauriEvent<BtNearbyDevice[]>("bluetooth-nearby", setNearby);
	useTauriEvent<BtPairingRequest>("bluetooth-pairing-request", (request) => {
		setPin("");
		setPrompt(request);
	});

	const typing = (active: boolean) =>
		invoke("set_notch_keyboard_focus", { focused: active }).catch(() => {});
	useEffect(
		() => () => {
			window.clearTimeout(settle.current);
			void typing(false);
			onPinChange(false);
		},
		[onPinChange]
	);

	const run = async (id: string, command: string, args: Record<string, unknown>) => {
		setBusy(id);
		setError(null);
		setExplained(null);
		try {
			await invoke(command, args);
		} catch (e) {
			const known: Record<string, string> = b.errors;
			setError({ id, text: known[String(e)] ?? String(e) });
		} finally {
			setBusy(null);
			void refresh();
		}
	};
	const setConnected = (d: BtDevice, connected: boolean) =>
		run(d.id, "bluetooth_set_connected", { id: d.id, connected });
	const pair = async (d: BtNearbyDevice) => {
		setPrompt(null);
		onPinChange(true);
		await run(d.id, "bluetooth_pair", { id: d.id });
		setPrompt(null);
		onPinChange(false);
	};
	const answer = (accept: boolean) => {
		void typing(false);
		invoke("bluetooth_pairing_respond", { accept, pin: accept ? pin : null }).catch(() => {});
		setPrompt(null);
	};

	const renderPrompt = (request: BtPairingRequest) => {
		if (request.kind === "display") {
			return (
				<div className="q-more-row">
					<span>
						{b.typePinPromptPrefix} <strong className="q-pin">{request.pin}</strong>{" "}
						{b.typePinPromptSuffix}
					</span>
				</div>
			);
		}
		const typed = request.kind === "provide";
		return (
			<form
				className="q-more-row"
				ref={(el) => el?.scrollIntoView({ block: "nearest" })}
				onSubmit={(e) => {
					e.preventDefault();
					answer(true);
				}}
			>
				{typed ? (
					<input
						dir="ltr"
						autoFocus
						autoComplete="off"
						placeholder={b.enterPinPlaceholder}
						aria-label={b.enterPinPlaceholder}
						value={pin}
						onChange={(e) => setPin(e.target.value)}
						onFocus={() => void typing(true)}
						onBlur={() => void typing(false)}
						onKeyDown={(e) => {
							e.stopPropagation();
							if (e.key === "Escape") answer(false);
						}}
					/>
				) : (
					<span>
						{b.confirmPinQuestion} <strong className="q-pin">{request.pin}</strong>
						{dir === "rtl" ? "؟" : "?"}
					</span>
				)}
				<button type="submit" className="q-btn pri" disabled={typed && !pin}>
					{typed ? b.pair : b.yesPair}
				</button>
				<button type="button" className="q-btn" onClick={() => answer(false)}>
					{typed ? t.common.cancel : b.no}
				</button>
			</form>
		);
	};

	const text = (kind: string, name: string, status: string) => (
		<>
			<span className="q-ico">
				<KindIcon kind={kind} />
			</span>
			<span className="q-txt">
				<b>
					<bdi>{name}</bdi>
				</b>
				<span>{status}</span>
			</span>
		</>
	);
	const problem = (id: string) =>
		error?.id === id && (
			<div className="q-error" role="alert">
				{error.text}
			</div>
		);

	const deviceRow = (d: BtDevice) => {
		const isBusy = busy === d.id;
		const status = isBusy
			? d.connected
				? b.disconnecting
				: b.connecting
			: !d.connected
				? b.notConnected
				: d.battery !== null
					? b.connectedBattery(d.battery)
					: b.connected;
		return (
			<li key={d.id} className={`q-row${d.connected ? " on" : ""}${isBusy ? " busy" : ""}`}>
				{d.connected ? (
					<div className="q-rm">{text(d.kind, d.name, status)}</div>
				) : (
					<button
						type="button"
						className="q-rm"
						disabled={busy !== null}
						onClick={() =>
							d.can_connect
								? void setConnected(d, true)
								: setExplained(explained === d.id ? null : d.id)
						}
					>
						{text(d.kind, d.name, status)}
					</button>
				)}
				{!isBusy && (
					<QuickIconButton
						className="q-quiet"
						label={`${b.remove}: ${d.name}`}
						onClick={() => void run(d.id, "bluetooth_unpair", { id: d.id })}
					>
						<Trash2 aria-hidden="true" />
					</QuickIconButton>
				)}
				{d.connected && d.can_connect && (
					<button
						type="button"
						className="q-btn"
						disabled={isBusy}
						aria-label={`${b.disconnect}: ${d.name}`}
						onClick={() => void setConnected(d, false)}
					>
						{b.disconnect}
					</button>
				)}
				{explained === d.id && (
					<div className="q-more-row">
						<span>{b.autoConnectNote}</span>
					</div>
				)}
				{problem(d.id)}
			</li>
		);
	};

	const nearbyRow = (d: BtNearbyDevice) => {
		const isBusy = busy === d.id;
		return (
			<li key={d.id} className={`q-row${isBusy ? " busy" : ""}`}>
				<button
					type="button"
					className="q-rm"
					disabled={busy !== null}
					onClick={() => void pair(d)}
				>
					{text(d.kind, d.name, isBusy ? b.pairing : b.clickToPair)}
				</button>
				{isBusy && prompt?.id === d.id && renderPrompt(prompt)}
				{problem(d.id)}
			</li>
		);
	};

	const paired = [...(devices ?? [])].sort((x, y) => Number(y.connected) - Number(x.connected));

	return (
		<QuickView
			dir={dir}
			title={b.title}
			backLabel={t.quickPanels.backToControls}
			onBack={onBack}
			actions={
				<>
					<QuickIconButton
						label={b.moreSettings}
						onClick={() => void invoke("open_bluetooth_settings").catch(() => {})}
					>
						<Settings aria-hidden="true" />
					</QuickIconButton>
					<QuickSwitch on={enabled} label={b.title} disabled={toggleBusy} onToggle={onToggle} />
				</>
			}
		>
			{!enabled ? (
				<p className="q-none">{b.off}</p>
			) : (
				<div className="q-list">
					{paired.length > 0 && (
						<>
							<h3>{t.quickPanels.usedBefore}</h3>
							<ul>{paired.map(deviceRow)}</ul>
						</>
					)}
					<h3>{b.available}</h3>
					{nearby.length > 0 ? (
						<ul>{nearby.map(nearbyRow)}</ul>
					) : (
						<p className="q-none">{b.looking}</p>
					)}
				</div>
			)}
		</QuickView>
	);
}
