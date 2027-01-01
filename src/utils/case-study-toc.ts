import type { PortableTextBlock } from "emdash";

export interface CaseStudyTocItem {
	id: string;
	text: string;
}

export type CaseStudyHeadingBlock = PortableTextBlock & {
	headingId?: string;
	tocLabel?: string;
};

function tocLabel(block: CaseStudyHeadingBlock): string {
	return typeof block.tocLabel === "string" ? block.tocLabel.trim() : "";
}

function blockText(block: PortableTextBlock): string {
	const children = (block as { children?: Array<{ text?: string }> }).children;
	if (!children) return "";
	return children.map((child) => child.text ?? "").join("").trim();
}

function slugify(text: string): string {
	const slug = text
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return slug || "section";
}

function uniqueId(base: string, used: Map<string, number>): string {
	const count = used.get(base) ?? 0;
	used.set(base, count + 1);
	return count === 0 ? base : `${base}-${count + 1}`;
}

/** Copy h2 blocks with stable ids derived from their heading text. */
export function withCaseStudyHeadingIds(
	body: PortableTextBlock[] | undefined,
): CaseStudyHeadingBlock[] {
	const used = new Map<string, number>();
	return (body ?? []).map((block) => {
		if (block._type !== "block" || block.style !== "h2") return block;
		const text = blockText(block);
		if (!text) return block;
		return {
			...block,
			headingId: uniqueId(slugify(text), used),
		};
	});
}

export function caseStudyToc(
	body: CaseStudyHeadingBlock[] | undefined,
): CaseStudyTocItem[] {
	const items: CaseStudyTocItem[] = [];
	for (const block of body ?? []) {
		if (block._type !== "block" || block.style !== "h2" || !block.headingId) {
			continue;
		}
		const text = tocLabel(block) || blockText(block);
		if (!text) continue;
		items.push({ id: block.headingId, text });
	}
	return items;
}
