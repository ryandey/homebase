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
	let svg = readFileSync(output, "utf8");
	svg = svg.replaceAll("my-svg", id);
	svg = svg.replace(/<filter[\s\S]*?<\/filter>/g, "");
	svg = svg.replace(/<linearGradient[\s\S]*?<\/linearGradient>/g, "");
	svg = svg.replace(/filter="[^"]*"/g, "");
	svg = svg.replace(/\swidth="[^"]*"/, "");
	svg = svg.replace(/\sheight="[^"]*"/, "");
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
	svg = svg.replace("</svg>", `${themeStyle(id)}</svg>`);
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
