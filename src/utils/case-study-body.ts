import type { PortableTextBlock } from "emdash";

export type DiagramKey = "napp-performance" | "napp-auth-architecture";

export type CaseStudySegment =
	| { kind: "prose"; blocks: PortableTextBlock[] }
	| { kind: "diagram"; id: DiagramKey };

function blockText(block: PortableTextBlock): string {
	const children = (block as { children?: Array<{ text?: string }> }).children;
	if (!children) return "";
	return children.map((child) => child.text ?? "").join("");
}

function diagramFromText(text: string): DiagramKey | null {
	if (text.includes("NappPerformanceDiagram") || text.includes("napp-performance")) {
		return "napp-performance";
	}
	if (text.includes("NappAuthDiagram") || text.includes("napp-auth-architecture")) {
		return "napp-auth-architecture";
	}
	return null;
}

/** Split Portable Text so diagram placeholders become real SVG slots. */
export function splitCaseStudyBody(
	body: PortableTextBlock[] | undefined,
	fallbackDiagramIds: string[] = [],
): CaseStudySegment[] {
	const segments: CaseStudySegment[] = [];
	let prose: PortableTextBlock[] = [];
	const seen = new Set<DiagramKey>();

	const flush = () => {
		if (prose.length === 0) return;
		segments.push({ kind: "prose", blocks: prose });
		prose = [];
	};

	for (const block of body ?? []) {
		const diagram = diagramFromText(blockText(block));
		if (diagram) {
			flush();
			segments.push({ kind: "diagram", id: diagram });
			seen.add(diagram);
			continue;
		}
		prose.push(block);
	}
	flush();

	for (const id of fallbackDiagramIds) {
		if (id !== "napp-performance" && id !== "napp-auth-architecture") continue;
		if (seen.has(id)) continue;
		segments.push({ kind: "diagram", id });
	}

	return segments;
}
