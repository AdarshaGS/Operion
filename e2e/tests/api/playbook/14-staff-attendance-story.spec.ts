// Staff attendance for a teacher, end to end over the API (no browser): the teaching-staff roster for a
// campus + academic year + date, bulk marking with check-in and remarks, check-out, the all-or-nothing rule,
// no marking on a holiday or a weekly off, and a classroom teacher being refused the staff screens.
import { test, expect } from "@playwright/test";
import { assignTeacher } from "../../../api/roles";
import { createWorld, get, makeUser, must, patch, post, uid, type PbUser, type World } from "../../../api/pb-helpers";

const WORKING_DAY = "2026-06-16"; // Tuesday, inside the world's 2026-27 year
const HOLIDAY = "2026-06-17"; // Wednesday, made a holiday below
const SUNDAY = "2026-06-21"; // weekly off under the default Monday-Saturday week

// The bundle tests/fixtures/roles.ts gives a classroom teacher: class attendance, but no staff attendance.
const TEACHER_PERMISSIONS = ["STUDENT_VIEW", "CLASS_VIEW", "SUBJECT_VIEW", "TEACHER_ASSIGNMENT_VIEW", "ATTENDANCE_VIEW", "ATTENDANCE_MARK"];

let w: World;
let teacher: PbUser;
let clerk: PbUser;

const roster = (date: string, token = w.ownerToken) =>
	get(`/api/v1/attendance/staff/roster?campusId=${w.campusId}&academicYearId=${w.yearId}&date=${date}`, token);
const dayStatus = (date: string, token = w.ownerToken) =>
	get(`/api/v1/attendance/staff/day-status?campusId=${w.campusId}&date=${date}`, token);
const bulk = (date: string, marks: object[], token = w.ownerToken) =>
	post("/api/v1/attendance/staff/bulk", token, { campusId: w.campusId, attendanceDate: date, marks });
const rowOf = (rows: any[], personId: number) => rows.find((r) => r.personId === personId);

test.beforeAll(async () => {
	w = await createWorld();
	teacher = await makeUser(w, "teacher", TEACHER_PERMISSIONS);
	clerk = await makeUser(w, "clerk", ["STUDENT_VIEW"]);
	const designation = await must(post("/api/v1/designations", w.ownerToken, { name: `Teacher ${uid("")}` }), "designation");
	for (const [person, code] of [[teacher, "T"], [clerk, "C"]] as const) {
		await must(post("/api/v1/hr/staff", w.ownerToken, {
			personId: person.personId, campusId: w.campusId, employeeCode: uid(code).slice(0, 30),
			designationId: designation.id, dateOfJoining: "2026-06-01", employmentType: "PERMANENT",
		}), `staff profile ${code}`);
	}
	// Only the teacher teaches: the clerk is staff but must not be on the teaching roster.
	await assignTeacher(w.ownerToken, w.sectionId, { teacherPersonId: teacher.personId, assignmentType: "HOMEROOM", startDate: "2026-06-01" });
	await must(post("/api/v1/academic/working-calendar", w.ownerToken, {
		academicYearId: w.yearId, date: HOLIDAY, label: "Founders Day", type: "HOLIDAY",
	}), "holiday");
});

test.describe.configure({ mode: "serial" });

test.describe("Staff attendance for a teacher", () => {
	test("the roster lists the teacher (not the non-teaching clerk) for the campus, year and date, unmarked", async () => {
		const res = await roster(WORKING_DAY);
		expect(res.status).toBe(200);
		expect(rowOf(res.body, teacher.personId)).toMatchObject({ attendance: null });
		expect(rowOf(res.body, clerk.personId)).toBeUndefined();
		expect((await dayStatus(WORKING_DAY)).body).toMatchObject({ working: true, kind: null });
	});

	test("bulk marking saves status, check-in and remarks; check-out completes the day once", async () => {
		const marked = await bulk(WORKING_DAY, [
			{ personId: teacher.personId, status: "LATE", checkInTime: `${WORKING_DAY}T03:50:00Z`, remarks: "Bus delay" },
		]);
		expect(marked.status).toBe(200);
		expect(marked.body).toHaveLength(1);

		const row = rowOf((await roster(WORKING_DAY)).body, teacher.personId);
		expect(row.attendance).toMatchObject({ attendanceStatus: "LATE", remarks: "Bus delay", checkOutTime: null });
		expect(row.attendance.checkInTime).toBeTruthy();

		const out = await patch(`/api/v1/attendance/staff/${row.attendance.id}/check-out`, w.ownerToken, { checkOutTime: `${WORKING_DAY}T10:35:00Z` });
		expect(out.status).toBe(200);
		expect(out.body.checkOutTime).toBeTruthy();
		const twice = await patch(`/api/v1/attendance/staff/${row.attendance.id}/check-out`, w.ownerToken, { checkOutTime: `${WORKING_DAY}T11:00:00Z` });
		expect(twice.status).toBe(409);
	});

	test("a batch that repeats an already-marked teacher is refused whole: nobody in it is saved", async () => {
		const res = await bulk(WORKING_DAY, [
			{ personId: clerk.personId, status: "PRESENT" },
			{ personId: teacher.personId, status: "PRESENT" },
		]);
		expect(res.status).toBe(409);
		const all = await get(`/api/v1/attendance/staff?campusId=${w.campusId}&date=${WORKING_DAY}`, w.ownerToken);
		expect(all.status).toBe(200);
		expect(all.body).toHaveLength(1);
	});

	test("on a holiday the day says why, and neither bulk nor single marking is accepted", async () => {
		expect((await dayStatus(HOLIDAY)).body).toMatchObject({ working: false, kind: "HOLIDAY", label: "Founders Day" });

		const refused = await bulk(HOLIDAY, [{ personId: teacher.personId, status: "PRESENT" }]);
		expect(refused.status).toBe(409);
		expect(refused.body.error).toContain("holiday (Founders Day)");
		const single = await post("/api/v1/attendance/staff", w.ownerToken, {
			personId: teacher.personId, campusId: w.campusId, attendanceDate: HOLIDAY, status: "PRESENT",
		});
		expect(single.status).toBe(409);
		expect(rowOf((await roster(HOLIDAY)).body, teacher.personId).attendance).toBeNull();
	});

	test("on a weekly off (Sunday) marking is refused too", async () => {
		expect((await dayStatus(SUNDAY)).body).toMatchObject({ working: false, kind: "WEEKLY_OFF" });
		const refused = await bulk(SUNDAY, [{ personId: teacher.personId, status: "PRESENT" }]);
		expect(refused.status).toBe(409);
		expect(refused.body.error).toContain("weekly off");
	});

	test("a classroom teacher (no staff-attendance permission) is refused the roster, marking and day status", async () => {
		expect((await roster(WORKING_DAY, teacher.token)).status).toBe(403);
		expect((await bulk(WORKING_DAY, [{ personId: teacher.personId, status: "PRESENT" }], teacher.token)).status).toBe(403);
		expect((await dayStatus(WORKING_DAY, teacher.token)).status).toBe(403);
	});
});
