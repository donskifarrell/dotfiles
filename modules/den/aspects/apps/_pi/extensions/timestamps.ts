import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

// Local ISO-8601 with offset, ms precision.
function displayTimestamp(value = Date.now()): string {
	const date = new Date(value);
	const part = (number: number, width = 2) => String(number).padStart(width, "0");
	const offset = -date.getTimezoneOffset();
	const sign = offset >= 0 ? "+" : "-";
	return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}T${part(date.getHours())}:${part(date.getMinutes())}:${part(date.getSeconds())}.${part(date.getMilliseconds(), 3)}${sign}${part(Math.floor(Math.abs(offset) / 60))}:${part(Math.abs(offset) % 60)}`;
}

function log(ctx: ExtensionContext, value: number | undefined, message: string): void {
	if (ctx.mode === "tui") ctx.ui.notify(`[${displayTimestamp(value)}] ${message}`, "info");
}

export default function timestamps(pi: ExtensionAPI) {
	pi.on("message_start", (event, ctx) => {
		const message = event.message;
		if (message.role === "user") log(ctx, message.timestamp, "Prompt sent.");
		if (message.role === "assistant") {
			log(ctx, message.timestamp, `${message.provider}/${message.model} response started.`);
		}
	});

	pi.on("message_end", (event, ctx) => {
		const message = event.message;
		if (message.role === "assistant") {
			log(ctx, Date.now(), `${message.provider}/${message.model} response ended (${message.stopReason}).`);
		}
	});

	pi.on("tool_execution_start", (event, ctx) => {
		log(ctx, Date.now(), `Handed to ${event.toolName}.`);
	});

	pi.on("tool_execution_end", (event, ctx) => {
		log(ctx, Date.now(), `${event.toolName} returned${event.isError ? " with an error" : ""}.`);
	});
}
