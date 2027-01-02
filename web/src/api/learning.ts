import { api } from "./client";

export interface SectionOption {
	sectionId: number;
	campusId: number;
	academicYearId?: number;
	classId: number;
	className: string;
	sectionName: string;
	writableSubjectIds: number[];
}

export interface SubjectOption {
	id: number;
	name: string;
}

export interface LearningScope {
	manager: boolean;
	/** Holds LESSON_PLAN_REVIEW. */
	reviewer: boolean;
	sections: SectionOption[];
	subjects: SubjectOption[];
	/** The organisation has switched quizzes on. */
	quizzesEnabled: boolean;
	/** The organisation has switched leaderboards on. */
	leaderboardsEnabled: boolean;
	/** May see the principal's overview. */
	overviewVisible: boolean;
}

/** What the caller may pick in learning forms - all sections for admins, own assignments for teachers. */
export function getLearningScope(): Promise<LearningScope> {
	return api.get<LearningScope>("/api/v1/learning/scope");
}

// --- Homework (#226) ---

export interface HomeworkResponse {
	id: number;
	campusId: number;
	academicYearId?: number;
	sectionId: number;
	className: string;
	sectionName: string;
	subjectId: number;
	subjectName: string;
	title: string;
	description: string | null;
	dueDate: string;
	attachmentRef: string | null;
	attachmentUrl: string | null;
	status: "ACTIVE" | "CANCELLED";
	assignedByName: string;
	enrolled: number;
	submitted: number;
	reviewed: number;
	/** Teacher-recorded: done on time, done late, not done. */
	done: number;
	lateDone: number;
	notDone: number;
}

export type HomeworkCheckResult = "DONE" | "LATE" | "NOT_DONE";

export interface AssignHomeworkSectionsRequest {
	sectionIds: number[];
	subjectId: number;
	title: string;
	description?: string | null;
	dueDate: string;
	attachmentRef?: string | null;
}

export interface UpdateHomeworkRequest {
	title: string;
	description: string | null;
	dueDate: string;
	attachmentRef: string | null;
}

export interface HomeworkCheckInput {
	studentId: number;
	/** null clears the check. */
	result: HomeworkCheckResult | null;
	note: string | null;
}

export interface HomeworkTrackingRow {
	checkResult: HomeworkCheckResult | null;
	checkNote: string | null;
	/** The school blocks academic records until this student's admission fee is paid, so a mark would be refused. */
	feeBlocked: boolean;
	studentId: number;
	studentName: string;
	rollNumber: number | null;
	submissionId: number | null;
	status: "NOT_SUBMITTED" | "SUBMITTED" | "REVIEWED";
	late: boolean;
	submittedAt: string | null;
	submissionText: string | null;
	attachmentUrl: string | null;
	feedback: string | null;
}

export function listHomework(sectionId?: number): Promise<HomeworkResponse[]> {
	return api.get<HomeworkResponse[]>(`/api/v1/learning/homework${sectionId ? `?sectionId=${sectionId}` : ""}`);
}

export function assignHomeworkToSections(request: AssignHomeworkSectionsRequest): Promise<HomeworkResponse[]> {
	return api.post<HomeworkResponse[]>("/api/v1/learning/homework/sections", request);
}

export function updateHomework(id: number, request: UpdateHomeworkRequest): Promise<HomeworkResponse> {
	return api.put<HomeworkResponse>(`/api/v1/learning/homework/${id}`, request);
}

export function saveHomeworkChecks(id: number, checks: HomeworkCheckInput[]): Promise<HomeworkTrackingRow[]> {
	return api.put<HomeworkTrackingRow[]>(`/api/v1/learning/homework/${id}/checks`, { checks });
}

export function cancelHomework(id: number): Promise<HomeworkResponse> {
	return api.post<HomeworkResponse>(`/api/v1/learning/homework/${id}/cancel`);
}

export function getHomeworkSubmissions(id: number): Promise<HomeworkTrackingRow[]> {
	return api.get<HomeworkTrackingRow[]>(`/api/v1/learning/homework/${id}/submissions`);
}

export function reviewHomeworkSubmission(submissionId: number, feedback: string): Promise<{ submissionId: number; status: string; feedback: string | null }> {
	return api.post(`/api/v1/learning/homework/submissions/${submissionId}/review`, { feedback });
}

