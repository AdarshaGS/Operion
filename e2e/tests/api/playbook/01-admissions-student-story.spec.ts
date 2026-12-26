// Playbook demo story 1: "New student joins" - enquiry -> convert to student -> student
// record -> guardians & documents. Also the Admissions / Student module claims.
import { test, expect } from "@playwright/test";
import { addStudent, createWorld, get, makeUser, must, patch, post, put, uid, uploadAsset, type World } from "../../../api/pb-helpers";
import { createPerson } from "../../../api/organisations";

let w: World;

test.beforeAll(async () => {
	w = await createWorld();
});

async function newApplicant(label = "Enq", guardian: { guardianName?: string; guardianPhone?: string } = {}) {
	const person = await createPerson(w.ownerToken, { firstName: `${label}${uid("")}`, lastName: "Pb", dateOfBirth: "2016-02-02", gender: "MALE" });
	const applicant = await must(
		post("/api/v1/applicants", w.ownerToken, { personId: person.id, inquiryDate: "2026-05-20", source: "Walk-in", notes: "pb", ...guardian }),
		"create applicant",
	);
	return { person, applicant };
}

/** Finds a freshly submitted ENQUIRY applicant by first name. The list is newest-first and the backend clamps size
 * to 100, so page through (bounded) rather than asking for a huge page. */
async function findEnquiryByFirstName(first: string) {
	for (let page = 0; page < 5; page++) {
		const list = await get(`/api/v1/applicants?status=ENQUIRY&size=100&page=${page}`, w.ownerToken);
		expect(list.status).toBe(200);
		const row = list.body.content.find((a: any) => a.firstName === first);
		if (row) return row;
		if (page + 1 >= list.body.totalPages) break;
	}
	return undefined;
}

/** Submits the public enquiry form, which always records a guardian. It is rate-limited to 10 per client+slug per
 * hour, so use it sparingly. */
async function publicApplicant(label = "Pub") {
	const first = `${label}${uid("")}`;
	const submit = await post(`/api/v1/public/orgs/${w.slug}/admission-inquiries`, undefined, {
		firstName: first,
		lastName: "Parent",
		dateOfBirth: "2017-03-03",
		gender: "FEMALE",
		guardianName: "Pat Parent",
		guardianPhone: "9876543210",
		guardianEmail: "pat@example.org",
		website: "",
	});
	expect(submit.status).toBeLessThan(300);
	const row = await findEnquiryByFirstName(first);
	expect(row).toBeTruthy();
	return row;
}

async function moveTo(id: number, toStatus: string) {
	return must(post(`/api/v1/applicants/${id}/transitions`, w.ownerToken, { toStatus }), `transition to ${toStatus}`);
}

async function uploadAndVerifyDocs(id: number, types = ["BIRTH_CERTIFICATE", "ADDRESS_PROOF", "PHOTO"]) {
	for (const docType of types) {
		const fileReference = await uploadAsset(w.ownerToken, `${docType.toLowerCase()}.png`);
		const doc = await must(
			post(`/api/v1/applicants/${id}/documents`, w.ownerToken, { docType, fileReference, fileName: `${docType.toLowerCase()}.png`, mimeType: "image/png" }),
			`upload ${docType}`,
		);
		await must(patch(`/api/v1/applicants/${id}/documents/${doc.id}/verify`, w.ownerToken, { verificationStatus: "VERIFIED" }), `verify ${docType}`);
	}
}

/** Walks a public-form applicant ENQUIRY -> APPLICATION -> OFFERED and verifies it, ready to convert. */
async function readyToConvert() {
	const applicant = await publicApplicant("Cnv");
	await moveTo(applicant.id, "APPLICATION");
	await moveTo(applicant.id, "OFFERED");
	await uploadAndVerifyDocs(applicant.id);
	await must(post(`/api/v1/applicants/${applicant.id}/verify`, w.ownerToken, { notes: "pb" }), "verify applicant");
	return applicant;
}

