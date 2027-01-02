import type { ClassDiary, DiaryEntry } from "../../api/learning";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-01-05" -> "5 Jan 2027", without going through a timezone. */
export function formatDiaryDate(iso: string): string {
	const [year, month, day] = iso.split("-").map(Number);
	if (!year || !month || !day) return iso;
	return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** Subjects with something to share: what was taught, a topic or homework. */
export function recordedEntries(diary: ClassDiary): DiaryEntry[] {
	return diary.entries.filter((e) => (e.taught && e.taught.trim() !== "") || e.syllabusTopicTitle || e.homework.length > 0);
}

/** A short plain-text diary for a parents' WhatsApp group. Empty string when nothing is recorded. */
export function buildDiaryMessage(diary: ClassDiary): string {
	const entries = recordedEntries(diary);
	if (entries.length === 0) return "";
	const lines = [`*${diary.className}-${diary.sectionName} diary, ${formatDiaryDate(diary.date)}*`];
	for (const entry of entries) {
		lines.push("", `*${entry.subjectName}*`);
		const taught = entry.taught?.trim();
		if (taught) lines.push(`Taught: ${taught}`);
		if (entry.syllabusTopicTitle) lines.push(`Topic: ${entry.syllabusTopicTitle}`);
		for (const hw of entry.homework) {
			lines.push(`Homework: ${hw.title} (due ${formatDiaryDate(hw.dueDate)})`);
			if (hw.description?.trim()) lines.push(hw.description.trim());
		}
	}
	return lines.join("\n");
}
