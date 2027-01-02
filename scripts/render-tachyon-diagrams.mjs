import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const sourceDir = join(root, "diagrams", "tachyon");
const outDir = join(root, "src", "components", "diagrams", "tachyon");
const config = join(sourceDir, "mermaid.config.json");
const puppeteer = join(sourceDir, "puppeteer.json");

mkdirSync(outDir, { recursive: true });

const sources = readdirSync(sourceDir).filter((name) => name.endsWith(".mmd") && !name.startsWith("_"));
if (sources.length === 0) throw new Error("No Tachyon Mermaid sources found");

function themeStyle(id) {
	return `<style>
#${id}{font-family:var(--font-sans),Instrument Sans,sans-serif;}
#${id} .node rect,#${id} .node circle,#${id} .node ellipse,#${id} .node polygon,#${id} .node path{fill:var(--color-surface)!important;stroke:var(--color-border-strong)!important;stroke-width:1px!important;}
#${id} .cluster rect{fill:var(--color-bg)!important;stroke:var(--color-border)!important;stroke-width:1px!important;}
#${id} .label text,#${id} .cluster text,#${id} .cluster-label text,#${id} text{fill:var(--color-text)!important;}
#${id} .edgePaths .path,#${id} .flowchart-link{stroke:var(--color-muted)!important;stroke-width:1px!important;fill:none!important;}
#${id} .marker,#${id} .arrowMarkerPath,#${id} .marker path{fill:var(--color-muted)!important;stroke:var(--color-muted)!important;}
#${id} .edgeLabel rect,#${id} .labelBkg{fill:var(--color-bg)!important;background-color:var(--color-bg)!important;}
#${id} .node.accent rect{stroke:var(--color-brand)!important;}
</style>`;
}

function architectureThemeStyle(id) {
	return `<style>
#${id}{font-family:var(--font-sans),Instrument Sans,sans-serif;font-size:16px;}
#${id} text,#${id} .architecture-service-label,#${id} .architecture-service-label text{fill:var(--color-text)!important;font-size:16px!important;}
#${id} .architecture-service svg>g>rect,#${id} .architecture-groups svg>g>rect{fill:var(--color-surface)!important;stroke:var(--color-border-strong)!important;stroke-width:1px!important;}
#${id} .architecture-groups svg>g>rect{fill:var(--color-bg)!important;}
#${id} .architecture-service svg path,#${id} .architecture-service svg line,#${id} .architecture-service svg ellipse,#${id} .architecture-service svg circle,#${id} .architecture-service svg rect:not([width="80"]),#${id} .architecture-groups svg path,#${id} .architecture-groups svg line,#${id} .architecture-groups svg ellipse,#${id} .architecture-groups svg circle,#${id} .architecture-groups svg rect:not([width="80"]){stroke:var(--color-text)!important;}
#${id} .architecture-service svg [style*="fill: #fff"],#${id} .architecture-service svg [style*="fill:#fff"],#${id} .architecture-groups svg [style*="fill: #fff"],#${id} .architecture-groups svg [style*="fill:#fff"]{fill:var(--color-text)!important;}
#${id} .architecture-service svg [style*="fill: none"],#${id} .architecture-groups svg [style*="fill: none"]{fill:none!important;}
#${id} .node-bkg{fill:var(--color-bg)!important;stroke:var(--color-border-strong)!important;stroke-width:1px!important;stroke-dasharray:4 3!important;}
#${id} .edge{stroke:var(--color-muted)!important;stroke-width:1px!important;fill:none!important;}
#${id} .arrow{fill:var(--color-muted)!important;stroke:none!important;}
#${id} .label rect,#${id} .background,#${id} .labelBkg{fill:var(--color-bg)!important;background-color:var(--color-bg)!important;}
#${id} .architecture-service.accent svg>g>rect{stroke:var(--color-brand)!important;}
#${id} .edge.accent{stroke:var(--color-brand)!important;}
#${id} .arrow.accent{fill:var(--color-brand)!important;}
</style>`;
}

function unrotateArchitectureEdgeLabels(svg, stacked) {
	const offset = stacked ? 36 : 22;
	return svg.replace(
		/transform="translate\(([^"]+)\)\s+rotate\(-90\)"/g,
		`transform="translate($1) translate(${offset}, 0)"`,
	).replace(
		/transform="(?:&#10;|\s)*translate\(([^)]+)\)(?:&#10;|\s)*translate\(([^)]+)\)(?:&#10;|\s)*rotate\((-?45), 0, ([^)]+)\)(?:&#10;|\s)*"/g,
		'transform="translate($1) translate($2)"',
	);
}

function wrapArchitectureLabel(text, maxChars) {
	const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
	const lines = [];
	let line = "";
	for (const word of words) {
		const next = line ? `${line} ${word}` : word;
		if (line && next.length > maxChars) {
			lines.push(line);
			line = word;
		} else {
			line = next;
		}
	}
	if (line) lines.push(line);
	return lines;
}

