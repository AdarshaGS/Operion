import { describe, expect, it } from "vitest";
import type { ClassDiary } from "../../api/learning";
import { buildDiaryMessage, formatDiaryDate, recordedEntries } from "./diaryMessage";

const entry = { canWrite: false, writtenByName: null, syllabusTopicId: null, syllabusTopicTitle: null, taught: null, homework: [] };
const diary: ClassDiary = {
	sectionId: 1, classId: 1, className: "Grade 5", sectionName: "A", date: "2027-01-05",
	entries: [
		{ ...entry, subjectId: 1, subjectName: "Maths", taught: "Adding fractions", syllabusTopicTitle: "Fractions", homework: [{ id: 1, title: "Page 12", description: "Sums 1 to 5", dueDate: "2027-01-07" }] },
		{ ...entry, subjectId: 2, subjectName: "Science" },
	],
};

describe("diary message", () => {
	it("formats dates without a timezone", () => {
		expect(formatDiaryDate("2027-01-05")).toBe("5 Jan 2027");
	});

	it("lists only subjects with something recorded", () => {
		expect(recordedEntries(diary).map((e) => e.subjectName)).toEqual(["Maths"]);
		const text = buildDiaryMessage(diary);
		expect(text).toBe(["*Grade 5-A diary, 5 Jan 2027*", "", "*Maths*", "Taught: Adding fractions", "Topic: Fractions", "Homework: Page 12 (due 7 Jan 2027)", "Sums 1 to 5"].join("\n"));
		expect(text).not.toContain("Science");
	});

	it("is empty when nothing is recorded", () => {
		expect(buildDiaryMessage({ ...diary, entries: [diary.entries[1]] })).toBe("");
	});
});
