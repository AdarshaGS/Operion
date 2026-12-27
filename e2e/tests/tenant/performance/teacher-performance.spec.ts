import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { api, ApiError } from "../../../api/client";
import { login } from "../../../api/organisations";
import { platformLogin } from "../../../api/platformAuth";
import { AUTH_DIR } from "../../../env";
import { PLATFORM_ADMIN_CREDENTIALS } from "../../../fixtures/roles";
import { tokenFor } from "../../../support/auth";

// Teacher performance scorecard: an opt-in module the platform owner must switch on, whose
// metrics the organisation then chooses. Uses the shared org's seeded teacher (they have an
// ACTIVE section assignment) and gives them staff attendance on four recent days, one LATE.

// Both tests change the same organisation's module and metric settings, so they must not run side by side.
test.describe.configure({ mode: "serial" });

function isoDaysAgo(days: number): string {
	const date = new Date();
	date.setDate(date.getDate() - days);
	return date.toISOString().slice(0, 10);
}

async function statusOf(call: Promise<unknown>): Promise<number> {
	try {
		await call;
		return 200;
	} catch (error) {
		if (error instanceof ApiError) {
			return error.status;
		}
		throw error;
	}
}

type Metric = { metric: string; enabled: boolean; weight: number; target: number; days: number | null };
type Group = {
	id: number; name: string; isDefault: boolean; designations: { id: number }[]; minScore: number; minMetrics: number;
	requireManagerRating: boolean; raisePercent: number | null; metrics: Metric[];
};

/** Changes the organisation's default group ("All staff"): the listed metrics are the only ones tracked. */
async function setDefaultGroup(token: string, tracked: Partial<Metric>[], rules: Partial<Group> = {}): Promise<Group> {
	const group = (await api.get<Group[]>("/api/v1/performance/groups", token)).find((g) => g.isDefault)!;
	return api.put<Group>(`/api/v1/performance/groups/${group.id}`, {
		name: group.name, designationIds: [], minScore: 80, minMetrics: 1, requireManagerRating: true, raisePercent: null, ...rules,
		metrics: group.metrics.map((m) => {
			const wanted = tracked.find((t) => t.metric === m.metric);
			return { metric: m.metric, enabled: wanted !== undefined, weight: wanted?.weight ?? 1, target: wanted?.target ?? m.target, days: m.days };
		}),
	}, token);
}