function architectureServiceTitles(source) {
	const titles = new Map();
	for (const match of source.matchAll(/^\s*service\s+([A-Za-z0-9_]+)\([^)]+\)\[([^\]]+)\]/gm)) {
		titles.set(match[1], match[2]);
	}
	return titles;
}

function architectureEdgeTitles(source) {
	return [...source.matchAll(/-\[([^\]]+)\]-?>/g)].map((match) => match[1]);
}

function extractGroupBlock(svg, marker) {
	const start = svg.indexOf(marker);
	if (start === -1) return null;
	let depth = 0;
	const tag = /<\/?g\b[^>]*>/g;
	tag.lastIndex = start;
	let match;
	while ((match = tag.exec(svg))) {
		if (match[0].startsWith("</")) depth -= 1;
		else depth += 1;
		if (depth === 0) return { start, end: match.index + match[0].length };
	}
	return null;
}

function rewrapArchitectureEdgeLabels(svg, source, maxChars) {
	const titles = architectureEdgeTitles(source);
	const block = extractGroupBlock(svg, '<g class="architecture-edges">');
	if (!block) return svg;
	let index = 0;
	const rewritten = svg.slice(block.start, block.end).replace(/<text y="-10.1" style="">[\s\S]*?<\/text>/g, (full) => {
		const title = titles[index++];
		if (!title) return full;
		const lines = wrapArchitectureLabel(title, maxChars);
		const tspans = lines.map((line, lineIndex) => {
			const y = lineIndex === 0 ? "-0.1em" : `${(lineIndex * 1.1).toFixed(1)}em`;
			return `<tspan class="text-outer-tspan row" x="0" y="${y}" dy="1.1em"><tspan font-style="normal" class="text-inner-tspan" font-weight="normal">${line}</tspan></tspan>`;
		}).join("");
		return `<text y="-10.1" style="">${tspans}</text>`;
	});
	return `${svg.slice(0, block.start)}${rewritten}${svg.slice(block.end)}`;
}

function liftArchitectureGroupTitles(svg) {
	return svg.replace(
		/<g transform="translate\(([-\d.]+), ([-\d.]+)\)">\s*<g>\s*<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="[\d.]+" height="[\d.]+" viewBox="0 0 80 80">/g,
		(full, x, y) => full.replace(`translate(${x}, ${y})`, `translate(${x}, ${Number(y) - 16})`),
	).replace(
		/dominant-baseline="start" text-anchor="start" transform="translate\(([-\d.]+), ([-\d.]+)\)"/g,
		(_full, x, y) => `dominant-baseline="start" text-anchor="start" transform="translate(${x}, ${Number(y) - 16})"`,
	);
}

function shiftEdgeLabel(svg, id, edgeId, dx, dy) {
	const marker = `id="${id}-${edgeId}"`;
	const at = svg.indexOf(marker);
	if (at === -1) return svg;
	const nextEdge = svg.indexOf('class="edge', at + marker.length);
	const end = nextEdge === -1 ? svg.length : nextEdge;
	const slice = svg.slice(at, end);
	const match = slice.match(/<g dy="1em"[^>]*transform="translate\(([-\d.]+),\s*([-\d.]+)\)([^"]*)"/);
	if (!match) return svg;
	const next = slice.replace(
		match[0],
		match[0].replace(
			`translate(${match[1]}, ${match[2]})`,
			`translate(${Number(match[1]) + dx}, ${Number(match[2]) + dy})`,
		),
	);
	return `${svg.slice(0, at)}${next}${svg.slice(end)}`;
}

function placeArchitectureEdgeLabels(svg, id, stacked) {
	if (stacked) {
		svg = shiftEdgeLabel(svg, id, "L_store_queue_0", -36, 18);
		svg = shiftEdgeLabel(svg, id, "L_store_postgres_0", 36, 18);
		svg = shiftEdgeLabel(svg, id, "L_egress_llamaswap_0", 58, 0);
		svg = shiftEdgeLabel(svg, id, "L_egress_vercel_0", 72, 0);
		svg = shiftEdgeLabel(svg, id, "L_vercel_openrouter_0", 64, 0);
		svg = shiftEdgeLabel(svg, id, "L_client_mesh_ingest_0", 10, 0);
	} else {
		svg = shiftEdgeLabel(svg, id, "L_store_queue_0", -18, -30);
		svg = shiftEdgeLabel(svg, id, "L_store_postgres_0", 18, -30);
		svg = shiftEdgeLabel(svg, id, "L_vercel_openrouter_0", 0, -22);
		svg = shiftEdgeLabel(svg, id, "L_egress_vercel_0", 48, 0);
		svg = shiftEdgeLabel(svg, id, "L_egress_llamaswap_0", -10, -8);
	}
	return svg;
}

