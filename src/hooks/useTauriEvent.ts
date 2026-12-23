import { useEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";

/**
 * Listen to a Tauri event and get a synchronous unsubscribe function back.
 * `listen()` resolves later, so storing its result and calling it on cleanup
 * leaks the listener when a component unmounts first. This handles that case.
 */
export function subscribe<T>(event: string, handler: (payload: T) => void): () => void {
	let active = true;
	const pending = listen<T>(event, (ev) => {
		if (active) handler(ev.payload);
	});
	// Listening only fails while the window is closing, when nothing is left to clean up.
	pending.catch(() => {});

	return () => {
		active = false;
		pending.then((unlisten) => unlisten()).catch(() => {});
	};
}

/**
 * Subscribe to a Tauri event for the lifetime of a component.
 * Uses a ref for `handler` so the listener is registered once per `(event, enabled)`.
 */
export function useTauriEvent<T>(
	event: string,
	handler: (payload: T) => void,
	enabled = true
): void {
	const handlerRef = useRef(handler);
	handlerRef.current = handler;

	useEffect(() => {
		if (!enabled) return;
		return subscribe<T>(event, (payload) => handlerRef.current(payload));
	}, [event, enabled]);
}