// --- Guardian side, acting for a linked child ---

export interface ChildHomework {
	id: number;
	subjectName: string;
	title: string;
	description: string | null;
	dueDate: string;
	attachmentUrl: string | null;
	assignedByName: string;
	submissionStatus: "NOT_SUBMITTED" | "SUBMITTED" | "REVIEWED";
	late: boolean;
	submittedAt: string | null;
	submissionText: string | null;
	submissionAttachmentUrl: string | null;
	feedback: string | null;
}

export function getChildHomework(studentId: number): Promise<ChildHomework[]> {
	return api.get<ChildHomework[]>(`/api/v1/me/children/${studentId}/homework`);
}

export function submitChildHomework(studentId: number, homeworkId: number, text: string, attachmentRef: string | null): Promise<ChildHomework> {
	return api.post<ChildHomework>(`/api/v1/me/children/${studentId}/homework/${homeworkId}/submission`, { text, attachmentRef });
}

// --- Learning materials (#228) ---

export type MaterialKind = "FILE" | "LINK" | "NOTE";

export interface MaterialResponse {
	id: number;
	campusId: number;
	academicYearId?: number;
	classId: number;
	className: string;
	subjectId: number | null;
	subjectName: string | null;
	title: string;
	description: string | null;
	kind: MaterialKind;
	fileUrl: string | null;
	url: string | null;
	uploadedByName: string;
	status: "ACTIVE" | "ARCHIVED";
	syllabusTopicId: number | null;
	syllabusTopicTitle: string | null;
}

export interface CreateMaterialRequest {
	classId: number;
	subjectId?: number | null;
	title: string;
	description?: string | null;
	kind: MaterialKind;
	attachmentRef?: string | null;
	url?: string | null;
	syllabusTopicId?: number | null;
}

export function listMaterials(classId?: number): Promise<MaterialResponse[]> {
	return api.get<MaterialResponse[]>(`/api/v1/learning/materials${classId ? `?classId=${classId}` : ""}`);
}

export function createMaterial(request: CreateMaterialRequest): Promise<MaterialResponse> {
	return api.post<MaterialResponse>("/api/v1/learning/materials", request);
}

export function archiveMaterial(id: number): Promise<MaterialResponse> {
	return api.post<MaterialResponse>(`/api/v1/learning/materials/${id}/archive`);
}

export function getChildMaterials(studentId: number): Promise<MaterialResponse[]> {
	return api.get<MaterialResponse[]>(`/api/v1/me/children/${studentId}/materials`);
}

// --- Lesson planner (#229) ---

export type LessonPlanStatus = "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED";

export interface LessonPlanResponse {
	id: number;
	campusId: number;
	academicYearId?: number;
	sectionId: number;
	className: string;
	sectionName: string;
	subjectId: number;
	subjectName: string;
	planDate: string;
	title: string;
	objectives: string | null;
	activities: string | null;
	resources: string | null;
	status: LessonPlanStatus;
	authorName: string;
	submittedAt: string | null;
	reviewNote: string | null;
	reviewedByName: string | null;
	reviewedAt: string | null;
	syllabusTopicId: number | null;
	syllabusTopicTitle: string | null;
}

export interface LessonPlanRequest {
	sectionId?: number;
	subjectId?: number;
	planDate: string;
	title: string;
	objectives?: string | null;
	activities?: string | null;
	resources?: string | null;
	syllabusTopicId?: number | null;
}

export function copyLessonPlan(id: number, request: { sectionId: number; planDate: string }): Promise<LessonPlanResponse> {
	return api.post<LessonPlanResponse>(`/api/v1/learning/lesson-plans/${id}/copy`, request);
}

export function listLessonPlans(status?: LessonPlanStatus): Promise<LessonPlanResponse[]> {
	return api.get<LessonPlanResponse[]>(`/api/v1/learning/lesson-plans${status ? `?status=${status}` : ""}`);
}

export function getLessonPlanCalendar(from: string, to: string): Promise<LessonPlanResponse[]> {
	return api.get<LessonPlanResponse[]>(`/api/v1/learning/lesson-plans/calendar?from=${from}&to=${to}`);
}