function architectureGroupTitles(source) {
	return [...source.matchAll(/^\s*group\s+([A-Za-z0-9_]+)\([^)]+\)\[([^\]]+)\]/gm)].map((match) => ({
		id: match[1],
		title: match[2],
	}));
}

function architectureEdges(source) {
	const edges = [];
	for (const match of source.matchAll(/^\s*([A-Za-z0-9_]+):([TBLR])\s+--\s+([TBLR]):([A-Za-z0-9_]+)/gm)) {
		edges.push({ from: match[1], fromPort: match[2], to: match[4], toPort: match[3], label: null, directed: false });
	}
	for (const match of source.matchAll(/^\s*([A-Za-z0-9_]+):([TBLR])\s+-->(?:\s+)?([TBLR]):([A-Za-z0-9_]+)/gm)) {
		edges.push({ from: match[1], fromPort: match[2], to: match[4], toPort: match[3], label: null, directed: true });
	}
	for (const match of source.matchAll(/^\s*([A-Za-z0-9_]+):([TBLR])\s+-\[([^\]]+)\]->\s+([TBLR]):([A-Za-z0-9_]+)/gm)) {
		edges.push({ from: match[1], fromPort: match[2], to: match[5], toPort: match[4], label: match[3], directed: true });
	}
	return edges;
}

function architectureMembership(source) {
	const groups = new Map();
	for (const match of source.matchAll(/^\s*(?:service|junction)\s+([A-Za-z0-9_]+)(?:\([^)]+\))?(?:\[[^\]]+\])?\s+in\s+([A-Za-z0-9_]+)/gm)) {
		if (!groups.has(match[2])) groups.set(match[2], []);
		groups.get(match[2]).push(match[1]);
	}
	return groups;
}

function tspansFor(lines) {
	return lines.map((line, index) => {
		const y = index === 0 ? "-0.1em" : `${(index * 1.1).toFixed(1)}em`;
		return `<tspan class="text-outer-tspan row" x="0" y="${y}" dy="1.1em"><tspan font-style="normal" class="text-inner-tspan" font-weight="normal">${line}</tspan></tspan>`;
	}).join("");
}

function rewrapArchitectureGroupTitles(svg, source, maxChars) {
	const titles = architectureGroupTitles(source);
	let index = 0;
	return svg.replace(
		/(dominant-baseline="start" text-anchor="start" transform="translate\([^"]+\)"><g><rect class="background" style="stroke: none"\/><text y="-10.1" style="">)[\s\S]*?<\/text>/g,
		(full, prefix) => {
			const title = titles[index++]?.title;
			if (!title) return full;
			return `${prefix}${tspansFor(wrapArchitectureLabel(title, maxChars))}</text>`;
		},
	);
}

function setNodePosition(svg, id, name, x, y) {
	const service = new RegExp(`(id="${id}-service-${name}" class="architecture-service[^"]*" transform="translate\\()[-\\d.]+,\\s*[-\\d.]+(\\))`);
	if (service.test(svg)) return svg.replace(service, `$1${x},${y}$2`);
	return svg.replace(
		new RegExp(`(class="architecture-junction" transform="translate\\()[-\\d.]+,\\s*[-\\d.]+(\\)">\\s*<g><rect id="${id}-node-${name}")`),
		`$1${x},${y}$2`,
	);
}

function portPoint(node, port, size) {
	if (port === "L") return { x: node.x, y: node.y + size / 2 };
	if (port === "R") return { x: node.x + size, y: node.y + size / 2 };
	if (port === "T") return { x: node.x + size / 2, y: node.y };
	return { x: node.x + size / 2, y: node.y + size };
}

function routeEdge(from, to, fromPort, toPort, jog) {
	if (jog) return jog;
	const start = portPoint(from, fromPort, from.size);
	const end = portPoint(to, toPort, to.size);
	if (Math.abs(start.x - end.x) < 1 || Math.abs(start.y - end.y) < 1) return [start, end];
	if ((fromPort === "L" || fromPort === "R") && (toPort === "L" || toPort === "R")) {
		const midX = (start.x + end.x) / 2;
		return [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end];
	}
	if ((fromPort === "T" || fromPort === "B") && (toPort === "T" || toPort === "B")) {
		const midY = (start.y + end.y) / 2;
		return [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end];
	}
	if (fromPort === "L" || fromPort === "R") return [start, { x: end.x, y: start.y }, end];
	return [start, { x: start.x, y: end.y }, end];
}