const convertBody = () => ({ admissionNumber: `ADM-${uid("")}`.toUpperCase(), admissionDate: "2026-06-01" });

test.describe("Story 1: new student joins", () => {
	test("enquiry is recorded and listed with status counts", async () => {
		const { applicant } = await newApplicant();
		expect(applicant.status).toBe("ENQUIRY");
		const list = await get(`/api/v1/applicants?status=ENQUIRY&size=100`, w.ownerToken);
		expect(list.status).toBe(200);
		expect(list.body.content.some((a: any) => a.id === applicant.id)).toBe(true);
		const counts = await get("/api/v1/applicants/status-counts", w.ownerToken);
		expect(counts.status).toBe(200);
	});

	test("enquiry -> application -> offered -> verified -> convert creates a student linked back to the applicant", async () => {
		const applicant = await readyToConvert();
		const convert = await post(`/api/v1/applicants/${applicant.id}/convert`, w.ownerToken, convertBody());
		expect(convert.status).toBe(200);
		const studentId = convert.body.id;
		expect(studentId).toBeTruthy();

		const reread = await get(`/api/v1/applicants?status=CONVERTED&size=100`, w.ownerToken);
		const row = reread.body.content.find((a: any) => a.id === applicant.id);
		expect(row?.status).toBe("CONVERTED");
		expect(row?.studentId).toBe(studentId);

		const student = await get(`/api/v1/students/${studentId}`, w.ownerToken);
		expect(student.status).toBe(200);
		expect(student.body.personId ?? student.body.person?.id).toBe(applicant.personId);
	});

	test("convert before the applicant is OFFERED and verified is refused", async () => {
		const { applicant } = await newApplicant();
		const early = await post(`/api/v1/applicants/${applicant.id}/convert`, w.ownerToken, convertBody());
		expect(early.status).toBeGreaterThanOrEqual(400);
		expect(early.status).toBeLessThan(500);

		const { applicant: pub } = await newApplicant("Unv");
		await moveTo(pub.id, "APPLICATION");
		await moveTo(pub.id, "OFFERED");
		const unverified = await post(`/api/v1/applicants/${pub.id}/convert`, w.ownerToken, convertBody());
		expect(unverified.status).toBeGreaterThanOrEqual(400);
		expect(unverified.status).toBeLessThan(500);
	});

	test("verify fails with 409 until the checklist passes, then the checklist reports verified", async () => {
		const applicant = await publicApplicant("Vfy"); // the checklist needs guardian name and phone
		await moveTo(applicant.id, "APPLICATION");
		const failed = await post(`/api/v1/applicants/${applicant.id}/verify`, w.ownerToken, {});
		expect(failed.status).toBe(409);
		const before = await get(`/api/v1/applicants/${applicant.id}/verification`, w.ownerToken);
		expect(before.status).toBe(200);
		expect(before.body.allPassed).toBe(false);
		expect(before.body.verified).toBe(false);

		await uploadAndVerifyDocs(applicant.id);
		const ok = await post(`/api/v1/applicants/${applicant.id}/verify`, w.ownerToken, { notes: "all sighted" });
		expect(ok.status).toBe(200);
		expect(ok.body.verified).toBe(true);
		const after = await get(`/api/v1/applicants/${applicant.id}/verification`, w.ownerToken);
		expect(after.body.allPassed).toBe(true);
		expect(after.body.verified).toBe(true);
	});

	test("an applicant entered by staff with a guardian can be verified once their documents are", async () => {
		const { applicant } = await newApplicant("Wlk", { guardianName: "Ravi Pb", guardianPhone: "9999900000" });
		expect(applicant.guardianName).toBe("Ravi Pb");
		await moveTo(applicant.id, "APPLICATION");
		await uploadAndVerifyDocs(applicant.id);
		const verified = await post(`/api/v1/applicants/${applicant.id}/verify`, w.ownerToken, {});
		expect(verified.status, JSON.stringify(verified.body)).toBe(200);
	});

	test("a guardian added later unblocks an applicant who was entered without one", async () => {
		const { applicant } = await newApplicant("Wkl");
		await moveTo(applicant.id, "APPLICATION");
		await uploadAndVerifyDocs(applicant.id);
		expect((await post(`/api/v1/applicants/${applicant.id}/verify`, w.ownerToken, {})).status).toBe(409);
		const contact = await put(`/api/v1/applicants/${applicant.id}/guardian-contact`, w.ownerToken, { guardianName: "Ravi Pb", guardianPhone: "9999900000" });
		expect(contact.status, JSON.stringify(contact.body)).toBe(200);
		const verified = await post(`/api/v1/applicants/${applicant.id}/verify`, w.ownerToken, {});
		expect(verified.status, JSON.stringify(verified.body)).toBe(200);
	});

	test("a pending (unverified) document file keeps the checklist failing", async () => {
		const { applicant } = await newApplicant("Pen");
		await uploadAndVerifyDocs(applicant.id, ["BIRTH_CERTIFICATE", "ADDRESS_PROOF"]);
		const fileReference = await uploadAsset(w.ownerToken, "photo.png");
		const doc = await post(`/api/v1/applicants/${applicant.id}/documents`, w.ownerToken, { docType: "PHOTO", fileReference, fileName: "photo.png", mimeType: "image/png" });
		expect(doc.status).toBe(200);
		expect((await post(`/api/v1/applicants/${applicant.id}/verify`, w.ownerToken, {})).status).toBe(409);
		const files = await get(`/api/v1/applicants/${applicant.id}/documents/files`, w.ownerToken);
		expect(files.status).toBe(200);
		expect(files.body.length).toBe(3);
	});

	test("stage history has one row per move", async () => {
		const { applicant } = await newApplicant("Hst");
		await moveTo(applicant.id, "APPLICATION");
		await moveTo(applicant.id, "ASSESSMENT");
		await moveTo(applicant.id, "OFFERED");
		const history = await get(`/api/v1/applicants/${applicant.id}/history`, w.ownerToken);
		expect(history.status).toBe(200);
		const moves = history.body.filter((h: any) => h.fromStatus != null).map((h: any) => `${h.fromStatus}>${h.toStatus}`);
		expect(moves).toEqual(["ENQUIRY>APPLICATION", "APPLICATION>ASSESSMENT", "ASSESSMENT>OFFERED"]);
	});

	test("an illegal stage jump is refused", async () => {
		const { applicant } = await newApplicant();
		const jump = await post(`/api/v1/applicants/${applicant.id}/transitions`, w.ownerToken, { toStatus: "OFFERED" });
		expect(jump.status).toBeGreaterThanOrEqual(400);
		expect(jump.status).toBeLessThan(500);
	});

	test("assessment can be recorded and read back", async () => {
		const { applicant } = await newApplicant("Asm");
		await moveTo(applicant.id, "APPLICATION");
		await moveTo(applicant.id, "ASSESSMENT");
		const saved = await put(`/api/v1/applicants/${applicant.id}/assessment`, w.ownerToken, {
			assessedOn: "2026-05-25",
			outcome: "PASS",
			remarks: "good",
			components: [
				{ name: "Maths", score: 40, maxScore: 50 },
				{ name: "English", score: 35, maxScore: 50 },
			],
		});
		expect(saved.status).toBe(200);
		const read = await get(`/api/v1/applicants/${applicant.id}/assessment`, w.ownerToken);
		expect(read.status).toBe(200);
		expect(JSON.stringify(read.body)).toContain("PASS");
	});

	test("admission fee is informational: recorded, but conversion works without it", async () => {
		const withFee = await readyToConvert();
		const fee = await put(`/api/v1/applicants/${withFee.id}/admission-fee`, w.ownerToken, { amount: 500, mode: "CASH", reference: "RCPT-1", paidOn: "2026-05-28" });
		expect(fee.status).toBe(200);
		// recording the fee must not undo verification; convert without having recorded any fee on a second applicant
		const noFee = await readyToConvert();
		expect((await post(`/api/v1/applicants/${noFee.id}/convert`, w.ownerToken, convertBody())).status).toBe(200);
	});

	test("follow-ups can be logged and show in the due list", async () => {
		const { applicant } = await newApplicant("Fup");
		const log = await post(`/api/v1/applicants/${applicant.id}/follow-ups`, w.ownerToken, {
			followUpDate: "2026-05-21",
			channel: "CALL",
			notes: "called parent",
			outcome: "will visit",
			nextFollowUpDate: "2026-05-22",
		});
		expect(log.status).toBe(200);
		const list = await get(`/api/v1/applicants/${applicant.id}/follow-ups`, w.ownerToken);
		expect(list.status).toBe(200);
		expect(list.body).toHaveLength(1);
		const due = await get("/api/v1/applicants/follow-ups/due?asOf=2026-06-01", w.ownerToken);
		expect(due.status).toBe(200);
		expect(due.body.some((a: any) => a.id === applicant.id)).toBe(true);
	});

	test("an applicant cannot be converted twice", async () => {
		const applicant = await readyToConvert();
		expect((await post(`/api/v1/applicants/${applicant.id}/convert`, w.ownerToken, convertBody())).status).toBe(200);
		const again = await post(`/api/v1/applicants/${applicant.id}/convert`, w.ownerToken, convertBody());
		expect(again.status).toBeGreaterThanOrEqual(400);
		expect(again.status).toBeLessThan(500);
	});

	test("an enquiry can be rejected with a reason and then cannot be converted", async () => {
		const { applicant } = await newApplicant();
		const rejected = await post(`/api/v1/applicants/${applicant.id}/reject`, w.ownerToken, { reason: "No seats" });
		expect(rejected.status).toBe(200);
		expect(rejected.body.status).toBe("REJECTED");
		const convert = await post(`/api/v1/applicants/${applicant.id}/convert`, w.ownerToken, {
			admissionNumber: `ADM-${uid("")}`.toUpperCase(),
			admissionDate: "2026-06-01",
		});
		expect(convert.status).toBeGreaterThanOrEqual(400);
		expect(convert.status).toBeLessThan(500);
	});

	test("admission document checklist can be recorded on the enquiry", async () => {
		const { applicant } = await newApplicant();
		const put1 = await put(`/api/v1/applicants/${applicant.id}/documents`, w.ownerToken, [{ docType: "BIRTH_CERTIFICATE", received: true }]);
		expect(put1.status).toBe(200);
		const list = await get(`/api/v1/applicants/${applicant.id}/documents`, w.ownerToken);
		expect(list.status).toBe(200);
		expect(list.body.find((d: any) => d.docType === "BIRTH_CERTIFICATE")?.received).toBe(true);
	});

	test("public enquiry form (no login) lands as an applicant the school can see", async () => {
		const opts = await get(`/api/v1/public/orgs/${w.slug}/admission-inquiries/form-options`);
		expect(opts.status).toBe(200);
		const first = `Pub${uid("")}`;
		const submit = await post(`/api/v1/public/orgs/${w.slug}/admission-inquiries`, undefined, {
			firstName: first,
			lastName: "Parent",
			dateOfBirth: "2017-03-03",
			gender: "FEMALE",
			guardianName: "Pat Parent",
			guardianPhone: "9876543210",
			guardianEmail: "pat@example.org",
			website: "",
		});
		expect(submit.status).toBeLessThan(300);
		expect(await findEnquiryByFirstName(first)).toBeTruthy();
	});

	test("student record can be fetched, searched and patched", async () => {
		const s = await addStudent(w, { firstName: `Srch${uid("")}` });
		expect((await get(`/api/v1/students/${s.studentId}`, w.ownerToken)).status).toBe(200);
		const search = await get(`/api/v1/students/search?q=${encodeURIComponent(s.firstName)}`, w.ownerToken);
		expect(search.status).toBe(200);
		const patched = await patch(`/api/v1/students/${s.studentId}`, w.ownerToken, { remarks: "updated by pb" });
		expect(patched.status).toBe(200);
	});

	test("guardian is created, linked to the student and visible from both sides", async () => {
		const s = await addStudent(w);
		const gp = await createPerson(w.ownerToken, { firstName: `Gd${uid("")}`, lastName: "Pb", phone: "9000000001" });
		const guardian = await must(post("/api/v1/guardians", w.ownerToken, { personId: gp.id, occupation: "Engineer" }), "create guardian");
		const link = await post(`/api/v1/students/${s.studentId}/guardians`, w.ownerToken, {
			guardianId: guardian.id,
			relationshipType: "MOTHER",
			primaryGuardian: true,
			emergencyContact: true,
			canPickup: true,
			canReceiveCommunication: true,
			contactPriority: 1,
		});
		expect(link.status).toBe(200);
		const forStudent = await get(`/api/v1/students/${s.studentId}/guardians`, w.ownerToken);
		expect(forStudent.body.some((g: any) => g.guardianId === guardian.id && g.primaryGuardian)).toBe(true);
		const forGuardian = await get(`/api/v1/guardians/${guardian.id}/students`, w.ownerToken);
		expect(forGuardian.status).toBe(200);
		expect(JSON.stringify(forGuardian.body)).toContain(String(s.studentId));
	});

	test("student documents can be attached and verified", async () => {
		const s = await addStudent(w);
		const doc = await post(`/api/v1/students/${s.studentId}/documents`, w.ownerToken, {
			documentType: "BIRTH_CERTIFICATE",
			fileReference: `pb/${uid("")}.pdf`,
			fileName: "birth.pdf",
			mimeType: "application/pdf",
		});
		expect(doc.status).toBe(200);
		expect(doc.body.verificationStatus).toBe("PENDING");
		const verified = await patch(`/api/v1/students/${s.studentId}/documents/${doc.body.id}/verify`, w.ownerToken, {
			verificationStatus: "VERIFIED",
			verifiedBy: w.ownerUserId,
		});
		expect(verified.status).toBe(200);
		expect(verified.body.verificationStatus).toBe("VERIFIED");
		const list = await get(`/api/v1/students/${s.studentId}/documents`, w.ownerToken);
		expect(list.body).toHaveLength(1);
	});

	test("a user without STUDENT_MANAGE gets 403 creating an enquiry; without STUDENT_DOCUMENT_MANAGE, 403 on documents", async () => {
		const viewer = await makeUser(w, "viewer", ["STUDENT_VIEW"]);
		const person = await createPerson(w.ownerToken, { firstName: `Nop${uid("")}`, lastName: "Pb" });
		const denied = await post("/api/v1/applicants", viewer.token, { personId: person.id, inquiryDate: "2026-05-20" });
		expect(denied.status).toBe(403);
		const s = await addStudent(w);
		const deniedDoc = await post(`/api/v1/students/${s.studentId}/documents`, viewer.token, {
			documentType: "X",
			fileReference: "pb/x.pdf",
			fileName: "x.pdf",
		});
		expect(deniedDoc.status).toBe(403);
		const allowedRead = await get(`/api/v1/students/${s.studentId}`, viewer.token);
		expect(allowedRead.status).toBe(200);
	});

	test("a user with no permissions cannot list students", async () => {
		const nobody = await makeUser(w, "nobody", []);
		expect((await get("/api/v1/students", nobody.token)).status).toBe(403);
	});
});
