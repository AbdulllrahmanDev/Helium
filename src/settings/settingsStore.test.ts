// @ts-expect-error -- bun:test is provided by Bun's test runner (@types/bun is not installed)
import { describe, expect, test } from "bun:test";
import { createSettingSaver, createSettingsStore, type StorageLike } from "./settingsStore";

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
	const data = new Map<string, string>(Object.entries(initial));
	return {
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => {
			data.set(key, value);
		},
		removeItem: (key) => {
			data.delete(key);
		}
	};
}

describe("settingsStore", () => {
	test("reads lazily from storage and keeps Object.is stability", () => {
		const storage = createMemoryStorage({ "helium-time-format-24h": "true" });
		const store = createSettingsStore(storage);

		const first = store.get("helium-time-format-24h");
		const second = store.get("helium-time-format-24h");
		expect(first).toBe("true");
		expect(Object.is(first, second)).toBe(true);
		expect(store.get("helium-missing-key")).toBeNull();
	});

	test("setLocal notifies only subscribers for the modified key and skips no-op updates", () => {
		const storage = createMemoryStorage({ "helium-a": "1", "helium-b": "2" });
		const store = createSettingsStore(storage);

		let aCalls = 0;
		let bCalls = 0;
		store.subscribe("helium-a", () => {
			aCalls += 1;
		});
		store.subscribe("helium-b", () => {
			bCalls += 1;
		});

		store.setLocal("helium-a", "1");
		expect(aCalls).toBe(0);
		expect(bCalls).toBe(0);

		store.setLocal("helium-a", "next");
		expect(aCalls).toBe(1);
		expect(bCalls).toBe(0);
		expect(store.get("helium-a")).toBe("next");
		expect(storage.getItem("helium-a")).toBe("next");
	});

	test("setLocal(key, null) removes from storage and returns null", () => {
		const storage = createMemoryStorage({ "helium-a": "1" });
		const store = createSettingsStore(storage);

		let calls = 0;
		store.subscribe("helium-a", () => {
			calls += 1;
		});

		store.setLocal("helium-a", null);
		expect(calls).toBe(1);
		expect(store.get("helium-a")).toBeNull();
		expect(storage.getItem("helium-a")).toBeNull();
	});

	test("hydrate notifies only changed keys and preserves unchanged keys", () => {
		const storage = createMemoryStorage({
			"helium-same": "yes",
			"helium-changed": "old"
		});
		const store = createSettingsStore(storage);

		let sameCalls = 0;
		let changedCalls = 0;
		store.subscribe("helium-same", () => {
			sameCalls += 1;
		});
		store.subscribe("helium-changed", () => {
			changedCalls += 1;
		});

		store.hydrate({
			"helium-same": "yes",
			"helium-changed": "new",
			"helium-added": 42
		});

		expect(sameCalls).toBe(0);
		expect(changedCalls).toBe(1);
		expect(store.get("helium-changed")).toBe("new");
		expect(store.get("helium-added")).toBe("42");
	});

	test("unsubscribe stops further notifications", () => {
		const store = createSettingsStore(createMemoryStorage());
		let calls = 0;
		const unsub = store.subscribe("helium-k", () => {
			calls += 1;
		});

		store.setLocal("helium-k", "1");
		expect(calls).toBe(1);
		unsub();
		store.setLocal("helium-k", "2");
		expect(calls).toBe(1);
	});
});

describe("createSettingSaver", () => {
	const later = () => new Promise((resolve) => setTimeout(resolve, 5));

	test("writes the newest value of a drag, not every step", async () => {
		const store = createSettingsStore();
		const written: string[] = [];
		const saver = createSettingSaver(
			store,
			async (_, value) => {
				written.push(value);
				await later();
			},
			0
		);
		for (const value of ["#111111", "#222222", "#333333"]) saver.save("k", value);
		expect(store.get("k")).toBe("#333333");
		expect(saver.isSaving("k")).toBe(true);
		while (saver.isSaving("k")) await later();
		expect(written).toEqual(["#111111", "#333333"]);
		expect(store.get("k")).toBe("#333333");
	});

	test("goes back to the last saved value when a write fails", async () => {
		const store = createSettingsStore();
		store.setLocal("k", "old");
		const saver = createSettingSaver(store, async () => Promise.reject(new Error("disk")), 0);
		saver.save("k", "new");
		while (saver.isSaving("k")) await later();
		expect(store.get("k")).toBe("old");
	});
});