function pathFromPoints(points) {
	return points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`).join(" ");
}

function arrowMarkup(points) {
	const end = points[points.length - 1];
	const prev = points[points.length - 2] ?? end;
	const dx = end.x - prev.x;
	const dy = end.y - prev.y;
	if (Math.abs(dx) >= Math.abs(dy)) {
		if (dx >= 0) return { points: "7.3,3.7 0,7.3 0,0", x: end.x - 7.3, y: end.y - 3.7 };
		return { points: "0,3.7 7.3,7.3 7.3,0", x: end.x, y: end.y - 3.7 };
	}
	if (dy >= 0) return { points: "0,0 7.3,0 3.7,7.3", x: end.x - 3.7, y: end.y - 7.3 };
	return { points: "3.7,0 7.3,7.3 0,7.3", x: end.x - 3.7, y: end.y };
}

function labelBox(title, maxChars) {
	const lines = wrapArchitectureLabel(title, maxChars);
	const width = Math.max(...lines.map((line) => line.length), 1) * 10.2;
	return { lines, width, height: lines.length * 18 };
}

function longestSegment(points) {
	let best = { length: -1, a: points[0], b: points[1] ?? points[0] };
	for (let index = 1; index < points.length; index++) {
		const a = points[index - 1];
		const b = points[index];
		const length = Math.hypot(b.x - a.x, b.y - a.y);
		if (length > best.length) best = { length, a, b };
	}
	return best;
}

function edgeLabelPoint(points, stacked, label) {
	const segment = longestSegment(points);
	const horizontal = Math.abs(segment.b.x - segment.a.x) >= Math.abs(segment.b.y - segment.a.y);
	let lx = (segment.a.x + segment.b.x) / 2;
	let ly = (segment.a.y + segment.b.y) / 2;
	if (label === "Gaming Hold") {
		ly -= stacked ? 28 : 26;
		if (!stacked) lx -= 8;
	} else if (label === "Metadata Only") {
		ly -= stacked ? 28 : 26;
		if (!stacked) lx += 8;
	} else if (label === "Private and Idle Hybrid") {
		if (stacked) {
			lx = Math.min(segment.a.x, segment.b.x) + 78;
			ly = Math.min(segment.a.y, segment.b.y) + 36;
		} else {
			ly -= 28;
		}
	} else if (label === "Public Burst Web Only") {
		if (stacked) {
			lx = Math.max(...points.map((point) => point.x)) - 86;
			ly = Math.min(...points.map((point) => point.y)) + 28;
		} else {
			ly -= 28;
		}
	} else if (label === "Cap or 429 Failover") {
		if (stacked) {
			lx = segment.a.x + 78;
			ly = (segment.a.y + segment.b.y) / 2;
		} else {
			ly -= 26;
		}
	} else if (horizontal) {
		ly -= 22;
	} else {
		lx += 52;
	}
	return { lx, ly };
}

function splitPlaneLabel(edge, stacked) {
	if (stacked) {
		if (edge.label === "Gaming Hold") return { lx: 92, ly: 604 };
		if (edge.label === "Metadata Only") return { lx: 236, ly: 604 };
		if (edge.label === "Private and Idle Hybrid") return { lx: 68, ly: 548 };
		if (edge.label === "Public Burst Web Only") return { lx: 268, ly: 548 };
		if (edge.label === "Cap or 429 Failover") return { lx: 214, ly: 1688 };
		return null;
	}
	if (edge.label === "Gaming Hold") return { lx: 430, ly: 444 };
	if (edge.label === "Metadata Only") return { lx: 612, ly: 444 };
	if (edge.label === "Public Burst Web Only") return { lx: 408, ly: 640 };
	return null;
}

function splitPlaneJog(edge, from, to, icon, stacked) {
	const start = portPoint(from, edge.fromPort, icon);
	const end = portPoint(to, edge.toPort, icon);
	const key = `${edge.from}->${edge.to}`;
	if (stacked) {
		if (key === "tailscale->hermes" || key === "tailscale->webui") {
			return [start, { x: start.x, y: 86 }, { x: -22, y: 86 }, { x: -22, y: 142 }, { x: end.x, y: 142 }, end];
		}
		if (key === "hermes->searxng" || key === "webui->searxng") {
			return [start, { x: start.x, y: 248 }, { x: end.x, y: 248 }, end];
		}
		if (key === "hermes->litellm") {
			return [start, { x: start.x, y: 392 }, { x: end.x, y: 392 }, end];
		}
		if (key === "webui->litellm") {
			return [start, { x: start.x, y: 392 }, { x: end.x, y: 392 }, end];
		}
		if (key === "litellm->queue" || key === "litellm->postgres") {
			return [start, { x: start.x, y: 628 }, { x: end.x, y: 628 }, end];
		}
		if (key === "litellm->llamaswap") {
			return [start, { x: 12, y: start.y }, { x: 12, y: end.y }, end];
		}
		if (key === "litellm->vercel") {
			return [start, { x: 328, y: start.y }, { x: 328, y: end.y }, end];
		}
		if (key === "llamaswap->glimmer") {
			return [start, { x: 100, y: start.y }, { x: 100, y: end.y }, end];
		}
		if (key === "llamaswap->qwen") {
			return [start, { x: 84, y: start.y }, { x: 84, y: end.y }, end];
		}
		if (key === "llamaswap->nomic") {
			return [start, { x: 214, y: start.y }, { x: 214, y: end.y }, end];
		}
		return null;
	}
	if (key === "tailscale->hermes" || key === "tailscale->webui") {
		return [start, { x: 140, y: start.y }, { x: 140, y: end.y }, end];
	}
	if (key === "hermes->litellm") {
		return [start, { x: 470, y: start.y }, { x: 470, y: end.y }, end];
	}
	if (key === "webui->litellm") {
		return [start, { x: 470, y: start.y }, { x: 470, y: end.y }, end];
	}
	if (key === "litellm->queue" || key === "litellm->postgres") {
		return [start, { x: start.x, y: 468 }, { x: end.x, y: 468 }, end];
	}
	if (key === "litellm->llamaswap") {
		return [start, { x: 800, y: start.y }, { x: 800, y: end.y }, end];
	}
	if (key === "litellm->vercel") {
		return [start, { x: start.x, y: end.y }, end];
	}
	if (key === "llamaswap->glimmer") {
		return [start, { x: 1000, y: start.y }, { x: 1000, y: end.y }, end];
	}
	if (key === "llamaswap->qwen") {
		return [start, { x: 980, y: start.y }, { x: 980, y: end.y }, end];
	}
	return null;
}

function layoutSplitPlane(svg, id, source, stacked) {
	const icon = stacked ? 34 : 44;
	const wrap = stacked ? 15 : 22;
	const positions = stacked
		? {
			tailscale: { x: 144, y: 28 },
			hermes: { x: 48, y: 150 },
			webui: { x: 240, y: 150 },
			searxng: { x: 144, y: 286 },
			litellm: { x: 144, y: 430 },
			queue: { x: 36, y: 660 },
			postgres: { x: 252, y: 660 },
			llamaswap: { x: 144, y: 820 },
			gemma: { x: 144, y: 950 },
			glimmer: { x: 144, y: 1070 },
			qwen: { x: 144, y: 1190 },
			nomic: { x: 144, y: 1310 },
			hostcli: { x: 144, y: 1430 },
			vercel: { x: 144, y: 1600 },
			openrouter: { x: 144, y: 1740 },
		}
		: {
			tailscale: { x: 36, y: 214 },
			hermes: { x: 200, y: 80 },
			searxng: { x: 200, y: 220 },
			webui: { x: 200, y: 360 },
			litellm: { x: 500, y: 220 },
			queue: { x: 340, y: 500 },
			postgres: { x: 660, y: 500 },
			llamaswap: { x: 860, y: 80 },
			nomic: { x: 860, y: 240 },
			hostcli: { x: 860, y: 400 },
			gemma: { x: 1120, y: 80 },
			glimmer: { x: 1120, y: 240 },
			qwen: { x: 1120, y: 400 },
			vercel: { x: 900, y: 700 },
			openrouter: { x: 1140, y: 700 },
		};

	const titles = architectureServiceTitles(source);
	const nodes = {};
	for (const [name, point] of Object.entries(positions)) {
		nodes[name] = { ...point, size: icon };
		svg = setNodePosition(svg, id, name, point.x, point.y);
	}

	const edges = architectureEdges(source);
	for (const edge of edges) {
		const from = nodes[edge.from];
		const to = nodes[edge.to];
		if (!from || !to) throw new Error(`Missing layout node for ${edge.from} -> ${edge.to}`);
		let jog = splitPlaneJog(edge, from, to, icon, stacked);
		const points = routeEdge(from, to, edge.fromPort, edge.toPort, jog);
		const edgeId = `L_${edge.from}_${edge.to}_0`;
		svg = svg.replace(new RegExp(`(<path d=")[^"]+("[^>]*id="${id}-${edgeId}")`), `$1${pathFromPoints(points)}$2`);
		const marker = `id="${id}-${edgeId}"`;
		const at = svg.indexOf(marker);
		if (at !== -1) {
			const nextEdge = svg.indexOf('class="edge', at + marker.length);
			const endAt = nextEdge === -1 ? svg.length : nextEdge;
			let slice = svg.slice(at, endAt);
			if (edge.directed && slice.includes("<polygon")) {
				const arrow = arrowMarkup(points);
				slice = slice.replace(/<polygon points="[^"]+" transform="translate\([^"]+\)"/, `<polygon points="${arrow.points}" transform="translate(${arrow.x},${arrow.y})"`);
			}
			if (edge.label) {
				const placed = splitPlaneLabel(edge, stacked) ?? edgeLabelPoint(points, stacked, edge.label);
				const { lx, ly } = placed;
				slice = slice.replace(
					/<g dy="1em"[^>]*transform="[^"]+"/,
					`<g dy="1em" alignment-baseline="middle" dominant-baseline="middle" text-anchor="middle" transform="translate(${lx}, ${ly})"`,
				);
			}
			svg = `${svg.slice(0, at)}${slice}${svg.slice(endAt)}`;
		}
	}

	const membership = architectureMembership(source);
	const groupTitles = architectureGroupTitles(source);
	for (const group of groupTitles) {
		const members = membership.get(group.id) ?? [];
		let x1 = Infinity;
		let y1 = Infinity;
		let x2 = -Infinity;
		let y2 = -Infinity;
		for (const name of members) {
			const node = nodes[name];
			if (!node) continue;
			const title = titles.get(name);
			const box = title ? labelBox(title, wrap) : { width: icon, height: 0 };
			x1 = Math.min(x1, node.x + icon / 2 - Math.max(icon, box.width) / 2 - 20);
			y1 = Math.min(y1, node.y - 12);
			x2 = Math.max(x2, node.x + icon / 2 + Math.max(icon, box.width) / 2 + 20);
			y2 = Math.max(y2, node.y + icon + box.height + 16);
		}
		const titleWidth = group.title.length * 9.2;
		x2 = Math.max(x2, x1 + 40 + titleWidth);
		y1 -= 44;
		svg = svg.replace(
			new RegExp(`<rect id="${id}-group-${group.id}" x="[-\\d.]+" y="[-\\d.]+" width="[-\\d.]+" height="[-\\d.]+" class="node-bkg"/>`),
			`<rect id="${id}-group-${group.id}" x="${x1}" y="${y1}" width="${x2 - x1}" height="${y2 - y1}" class="node-bkg"/>`,
		);
		svg = svg.replace(
			new RegExp(`(<rect id="${id}-group-${group.id}"[^/]*/>\\s*<g>\\s*<g transform="translate\\()[-\\d.]+,\\s*[-\\d.]+(\\)"[\\s\\S]*?<g dy="1em" alignment-baseline="middle" dominant-baseline="start" text-anchor="start" transform="translate\\()[-\\d.]+,\\s*[-\\d.]+(\\))`),
			`$1${x1 + 4}, ${y1 + 4}$2${x1 + 24}, ${y1 + 12}$3`,
		);
	}
	return svg;
}

