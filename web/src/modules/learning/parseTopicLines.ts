import type { SyllabusTopicInput } from "../../api/learning";

/** One topic per line; blank lines are ignored. */
export function parseTopicLines(chapter: string, text: string, plannedDate: string): SyllabusTopicInput[] {
	return text
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "")
		.map((title) => ({ chapter: chapter.trim(), title, plannedDate: plannedDate || null }));
}