export function createLessonPlan(request: LessonPlanRequest): Promise<LessonPlanResponse> {
	return api.post<LessonPlanResponse>("/api/v1/learning/lesson-plans", request);
}

export function editLessonPlan(id: number, request: LessonPlanRequest): Promise<LessonPlanResponse> {
	return api.put<LessonPlanResponse>(`/api/v1/learning/lesson-plans/${id}`, request);
}

export function submitLessonPlan(id: number): Promise<LessonPlanResponse> {
	return api.post<LessonPlanResponse>(`/api/v1/learning/lesson-plans/${id}/submit`);
}

export function approveLessonPlan(id: number, feedback: string): Promise<LessonPlanResponse> {
	return api.post<LessonPlanResponse>(`/api/v1/learning/lesson-plans/${id}/approve`, { feedback });
}

export function rejectLessonPlan(id: number, feedback: string): Promise<LessonPlanResponse> {
	return api.post<LessonPlanResponse>(`/api/v1/learning/lesson-plans/${id}/reject`, { feedback });
}

export function getChildLessonPlans(studentId: number, from: string, to: string): Promise<LessonPlanResponse[]> {
	return api.get<LessonPlanResponse[]>(`/api/v1/me/children/${studentId}/lesson-plans?from=${from}&to=${to}`);
}

// --- Quizzes (#227) ---

export type QuizAvailability = "UPCOMING" | "OPEN" | "CLOSED";

export interface QuizResponse {
	id: number;
	sectionId: number;
	className: string;
	sectionName: string;
	subjectId: number;
	subjectName: string;
	title: string;
	instructions: string | null;
	opensAt: string;
	closesAt: string;
	status: "DRAFT" | "PUBLISHED";
	availability: QuizAvailability;
	questionCount: number;
	totalMarks: number;
	attempts: number;
	enrolled: number;
}

export interface CreateQuizRequest {
	sectionId: number;
	subjectId: number;
	title: string;
	instructions?: string | null;
	opensAt: string;
	closesAt: string;
}

export interface OptionInput {
	text: string;
	correct: boolean;
}

export interface QuestionRequest {
	subjectId?: number;
	text: string;
	marks: number;
	options: OptionInput[];
}

export interface QuestionResponse {
	id: number;
	subjectId: number;
	ordinal: number;
	text: string;
	marks: number;
	options: { id: number; text: string; correct: boolean }[];
}

export interface QuizResultRow {
	studentId: number;
	studentName: string;
	rollNumber: number | null;
	attempted: boolean;
	score: number | null;
	maxScore: number | null;
	percentage: number | null;
	submittedAt: string | null;
}

export function listQuizzes(sectionId?: number): Promise<QuizResponse[]> {
	return api.get<QuizResponse[]>(`/api/v1/learning/quizzes${sectionId ? `?sectionId=${sectionId}` : ""}`);
}

export function createQuiz(request: CreateQuizRequest): Promise<QuizResponse> {
	return api.post<QuizResponse>("/api/v1/learning/quizzes", request);
}

export function getQuizQuestions(quizId: number): Promise<QuestionResponse[]> {
	return api.get<QuestionResponse[]>(`/api/v1/learning/quizzes/${quizId}/questions`);
}

export function addQuizQuestion(quizId: number, request: QuestionRequest): Promise<QuestionResponse> {
	return api.post<QuestionResponse>(`/api/v1/learning/quizzes/${quizId}/questions`, request);
}

export function addQuizQuestionFromBank(quizId: number, bankQuestionId: number): Promise<QuestionResponse> {
	return api.post<QuestionResponse>(`/api/v1/learning/quizzes/${quizId}/questions/from-bank/${bankQuestionId}`);
}

export function removeQuizQuestion(quizId: number, questionId: number): Promise<void> {
	return api.delete<void>(`/api/v1/learning/quizzes/${quizId}/questions/${questionId}`);
}

export function publishQuiz(quizId: number): Promise<QuizResponse> {
	return api.post<QuizResponse>(`/api/v1/learning/quizzes/${quizId}/publish`);
}

export function getQuizResults(quizId: number): Promise<QuizResultRow[]> {
	return api.get<QuizResultRow[]>(`/api/v1/learning/quizzes/${quizId}/results`);
}