function fitArchitectureViewBox(svg) {
	const groups = [...svg.matchAll(/<rect id="[^"]+-group-[^"]+" x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)];
	if (groups.length === 0) return svg;
	let x = Infinity;
	let y = Infinity;
	let x2 = -Infinity;
	let y2 = -Infinity;
	for (const match of groups) {
		const gx = Number(match[1]);
		const gy = Number(match[2]);
		x = Math.min(x, gx - 8);
		y = Math.min(y, gy - 8);
		x2 = Math.max(x2, gx + Number(match[3]) + 8);
		y2 = Math.max(y2, gy + Number(match[4]) + 8);
	}
	for (const match of svg.matchAll(/class="architecture-service[^"]*" transform="translate\(([-\d.]+),\s*([-\d.]+)\)"/g)) {
		const sx = Number(match[1]);
		const sy = Number(match[2]);
		x = Math.min(x, sx - 16);
		y = Math.min(y, sy - 16);
		x2 = Math.max(x2, sx + 72);
		y2 = Math.max(y2, sy + 96);
	}
	for (const match of svg.matchAll(/<path d="([^"]+)"[^>]*class="edge/g)) {
		const nums = [...match[1].matchAll(/-?[\d.]+/g)].map(Number);
		for (let index = 0; index + 1 < nums.length; index += 2) {
			x = Math.min(x, nums[index] - 10);
			y = Math.min(y, nums[index + 1] - 10);
			x2 = Math.max(x2, nums[index] + 10);
			y2 = Math.max(y2, nums[index + 1] + 10);
		}
	}
	const edgeBlock = extractGroupBlock(svg, '<g class="architecture-edges">');
	if (edgeBlock) {
		const edges = svg.slice(edgeBlock.start, edgeBlock.end);
		for (const match of edges.matchAll(/text-anchor="middle" transform="translate\(([-\d.]+),\s*([-\d.]+)\)"[\s\S]*?<text[\s\S]*?<\/text>/g)) {
			const lines = [...match[0].matchAll(/<tspan class="text-inner-tspan"[^>]*>([^<]*)<\/tspan>/g)].map((item) => item[1]);
			const half = Math.max(36, Math.max(...lines.map((line) => line.length), 1) * 4.6);
			x = Math.min(x, Number(match[1]) - half);
			y = Math.min(y, Number(match[2]) - 22);
			x2 = Math.max(x2, Number(match[1]) + half);
			y2 = Math.max(y2, Number(match[2]) + 22);
		}
	}
	return svg.replace(/viewBox="[^"]+"/, `viewBox="${x} ${y} ${x2 - x} ${y2 - y}"`);
}

