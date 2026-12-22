/** Optional contact-form bindings. Secrets stay out of wrangler.jsonc. */
interface Env {
	MEDIA: R2Bucket;
	DB: D1Database;
	EMAIL?: SendEmail;
	PUBLIC_TURNSTILE_SITE_KEY?: string;
	TURNSTILE_SECRET_KEY?: string;
	TURNSTILE_HOSTNAMES?: string;
	CONTACT_TO_EMAIL?: string;
	CONTACT_FROM_EMAIL?: string;
	RESEND_API_KEY?: string;
}

interface Window {
	turnstile?: { reset?: (widgetId?: string) => void };
}
