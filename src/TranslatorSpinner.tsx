import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { initTheme } from "./theme";
import "./TranslatorWindows.css";
import { subscribe } from "./hooks/useTauriEvent";

interface SpinnerState {
	visible: boolean;
	label?: string;
}

function TranslatorSpinnerApp() {
	const [label, setLabel] = useState("جاري المعالجة");

	useEffect(() => {
		return initTheme();
	}, []);

	useEffect(() => {
		let liveReceived = false;
		const unlisten = subscribe<SpinnerState>("translator-spinner-state", (payload) => {
			liveReceived = true;
			if (payload?.label) {
				setLabel(payload.label);
			}
		});

		invoke<SpinnerState | null>("translator_get_initial_state", { window: "translator-spinner" })
			.then((initial) => {
				if (!liveReceived && initial?.label) {
					setLabel(initial.label);
				}
			})
			.catch(() => {});

		return () => {
			unlisten();
		};
	}, []);

	return (
		<div className="tr-spinner-shell" dir="rtl">
			<div className="tr-spinner-pill">
				<span className="tr-spinner-ring" />
				<span>{label}</span>
			</div>
		</div>
	);
}

createRoot(document.getElementById("root") as HTMLElement).render(
	<StrictMode>
		<TranslatorSpinnerApp />
	</StrictMode>
);
