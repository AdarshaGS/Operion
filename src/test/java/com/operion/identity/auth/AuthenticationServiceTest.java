package com.operion.identity.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.operion.authorization.OrganisationMembership;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.authorization.Role;
import com.operion.authorization.RoleRepository;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.identity.User;
import com.operion.identity.UserRepository;
import com.operion.identity.UserStatus;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Covers #40 (UserStatus enforcement), #46 (brute-force lockout) and #43 (self-service
 * password change) on AuthenticationService - hand-constructed for the same
 * DataJpaTest-slice-has-no-PasswordEncoder-or-JWT-secret-bean reasoning as
 * PortalInviteLifecycleTest. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class AuthenticationServiceTest {

	private static final String TEST_SECRET = "test-only-secret-not-for-real-use-but-still-32-bytes-min";
	private static final BCryptPasswordEncoder ENCODER = new BCryptPasswordEncoder();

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

	private AuthenticationService authenticationService(LoginAttemptService loginAttemptService) {
		return new AuthenticationService(organisationRepository, userRepository, membershipRepository, ENCODER,
				new JwtService(TEST_SECRET, 480), new RefreshTokenService(refreshTokenRepository, ENCODER), loginAttemptService,
				new UserSessionService(userSessionRepository, loginEventRepository, new RefreshTokenService(refreshTokenRepository, ENCODER),
						new JwtService(TEST_SECRET, 480)));
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private Organisation newOrgWithMember(String slugPrefix, String email, String rawPassword, UserStatus status) {
		Organisation organisation = organisationRepository.save(
				new Organisation("Test School", "Test School Trust", slugPrefix + "-" + System.nanoTime()));
		TenantContext.set(organisation.getId(), null);
		User user = userRepository.save(new User(email, null, ENCODER.encode(rawPassword)));
		user.setStatus(status);
		userRepository.save(user);
		Person person = personRepository.save(new Person("Test", "User"));
		Role role = roleRepository.save(new Role("Some Role", "desc", false));
		membershipRepository.save(new OrganisationMembership(user, person, role, null));
		return organisation;
	}

	@Test
	void aLockedUserCannotLogIn() {
		Organisation organisation = newOrgWithMember("locked", "locked@auth-svc.test", "GoodPass123!", UserStatus.LOCKED);
		TenantContext.clear();

		assertThatThrownBy(() -> authenticationService(new LoginAttemptService(loginAttemptRepository, 5, 15))
				.login(organisation.getSlug(), "locked@auth-svc.test", "GoodPass123!"))
				.isInstanceOf(AuthenticationFailedException.class);
	}

	@Test
	void aDisabledUserCannotLogIn() {
		Organisation organisation = newOrgWithMember("disabled", "disabled@auth-svc.test", "GoodPass123!", UserStatus.DISABLED);
		TenantContext.clear();

		assertThatThrownBy(() -> authenticationService(new LoginAttemptService(loginAttemptRepository, 5, 15))
				.login(organisation.getSlug(), "disabled@auth-svc.test", "GoodPass123!"))
				.isInstanceOf(AuthenticationFailedException.class);
	}

	@Test
	void anActiveUserCanStillLogIn() {
		Organisation organisation = newOrgWithMember("active", "active@auth-svc.test", "GoodPass123!", UserStatus.ACTIVE);
		TenantContext.clear();

		LoginResult result = authenticationService(new LoginAttemptService(loginAttemptRepository, 5, 15))
				.login(organisation.getSlug(), "active@auth-svc.test", "GoodPass123!");

		assertThat(result.organisationId()).isEqualTo(organisation.getId());
	}

	@Test
	void repeatedFailedAttemptsLockTheAccountOutEvenForAFinallyCorrectPassword() {
		Organisation organisation = newOrgWithMember("brute", "brute@auth-svc.test", "GoodPass123!", UserStatus.ACTIVE);
		TenantContext.clear();
		AuthenticationService service = authenticationService(new LoginAttemptService(loginAttemptRepository, 3, 15));

		for (int i = 0; i < 3; i++) {
			assertThatThrownBy(() -> service.login(organisation.getSlug(), "brute@auth-svc.test", "WrongPass!"))
					.isInstanceOf(AuthenticationFailedException.class);
		}

		assertThatThrownBy(() -> service.login(organisation.getSlug(), "brute@auth-svc.test", "GoodPass123!"))
				.isInstanceOf(AuthenticationFailedException.class);
	}

	@Test
	void lockoutSurvivesARestartBecauseStateLivesInTheDatabase() {
		new LoginAttemptService(loginAttemptRepository, 2, 15).recordFailure(7L, "Restart@Auth-Svc.test");
		new LoginAttemptService(loginAttemptRepository, 2, 15).recordFailure(7L, "restart@auth-svc.test");

		// A brand-new service instance (as after a restart or on a second node) sees the lock.
		assertThat(new LoginAttemptService(loginAttemptRepository, 2, 15).isLocked(7L, "restart@auth-svc.test")).isTrue();
		// Identities are per school: the same email at another school is a different account.
		assertThat(new LoginAttemptService(loginAttemptRepository, 2, 15).isLocked(8L, "restart@auth-svc.test")).isFalse();
	}

	@Test
	void sameEmailAtTwoSchoolsIsTwoIndependentAccounts() {
		Organisation first = newOrgWithMember("first", "shared@auth-svc.test", "FirstPass123!", UserStatus.ACTIVE);
		Organisation second = newOrgWithMember("second", "shared@auth-svc.test", "SecondPass123!", UserStatus.ACTIVE);
		AuthenticationService service = authenticationService(new LoginAttemptService(loginAttemptRepository, 5, 15));

		assertThat(service.login(first.getSlug(), "shared@auth-svc.test", "FirstPass123!").organisationId()).isEqualTo(first.getId());
		assertThat(service.login(second.getSlug(), "shared@auth-svc.test", "SecondPass123!").organisationId()).isEqualTo(second.getId());
		assertThatThrownBy(() -> service.login(first.getSlug(), "shared@auth-svc.test", "SecondPass123!"))
				.isInstanceOf(AuthenticationFailedException.class);
	}

	@Test
	void aSuccessfulLoginClearsAnyPriorFailedAttemptCount() {
		Organisation organisation = newOrgWithMember("reset", "reset@auth-svc.test", "GoodPass123!", UserStatus.ACTIVE);
		TenantContext.clear();
		AuthenticationService service = authenticationService(new LoginAttemptService(loginAttemptRepository, 3, 15));

		assertThatThrownBy(() -> service.login(organisation.getSlug(), "reset@auth-svc.test", "WrongPass!"))
				.isInstanceOf(AuthenticationFailedException.class);
		assertThatThrownBy(() -> service.login(organisation.getSlug(), "reset@auth-svc.test", "WrongPass!"))
				.isInstanceOf(AuthenticationFailedException.class);

		// Third attempt (of a 3-max lockout) succeeds - never reaches the lockout threshold.
		assertThat(service.login(organisation.getSlug(), "reset@auth-svc.test", "GoodPass123!").userId()).isNotNull();

		// A wrong attempt right after a success shouldn't count as "2 of 3" - proves the
		// counter was actually cleared, not just not-yet-tripped.
		assertThatThrownBy(() -> service.login(organisation.getSlug(), "reset@auth-svc.test", "WrongPass!"))
				.isInstanceOf(AuthenticationFailedException.class);
		assertThat(service.login(organisation.getSlug(), "reset@auth-svc.test", "GoodPass123!").userId()).isNotNull();
	}

	@Test
	void changePasswordUpdatesTheHashOnlyWhenTheCurrentPasswordMatches() {
		newOrgWithMember("change-pw", "change-pw@auth-svc.test", "OldPass123!", UserStatus.ACTIVE);
		User user = userRepository.findByEmail("change-pw@auth-svc.test").orElseThrow();
		AuthenticationService service = authenticationService(new LoginAttemptService(loginAttemptRepository, 5, 15));

		// IllegalStateException (-> 409), not AuthenticationFailedException (-> 401) - see
		// changePassword()'s own javadoc for why a 401 here would be a real client-side bug.
		assertThatThrownBy(() -> service.changePassword(user.getId(), "WrongCurrent!", "NewPass123!"))
				.isInstanceOf(IllegalStateException.class);

		service.changePassword(user.getId(), "OldPass123!", "NewPass123!");
		User reloaded = userRepository.findById(user.getId()).orElseThrow();
		assertThat(ENCODER.matches("NewPass123!", reloaded.getPasswordHash())).isTrue();
	}

	private void flagMustChange(String email) {
		User user = userRepository.findByEmail(email).orElseThrow();
		user.setMustChangePassword(true);
		userRepository.save(user);
	}

	@Test
	void loginReportsMustChangePasswordWhileTheFlagIsSet() {
		Organisation organisation = newOrgWithMember("must-login", "must-login@auth-svc.test", "TempPass123!", UserStatus.ACTIVE);
		flagMustChange("must-login@auth-svc.test");
		TenantContext.clear();

		LoginResult result = authenticationService(new LoginAttemptService(loginAttemptRepository, 5, 15))
				.login(organisation.getSlug(), "must-login@auth-svc.test", "TempPass123!");

		assertThat(result.mustChangePassword()).isTrue();
	}

	@Test
	void changingThePasswordClearsTheFlag() {
		newOrgWithMember("must-clear", "must-clear@auth-svc.test", "TempPass123!", UserStatus.ACTIVE);
		flagMustChange("must-clear@auth-svc.test");
		User user = userRepository.findByEmail("must-clear@auth-svc.test").orElseThrow();
		AuthenticationService service = authenticationService(new LoginAttemptService(loginAttemptRepository, 5, 15));

		service.changePassword(user.getId(), "TempPass123!", "MyOwnPass456!");

		assertThat(userRepository.findById(user.getId()).orElseThrow().isMustChangePassword()).isFalse();
	}

	@Test
	void aNewPasswordEqualToTheTemporaryOneIsRefusedAndTheFlagStays() {
		newOrgWithMember("must-same", "must-same@auth-svc.test", "TempPass123!", UserStatus.ACTIVE);
		flagMustChange("must-same@auth-svc.test");
		User user = userRepository.findByEmail("must-same@auth-svc.test").orElseThrow();
		AuthenticationService service = authenticationService(new LoginAttemptService(loginAttemptRepository, 5, 15));

		assertThatThrownBy(() -> service.changePassword(user.getId(), "TempPass123!", "TempPass123!"))
				.isInstanceOf(com.operion.common.InvalidRequestException.class)
				.hasMessage("Choose a new password different from the temporary one");

		assertThat(userRepository.findById(user.getId()).orElseThrow().isMustChangePassword()).isTrue();
	}
}
