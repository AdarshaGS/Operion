package com.operion.identity.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.operion.authorization.MembershipStatus;
import com.operion.authorization.OrganisationMembership;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.common.TenantContext;
import com.operion.identity.User;
import com.operion.identity.UserRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

/**
 * A login whose password someone else chose (User.mustChangePassword) may only read /auth/me, change
 * the password, log out or refresh; every other /api/v1 call is refused with 403 PASSWORD_CHANGE_REQUIRED.
 */
class PasswordChangeRequiredInterceptorTest {

	private static final String TEST_SECRET = "test-only-secret-not-for-real-use-but-still-32-bytes-min";
	private static final long USER_ID = 7L;
	private static final long ORG_ID = 3L;

	private final JwtService jwtService = new JwtService(TEST_SECRET, 480);
	private final UserRepository userRepository = mock(UserRepository.class);
	private final OrganisationRepository organisationRepository = mock(OrganisationRepository.class);
	private final OrganisationMembershipRepository membershipRepository = mock(OrganisationMembershipRepository.class);
	private final JwtAuthenticationInterceptor interceptor = new JwtAuthenticationInterceptor(jwtService, userRepository,
			organisationRepository, membershipRepository, mock(UserSessionRepository.class));

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private void givenUser(boolean mustChange) {
		User user = new User("temp@pw-required.test", null, "hash");
		user.setMustChangePassword(mustChange);
		when(userRepository.findById(USER_ID)).thenReturn(Optional.of(user));
		when(organisationRepository.findById(ORG_ID)).thenReturn(Optional.of(new Organisation("S", "T", "pw-required")));
		OrganisationMembership membership = mock(OrganisationMembership.class);
		when(membership.getStatus()).thenReturn(MembershipStatus.ACTIVE);
		when(membershipRepository.findByUserId(USER_ID)).thenReturn(List.of(membership));
	}

	private MockHttpServletResponse call(String method, String path) {
		MockHttpServletRequest request = new MockHttpServletRequest(method, path);
		request.setRequestURI(path);
		request.addHeader("Authorization", "Bearer " + jwtService.issue(USER_ID, ORG_ID, 0).token());
		MockHttpServletResponse response = new MockHttpServletResponse();
		boolean allowed = interceptor.preHandle(request, response, new Object());
		response.setHeader("X-Allowed", String.valueOf(allowed));
		return response;
	}

	private static boolean allowed(MockHttpServletResponse response) {
		return "true".equals(response.getHeader("X-Allowed"));
	}

	@Test
	void aGuardedEndpointIsRefusedWith403AndTheStableCode() throws Exception {
		givenUser(true);

		MockHttpServletResponse response = call("GET", "/api/v1/students");

		assertThat(allowed(response)).isFalse();
		assertThat(response.getStatus()).isEqualTo(403);
		assertThat(response.getContentAsString()).isEqualTo(
				"{\"error\":\"You must change your password before continuing\",\"code\":\"PASSWORD_CHANGE_REQUIRED\"}");
	}

	@Test
	void meChangePasswordLogoutAndRefreshStayAvailable() {
		givenUser(true);

		assertThat(allowed(call("GET", "/api/v1/auth/me"))).isTrue();
		TenantContext.clear();
		assertThat(allowed(call("PUT", "/api/v1/auth/password"))).isTrue();
		TenantContext.clear();
		assertThat(allowed(call("POST", "/api/v1/auth/logout"))).isTrue();
		TenantContext.clear();
		assertThat(allowed(call("POST", "/api/v1/auth/refresh"))).isTrue();
	}

	@Test
	void onceTheFlagIsClearedGuardedEndpointsAreAllowed() {
		givenUser(false);

		MockHttpServletResponse response = call("GET", "/api/v1/students");

		assertThat(allowed(response)).isTrue();
		assertThat(response.getStatus()).isEqualTo(200);
	}
}
