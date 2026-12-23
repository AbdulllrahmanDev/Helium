// @ts-expect-error -- bun:test is provided by Bun's test runner (@types/bun is not installed)
import { afterAll, describe, expect, mock, test } from "bun:test";

type Handler = (event: { payload: unknown }) => void;

let resolveListen: (unlisten: () => void) => void = () => {};
let emit: Handler = () => {};
const unlisten = mock(() => {});

mock.module("@tauri-apps/api/event", () => ({
	listen: (_event: string, handler: Handler) => {
		emit = handler;
		return new Promise<() => void>((resolve) => {
			resolveListen = resolve;
		});
	}
}));

const { subscribe } = await import("./useTauriEvent");

afterAll(() => mock.restore());

describe("subscribe", () => {
	test("removes the listener when unsubscribed before listen() resolves", async () => {
		unlisten.mockClear();
		const received: unknown[] = [];
		const stop = subscribe("event", (payload) => received.push(payload));

		stop();
		emit({ payload: "late" });
		resolveListen(unlisten);
		await Promise.resolve();
		await Promise.resolve();

		expect(received).toEqual([]);
		expect(unlisten).toHaveBeenCalledTimes(1);
	});

	test("delivers payloads until unsubscribed", async () => {
		unlisten.mockClear();
		const received: unknown[] = [];
		const stop = subscribe<number>("event", (payload) => received.push(payload));
		resolveListen(unlisten);
		await Promise.resolve();

		emit({ payload: 1 });
		stop();
		emit({ payload: 2 });
		await Promise.resolve();
		await Promise.resolve();

		expect(received).toEqual([1]);
		expect(unlisten).toHaveBeenCalledTimes(1);
	});
});
