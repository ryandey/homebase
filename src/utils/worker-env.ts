import { env } from "cloudflare:workers";

/** Worker env available during SSR with the Cloudflare adapter. */
export function getWorkerEnv(): Env {
	return env as Env;
}

export function readEnvString(
	source: Env,
	key: keyof Env,
): string | undefined {
	const value = source[key];
	return typeof value === "string" && value.trim() ? value.trim() : undefined;
}
