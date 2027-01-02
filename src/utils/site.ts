/** Public site identity used by shared chrome. Spec defaults until swapped. */
export const SITE_NAME = "Ryan Dey";
export const CONTACT_EMAIL = "ryandeyp@gmail.com";
export const GITHUB_URL = "https://github.com/ryandey";
export const LINKEDIN_URL = "https://www.linkedin.com/in/ryanpdey";

export const PRIMARY_NAV = [
	{ label: "Projects", href: "/projects" },
	{ label: "About", href: "/#about" },
	{ label: "Contact", href: "/#contact" },
] as const;

const TRAILING_SLASHES = /\/+$/;

/** True for the page itself and for nested paths, ignoring hash-only links. */
export function isCurrentNav(href: string, currentUrl: URL): boolean {
	let target: URL;
	try {
		target = new URL(href, currentUrl);
	} catch {
		return false;
	}
	if (target.origin !== currentUrl.origin || target.hash) return false;
	const currentPath = currentUrl.pathname.replace(TRAILING_SLASHES, "") || "/";
	const path = target.pathname.replace(TRAILING_SLASHES, "") || "/";
	return path === currentPath || (path !== "/" && currentPath.startsWith(`${path}/`));
}

export function resolveThemeCookie(value: string | undefined): "light" | "dark" | null {
	return value === "light" || value === "dark" ? value : null;
}