test("the module is off until the platform owner enables it, then metrics are chosen and scored", async ({ page }) => {
	const seed = JSON.parse(readFileSync(join(AUTH_DIR, "seed.json"), "utf-8"));
	const owner = await login(seed.organisationSlug, seed.ownerEmail, seed.ownerPassword);

	// Off by default: even the Owner (who bypasses permissions) is refused.
	expect(await statusOf(api.get("/api/v1/performance/groups", owner.token))).toBe(403);

	const platform = await platformLogin(PLATFORM_ADMIN_CREDENTIALS.email, PLATFORM_ADMIN_CREDENTIALS.password);
	await api.put(`/api/v1/platform/organisations/${owner.organisationId}/modules/PERFORMANCE`, { enabled: true }, platform.token);

	// Nothing is tracked until the organisation opts in.
	const initial = await api.get<Group[]>("/api/v1/performance/groups", owner.token);
	expect(initial).toHaveLength(1);
	expect(initial[0].isDefault).toBe(true);
	expect(initial[0].metrics.every((m) => !m.enabled)).toBe(true);

	for (const [daysAgo, status] of [[1, "PRESENT"], [2, "LATE"], [3, "PRESENT"], [4, "PRESENT"]] as const) {
		await api.post(
			"/api/v1/attendance/staff",
			{ personId: seed.teacherPersonId, campusId: seed.campusId, attendanceDate: isoDaysAgo(daysAgo), status },
			owner.token,
		);
	}

	// The default group is read-only until Edit; one Save stores the whole group.
	await page.goto("/performance");
	await page.getByRole("button", { name: "Performance actions" }).click();
	await page.getByRole("menuitem", { name: "Groups and metrics" }).click();
	await expect(page.getByText("All staff")).toBeVisible();
	await page.getByRole("button", { name: /All staff/ }).first().click();
	await page.getByRole("menuitem", { name: "Edit" }).click();
	const groupDialog = page.getByRole("dialog");
	await groupDialog.getByRole("switch", { name: "Track Punctuality" }).check();
	await groupDialog.getByRole("button", { name: "Save" }).click();
	await expect(groupDialog).toBeHidden();

	// Adding a group is a page of its own; its back arrow and the browser's Back both return to Groups and metrics.
	const openAddGroup = async () => {
		await page.getByRole("button", { name: "Performance actions" }).click();
		await page.getByRole("menuitem", { name: "Add group" }).click();
		await expect(page).toHaveURL(/\/performance\/groups\/new$/);
		await expect(page.getByLabel("Group name")).toBeVisible();
	};
	await openAddGroup();
	await page.getByRole("button", { name: "Back to groups and metrics" }).click();
	await expect(page.getByRole("heading", { name: "Groups and metrics" })).toBeVisible();
	await openAddGroup();
	await page.goBack();
	await expect(page.getByRole("heading", { name: "Groups and metrics" })).toBeVisible();

	// 3 of 4 attended days were on time, against a 100% target.
	const scorecard = await api.get<{ groups: { groupName: string }[]; teachers: { personId: number; overallScore: number | null }[] }>(
		`/api/v1/performance/scorecard?from=${isoDaysAgo(10)}&to=${isoDaysAgo(0)}`, owner.token);
	expect(scorecard.groups.map((g) => g.groupName)).toEqual(["All staff"]);
	expect(scorecard.teachers.find((t) => t.personId === seed.teacherPersonId)!.overallScore).toBeCloseTo(75);

	// A bad weight is refused by the API with a readable message.
	expect(await statusOf(setDefaultGroup(owner.token, [{ metric: "STAFF_PUNCTUALITY", weight: 0 }]))).toBe(400);

	// Restore the default so a re-run against the same DB starts clean.
	await setDefaultGroup(owner.token, []);
	await api.put(`/api/v1/platform/organisations/${owner.organisationId}/modules/PERFORMANCE`, { enabled: false }, platform.token);
});

