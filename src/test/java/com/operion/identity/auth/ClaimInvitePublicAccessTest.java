package com.operion.identity.auth;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Regression test for a real bug caught only by an end-to-end smoke test, not the unit
 * suite: JwtAuthenticationInterceptor.isPublic() has its own hardcoded allowlist,
 * completely separate from PortalInviteService's own logic - forgetting to add
 * claim-invite to it made every request die as a silent, bodyless 401 before ever
 * reaching AuthController, invisible to PortalInviteLifecycleTest since that test
 * calls the service directly and never goes through the interceptor layer (this
 * codebase has no other MockMvc precedent besides OpenApiSpecTest, see its own note on
 * why - PermissionInterceptorTest tests the interceptor's logic at the unit level
 * instead, but nothing had exercised the allowlist itself through the real filter chain
 * until now). Also covers every other public endpoint added to the same allowlist since
 * (claim-staff-invite, password-reset request/confirm, verify-email) - each is exactly
 * as easy to forget as claim-invite was.
 */
@SpringBootTest
@AutoConfigureMockMvc
class ClaimInvitePublicAccessTest {

	@Autowired
	private MockMvc mockMvc;

	@Test
	void claimInviteIsReachableWithoutABearerToken() throws Exception {
		// A bogus token still proves the point: reaching PortalInviteService.claim() and
		// getting its real 401 ("Invalid or expired invite") is the opposite of being
		// rejected by the interceptor before the controller is ever invoked.
		mockMvc.perform(post("/api/v1/auth/claim-invite")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"organisationSlug\":\"no-such-org\",\"token\":\"bogus\",\"password\":\"whatever123\"}"))
				.andExpect(status().isUnauthorized());
	}

	@Test
	void claimStaffInviteIsReachableWithoutABearerToken() throws Exception {
		mockMvc.perform(post("/api/v1/auth/claim-staff-invite")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"organisationSlug\":\"no-such-org\",\"token\":\"bogus\",\"password\":\"whatever123\"}"))
				.andExpect(status().isUnauthorized());
	}

	@Test
	void passwordResetConfirmIsReachableWithoutABearerToken() throws Exception {
		mockMvc.perform(post("/api/v1/auth/password-reset/confirm")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"organisationSlug\":\"no-such-org\",\"token\":\"bogus\",\"newPassword\":\"whatever123\"}"))
				.andExpect(status().isUnauthorized());
	}

	@Test
	void verifyEmailIsReachableWithoutABearerToken() throws Exception {
		mockMvc.perform(post("/api/v1/auth/verify-email")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"organisationSlug\":\"no-such-org\",\"token\":\"bogus\"}"))
				.andExpect(status().isUnauthorized());
	}

	@Test
	void jobApplicationSubmitIsReachableWithoutABearerToken() throws Exception {
		// A bogus org slug still proves the point: reaching HrService.submitJobApplication()
		// and getting its real 404 ("No organisation with slug ...", via
		// ApiExceptionHandler's IllegalArgumentException -> 404 mapping) is the opposite
		// of being rejected by the interceptor before the controller is ever invoked.
		mockMvc.perform(post("/api/v1/job-applications")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"organisationSlug\":\"no-such-org\",\"applicantName\":\"Test\",\"email\":\"test@example.com\",\"phone\":\"9876543210\"}"))
				.andExpect(status().isNotFound());
	}

	@Test
	void jobApplicationListIsNotPublic() throws Exception {
		// Only POST /api/v1/job-applications is whitelisted - GET must still 401 without
		// a bearer token, proving the allowlist entry is method-scoped, not path-wide.
		mockMvc.perform(get("/api/v1/job-applications")).andExpect(status().isUnauthorized());
	}

	@Test
	void passwordResetRequestIsReachableWithoutABearerTokenAndAlwaysSucceeds() throws Exception {
		// requestReset() never throws (see PasswordResetService) - a 200 here proves the
		// interceptor let it through rather than dying as a silent 401 beforehand.
		mockMvc.perform(post("/api/v1/auth/password-reset/request")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"organisationSlug\":\"no-such-org\",\"email\":\"nobody@example.com\"}"))
				.andExpect(status().isOk());
	}

	@Test
	void publicAdmissionInquiryRoutesAreReachableWithoutABearerToken() throws Exception {
		mockMvc.perform(get("/api/v1/public/orgs/no-such-org/admission-inquiries/form-options"))
				.andExpect(status().isNotFound());
		mockMvc.perform(post("/api/v1/public/orgs/no-such-org/admission-inquiries")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"firstName\":\"A\",\"lastName\":\"B\",\"dateOfBirth\":\"2018-01-01\",\"gender\":\"MALE\",\"guardianName\":\"G\",\"guardianPhone\":\"1\"}"))
				.andExpect(status().isNotFound());
	}
}
