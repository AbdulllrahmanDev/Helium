import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { StartApp } from "./model";

/* Reading an icon out of a program takes a while the first time, and All apps
   shows over a hundred, so a few are read at once and the rest wait. */
const PARALLEL = 4;
const icons = new Map<string, string | null>();
const waiting = new Map<string, Set<(icon: string | null) => void>>();
const queue: StartApp[] = [];
let running = 0;

function pump() {
	while (running < PARALLEL) {
		const app = queue.shift();
		if (!app) return;
		running++;
		invoke<string | null>("get_app_icon", { path: app.path, name: app.name })
			.catch(() => null)
			.then((icon) => {
				icons.set(app.path, icon);
				waiting.get(app.path)?.forEach((notify) => notify(icon));
				waiting.delete(app.path);
				running--;
				pump();
			});
	}
}

function request(app: StartApp, notify: (icon: string | null) => void): () => void {
	const listeners = waiting.get(app.path);
	if (listeners) listeners.add(notify);
	else {
		waiting.set(app.path, new Set([notify]));
		queue.push(app);
		pump();
	}
	return () => waiting.get(app.path)?.delete(notify);
}

export function Picture({ src, name }: { src: string | null | undefined; name: string }) {
	return src ? (
		<img className="ico" src={src} alt="" draggable={false} />
	) : (
		<span className="ico blank" aria-hidden="true">
			{name.trim().charAt(0).toUpperCase()}
		</span>
	);
}

export function AppIcon({ app }: { app: StartApp }) {
	const [, redraw] = useState(0);
	useEffect(() => {
		if (icons.get(app.path) !== undefined) return;
		return request(app, () => redraw((n) => n + 1));
	}, [app.path]); // eslint-disable-line react-hooks/exhaustive-deps
	return <Picture src={icons.get(app.path)} name={app.name} />;
}