test("appraisal cycle: a reviewer rates and sets a goal, and the teacher sees only what the rules allow", async ({ page }) => {
	// One long journey, from creating the cycle to the raise: the default 30 seconds is too close.
	test.setTimeout(90_000);
	const seed = JSON.parse(readFileSync(join(AUTH_DIR, "seed.json"), "utf-8"));
	const owner = await login(seed.organisationSlug, seed.ownerEmail, seed.ownerPassword);
	const teacherToken = tokenFor("teacher");
	const teacherStaffId = `E2ET${seed.organisationSlug.replace("e2e-", "")}`; // set in global-setup.ts
	const platform = await platformLogin(PLATFORM_ADMIN_CREDENTIALS.email, PLATFORM_ADMIN_CREDENTIALS.password);
	await api.put(`/api/v1/platform/organisations/${owner.organisationId}/modules/PERFORMANCE`, { enabled: true }, platform.token);
	await setDefaultGroup(owner.token, [{ metric: "STAFF_PRESENCE" }], { raisePercent: 10 });

	// Teachers see nothing of this until the organisation switches self-view on.
	await api.put("/api/v1/settings/global-configurations/STAFF_PERFORMANCE_SELF_VIEW", { value: "false" }, owner.token);
	expect(await statusOf(api.get("/api/v1/performance/me/scorecard?from=" + isoDaysAgo(30) + "&to=" + isoDaysAgo(0), teacherToken))).toBe(403);

	// The administrator creates a cycle in the UI; the dashboard then lists the teacher as pending.
	const cycleName = `E2E cycle ${Date.now()}`;
	await page.goto("/performance");
	await expect(page.getByRole("tab", { name: "Staff" })).toBeVisible();
	await expect(page.getByText("No appraisal cycles yet").first()).toBeVisible();
	await page.getByRole("button", { name: "Create appraisal cycle" }).first().click();
	const createDialog = page.getByRole("dialog");
	await createDialog.getByLabel("Cycle name").fill(cycleName);
	await createDialog.getByLabel("Review period starts").fill(isoDaysAgo(30));
	await createDialog.getByLabel("Review period ends").fill(isoDaysAgo(0));
	// Dates, then metrics, then eligibility.
	await createDialog.getByRole("button", { name: "Next" }).click();
	await expect(createDialog.getByText("Presence")).toBeVisible();
	await createDialog.getByRole("button", { name: "Next" }).click();
	await expect(createDialog.getByText(/Score of 80% or more/)).toBeVisible();
	await createDialog.getByRole("button", { name: "Create cycle" }).click();
	await expect(createDialog).toBeHidden();

	await expect(page.getByText("Pending reviews")).toBeVisible();
	const staffRow = page.getByRole("table", { name: "Staff performance" }).locator("tbody tr").filter({ hasText: teacherStaffId });
	await expect(staffRow.getByText("Pending", { exact: true })).toBeVisible();
	await expect(staffRow.getByText(teacherStaffId)).toBeVisible();

	// Metric scores open from the actions menu, and Back returns to the staff list.
	await page.getByRole("button", { name: "Performance actions" }).click();
	await page.getByRole("menuitem", { name: "Metric scores" }).click();
	await expect(page.getByRole("heading", { name: "Metric scores" })).toBeVisible();
	await expect(page.getByLabel("From")).toBeVisible();
	await page.getByRole("button", { name: "Back to staff" }).click();
	await expect(staffRow).toBeVisible();

	// One cycle at a time: Create is off while this one is open, in the menu and in the API.
	await page.getByRole("button", { name: "Performance actions" }).click();
	await expect(page.getByRole("menuitem", { name: /Create appraisal cycle/ })).toBeDisabled();
	// Nor can it be closed while a manager review is pending.
	await expect(page.getByRole("menuitem", { name: /^Close appraisal cycle \d+ manager reviews? pending/ })).toBeDisabled();
	await page.keyboard.press("Escape");
	expect(
		await statusOf(api.post("/api/v1/performance/cycles", { name: `${cycleName} again`, startDate: isoDaysAgo(30), endDate: isoDaysAgo(0) }, owner.token)),
	).toBe(400);
	const pendingBefore = await api.get<{ cycle: { id: number }; summary: { totalStaff: number; pending: number; completed: number } }>(
		`/api/v1/performance/cycles/${(await api.get<{ id: number; name: string }[]>("/api/v1/performance/cycles", owner.token)).find((c) => c.name === cycleName)!.id}/overview`,
		owner.token,
	);
	expect(await statusOf(api.post(`/api/v1/performance/cycles/${pendingBefore.cycle.id}/close`, {}, owner.token))).toBe(400);
	expect(pendingBefore.summary.completed).toBe(0);
	expect(pendingBefore.summary.pending).toBe(pendingBefore.summary.totalStaff);

	// Not rated yet, so not eligible, and the page says why. No raise can be started while the cycle is open.
	await page.getByRole("tab", { name: "Eligible" }).click();
	await expect(page.getByRole("table", { name: "Staff not eligible yet" }).getByRole("row").filter({ hasText: teacherStaffId }).getByText("No manager rating")).toBeVisible();
	await expect(page.getByRole("button", { name: "Raise salaries" })).toHaveCount(0);
	await page.getByRole("tab", { name: "Staff" }).click();

	// Filters narrow the table and can be cleared.
	await page.getByRole("button", { name: "Search staff" }).click();
	await page.getByRole("textbox", { name: "Search staff" }).fill("zzz-nobody");
	await expect(page.getByText("No staff match these filters.")).toBeVisible();
	await page.getByRole("button", { name: "Clear filters" }).first().click();
	await expect(staffRow).toBeVisible();

	// Open the appraisal page, rate, and set a goal.
	await staffRow.getByRole("button", { name: /Review appraisal for/ }).click();
	await expect(page).toHaveURL(/\/performance\/staff\/\d+\?cycle=\d+/);
	await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("Appraisal");
	await expect(page.getByRole("button", { name: "No ratings have been recorded for this cycle yet." })).toBeVisible();
	await expect(page.getByRole("button", { name: /^No goals have been set for/ })).toBeVisible();
	await page.getByRole("button", { name: "Add review" }).click();
	await page.locator("label", { hasText: "4 Stars" }).click();
	await page.getByLabel("Comments").fill("Great with parents");
	await page.getByRole("button", { name: "Save rating" }).click();
	await expect(page.getByText("Great with parents").first()).toBeVisible();
	// The saved rating is text; Edit reopens the form.
	await expect(page.getByLabel("Comments")).toBeHidden();
	await page.getByRole("button", { name: "Edit your rating" }).click();
	await expect(page.getByLabel("Comments")).toHaveValue("Great with parents");
	await page.getByRole("button", { name: "Cancel" }).click();
	await expect(page.getByText("Pending: close the cycle")).toBeVisible();

	await page.getByRole("button", { name: "Add goal" }).first().click();
	const goalDialog = page.getByRole("dialog");
	await goalDialog.getByRole("textbox", { name: /^Goal/ }).fill("Run a remedial class");
	await goalDialog.getByRole("button", { name: "Add goal" }).click();
	await expect(page.getByText("Run a remedial class")).toBeVisible();
	await page.getByRole("combobox", { name: "Status of Run a remedial class" }).click();
	await page.getByRole("option", { name: "Achieved", exact: true }).click();
	await expect(page.getByRole("combobox", { name: "Status of Run a remedial class" })).toHaveText("Achieved");

	// Back on the dashboard the teacher is reviewed, and insights reflect the rating and the goal.
	await page.getByRole("link", { name: "Back to Performance" }).click();
	await expect(staffRow.getByText("Reviewed", { exact: true })).toBeVisible();
	// Review status lives in the Filters popover; close it again so it does not cover the table.
	await page.getByRole("button", { name: /^Filters/ }).click();
	await page.getByLabel("Review status").click();
	await page.getByRole("option", { name: "Pending" }).click();
	await page.keyboard.press("Escape");
	await expect(page.getByText("No staff match these filters.")).toBeVisible();
	await page.getByRole("button", { name: "Clear filters" }).first().click();
	await page.getByRole("tab", { name: "Insights" }).click();
	await expect(page.getByText("1 of 1 goals achieved.")).toBeVisible();
	await expect(page.getByRole("img", { name: /Manager ratings: .* 1 rated 4/ })).toBeVisible();

	// Turn self-view on: now the teacher can see their own scorecard and cycle.
	await api.put("/api/v1/settings/global-configurations/STAFF_PERFORMANCE_SELF_VIEW", { value: "true" }, owner.token);
	const scorecard = await api.get<{ groups: { metrics: unknown[] }[] }>(`/api/v1/performance/me/scorecard?from=${isoDaysAgo(30)}&to=${isoDaysAgo(0)}`, teacherToken);
	expect(scorecard.groups[0].metrics.length).toBeGreaterThan(0);

	const cycles = await api.get<{ id: number; name: string }[]>("/api/v1/performance/me/cycles", teacherToken);
	const cycle = cycles.find((c) => c.name === cycleName)!;
	expect(cycle).toBeTruthy();

	type Mine = { feedback: { source: string; comment: string; reviewerName: string | null }[]; goals: { title: string }[] };
	// While the cycle is open the manager's rating is hidden from the teacher; the goal is theirs to see.
	const whileOpen = await api.get<Mine>(`/api/v1/performance/me/cycles/${cycle.id}`, teacherToken);
	expect(whileOpen.feedback).toHaveLength(0);
	expect(whileOpen.goals.map((g) => g.title)).toContain("Run a remedial class");

	// The teacher writes a self-appraisal and a goal of their own.
	await api.post(`/api/v1/performance/me/cycles/${cycle.id}/self-appraisal`, { rating: 4, comment: "Steady term" }, teacherToken);
	await api.post(`/api/v1/performance/me/cycles/${cycle.id}/goals`, { title: "Improve homework turnaround", description: "" }, teacherToken);

	// A teacher cannot rate through the admin endpoint, and a closed cycle is read-only.
	expect(
		await statusOf(api.post(`/api/v1/performance/cycles/${cycle.id}/teachers/${seed.teacherPersonId}/feedback`, { source: "MANAGER", rating: 5 }, teacherToken)),
	).toBe(403);
	// Closing is confirmed in the UI and finalizes the reviewed teacher.
	await page.goto(`/performance?cycle=${cycle.id}`);
	await page.getByRole("button", { name: "Performance actions" }).click();
	await page.getByRole("menuitem", { name: "Appraisal cycles", exact: true }).click();
	await page.getByRole("row", { name: new RegExp(cycleName) }).getByRole("button", { name: "Close cycle" }).click();
	await page.getByRole("dialog").getByRole("button", { name: "Close cycle" }).click();
	await expect(page.getByRole("row", { name: new RegExp(cycleName) }).getByText("Closed")).toBeVisible();
	await page.getByRole("button", { name: "Back to staff" }).click();
	await expect(staffRow.getByText("Finalized", { exact: true })).toBeVisible();
	expect(
		await statusOf(api.post(`/api/v1/performance/me/cycles/${cycle.id}/self-appraisal`, { rating: 5, comment: "late" }, teacherToken)),
	).toBe(400);

	// Once closed, the teacher sees the manager's rating (named) alongside their own.
	const afterClose = await api.get<Mine>(`/api/v1/performance/me/cycles/${cycle.id}`, teacherToken);
	expect(afterClose.feedback.map((f) => f.source).sort()).toEqual(["MANAGER", "SELF"]);
	expect(afterClose.feedback.find((f) => f.source === "MANAGER")!.comment).toBe("Great with parents");

	// The teacher confirms they have seen the result.
	expect(await statusOf(api.post(`/api/v1/performance/me/cycles/${cycle.id}/acknowledge`, {}, teacherToken))).toBe(200);

	// The result becomes a raise: a new salary structure from the chosen date, with the same components.
	const appraisal = await api.get<{ staff: { staffProfileId: number } }>(
		`/api/v1/performance/cycles/${cycle.id}/teachers/${seed.teacherPersonId}`, owner.token);
	const structuresPath = `/api/v1/hr/staff/${appraisal.staff.staffProfileId}/salary-structures`;
	const component = await api.post<{ id: number }>("/api/v1/payroll/components", { name: `Fund ${Date.now()}`, type: "DEDUCTION", calculationBasis: "PERCENT_OF_BASIC" }, owner.token);
	await api.post(structuresPath, { effectiveFrom: isoDaysAgo(60), basicAmount: 30000, lines: [{ componentId: component.id, value: 12 }], payArrears: false }, owner.token);
	const effectiveFrom = isoDaysAgo(-10);
	await page.goto(`/performance/staff/${seed.teacherPersonId}?cycle=${cycle.id}`);
	await expect(page.getByText(/^Acknowledged by the staff member on/)).toBeVisible();

	// Raising the bar now does not move the closed cycle: the result was stored when it closed.
	await setDefaultGroup(owner.token, [{ metric: "STAFF_PRESENCE" }], { minScore: 100, minMetrics: 1, raisePercent: 50 });
	await page.goto(`/performance?cycle=${cycle.id}`);
	await page.getByRole("tab", { name: "Eligible" }).click();
	const eligibleRow = page.getByRole("table", { name: "Eligible staff" }).getByRole("row").filter({ hasText: teacherStaffId });
	await expect(eligibleRow.getByText("Top performer")).toBeVisible();

	// Bulk raise from the Eligible list, prefilled from the group's 10%.
	await page.getByRole("button", { name: "Raise salaries" }).click();
	const raiseDialog = page.getByRole("dialog", { name: "Raise salaries" });
	const raiseRow = raiseDialog.getByRole("row").filter({ hasText: teacherStaffId });
	await expect(raiseRow.getByRole("spinbutton", { name: /New basic for/ })).toHaveValue("33000");
	await raiseDialog.getByLabel("Effective from").fill(effectiveFrom);
	await raiseDialog.getByRole("button", { name: "Review raise" }).click();
	await page.getByRole("dialog", { name: "Confirm salary raise" }).getByRole("button", { name: "Confirm raise" }).click();
	await expect(page.getByText("Salary raise done")).toBeVisible();
	await raiseDialog.getByText("Close", { exact: true }).click();
	// The person's own page says so too.
	await page.goto(`/performance/staff/${seed.teacherPersonId}?cycle=${cycle.id}`);
	await expect(page.getByText("Salary raise done")).toBeVisible();
	type Structure = { effectiveFrom: string; basicAmount: number; lines: { componentId: number; value: number }[] };
	const structures = await api.get<Structure[]>(structuresPath, owner.token);
	expect(structures.map((x) => [x.effectiveFrom, Number(x.basicAmount)])).toEqual([[effectiveFrom, 33000], [isoDaysAgo(60), 30000]]);
	expect(structures[0].lines.map((l) => [l.componentId, Number(l.value)])).toEqual([[component.id, 12]]);
	// Only once per person per cycle.
	expect(
		await statusOf(api.post("/api/v1/payroll/appraisal-raises", {
			cycleId: cycle.id, effectiveFrom: isoDaysAgo(-20), payArrears: false,
			raises: [{ personId: seed.teacherPersonId, currentBasic: 33000, newBasic: 40000 }],
		}, owner.token)),
	).toBe(400);

	// The common raise in Payroll, with no appraisal behind it.
	const commonFrom = isoDaysAgo(-20);
	await page.goto("/payroll/raise-salaries");
	const payrollRow = page.getByRole("table", { name: "Staff to raise" }).getByRole("row").filter({ hasText: teacherStaffId });
	await payrollRow.getByRole("checkbox").check();
	await page.getByRole("button", { name: /^Filters/ }).click();
	await page.getByLabel("Increase by").click();
	await page.getByRole("option", { name: /Amount/ }).click();
	await page.getByLabel("Amount", { exact: true }).fill("500");
	await page.getByRole("button", { name: "Apply to ticked" }).click();
	await page.getByLabel("Effective from").fill(commonFrom);
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog", { name: "Filters" })).toHaveCount(0);
	await expect(payrollRow.getByRole("spinbutton")).toHaveValue("33500");
	await page.getByRole("button", { name: "Review raise" }).click();
	await page.getByRole("dialog").getByRole("button", { name: "Confirm raise" }).click();
	await expect(page.getByText("Salary raise done")).toBeVisible();
	const afterCommon = await api.get<Structure[]>(structuresPath, owner.token);
	expect([afterCommon[0].effectiveFrom, Number(afterCommon[0].basicAmount)]).toEqual([commonFrom, 33500]);

	// Restore defaults so a re-run starts clean.
	await api.put("/api/v1/settings/global-configurations/STAFF_PERFORMANCE_SELF_VIEW", { value: "false" }, owner.token);
	await setDefaultGroup(owner.token, []);
	await api.put(`/api/v1/platform/organisations/${owner.organisationId}/modules/PERFORMANCE`, { enabled: false }, platform.token);
});
