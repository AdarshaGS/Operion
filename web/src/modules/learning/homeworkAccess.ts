import type { HomeworkResponse, LearningScope } from "../../api/learning";

/** The caller may mark and change this homework: it is for a section and subject they can write in. */
export function canWriteHomework(scope: LearningScope, hw: HomeworkResponse): boolean {
	return scope.sections.find((s) => s.sectionId === hw.sectionId)?.writableSubjectIds.includes(hw.subjectId) ?? false;
}
