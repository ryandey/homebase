import { getEmDashCollection } from "emdash";
import type { Project } from "../../emdash-env";

export type ProjectEntry = {
	id: string;
	data: Project;
	edit: Record<string, unknown>;
};

export async function getSortedProjects() {
	const result = await getEmDashCollection("projects");
	if (result.error) return result;
	const entries = [...result.entries].sort(
		(a, b) => (a.data.sort_order ?? 0) - (b.data.sort_order ?? 0),
	);
	return { ...result, entries };
}

export function getFeaturedProjects<T extends { data: { featured?: boolean; sort_order?: number } }>(
	projects: T[],
	limit = 3,
): T[] {
	return projects
		.filter((project) => Boolean(project.data.featured))
		.sort((a, b) => (a.data.sort_order ?? 0) - (b.data.sort_order ?? 0))
		.slice(0, limit);
}

export function projectHref(project: { id: string; data: { slug?: string | null } }): string {
	return `/projects/${project.data.slug || project.id}`;
}

export function diagramIds(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.filter((item): item is string => typeof item === "string" && item.length > 0);
}

export function stackPreview(stack: string[] | undefined, max = 5): string[] {
	return (stack ?? []).slice(0, max);
}