function rewrapArchitectureLabels(svg, source, maxChars) {
	const titles = architectureServiceTitles(source);
	return svg.replace(
		/<g id="[^"]+-service-([A-Za-z0-9_]+)" class="architecture-service[\s\S]*?<text y="-10.1" style="">[\s\S]*?<\/text>/g,
		(full, serviceId) => {
			const title = titles.get(serviceId);
			if (!title) return full;
			const lines = wrapArchitectureLabel(title, maxChars);
			const tspans = lines.map((line, index) => {
				const y = index === 0 ? "-0.1em" : `${(index * 1.1).toFixed(1)}em`;
				return `<tspan class="text-outer-tspan row" x="0" y="${y}" dy="1.1em"><tspan font-style="normal" class="text-inner-tspan" font-weight="normal">${line}</tspan></tspan>`;
			}).join("");
			return full.replace(/<text y="-10.1" style="">[\s\S]*?<\/text>/, `<text y="-10.1" style="">${tspans}</text>`);
		},
	);
}

function placeArchitectureGroupsBehind(svg) {
	const block = extractGroupBlock(svg, '<g class="architecture-groups">');
	if (!block) return svg;
	const groups = svg.slice(block.start, block.end);
	const without = `${svg.slice(0, block.start)}${svg.slice(block.end)}`;
	const insertAt = without.indexOf('<g class="architecture-edges">');
	if (insertAt === -1) return svg;
	return `${without.slice(0, insertAt)}${groups}${without.slice(insertAt)}`;
}

