package com.operion.identity.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;

import com.operion.audit.AuditLog;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.authorization.OrganisationMembership;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.authorization.Role;
import com.operion.authorization.RoleRepository;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.RequestOrigin;
import com.operion.common.TenantContext;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.identity.User;
import com.operion.identity.UserRepository;
import com.operion.identity.auth.api.AuthController;
import com.operion.identity.auth.api.MySessionController;
import com.operion.identity.auth.api.SessionResponse;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/** Logout / logout-all / sign-out-others, the self-service session endpoints and the admin session + login-history
 * services. Services are hand-constructed (see LoginHistoryAndSessionsTest); controllers are called directly with
 * TenantContext set the way JwtAuthenticationInterceptor would set it. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class SessionManagementTest {

	private static final String TEST_SECRET = "test-only-secret-not-for-real-use-but-still-32-bytes-min";
	private static final BCryptPasswordEncoder ENCODER = new BCryptPasswordEncoder();
	private static final String PASSWORD = "GoodPass123!";

	@Autowired private LoginAttemptRepository loginAttemptRepository;
	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private UserRepository userRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private RoleRepository roleRepository;
	@Autowired private OrganisationMembershipRepository membershipRepository;
	@Autowired private RefreshTokenRepository refreshTokenRepository;
	@Autowired private UserSessionRepository userSessionRepository;
	@Autowired private LoginEventRepository loginEventRepository;
	@Autowired private AuditLogRepository auditLogRepository;

	private final JwtService jwtService = new JwtService(TEST_SECRET, 480);
	private RefreshTokenService refreshTokenService;
	private UserSessionService sessionService;
	private AuthenticationService authenticationService;
	private SessionAdminService adminService;

	@BeforeEach
	void setUp() {
		RequestOrigin.set("203.0.113.7", "JUnit/1.0");
		refreshTokenService = new RefreshTokenService(refreshTokenRepository, ENCODER);
		sessionService = new UserSessionService(userSessionRepository, loginEventRepository, refreshTokenService, jwtService);
		authenticationService = new AuthenticationService(organisationRepository, userRepository, membershipRepository, ENCODER, jwtService,
				refreshTokenService, new LoginAttemptService(loginAttemptRepository, 5, 15), sessionService);
		adminService = new SessionAdminService(sessionService, loginEventRepository, membershipRepository,
				new AuditLogService(auditLogRepository, new ObjectMapper()));
	}

	@AfterEach
	void clear() {
		TenantContext.clear();
		RequestOrigin.clear();
	}

	private Organisation newOrg() {
		return organisationRepository.save(new Organisation("Test School", "Test School Trust", "sm-" + System.nanoTime()));
	}

	private User member(Organisation organisation, String email, boolean owner) {
		TenantContext.set(organisation.getId(), null);
		User user = userRepository.save(new User(email, null, ENCODER.encode(PASSWORD)));
		Person person = personRepository.save(new Person("Test", "User"));
		Role role = roleRepository.save(new Role("Role " + email, "desc", false));
		membershipRepository.save(new OrganisationMembership(user, person, role, null, null, owner));
		TenantContext.clear();
		return user;
	}

	private LoginResult login(Organisation organisation, String email) {
		return authenticationService.login(organisation.getSlug(), email, PASSWORD);
	}

	private Long sid(LoginResult result) {
		return jwtService.decodeToPrincipal(result.token()).sessionId();
	}

	/** What the interceptor does for an authenticated request. */
	private void asCaller(Organisation organisation, User user, Long sessionId) {
		TenantContext.set(organisation.getId(), user.getId());
		TenantContext.setSessionId(sessionId);
	}

	private boolean revoked(Long sessionId) {
		return userSessionRepository.findById(sessionId).orElseThrow().isRevoked();
	}

	private boolean hasLiveRefreshToken(Long sessionId) {
		return !refreshTokenRepository.findBySessionIdAndRevokedFalse(sessionId).isEmpty();
	}

	@Test
	void logoutRevokesOnlyTheCurrentSession() {
		Organisation org = newOrg();
		User user = member(org, "a@sm.test", false);
		Long s1 = sid(login(org, "a@sm.test"));
		Long s2 = sid(login(org, "a@sm.test"));

		asCaller(org, user, s1);
		authenticationService.logout(user.getId(), TenantContext.getSessionId());

		assertThat(revoked(s1)).isTrue();
		assertThat(userSessionRepository.findById(s1).orElseThrow().getRevokeReason()).isEqualTo(SessionRevokeReason.LOGOUT);
		assertThat(hasLiveRefreshToken(s1)).isFalse();
		assertThat(revoked(s2)).isFalse();
		assertThat(hasLiveRefreshToken(s2)).isTrue();
	}

	@Test
	void logoutAllRevokesEverySessionOfTheCaller() {
		Organisation org = newOrg();
		User user = member(org, "a@sm.test", false);
		User other = member(org, "b@sm.test", false);
		Long s1 = sid(login(org, "a@sm.test"));
		Long s2 = sid(login(org, "a@sm.test"));
		Long otherSession = sid(login(org, "b@sm.test"));

		asCaller(org, user, s1);
		authenticationService.logoutAll(user.getId());

		assertThat(revoked(s1)).isTrue();
		assertThat(revoked(s2)).isTrue();
		assertThat(userSessionRepository.findById(s2).orElseThrow().getRevokeReason()).isEqualTo(SessionRevokeReason.SIGN_OUT_ALL);
		assertThat(hasLiveRefreshToken(s1) || hasLiveRefreshToken(s2)).isFalse();
		assertThat(revoked(otherSession)).isFalse();
		assertThat(other.getId()).isNotEqualTo(user.getId());
	}

	@Test
	void signOutOthersKeepsTheCurrentSession() {
		Organisation org = newOrg();
		User user = member(org, "a@sm.test", false);
		Long s1 = sid(login(org, "a@sm.test"));
		Long s2 = sid(login(org, "a@sm.test"));
		Long s3 = sid(login(org, "a@sm.test"));

		asCaller(org, user, s2);
		new MySessionController(sessionService, adminService).signOutOthers();

		assertThat(revoked(s2)).isFalse();
		assertThat(revoked(s1)).isTrue();
		assertThat(revoked(s3)).isTrue();
		assertThat(userSessionRepository.findById(s1).orElseThrow().getRevokeReason()).isEqualTo(SessionRevokeReason.SIGN_OUT_OTHERS);
	}

	@Test
	void legacyTokenWithoutASessionLogsOutByRevokingAllRefreshTokens() {
		Organisation org = newOrg();
		User user = member(org, "a@sm.test", false);
		TenantContext.set(org.getId(), user.getId());
		refreshTokenService.issue(user.getId());
		AuthController controller = new AuthController(authenticationService, null, null, null, null, refreshTokenService, null, null, null, null);

		controller.logout(); // no sid on TenantContext

		assertThat(refreshTokenRepository.findByUserIdAndRevokedFalse(user.getId())).isEmpty();
	}

	@Test
	void mySessionsListsOnlyTheCallersActiveSessionsWithTheCurrentFlag() {
		Organisation org = newOrg();
		User user = member(org, "a@sm.test", false);
		User other = member(org, "b@sm.test", false);
		Long s1 = sid(login(org, "a@sm.test"));
		Long s2 = sid(login(org, "a@sm.test"));
		Long revokedOne = sid(login(org, "a@sm.test"));
		Long otherSession = sid(login(org, "b@sm.test"));
		asCaller(org, user, s1);
		authenticationService.logout(user.getId(), revokedOne);

		List<SessionResponse> sessions = new MySessionController(sessionService, adminService).sessions();

		assertThat(sessions).extracting(SessionResponse::id).containsExactlyInAnyOrder(s1, s2).doesNotContain(otherSession, revokedOne);
		assertThat(sessions).filteredOn(SessionResponse::current).extracting(SessionResponse::id).containsExactly(s1);
		assertThat(sessions.get(0).ipAddress()).isEqualTo("203.0.113.7");
		assertThat(other.getId()).isNotNull();
	}

	@Test
	void aCallerCannotRevokeAnotherUsersSession() {
		Organisation org = newOrg();
		User user = member(org, "a@sm.test", false);
		member(org, "b@sm.test", false);
		Long otherSession = sid(login(org, "b@sm.test"));
		asCaller(org, user, null);

		assertThatThrownBy(() -> new MySessionController(sessionService, adminService).revoke(otherSession))
				.isInstanceOf(IllegalArgumentException.class); // ApiExceptionHandler -> 404
		assertThat(revoked(otherSession)).isFalse();
	}

	@Test
	void aCallerMayRevokeTheirOwnCurrentSession() {
		Organisation org = newOrg();
		User user = member(org, "a@sm.test", false);
		Long s1 = sid(login(org, "a@sm.test"));
		asCaller(org, user, s1);

		new MySessionController(sessionService, adminService).revoke(s1);

		assertThat(revoked(s1)).isTrue();
	}

	@Test
	void adminCannotSeeOrRevokeAUserOfAnotherOrganisation() {
		Organisation mine = newOrg();
		Organisation theirs = newOrg();
		User admin = member(mine, "admin@sm.test", false);
		User foreigner = member(theirs, "f@sm.test", false);
		Long foreignSession = sid(login(theirs, "f@sm.test"));
		asCaller(mine, admin, null);

		assertThatThrownBy(() -> adminService.activeSessions(foreigner.getId())).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> adminService.revokeSession(foreigner.getId(), foreignSession)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> adminService.revokeAll(foreigner.getId())).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> adminService.historyForMember(foreigner.getId(), 0, 25)).isInstanceOf(IllegalArgumentException.class);
		TenantContext.set(theirs.getId(), null);
		assertThat(revoked(foreignSession)).isFalse();
	}

	@Test
	void aNonOwnerCannotRevokeAnOwnersSessionsButAnOwnerCan() {
		Organisation org = newOrg();
		User owner = member(org, "owner@sm.test", true);
		User admin = member(org, "admin@sm.test", false);
		Long ownerSession = sid(login(org, "owner@sm.test"));

		asCaller(org, admin, null);
		assertThatThrownBy(() -> adminService.revokeSession(owner.getId(), ownerSession)).isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> adminService.revokeAll(owner.getId())).isInstanceOf(AuthorizationDeniedException.class);
		assertThat(revoked(ownerSession)).isFalse();

		asCaller(org, owner, null);
		adminService.revokeSession(owner.getId(), ownerSession);
		assertThat(revoked(ownerSession)).isTrue();
	}

	@Test
	void adminRevocationRecordsReasonActorAndAnAuditRow() {
		Organisation org = newOrg();
		User admin = member(org, "admin@sm.test", false);
		User target = member(org, "t@sm.test", false);
		Long s1 = sid(login(org, "t@sm.test"));
		Long s2 = sid(login(org, "t@sm.test"));

		asCaller(org, admin, null);
		adminService.revokeSession(target.getId(), s1);

		UserSession session = userSessionRepository.findById(s1).orElseThrow();
		assertThat(session.getRevokeReason()).isEqualTo(SessionRevokeReason.ADMIN_REVOKED);
		assertThat(session.getRevokedByUserId()).isEqualTo(admin.getId());
		assertThat(revoked(s2)).isFalse();
		assertThat(auditRows(org, "ADMIN_REVOKE")).hasSize(1);

		assertThat(adminService.revokeAll(target.getId())).isEqualTo(1);
		assertThat(revoked(s2)).isTrue();
		assertThat(auditRows(org, "ADMIN_REVOKE_ALL_SESSIONS")).hasSize(1);
	}

	private List<AuditLog> auditRows(Organisation org, String action) {
		return auditLogRepository.findAll().stream()
				.filter(row -> org.getId().equals(row.getOrganisationId()) && action.equals(row.getAction())).toList();
	}

	@Test
	void orgWideHistoryFiltersByOutcomeAndUserAndStaysInsideTheOrganisation() {
		Organisation org = newOrg();
		Organisation theirs = newOrg();
		User admin = member(org, "admin@sm.test", false);
		User a = member(org, "a@sm.test", false);
		member(theirs, "z@sm.test", false);
		login(org, "a@sm.test");
		login(org, "admin@sm.test");
		assertThatThrownBy(() -> authenticationService.login(org.getSlug(), "a@sm.test", "wrong")).isInstanceOf(AuthenticationFailedException.class);
		login(theirs, "z@sm.test");
		asCaller(org, admin, null);

		assertThat(adminService.search(null, null, null, null, null, null, null).getContent()).hasSize(3)
				.allSatisfy(event -> assertThat(event.getOrganisationId()).isEqualTo(org.getId()));
		assertThat(adminService.search(null, "bad_credentials", null, null, null, null, null).getContent())
				.singleElement().satisfies(event -> assertThat(event.getEmail()).isEqualTo("a@sm.test"));
		assertThat(adminService.search(a.getId(), "SUCCESS", null, null, null, null, null).getContent()).hasSize(1);
		assertThat(adminService.search(null, null, "A@sm.test", null, null, null, null).getContent()).hasSize(2);
		assertThat(adminService.search(null, null, null, null, null, 0, 1000).getSize()).isEqualTo(SessionAdminService.MAX_PAGE_SIZE);
		assertThat(adminService.search(null, null, null, null, null, null, null).getSize()).isEqualTo(SessionAdminService.DEFAULT_PAGE_SIZE);
		assertThatThrownBy(() -> adminService.search(null, "NOPE", null, null, null, null, null)).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void myLoginHistoryContainsOnlyTheCallersOwnEvents() {
		Organisation org = newOrg();
		User a = member(org, "a@sm.test", false);
		member(org, "b@sm.test", false);
		login(org, "a@sm.test");
		login(org, "b@sm.test");
		asCaller(org, a, null);

		var page = new MySessionController(sessionService, adminService).loginHistory(null, null);

		assertThat(page.content()).hasSize(1).allSatisfy(event -> assertThat(event.userId()).isEqualTo(a.getId()));
	}
}
