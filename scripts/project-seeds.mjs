#!/usr/bin/env node
/**
 * Split content.projects out of seed/seed.json, or merge those files back in.
 * EmDash still reads the composed seed/seed.json file.
 */

import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const seedPath = path.join(root, "seed", "seed.json");
const projectsDir = path.join(root, "seed", "projects");

function usage() {
	console.error("Usage: node scripts/project-seeds.mjs <split|merge>");
	process.exit(1);
}

function detectNewline(text) {
	return text.includes("\r\n") ? "\r\n" : "\n";
}

async function writeJson(filePath, value, newline = "\n") {
	const next = `${JSON.stringify(value, null, "\t").replaceAll("\n", newline)}${newline}`;
	try {
		const current = await readFile(filePath, "utf8");
		if (current === next) {
			return;
		}
	} catch (error) {
		if (!error || error.code !== "ENOENT") {
			throw error;
		}
	}
	await writeFile(filePath, next, "utf8");
}

function readJson(filePath) {
	return readFile(filePath, "utf8").then((text) => JSON.parse(text));
}

function projectFileName(slug) {
	return `${slug}.json`;
}

function assertProject(project, source) {
	if (!project || typeof project !== "object" || Array.isArray(project)) {
		throw new Error(`${source} must contain one project object`);
	}
	if (typeof project.slug !== "string" || project.slug.length === 0) {
		throw new Error(`${source} is missing a slug`);
	}
	if (typeof project.id !== "string" || project.id.length === 0) {
		throw new Error(`${source} is missing an id`);
	}
	if (typeof project.status !== "string" || project.status.length === 0) {
		throw new Error(`${source} is missing a status`);
	}
	if (!project.data || typeof project.data !== "object" || Array.isArray(project.data)) {
		throw new Error(`${source} is missing project data`);
	}
	if (typeof project.data.sort_order !== "number") {
		throw new Error(`${source} is missing data.sort_order`);
	}
}

async function loadSeed() {
	const seed = await readJson(seedPath);
	if (!seed.content || typeof seed.content !== "object") {
		throw new Error("seed/seed.json is missing content");
	}
	if (!Array.isArray(seed.content.projects)) {
		throw new Error("seed/seed.json is missing content.projects");
	}
	return seed;
}

async function split() {
	const seed = await loadSeed();
	await mkdir(projectsDir, { recursive: true });

	const written = new Set();
	for (const project of seed.content.projects) {
		assertProject(project, `seed project ${project?.slug ?? "(unknown)"}`);
		const fileName = projectFileName(project.slug);
		await writeJson(path.join(projectsDir, fileName), project);
		written.add(fileName);
	}

	for (const fileName of await readdir(projectsDir)) {
		if (fileName.endsWith(".json") && !written.has(fileName)) {
			await unlink(path.join(projectsDir, fileName));
		}
	}

	console.log(`Split ${written.size} project seeds into seed/projects/`);
}

async function merge() {
	const seed = await loadSeed();
	let fileNames;
	try {
		fileNames = (await readdir(projectsDir)).filter((name) => name.endsWith(".json"));
	} catch (error) {
		if (error && error.code === "ENOENT") {
			throw new Error("seed/projects/ is missing; run npm run seed:split first");
		}
		throw error;
	}

	if (fileNames.length === 0) {
		throw new Error("seed/projects/ has no project JSON files");
	}

	const projects = [];
	const seen = new Set();
	for (const fileName of fileNames) {
		const project = await readJson(path.join(projectsDir, fileName));
		assertProject(project, `seed/projects/${fileName}`);
		if (fileName !== projectFileName(project.slug)) {
			throw new Error(
				`seed/projects/${fileName} slug is ${project.slug}; rename the file to ${projectFileName(project.slug)}`,
			);
		}
		if (seen.has(project.slug)) {
			throw new Error(`Duplicate project slug ${project.slug}`);
		}
		seen.add(project.slug);
		projects.push(project);
	}

	projects.sort((left, right) => {
		const order = left.data.sort_order - right.data.sort_order;
		return order !== 0 ? order : left.slug.localeCompare(right.slug);
	});

	seed.content.projects = projects;
	const currentSeed = await readFile(seedPath, "utf8");
	await writeJson(seedPath, seed, detectNewline(currentSeed));
	console.log(`Merged ${projects.length} project seeds into seed/seed.json`);
}

const command = process.argv[2];
if (command === "split") {
	await split();
} else if (command === "merge") {
	await merge();
} else {
	usage();
}