function expandArchitectureGroups(svg) {
	const serviceBoxes = [...svg.matchAll(/class="architecture-service[^"]*" transform="translate\(([-\d.]+),([-\d.]+)\)"[\s\S]*?<svg[^>]*width="([\d.]+)"[\s\S]*?<\/svg>/g)].map((match) => {
		const x = Number(match[1]);
		const y = Number(match[2]);
		const size = Number(match[3]);
		const labelLines = (match[0].match(/text-outer-tspan/g) || []).length;
		return {
			x1: x - 8,
			y1: y - 4,
			x2: x + size + 8,
			y2: y + size + 10 + labelLines * 18,
		};
	});
	return svg.replace(
		/<rect id="([^"]+-group-[^"]+)" x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)" class="node-bkg"\/>/g,
		(full, id, x, y, w, h) => {
			let x1 = Number(x);
			let y1 = Number(y) - 18;
			let x2 = x1 + Number(w);
			let y2 = y1 + Number(h) + 18;
			for (const box of serviceBoxes) {
				const cx = (box.x1 + box.x2) / 2;
				const cy = box.y1 + 8;
				if (cx >= x1 - 4 && cx <= x2 + 4 && cy >= y1 - 4 && cy <= y2 + 4) {
					x1 = Math.min(x1, box.x1);
					y1 = Math.min(y1, box.y1);
					x2 = Math.max(x2, box.x2);
					y2 = Math.max(y2, box.y2);
				}
			}
			return `<rect id="${id}" x="${x1}" y="${y1}" width="${x2 - x1}" height="${y2 - y1}" class="node-bkg"/>`;
		},
	);
}

function accentArchitectureFigure(svg, id) {
	svg = svg.replace(
		`id="${id}-service-litellm" class="architecture-service"`,
		`id="${id}-service-litellm" class="architecture-service accent"`,
	);
	for (const edgeId of ["L_tailscale_hermes_0", "L_tailscale_webui_0"]) {
		svg = svg.replace(
			`class="edge" id="${id}-${edgeId}"`,
			`class="edge accent" id="${id}-${edgeId}"`,
		);
		svg = svg.replace(
			new RegExp(`(class="edge accent" id="${id}-${edgeId}"[\\s\\S]*?<polygon[^>]*class=")arrow"`),
			"$1arrow accent\"",
		);
	}
	return svg;
}

