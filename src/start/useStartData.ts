import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useTauriEvent } from "../hooks/useTauriEvent";
import { seedStore, type RecentFile, type StartApp, type StartStore } from "./model";

export interface StartFolder {
	id: "downloads" | "documents" | "pictures" | "pc";
	path: string;
	icon: string | null;
}

export interface StartInfo {
	user: string;
	folders: StartFolder[];
}

const EMPTY: StartStore = { workspaces: [], groups: [] };

/** One entry per name: a program is often listed by its id and by its shortcut. */
function unique(apps: StartApp[]): StartApp[] {
	const seen = new Set<string>();
	return apps
		.filter(({ name }) => {
			const key = name.trim().toLowerCase();
			return !!key && !seen.has(key) && !!seen.add(key);
		})
		.map(({ name, path }) => ({ name, path }));
}

export function useStartData(open: boolean) {
	const [apps, setApps] = useState<StartApp[]>([]);
	const [recent, setRecent] = useState<RecentFile[]>([]);
	const [info, setInfo] = useState<StartInfo>({ user: "", folders: [] });
	const [store, setStore] = useState<StartStore>(EMPTY);
	const storeRef = useRef(store);
	// "locked": the file couldn't be read, so nothing may be written over it.
	const [state, setState] = useState<"loading" | "ready" | "locked">("loading");

	const loadApps = useCallback(() => {
		invoke<StartApp[]>("get_installed_apps")
			.then((list) => list.length > 0 && setApps(unique(list)))
			.catch(() => {});
	}, []);

	useEffect(() => {
		loadApps();
		invoke<StartInfo>("start_menu_info").then(setInfo, () => {});
		invoke<StartStore>("start_menu_load").then(
			(saved) => {
				storeRef.current = saved;
				setStore(saved);
				setState("ready");
			},
			(e) => {
				console.error("Start menu pins could not be read:", e);
				setState("locked");
			}
		);
	}, [loadApps]);

	useTauriEvent("installed-apps-updated", loadApps);

	useEffect(() => {
		if (open) invoke<RecentFile[]>("start_menu_recent").then(setRecent, () => {});
	}, [open]);

	const save = useCallback(
		(next: StartStore): Promise<void> => {
			storeRef.current = next;
			setStore(next);
			return state === "ready"
				? invoke<void>("start_menu_save", { store: next })
				: Promise.reject(new Error("The saved pins could not be read"));
		},
		[state]
	);

	// First run: fill the workspaces from what is installed.
	useEffect(() => {
		if (state === "loading" || apps.length === 0 || storeRef.current.workspaces.length > 0) return;
		let cancelled = false;
		invoke<StartApp[]>("load_pinned_apps")
			.catch(() => [] as StartApp[])
			.then((dock) => {
				if (cancelled || storeRef.current.workspaces.length > 0) return;
				save(
					seedStore(
						apps,
						dock.map((a) => a.name)
					)
				).catch(() => {});
			});
		return () => {
			cancelled = true;
		};
	}, [state, apps, save]);

	return { apps, recent, info, store, storeRef, save };
}
