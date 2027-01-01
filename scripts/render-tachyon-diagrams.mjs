import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const sourceDir = join(root, "diagrams", "tachyon");
const outDir = join(root, "src", "components", "diagrams", "tachyon");
const config = join(sourceDir, "mermaid.config.json");
const puppeteer = join(sourceDir, "puppeteer.json");

mkdirSync(outDir, { recursive: true });

const sources = readdirSync(sourceDir).filter((name) => name.endsWith(".mmd"));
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
	svg = svg.replace("</svg>", `${themeStyle(id)}</svg>`);
	writeFileSync(output, svg);
	console.log(`rendered ${name}`);
}