export function listQuestionBank(subjectId?: number): Promise<QuestionResponse[]> {
	return api.get<QuestionResponse[]>(`/api/v1/learning/question-bank${subjectId ? `?subjectId=${subjectId}` : ""}`);
}

export function addBankQuestion(request: QuestionRequest): Promise<QuestionResponse> {
	return api.post<QuestionResponse>("/api/v1/learning/question-bank", request);
}

export function deleteBankQuestion(id: number): Promise<void> {
	return api.delete<void>(`/api/v1/learning/question-bank/${id}`);
}

export interface ChildQuiz {
	id: number;
	subjectName: string;
	title: string;
	instructions: string | null;
	opensAt: string;
	closesAt: string;
	availability: QuizAvailability;
	questionCount: number;
	totalMarks: number;
	attempted: boolean;
	score: number | null;
	maxScore: number | null;
}

export interface AttemptQuestion {
	id: number;
	ordinal: number;
	text: string;
	marks: number;
	options: { id: number; text: string }[];
}

export interface AttemptSummary {
	quizId: number;
	quizTitle: string;
	subjectName: string;
	score: number;
	maxScore: number;
	percentage: number;
	submittedAt: string;
}

export interface AttemptResult {
	summary: AttemptSummary;
	correctAnswersShown: boolean;
	answers: {
		questionId: number;
		text: string;
		marks: number;
		options: { id: number; text: string }[];
		selectedOptionId: number | null;
		correctOptionId: number | null;
		correct: boolean;
		marksAwarded: number;
	}[];
}

export function getChildQuizzes(studentId: number): Promise<ChildQuiz[]> {
	return api.get<ChildQuiz[]>(`/api/v1/me/children/${studentId}/quizzes`);
}

export function getChildQuizQuestions(studentId: number, quizId: number): Promise<AttemptQuestion[]> {
	return api.get<AttemptQuestion[]>(`/api/v1/me/children/${studentId}/quizzes/${quizId}/questions`);
}

export function submitChildQuizAttempt(studentId: number, quizId: number, answers: { questionId: number; optionId: number | null }[]): Promise<AttemptSummary> {
	return api.post<AttemptSummary>(`/api/v1/me/children/${studentId}/quizzes/${quizId}/attempt`, { answers });
}

export function getChildQuizResult(studentId: number, quizId: number): Promise<AttemptResult> {
	return api.get<AttemptResult>(`/api/v1/me/children/${studentId}/quizzes/${quizId}/result`);
}

export function getChildQuizHistory(studentId: number): Promise<AttemptSummary[]> {
	return api.get<AttemptSummary[]>(`/api/v1/me/children/${studentId}/quiz-history`);
}

// --- Answer sheets (#230) ---

export type AnnotationKind = "TICK" | "CROSS" | "MARKS" | "COMMENT";

export interface AnswerSheetSchedule {
	id: number;
	campusId: number;
	academicYearId?: number;
	examName: string;
	className: string;
	sectionName: string | null;
	subjectId: number;
	subjectName: string;
	examDate: string;
	maxMarks: number;
}

export interface AnswerSheetRosterRow {
	enrollmentId: number;
	studentId: number;
	studentName: string;
	rollNumber: number | null;
	sectionName: string;
	sheetId: number | null;
	status: "NOT_UPLOADED" | "UPLOADED" | "MARKED" | "RELEASED";
	pages: number;
	totalMarks: number | null;
	/** The exam's marks register already has an entry for this student. */
	registerEntered: boolean;
	/** The mark in that entry; null when there is none or the student is recorded absent. */
	registerMarks: number | null;
	/** The unpaid-admission-fee rule refuses marks for this student. */
	feeBlocked: boolean;
}

/** Students left out of a copy to the marks register, by reason. */
export interface PostMarksResult {
	posted: number;
	alreadyEntered: number;
	feeBlocked: number;
	notMarked: number;
}

export interface SheetAnnotation {
	pageNumber: number;
	kind: AnnotationKind;
	/** Fractions (0..1) of the page image. */
	x: number;
	y: number;
	label: string | null;
	marks: number | null;
}

