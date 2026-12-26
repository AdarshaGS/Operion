package com.operion.identity.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;

import com.operion.authorization.MembershipStatus;
import com.operion.authorization.OrganisationMembership;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.authorization.Role;
import com.operion.authorization.RoleRepository;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.RequestOrigin;
import com.operion.common.TenantContext;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.identity.User;
import com.operion.identity.UserRepository;
import com.operion.identity.UserStatus;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Login history (LoginEvent) and per-sign-in sessions (UserSession): creation, refresh, revocation and the
 * interceptor's session gate. Services are hand-constructed like AuthenticationServiceTest. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class LoginHistoryAndSessionsTest {

	private static final String TEST_SECRET = "test-only-secret-not-for-real-use-but-still-32-bytes-min";
	private static final BCryptPasswordEncoder ENCODER = new BCryptPasswordEncoder();
	private static final String PASSWORD = "GoodPass123!";

	@Autowired
	private LoginAttemptRepository loginAttemptRepository;
	@Autowired
	private OrganisationRepository organisationRepository;
	@Autowired
	private UserRepository userRepository;
	@Autowired
	private PersonRepository personRepository;
	@Autowired
	private RoleRepository roleRepository;
	@Autowired
	private OrganisationMembershipRepository membershipRepository;
	@Autowired
	private RefreshTokenRepository refreshTokenRepository;
	@Autowired
	private UserSessionRepository userSessionRepository;
	@Autowired
	private LoginEventRepository loginEventRepository;

	private final JwtService jwtService = new JwtService(TEST_SECRET, 480);

	@BeforeEach
	void setOrigin() {
		RequestOrigin.set("203.0.113.7", "JUnit/1.0");
	}

	@AfterEach
	void clear() {
		TenantContext.clear();
		RequestOrigin.clear();
	}

	private AuthenticationService service(int maxFailures) {
		return new AuthenticationService(organisationRepository, userRepository, membershipRepository, ENCODER, jwtService,
				new RefreshTokenService(refreshTokenRepository, ENCODER), new LoginAttemptService(loginAttemptRepository, maxFailures, 15),
				new UserSessionService(userSessionRepository, loginEventRepository, new RefreshTokenService(refreshTokenRepository, ENCODER),
						jwtService));
	}

	private Organisation newOrgWithMember(String email, UserStatus status) {
		Organisation organisation = organisationRepository
				.save(new Organisation("Test School", "Test School Trust", "sess-" + System.nanoTime()));
		TenantContext.set(organisation.getId(), null);
		User user = userRepository.save(new User(email, null, ENCODER.encode(PASSWORD)));
		user.setStatus(status);
		userRepository.save(user);
		Person person = personRepository.save(new Person("Test", "User"));
		Role role = roleRepository.save(new Role("Some Role", "desc", false));
		membershipRepository.save(new OrganisationMembership(user, person, role, null));
		TenantContext.clear();
		return organisation;
	}

	private List<LoginEvent> events(Organisation organisation) {
		return loginEventRepository.findByOrganisationIdOrderByCreatedAtDesc(organisation.getId());
	}

	private Long sessionIdOf(LoginResult result) {
		String sid = jwtService.decodeToPrincipal(result.token()).sessionId() == null ? null
				: String.valueOf(jwtService.decodeToPrincipal(result.token()).sessionId());
		assertThat(sid).isNotNull();
		return Long.valueOf(sid);
	}

	private UserSession reloadSession(Organisation organisation, Long sessionId) {
		TenantContext.set(organisation.getId(), null);
		try {
			return userSessionRepository.findById(sessionId).orElseThrow();
		} finally {
			TenantContext.clear();
		}
	}

	@Test
	void loginCreatesASessionAndASuccessEvent() {
		Organisation organisation = newOrgWithMember("ok@sessions.test", UserStatus.ACTIVE);

		LoginResult result = service(5).login(organisation.getSlug(), "ok@sessions.test", PASSWORD);

		Long sessionId = sessionIdOf(result);
		UserSession session = reloadSession(organisation, sessionId);
		assertThat(session.getUserId()).isEqualTo(result.userId());
		assertThat(session.getIpAddress()).isEqualTo("203.0.113.7");
		assertThat(session.getUserAgent()).isEqualTo("JUnit/1.0");
		assertThat(session.getLastSeenAt()).isNotNull();
		assertThat(session.isRevoked()).isFalse();
		assertThat(events(organisation)).singleElement().satisfies(event -> {
			assertThat(event.getOutcome()).isEqualTo(LoginOutcome.SUCCESS);
			assertThat(event.getSessionId()).isEqualTo(sessionId);
			assertThat(event.getUserId()).isEqualTo(result.userId());
			assertThat(event.getEmail()).isEqualTo("ok@sessions.test");
			assertThat(event.getIpAddress()).isEqualTo("203.0.113.7");
		});
		TenantContext.set(organisation.getId(), null);
		assertThat(refreshTokenRepository.findByRevokedFalse()).singleElement()
				.satisfies(token -> assertThat(token.getSessionId()).isEqualTo(sessionId));
	}

	@Test
	void anOverLongUserAgentIsTruncated() {
		Organisation organisation = newOrgWithMember("ua@sessions.test", UserStatus.ACTIVE);
		RequestOrigin.set("203.0.113.7", "x".repeat(2000));

		LoginResult result = service(5).login(organisation.getSlug(), "ua@sessions.test", PASSWORD);

		assertThat(reloadSession(organisation, sessionIdOf(result)).getUserAgent()).hasSize(512);
	}

	@Test
	void aBadPasswordWritesABadCredentialsEventEvenThoughLoginThrows() {
		Organisation organisation = newOrgWithMember("bad@sessions.test", UserStatus.ACTIVE);

		assertThatThrownBy(() -> service(5).login(organisation.getSlug(), "bad@sessions.test", "wrong"))
				.isInstanceOf(AuthenticationFailedException.class);
		assertThatThrownBy(() -> service(5).login(organisation.getSlug(), "nobody@sessions.test", "wrong"))
				.isInstanceOf(AuthenticationFailedException.class);

		List<LoginEvent> events = events(organisation);
		assertThat(events).hasSize(2).allSatisfy(event -> assertThat(event.getOutcome()).isEqualTo(LoginOutcome.BAD_CREDENTIALS));
		assertThat(events).anySatisfy(event -> assertThat(event.getUserId()).isNotNull());
		assertThat(events).anySatisfy(event -> {
			assertThat(event.getUserId()).isNull();
			assertThat(event.getEmail()).isEqualTo("nobody@sessions.test");
		});
	}

	@Test
	void aLockedOutAttemptWritesALockedOutEvent() {
		Organisation organisation = newOrgWithMember("lock@sessions.test", UserStatus.ACTIVE);
		AuthenticationService service = service(2);
		for (int i = 0; i < 2; i++) {
			assertThatThrownBy(() -> service.login(organisation.getSlug(), "lock@sessions.test", "wrong"))
					.isInstanceOf(AuthenticationFailedException.class);
		}

		assertThatThrownBy(() -> service.login(organisation.getSlug(), "lock@sessions.test", PASSWORD))
				.isInstanceOf(AuthenticationFailedException.class);

		assertThat(events(organisation)).extracting(LoginEvent::getOutcome).containsExactlyInAnyOrder(LoginOutcome.BAD_CREDENTIALS,
				LoginOutcome.BAD_CREDENTIALS, LoginOutcome.LOCKED_OUT);
	}

	@Test
	void anInactiveUserWritesAnInactiveEvent() {
		Organisation organisation = newOrgWithMember("off@sessions.test", UserStatus.DISABLED);

		assertThatThrownBy(() -> service(5).login(organisation.getSlug(), "off@sessions.test", PASSWORD))
				.isInstanceOf(AuthenticationFailedException.class);

		assertThat(events(organisation)).singleElement().satisfies(event -> {
			assertThat(event.getOutcome()).isEqualTo(LoginOutcome.INACTIVE_USER);
			assertThat(event.getUserId()).isNotNull();
		});
	}

	@Test
	void aUserWithoutAnActiveMembershipWritesANoMembershipEvent() {
		Organisation organisation = newOrgWithMember("nomem@sessions.test", UserStatus.ACTIVE);
		TenantContext.set(organisation.getId(), null);
		OrganisationMembership membership = membershipRepository.findAll().get(0);
		membership.setStatus(MembershipStatus.INACTIVE);
		membershipRepository.save(membership);
		TenantContext.clear();

		assertThatThrownBy(() -> service(5).login(organisation.getSlug(), "nomem@sessions.test", PASSWORD))
				.isInstanceOf(AuthenticationFailedException.class);

		assertThat(events(organisation)).singleElement()
				.satisfies(event -> assertThat(event.getOutcome()).isEqualTo(LoginOutcome.NO_ACTIVE_MEMBERSHIP));
	}

	@Test
	void anUnknownOrganisationSlugRecordsNothing() {
		long before = loginEventRepository.count();

		assertThatThrownBy(() -> service(5).login("no-such-org-" + System.nanoTime(), "x@sessions.test", PASSWORD))
				.isInstanceOf(AuthenticationFailedException.class);

		assertThat(loginEventRepository.count()).isEqualTo(before);
	}

	@Test
	void refreshKeepsTheSessionAndUpdatesLastSeen() throws Exception {
		Organisation organisation = newOrgWithMember("refresh@sessions.test", UserStatus.ACTIVE);
		AuthenticationService service = service(5);
		LoginResult login = service.login(organisation.getSlug(), "refresh@sessions.test", PASSWORD);
		Long sessionId = sessionIdOf(login);
		UserSession before = reloadSession(organisation, sessionId);
		Thread.sleep(20);
		RequestOrigin.set("198.51.100.4", "Other/2.0");

		LoginResult refreshed = service.refresh(organisation.getSlug(), login.refreshToken());

		assertThat(sessionIdOf(refreshed)).isEqualTo(sessionId);
		UserSession after = reloadSession(organisation, sessionId);
		assertThat(after.getLastSeenAt()).isAfter(before.getLastSeenAt());
		assertThat(after.getIpAddress()).isEqualTo("198.51.100.4");
		assertThat(after.getUserAgent()).isEqualTo("Other/2.0");
		TenantContext.set(organisation.getId(), null);
		assertThat(refreshTokenRepository.findByRevokedFalse()).singleElement()
				.satisfies(token -> assertThat(token.getSessionId()).isEqualTo(sessionId));
	}

	@Test
	void refreshFailsOnceTheSessionIsRevoked() {
		Organisation organisation = newOrgWithMember("revoked@sessions.test", UserStatus.ACTIVE);
		AuthenticationService service = service(5);
		LoginResult login = service.login(organisation.getSlug(), "revoked@sessions.test", PASSWORD);
		Long sessionId = sessionIdOf(login);
		// Revoke only the session row, leaving the refresh token itself valid, to prove the session gate on its own.
		TenantContext.set(organisation.getId(), null);
		UserSession session = userSessionRepository.findById(sessionId).orElseThrow();
		session.revoke(SessionRevokeReason.ADMIN_REVOKED, 1L);
		userSessionRepository.save(session);
		TenantContext.clear();

		assertThatThrownBy(() -> service.refresh(organisation.getSlug(), login.refreshToken()))
				.isInstanceOf(AuthenticationFailedException.class);
	}

	@Test
	void revokeSessionMarksItAndRevokesItsRefreshTokens() {
		Organisation organisation = newOrgWithMember("rs@sessions.test", UserStatus.ACTIVE);
		AuthenticationService service = service(5);
		LoginResult login = service.login(organisation.getSlug(), "rs@sessions.test", PASSWORD);
		Long sessionId = sessionIdOf(login);

		TenantContext.set(organisation.getId(), null);
		service.logout(login.userId(), sessionId);
		UserSession session = userSessionRepository.findById(sessionId).orElseThrow();
		assertThat(session.isRevoked()).isTrue();
		assertThat(session.getRevokeReason()).isEqualTo(SessionRevokeReason.LOGOUT);
		assertThat(session.getRevokedByUserId()).isEqualTo(login.userId());
		assertThat(refreshTokenRepository.findBySessionIdAndRevokedFalse(sessionId)).isEmpty();
	}

	@Test
	void aLegacyRefreshTokenWithoutASessionGetsOneOnRefresh() {
		Organisation organisation = newOrgWithMember("legacy@sessions.test", UserStatus.ACTIVE);
		TenantContext.set(organisation.getId(), null);
		Long userId = userRepository.findByEmail("legacy@sessions.test").orElseThrow().getId();
		RefreshTokenService.IssuedRefreshToken legacy = new RefreshTokenService(refreshTokenRepository, ENCODER).issue(userId);
		TenantContext.clear();

		LoginResult refreshed = service(5).refresh(organisation.getSlug(), legacy.rawToken());

		Long sessionId = sessionIdOf(refreshed);
		assertThat(reloadSession(organisation, sessionId).getUserId()).isEqualTo(userId);
		TenantContext.set(organisation.getId(), null);
		assertThat(refreshTokenRepository.findByRevokedFalse()).singleElement()
				.satisfies(token -> assertThat(token.getSessionId()).isEqualTo(sessionId));
	}

	@Test
	void changePasswordRevokesTheUsersActiveSessions() {
		Organisation organisation = newOrgWithMember("pw@sessions.test", UserStatus.ACTIVE);
		AuthenticationService service = service(5);
		LoginResult first = service.login(organisation.getSlug(), "pw@sessions.test", PASSWORD);
		LoginResult second = service.login(organisation.getSlug(), "pw@sessions.test", PASSWORD);

		TenantContext.set(organisation.getId(), first.userId());
		service.changePassword(first.userId(), PASSWORD, "NewPass456!");
		TenantContext.clear();

		for (LoginResult login : List.of(first, second)) {
			UserSession session = reloadSession(organisation, sessionIdOf(login));
			assertThat(session.isRevoked()).isTrue();
			assertThat(session.getRevokeReason()).isEqualTo(SessionRevokeReason.PASSWORD_CHANGED);
		}
	}

	// ---- interceptor ----

	private MockHttpServletResponse callWith(JwtAuthenticationInterceptor interceptor, String token) {
		MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/students");
		request.setRequestURI("/api/v1/students");
		request.addHeader("Authorization", "Bearer " + token);
		MockHttpServletResponse response = new MockHttpServletResponse();
		boolean allowed = interceptor.preHandle(request, response, new Object());
		response.setHeader("X-Allowed", String.valueOf(allowed));
		return response;
	}

	private JwtAuthenticationInterceptor interceptorForActiveUser(long userId, long orgId) {
		UserRepository users = mock(UserRepository.class);
		OrganisationRepository orgs = mock(OrganisationRepository.class);
		OrganisationMembershipRepository memberships = mock(OrganisationMembershipRepository.class);
		when(users.findById(userId)).thenReturn(Optional.of(new User("i@sessions.test", null, "hash")));
		when(orgs.findById(orgId)).thenReturn(Optional.of(new Organisation("S", "T", "int-slug")));
		OrganisationMembership membership = mock(OrganisationMembership.class);
		when(membership.getStatus()).thenReturn(MembershipStatus.ACTIVE);
		when(memberships.findByUserId(userId)).thenReturn(List.of(membership));
		return new JwtAuthenticationInterceptor(jwtService, users, orgs, memberships, userSessionRepository);
	}

	@Test
	void theInterceptorRejectsATokenWhoseSessionIsRevokedButAcceptsLiveAndSidlessTokens() {
		Organisation organisation = organisationRepository.save(new Organisation("S", "T", "int-" + System.nanoTime()));
		long userId = 4242L;
		TenantContext.set(organisation.getId(), null);
		UserSession session = userSessionRepository.save(new UserSession(userId, "1.1.1.1", "UA"));
		TenantContext.clear();
		JwtAuthenticationInterceptor interceptor = interceptorForActiveUser(userId, organisation.getId());
		String live = jwtService.issue(userId, organisation.getId(), 0, session.getId()).token();
		String sidless = jwtService.issue(userId, organisation.getId(), 0).token();

		assertThat(callWith(interceptor, live).getHeader("X-Allowed")).isEqualTo("true");
		TenantContext.clear();
		assertThat(callWith(interceptor, sidless).getHeader("X-Allowed")).isEqualTo("true");
		TenantContext.clear();

		TenantContext.set(organisation.getId(), null);
		UserSession toRevoke = userSessionRepository.findById(session.getId()).orElseThrow();
		toRevoke.revoke(SessionRevokeReason.LOGOUT, userId);
		userSessionRepository.save(toRevoke);
		TenantContext.clear();

		MockHttpServletResponse rejected = callWith(interceptor, live);
		assertThat(rejected.getHeader("X-Allowed")).isEqualTo("false");
		assertThat(rejected.getStatus()).isEqualTo(401);
		TenantContext.clear();
		assertThat(callWith(interceptor, sidless).getHeader("X-Allowed")).isEqualTo("true");
	}

	private UserSessionService sessions() {
		return new UserSessionService(userSessionRepository, loginEventRepository, new RefreshTokenService(refreshTokenRepository, ENCODER),
				jwtService);
	}

	@Test
	void aRevokeIsNotUndoneByALaterTouchOrRefresh() {
		Organisation organisation = newOrgWithMember("lost@sessions.test", UserStatus.ACTIVE);
		AuthenticationService service = service(5);
		LoginResult login = service.login(organisation.getSlug(), "lost@sessions.test", PASSWORD);
		Long sessionId = sessionIdOf(login);
		UserSessionService sessions = sessions();
		TenantContext.set(organisation.getId(), login.userId());
		UserSession stale = sessions.find(login.userId(), sessionId).orElseThrow();
		assertThat(sessions.revoke(stale, SessionRevokeReason.ADMIN_REVOKED, 1L)).isTrue();
		// Idempotent: a second revoke is a no-op and reports it.
		assertThat(sessions.revoke(stale, SessionRevokeReason.LOGOUT, 1L)).isFalse();
		assertThat(sessions.touch(sessionId, login.userId())).isEmpty();
		TenantContext.clear();

		assertThatThrownBy(() -> service.refresh(organisation.getSlug(), login.refreshToken()))
				.isInstanceOf(AuthenticationFailedException.class);
		UserSession after = reloadSession(organisation, sessionId);
		assertThat(after.isRevoked()).isTrue();
		assertThat(after.getRevokeReason()).isEqualTo(SessionRevokeReason.ADMIN_REVOKED);
	}

	@Test
	void aRefreshTokenCanBeConsumedOnlyOnce() {
		Organisation organisation = newOrgWithMember("once@sessions.test", UserStatus.ACTIVE);
		LoginResult login = service(5).login(organisation.getSlug(), "once@sessions.test", PASSWORD);
		RefreshTokenService tokens = new RefreshTokenService(refreshTokenRepository, ENCODER);
		TenantContext.set(organisation.getId(), null);
		try {
			assertThat(tokens.consumeAndRevoke(login.refreshToken())).isPresent();
			assertThat(tokens.consumeAndRevoke(login.refreshToken())).isEmpty();
		} finally {
			TenantContext.clear();
		}
	}

	@Test
	void signOutOthersAlsoKillsALegacySessionlessRefreshToken() {
		Organisation organisation = newOrgWithMember("legacyo@sessions.test", UserStatus.ACTIVE);
		AuthenticationService service = service(5);
		LoginResult current = service.login(organisation.getSlug(), "legacyo@sessions.test", PASSWORD);
		TenantContext.set(organisation.getId(), null);
		RefreshTokenService.IssuedRefreshToken legacy = new RefreshTokenService(refreshTokenRepository, ENCODER).issue(current.userId());
		TenantContext.clear();

		TenantContext.set(organisation.getId(), current.userId());
		sessions().revokeOthers(current.userId(), sessionIdOf(current), SessionRevokeReason.SIGN_OUT_OTHERS, current.userId());
		TenantContext.clear();

		assertThatThrownBy(() -> service.refresh(organisation.getSlug(), legacy.rawToken())).isInstanceOf(AuthenticationFailedException.class);
		// The kept (current) session still refreshes.
		assertThat(service.refresh(organisation.getSlug(), current.refreshToken())).isNotNull();
	}

	@Test
	void repeatedLockedOutAttemptsWriteASingleEventWithinTheWindow() {
		Organisation organisation = newOrgWithMember("flood@sessions.test", UserStatus.ACTIVE);
		AuthenticationService service = service(1);
		assertThatThrownBy(() -> service.login(organisation.getSlug(), "flood@sessions.test", "wrong"))
				.isInstanceOf(AuthenticationFailedException.class);
		for (int i = 0; i < 4; i++) {
			assertThatThrownBy(() -> service.login(organisation.getSlug(), "Flood@Sessions.test", PASSWORD))
					.isInstanceOf(AuthenticationFailedException.class);
		}

		assertThat(events(organisation)).extracting(LoginEvent::getOutcome).filteredOn(outcome -> outcome == LoginOutcome.LOCKED_OUT)
				.hasSize(1);
	}
}
