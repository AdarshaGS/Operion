import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { createPerson, login } from "../../api/organisations";
import { createRole, grantMembership, inviteUser } from "../../api/roles";
import { AUTH_DIR } from "../../env";
import type { SeedData } from "../../global-setup";

const seed: SeedData = JSON.parse(readFileSync(join(AUTH_DIR, "seed.json"), "utf-8"));

test("claiming a staff invite through the real UI activates the account and logs in", async ({ page }) => {
	// Issuing the invite is a precondition, not the thing under test - done via API as
	// the owner. The Members screen no longer issues invites (admins set the member's
	// password directly, see tests/tenant/members/add-member.spec.ts); the invite/claim
	// endpoints remain for PENDING users.
	const ownerSession = await login(seed.organisationSlug, seed.ownerEmail, seed.ownerPassword);
	const invite = await inviteUser(ownerSession.token, `claim-ui-${Date.now()}@example.test`);
	// Only a member with a role can use the app, so give them one before they claim.
	const person = await createPerson(ownerSession.token, { firstName: "Invited", lastName: "Claimer" });
	const role = await createRole(ownerSession.token, `Claim role ${Date.now()}`, "For the invite claim test", ["STUDENT_VIEW"]);
	await grantMembership(ownerSession.token, { userId: invite.userId, personId: person.id, roleId: role.id, campusId: seed.campusId });

	await page.goto(`/claim-staff-invite?org=${seed.organisationSlug}&token=${invite.claimToken}`);
	await page.getByLabel("Choose a password").fill("ClaimedPassw0rd!123");
	await page.getByLabel("Confirm password").fill("ClaimedPassw0rd!123");
	await page.getByRole("button", { name: "Set up account" }).click();

	await expect(page).not.toHaveURL(/\/claim-staff-invite/);
	await expect(page).toHaveURL(/\/students/); // signed in, on the first page the role allows
});
