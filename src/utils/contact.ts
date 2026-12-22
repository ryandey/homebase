import { CONTACT_EMAIL } from "./site";
import { getWorkerEnv, readEnvString } from "./worker-env";

export const CONTACT_LIMITS = {
	name: 80,
	email: 120,
	message: 4000,
} as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TURNSTILE_VERIFY_URL =
	"https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type ContactFields = {
	name: string;
	email: string;
	message: string;
	honeypot: string;
	turnstileToken: string;
};

export type ContactResult =
	| { ok: true }
	| { ok: false; status: number; error: string };

export function getTurnstileSiteKey(workerEnv: Env = getWorkerEnv()): string | undefined {
	return (
		readEnvString(workerEnv, "PUBLIC_TURNSTILE_SITE_KEY") ??
		(typeof import.meta.env.PUBLIC_TURNSTILE_SITE_KEY === "string" &&
		import.meta.env.PUBLIC_TURNSTILE_SITE_KEY.trim()
			? import.meta.env.PUBLIC_TURNSTILE_SITE_KEY.trim()
			: undefined)
	);
}

export function parseContactFields(form: FormData): ContactFields {
	return {
		name: String(form.get("name") ?? "").trim(),
		email: String(form.get("email") ?? "").trim(),
		message: String(form.get("message") ?? "").trim(),
		honeypot: String(form.get("website") ?? "").trim(),
		turnstileToken: String(form.get("cf-turnstile-response") ?? "").trim(),
	};
}

export function validateContactFields(fields: ContactFields): string | null {
	if (!fields.name) return "Enter your name.";
	if (fields.name.length > CONTACT_LIMITS.name) {
		return "Name is too long.";
	}
	if (!fields.email) return "Enter your email.";
	if (fields.email.length > CONTACT_LIMITS.email || !EMAIL_PATTERN.test(fields.email)) {
		return "Enter a valid email.";
	}
	if (!fields.message) return "Enter a message.";
	if (fields.message.length > CONTACT_LIMITS.message) {
		return "Message is too long.";
	}
	return null;
}

function allowedTurnstileHostnames(request: Request, workerEnv: Env): Set<string> {
	const configured = readEnvString(workerEnv, "TURNSTILE_HOSTNAMES");
	if (configured) {
		return new Set(
			configured
				.split(",")
				.map((hostname) => hostname.trim().toLowerCase())
				.filter(Boolean),
		);
	}

	const requestHost = new URL(request.url).hostname.toLowerCase();
	const hosts = new Set<string>([requestHost]);
	if (requestHost === "localhost" || requestHost === "127.0.0.1") {
		hosts.add("localhost");
		hosts.add("127.0.0.1");
	}
	return hosts;
}

export async function verifyTurnstileIfConfigured(
	request: Request,
	token: string,
	workerEnv: Env,
): Promise<ContactResult | null> {
	const secret = readEnvString(workerEnv, "TURNSTILE_SECRET_KEY");
	const siteKey = getTurnstileSiteKey(workerEnv);
	if (!secret) return null;
	if (!siteKey) {
		return {
			ok: false,
			status: 503,
			error: "Contact form spam protection is not fully configured.",
		};
	}
	if (!token || token.length > 2048) {
		return { ok: false, status: 400, error: "Complete the spam check and try again." };
	}

	const ip =
		request.headers.get("CF-Connecting-IP") ??
		request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ??
		"";

	let payload: { success?: boolean; hostname?: string; action?: string };
	try {
		const response = await fetch(TURNSTILE_VERIFY_URL, {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				secret,
				response: token,
				...(ip ? { remoteip: ip } : {}),
			}),
			signal: AbortSignal.timeout(10_000),
		});
		if (!response.ok) {
			return { ok: false, status: 403, error: "Spam check failed. Try again." };
		}
		payload = (await response.json()) as {
			success?: boolean;
			hostname?: string;
			action?: string;
		};
	} catch {
		return { ok: false, status: 403, error: "Spam check failed. Try again." };
	}

	const hostname = payload.hostname?.toLowerCase() ?? "";
	const allowed = allowedTurnstileHostnames(request, workerEnv);
	if (
		payload.success !== true ||
		(payload.action && payload.action !== "contact") ||
		!allowed.has(hostname)
	) {
		return { ok: false, status: 403, error: "Spam check failed. Try again." };
	}

	return null;
}