export interface AnswerSheet {
	id: number;
	examName: string;
	subjectName: string;
	studentName: string;
	status: "UPLOADED" | "MARKED" | "RELEASED";
	maxMarks: number;
	totalMarks: number | null;
	overallRemarks: string | null;
	releasedAt: string | null;
	pages: { id: number; pageNumber: number; url: string }[];
	annotations: SheetAnnotation[];
}

export function listAnswerSheetSchedules(): Promise<AnswerSheetSchedule[]> {
	return api.get<AnswerSheetSchedule[]>("/api/v1/learning/answer-sheets/schedules");
}

export function getAnswerSheetRoster(scheduleId: number): Promise<AnswerSheetRosterRow[]> {
	return api.get<AnswerSheetRosterRow[]>(`/api/v1/learning/answer-sheets/schedules/${scheduleId}/roster`);
}

export function uploadAnswerSheet(scheduleId: number, enrollmentId: number, pageRefs: string[]): Promise<AnswerSheet> {
	return api.post<AnswerSheet>(`/api/v1/learning/answer-sheets/schedules/${scheduleId}/upload`, { enrollmentId, pageRefs });
}

export function getAnswerSheet(id: number): Promise<AnswerSheet> {
	return api.get<AnswerSheet>(`/api/v1/learning/answer-sheets/${id}`);
}

export function saveAnswerSheetMarking(id: number, annotations: SheetAnnotation[], totalMarks: number | null, overallRemarks: string | null): Promise<AnswerSheet> {
	return api.put<AnswerSheet>(`/api/v1/learning/answer-sheets/${id}/marking`, { annotations, totalMarks, overallRemarks });
}

export function releaseAnswerSheet(id: number): Promise<AnswerSheet> {
	return api.post<AnswerSheet>(`/api/v1/learning/answer-sheets/${id}/release`);
}

/** Copies marked totals into the exam's draft marks register; never changes a mark that is already there. */
export function postAnswerSheetMarks(scheduleId: number): Promise<PostMarksResult> {
	return api.post<PostMarksResult>(`/api/v1/learning/answer-sheets/schedules/${scheduleId}/post-marks`);
}

export function getChildAnswerSheets(studentId: number): Promise<AnswerSheet[]> {
	return api.get<AnswerSheet[]>(`/api/v1/me/children/${studentId}/answer-sheets`);
}

// --- Leaderboards & rewards (#231) ---

export type LeaderboardTrack = "QUIZ" | "ACADEMIC" | "REWARD";

export interface StudentLeaderboardEntry {
	rank: number;
	studentId: number;
	enrollmentId: number;
	studentName: string;
	rollNumber: number | null;
	score: number;
}

export interface Reward {
	id: number;
	studentId: number;
	studentName: string;
	title: string;
	points: number;
	reason: string | null;
	grantedByName: string;
	grantedAt: string;
}

export interface ChildStanding {
	standings: Record<LeaderboardTrack, { rank: number | null; of: number; score: number | null }>;
	rewardPoints: number;
	rewards: Reward[];
}

export function getStudentLeaderboard(sectionId: number, track: LeaderboardTrack): Promise<StudentLeaderboardEntry[]> {
	return api.get<StudentLeaderboardEntry[]>(`/api/v1/learning/leaderboard/students?sectionId=${sectionId}&track=${track}`);
}

export function listSectionRewards(sectionId: number): Promise<Reward[]> {
	return api.get<Reward[]>(`/api/v1/learning/rewards?sectionId=${sectionId}`);
}

export function grantReward(enrollmentId: number, title: string, points: number, reason: string | null): Promise<Reward> {
	return api.post<Reward>("/api/v1/learning/rewards", { enrollmentId, title, points, reason });
}

export function getChildStanding(studentId: number): Promise<ChildStanding> {
	return api.get<ChildStanding>(`/api/v1/me/children/${studentId}/standing`);
}

export interface SectionStudent {
	enrollmentId: number;
	studentId: number;
	studentName: string;
	rollNumber: number | null;
}

export function listSectionStudents(sectionId: number): Promise<SectionStudent[]> {
	return api.get<SectionStudent[]>(`/api/v1/learning/sections/students?sectionId=${sectionId}`);
}

// --- Syllabus tracker ---

