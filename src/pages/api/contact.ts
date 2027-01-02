import type { APIRoute } from "astro";
import { handleContactSubmission } from "../../utils/contact";

export const prerender = false;

function wantsJson(request: Request): boolean {
	const accept = request.headers.get("Accept") ?? "";
	const requestedWith = request.headers.get("X-Requested-With") ?? "";
	return accept.includes("application/json") || requestedWith === "fetch";
}

function redirectHome(request: Request, status: "sent" | "error"): Response {
	const url = new URL("/", request.url);
	url.searchParams.set("contact", status);
	url.hash = "contact";
	return Response.redirect(url, 303);
}

export const POST: APIRoute = async ({ request }) => {
	const contentType = request.headers.get("Content-Type") ?? "";
	if (
		!contentType.includes("application/x-www-form-urlencoded") &&
		!contentType.includes("multipart/form-data")
	) {
		const result = {
			ok: false as const,
			status: 415,
			error: "Submit the form as multipart or URL-encoded data.",
		};
		return wantsJson(request)
			? Response.json(result, { status: result.status })
			: redirectHome(request, "error");
	}

	const form = await request.formData();
	const result = await handleContactSubmission(request, form);

	if (wantsJson(request)) {
		return Response.json(result, { status: result.ok ? 200 : result.status });
	}

	return redirectHome(request, result.ok ? "sent" : "error");
};

export const GET: APIRoute = async () =>
	Response.json({ ok: false, error: "Use POST." }, { status: 405 });
