// Live-reload server for the mockup: bun design/settings-redesign/serve.ts
import { watch } from "fs";

const file = `${import.meta.dir}/index.html`;
const clients = new Set<ReadableStreamDefaultController>();
let timer: ReturnType<typeof setTimeout>;

watch(import.meta.dir, () => {
	clearTimeout(timer);
	timer = setTimeout(() => clients.forEach((c) => c.enqueue("data: reload\n\n")), 80);
});

const server = Bun.serve({
	hostname: "127.0.0.1",
	port: Number(process.env.PORT ?? 5510),
	idleTimeout: 0,
	async fetch(req) {
		const { pathname } = new URL(req.url);
		if (pathname === "/__reload") {
			let self: ReadableStreamDefaultController;
			const stream = new ReadableStream({
				start(c) {
					clients.add((self = c));
					c.enqueue(": connected\n\n");
				},
				cancel() {
					clients.delete(self);
				}
			});
			return new Response(stream, { headers: { "content-type": "text/event-stream" } });
		}
		if (pathname !== "/" && pathname !== "/index.html") return new Response("Not found", { status: 404 });
		const html = await Bun.file(file).text();
		return new Response(
			html.replace("</body>", `<script>new EventSource("/__reload").onmessage=()=>location.reload()</script></body>`),
			{ headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }
		);
	}
});

console.log(`Mockup at ${server.url}`);