async function ensureContactTable(db: D1Database): Promise<void> {
	await db
		.prepare(
			`CREATE TABLE IF NOT EXISTS contact_submissions (
				id TEXT PRIMARY KEY,
				name TEXT NOT NULL,
				email TEXT NOT NULL,
				message TEXT NOT NULL,
				ip TEXT,
				created_at TEXT NOT NULL
			)`,
		)
		.run();
	await db
		.prepare(
			`CREATE INDEX IF NOT EXISTS contact_submissions_created_at
			 ON contact_submissions (created_at)`,
		)
		.run();
}

async function tooManyRecentSubmissions(db: D1Database, ip: string): Promise<boolean> {
	if (!ip) return false;
	const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
	const row = await db
		.prepare(
			`SELECT COUNT(*) AS count
			 FROM contact_submissions
			 WHERE ip = ? AND created_at >= ?`,
		)
		.bind(ip, since)
		.first<{ count: number }>();
	return (row?.count ?? 0) >= 5;
}

async function storeSubmission(
	db: D1Database,
	fields: ContactFields,
	ip: string,
): Promise<void> {
	await ensureContactTable(db);
	await db
		.prepare(
			`INSERT INTO contact_submissions (id, name, email, message, ip, created_at)
			 VALUES (?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			crypto.randomUUID(),
			fields.name,
			fields.email,
			fields.message,
			ip || null,
			new Date().toISOString(),
		)
		.run();
}

async function sendViaCloudflareEmail(
	workerEnv: Env,
	fields: ContactFields,
): Promise<boolean> {
	const from = readEnvString(workerEnv, "CONTACT_FROM_EMAIL");
	const to = readEnvString(workerEnv, "CONTACT_TO_EMAIL") ?? CONTACT_EMAIL;
	if (!from || typeof workerEnv.EMAIL?.send !== "function") return false;

	await workerEnv.EMAIL.send({
		from,
		to,
		replyTo: fields.email,
		subject: `Portfolio message from ${fields.name}`,
		text: `Name: ${fields.name}\nEmail: ${fields.email}\n\n${fields.message}`,
	});
	return true;
}

async function sendViaResend(workerEnv: Env, fields: ContactFields): Promise<boolean> {
	const apiKey = readEnvString(workerEnv, "RESEND_API_KEY");
	const from = readEnvString(workerEnv, "CONTACT_FROM_EMAIL");
	const to = readEnvString(workerEnv, "CONTACT_TO_EMAIL") ?? CONTACT_EMAIL;
	if (!apiKey || !from) return false;

	const response = await fetch("https://api.resend.com/emails", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${apiKey}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			from,
			to: [to],
			reply_to: fields.email,
			subject: `Portfolio message from ${fields.name}`,
			text: `Name: ${fields.name}\nEmail: ${fields.email}\n\n${fields.message}`,
		}),
	});
	return response.ok;
}

export async function handleContactSubmission(
	request: Request,
	form: FormData,
): Promise<ContactResult> {
	const origin = request.headers.get("Origin");
	if (origin) {
		const requestOrigin = new URL(request.url).origin;
		if (origin !== requestOrigin) {
			return { ok: false, status: 403, error: "Invalid request origin." };
		}
	}

	const fields = parseContactFields(form);
	if (fields.honeypot) return { ok: true };

	const validationError = validateContactFields(fields);
	if (validationError) {
		return { ok: false, status: 400, error: validationError };
	}

	const workerEnv = getWorkerEnv();
	const turnstileError = await verifyTurnstileIfConfigured(
		request,
		fields.turnstileToken,
		workerEnv,
	);
	if (turnstileError) return turnstileError;

	const ip =
		request.headers.get("CF-Connecting-IP") ??
		request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ??
		"";

	let stored = false;
	if (workerEnv.DB) {
		try {
			await ensureContactTable(workerEnv.DB);
			if (await tooManyRecentSubmissions(workerEnv.DB, ip)) {
				return {
					ok: false,
					status: 429,
					error: "Too many messages. Try again later.",
				};
			}
			await storeSubmission(workerEnv.DB, fields, ip);
			stored = true;
		} catch (error) {
			console.error("contact store failed", error);
		}
	}

	let emailed = false;
	try {
		emailed =
			(await sendViaCloudflareEmail(workerEnv, fields)) ||
			(await sendViaResend(workerEnv, fields));
	} catch (error) {
		console.error("contact email failed", error);
	}

	if (!stored && !emailed) {
		return {
			ok: false,
			status: 503,
			error: "Message could not be delivered. Email Ryan directly.",
		};
	}

	return { ok: true };
}