export interface SyllabusProgress {
	sectionId: number;
	completedOn: string;
	markedByName: string;
}

export interface SyllabusTopic {
	id: number;
	chapter: string;
	title: string;
	ordinal: number;
	plannedDate: string | null;
	progress: SyllabusProgress[];
}

export interface Syllabus {
	classId: number;
	subjectId: number;
	canEdit: boolean;
	topics: SyllabusTopic[];
}

export interface SyllabusTopicInput {
	chapter: string;
	title: string;
	plannedDate: string | null;
}

export interface SyllabusSummaryRow {
	sectionId: number;
	classId: number;
	className: string;
	sectionName: string;
	campusId: number;
	academicYearId?: number;
	subjectId: number;
	subjectName: string;
	total: number;
	completed: number;
	behind: number;
}

export function getSyllabus(classId: number, subjectId: number): Promise<Syllabus> {
	return api.get<Syllabus>(`/api/v1/learning/syllabus?classId=${classId}&subjectId=${subjectId}`);
}

export function addSyllabusTopics(classId: number, subjectId: number, topics: SyllabusTopicInput[]): Promise<Syllabus> {
	return api.post<Syllabus>("/api/v1/learning/syllabus/topics", { classId, subjectId, topics });
}

export function updateSyllabusTopic(id: number, request: SyllabusTopicInput): Promise<Syllabus> {
	return api.put<Syllabus>(`/api/v1/learning/syllabus/topics/${id}`, request);
}

export function reorderSyllabus(classId: number, subjectId: number, topicIds: number[]): Promise<Syllabus> {
	return api.put<Syllabus>("/api/v1/learning/syllabus/order", { classId, subjectId, topicIds });
}

export function archiveSyllabusTopic(id: number): Promise<Syllabus> {
	return api.post<Syllabus>(`/api/v1/learning/syllabus/topics/${id}/archive`);
}

export function setSyllabusProgress(id: number, sectionId: number, completedOn: string | null): Promise<Syllabus> {
	return api.put<Syllabus>(`/api/v1/learning/syllabus/topics/${id}/progress`, { sectionId, completedOn });
}

export function getSyllabusSummary(): Promise<SyllabusSummaryRow[]> {
	return api.get<SyllabusSummaryRow[]>("/api/v1/learning/syllabus/summary");
}

// --- Class diary and principal's overview ---

export interface DiaryHomework {
	id: number;
	title: string;
	description: string | null;
	dueDate: string;
}

export interface DiaryEntry {
	subjectId: number;
	subjectName: string;
	canWrite: boolean;
	taught: string | null;
	syllabusTopicId: number | null;
	syllabusTopicTitle: string | null;
	writtenByName: string | null;
	homework: DiaryHomework[];
}

export interface ClassDiary {
	sectionId: number;
	classId: number;
	className: string;
	sectionName: string;
	date: string;
	entries: DiaryEntry[];
}

export interface SaveDiaryRequest {
	sectionId: number;
	subjectId: number;
	date: string;
	taught: string | null;
	syllabusTopicId: number | null;
}

export function getDiary(sectionId: number, date: string): Promise<ClassDiary> {
	return api.get<ClassDiary>(`/api/v1/learning/diary?sectionId=${sectionId}&date=${date}`);
}

export function saveDiaryEntry(request: SaveDiaryRequest): Promise<ClassDiary> {
	return api.put<ClassDiary>("/api/v1/learning/diary", request);
}

export interface TeacherWithoutHomework {
	personId: number;
	name: string;
	sections: string[];
	lastAssignedOn: string | null;
}

export interface LearningOverview {
	plansAwaitingReview: number;
	homeworkDays: number;
	syllabusBehind: SyllabusSummaryRow[];
	teachersWithoutHomework: TeacherWithoutHomework[];
}

/** null = every campus / every academic year. */
export function getLearningOverview(campusId: number | null, academicYearId: number | null): Promise<LearningOverview> {
	const params = new URLSearchParams();
	if (campusId !== null) params.set("campusId", String(campusId));
	if (academicYearId !== null) params.set("academicYearId", String(academicYearId));
	const query = params.toString();
	return api.get<LearningOverview>(`/api/v1/learning/overview${query ? `?${query}` : ""}`);
}
