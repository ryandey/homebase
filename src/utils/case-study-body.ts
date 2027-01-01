import type { PortableTextBlock } from "emdash";

export type DiagramKey =
	| "napp-performance"
	| "napp-auth-architecture"
	| "uiview-performance"
	| "monorepo-convergence"
	| "tachyon-split-plane"
	| "tachyon-latency"
	| "tachyon-privacy"
	| "tachyon-turn"
	| "tachyon-capacity"
	| "tachyon-gaming";

export type CaseStudySegment =
	| { kind: "prose"; blocks: PortableTextBlock[] }
	| { kind: "diagram"; id: DiagramKey };

const DIAGRAM_KEYS = new Set<string>([
	"napp-performance",
	"napp-auth-architecture",
	"uiview-performance",
	"monorepo-convergence",
	"tachyon-split-plane",
	"tachyon-latency",
	"tachyon-privacy",
	"tachyon-turn",
	"tachyon-capacity",
	"tachyon-gaming",
]);

function blockText(block: PortableTextBlock): string {
	const children = (block as { children?: Array<{ text?: string }> }).children;
	if (!children) return "";
	return children.map((child) => child.text ?? "").join("");
}

function diagramFromText(text: string): DiagramKey | null {
	if (text.includes("UiViewPerformanceDiagram") || text.includes("uiview-performance")) {
		return "uiview-performance";
	}
	if (
		text.includes("MonorepoConvergenceDiagram") ||
		text.includes("monorepo-convergence")
	) {
		return "monorepo-convergence";
	}
	if (text.includes("NappPerformanceDiagram") || text.includes("napp-performance")) {
		return "napp-performance";
	}
	if (text.includes("NappAuthDiagram") || text.includes("napp-auth-architecture")) {
		return "napp-auth-architecture";
	}
	if (text.includes("tachyon-split-plane")) return "tachyon-split-plane";
	if (text.includes("tachyon-latency")) return "tachyon-latency";
	if (text.includes("tachyon-privacy")) return "tachyon-privacy";
	if (text.includes("tachyon-turn")) return "tachyon-turn";
	if (text.includes("tachyon-capacity")) return "tachyon-capacity";
	if (text.includes("tachyon-gaming")) return "tachyon-gaming";
	return null;
}

function isDiagramKey(value: string): value is DiagramKey {
	return DIAGRAM_KEYS.has(value);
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
		if (!isDiagramKey(id) || seen.has(id)) continue;
		segments.push({ kind: "diagram", id });
	}

	return segments;
}