for (const name of sources) {
	const input = join(sourceDir, name);
	const output = join(outDir, name.replace(/\.mmd$/, ".svg"));
	const result = spawnSync(
		"cmd",
		["/c", "npx", "mmdc", "-i", input, "-o", output, "-c", config, "-p", puppeteer, "-b", "transparent"],
		{ encoding: "utf8", cwd: root },
	);
	if (result.status !== 0) {
		throw new Error(result.stderr || result.stdout || `Failed to render ${name}`);
	}

	const id = `tachyon-${basename(name, ".mmd").replace(/[^a-z0-9]+/gi, "-")}`;
	const source = readFileSync(input, "utf8");
	const isArchitecture = source.includes("architecture-beta");
	let svg = readFileSync(output, "utf8");
	svg = svg.replaceAll("my-svg", id);
	svg = svg.replace(/<filter[\s\S]*?<\/filter>/g, "");
	svg = svg.replace(/<linearGradient[\s\S]*?<\/linearGradient>/g, "");
	svg = svg.replace(/filter="[^"]*"/g, "");
	svg = svg.replace(/\swidth="[^"]*"/, "");
	svg = svg.replace(/\sheight="[^"]*"/, "");
	if (isArchitecture) {
		const stacked = name.includes(".stack.");
		if (svg.includes('aria-roledescription="error"') || svg.includes("Syntax error")) {
			throw new Error(`Mermaid failed to parse ${name}`);
		}
		svg = rewrapArchitectureLabels(svg, source, stacked ? 15 : 22);
		svg = rewrapArchitectureEdgeLabels(svg, source, stacked ? 16 : 24);
		svg = rewrapArchitectureGroupTitles(svg, source, stacked ? 26 : 32);
		svg = layoutSplitPlane(svg, id, source, stacked);
		svg = placeArchitectureGroupsBehind(svg);
		svg = fitArchitectureViewBox(svg);
		svg = accentArchitectureFigure(svg, id);
	}
	const viewBox = svg.match(/viewBox="([^"]+)"/)?.[1]?.split(/\s+/).map(Number) ?? [];
	const nativeWidth = viewBox[2] ? Math.ceil(viewBox[2]) : null;
	if (nativeWidth) {
		if (svg.includes('style="')) {
			svg = svg.replace('style="', `style="max-width:${nativeWidth}px;`);
		} else {
			svg = svg.replace("<svg ", `<svg style="max-width:${nativeWidth}px" `);
		}
	}
	if (name === "04-turn.wide.mmd") svg = placeTurnFailoverBelow(svg);
	const laidOutWidth = svg.match(/viewBox="([^"]+)"/)?.[1]?.split(/\s+/).map(Number)?.[2];
	if (laidOutWidth) {
		svg = svg.replace(/max-width:\d+px/, `max-width:${Math.ceil(laidOutWidth)}px`);
	}
	const theme = isArchitecture ? architectureThemeStyle(id) : themeStyle(id);
	const closeAt = svg.lastIndexOf("</svg>");
	if (closeAt === -1) throw new Error(`Missing closing svg tag in ${name}`);
	svg = `${svg.slice(0, closeAt)}${theme}</svg>${svg.slice(closeAt + 6)}`;
	writeFileSync(output, svg);
	console.log(`rendered ${name}`);
}

function nodeCenter(svg, key) {
	const match = svg.match(new RegExp(`flowchart-${key}-\\d+"[^>]*transform="translate\\(([0-9.]+), ([0-9.]+)\\)"`));
	if (!match) throw new Error(`Missing node ${key}`);
	return { x: Number(match[1]), y: Number(match[2]) };
}

function setNodeCenter(svg, key, x, y) {
	return svg.replace(
		new RegExp(`(flowchart-${key}-\\d+"[^>]*transform="translate\\()[0-9.]+, [0-9.]+(\\))`),
		`$1${x}, ${y}$2`,
	);
}

function setEdgePath(svg, edgeId, d) {
	return svg.replace(new RegExp(`(<path d=")[^"]+("[^>]*data-id="${edgeId}")`), `$1${d}$2`);
}

function placeTurnFailoverBelow(svg) {
	const triage = nodeCenter(svg, "triage");
	const fan = nodeCenter(svg, "fan");
	const vercel = nodeCenter(svg, "vercel");
	const gap = fan.x - triage.x;
	const synth = { x: vercel.x + gap, y: vercel.y };
	const open = { x: vercel.x, y: vercel.y + 118 };
	const halfW = 84;
	const halfH = 30.8;

	svg = setNodeCenter(svg, "synth", synth.x, synth.y);
	svg = setNodeCenter(svg, "open", open.x, open.y);
	svg = setEdgePath(svg, "L_vercel_synth_0", `M${vercel.x + halfW},${vercel.y}L${synth.x - halfW},${synth.y}`);
	svg = setEdgePath(svg, "L_vercel_open_0", `M${vercel.x},${vercel.y + halfH}L${open.x},${open.y - halfH}`);
	svg = setEdgePath(
		svg,
		"L_open_synth_0",
		`M${open.x + halfW},${open.y}L${synth.x},${open.y}L${synth.x},${synth.y + halfH}`,
	);
	svg = svg.replace(
		/(<g class="edgeLabel" transform="translate\()[^)]+(\)"[^>]*>[\s\S]*?data-id="L_vercel_open_0")/,
		`$1${vercel.x - 78}, ${(vercel.y + open.y) / 2}$2`,
	);

	const width = Math.ceil(synth.x + halfW + 16);
	const height = Math.ceil(open.y + halfH + 16);
	svg = svg.replace(/viewBox="[^"]+"/, `viewBox="4 4 ${width} ${height}"`);
	return svg;
}
