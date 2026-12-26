package com.operion.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;

import com.operion.audit.AuditLog;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.authorization.OrganisationMembership;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.authorization.Permission;
import com.operion.authorization.PermissionRepository;
import com.operion.authorization.Role;
import com.operion.authorization.RoleRepository;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.configuration.GlobalConfigKey;
import com.operion.configuration.GlobalConfigurationRepository;
import com.operion.configuration.GlobalConfigurationService;
import com.operion.email.EmailDeliveryService;
import com.operion.email.EmailOutboxRepository;
import com.operion.identity.auth.AdminPasswordResetService;
import com.operion.identity.auth.JwtService;
import com.operion.identity.auth.LoginEventRepository;
import com.operion.identity.auth.PasswordResetService;
import com.operion.identity.auth.PasswordResetTokenRepository;
import com.operion.identity.auth.RefreshTokenRepository;
import com.operion.identity.auth.RefreshTokenService;
import com.operion.identity.auth.SessionRevokeReason;
import com.operion.identity.auth.UserSession;
import com.operion.identity.auth.UserSessionRepository;
import com.operion.identity.auth.UserSessionService;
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

/** Admin-initiated password reset: both methods, the guards, session revocation and the audit row. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class AdminPasswordResetTest {

	private static final BCryptPasswordEncoder ENCODER = new BCryptPasswordEncoder();
	private static final String OLD_PASSWORD = "OldPass123!";

	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private UserRepository userRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private RoleRepository roleRepository;
	@Autowired private PermissionRepository permissionRepository;
	@Autowired private OrganisationMembershipRepository membershipRepository;
	@Autowired private RefreshTokenRepository refreshTokenRepository;
	@Autowired private UserSessionRepository userSessionRepository;
	@Autowired private LoginEventRepository loginEventRepository;
	@Autowired private AuditLogRepository auditLogRepository;
	@Autowired private PasswordResetTokenRepository passwordResetTokenRepository;
	@Autowired private EmailOutboxRepository emailOutboxRepository;
	@Autowired private GlobalConfigurationRepository globalConfigurationRepository;

	private UserSessionService sessionService;
	private GlobalConfigurationService configurationService;
	private AdminPasswordResetService service;

	@BeforeEach
	void setUp() {
		RefreshTokenService refreshTokenService = new RefreshTokenService(refreshTokenRepository, ENCODER);
		sessionService = new UserSessionService(userSessionRepository, loginEventRepository, refreshTokenService,
				new JwtService("test-only-secret-not-for-real-use-but-still-32-bytes-min", 480));
		AuditLogService audit = new AuditLogService(auditLogRepository, new ObjectMapper());
		configurationService = new GlobalConfigurationService(globalConfigurationRepository, audit);
		PasswordResetService passwordResetService = new PasswordResetService(passwordResetTokenRepository, userRepository,
				organisationRepository, ENCODER, refreshTokenService, sessionService,
				new EmailDeliveryService(List.of(), emailOutboxRepository), "http://localhost:5173", false);
		service = new AdminPasswordResetService(membershipRepository, userRepository, organisationRepository, ENCODER,
				passwordResetService, passwordResetTokenRepository, refreshTokenService, sessionService, configurationService, audit);
	}

	@AfterEach
	void clear() {
		TenantContext.clear();
	}

	private Organisation newOrg() {
		return organisationRepository.save(new Organisation("Test School", "Test School Trust", "apr-" + System.nanoTime()));
	}

	private User member(Organisation org, String email, boolean owner, String... codes) {
		TenantContext.set(org.getId(), null);
		User user = userRepository.save(new User(email, null, ENCODER.encode(OLD_PASSWORD)));
		Person person = personRepository.save(new Person("Test", "User"));
		Role role = new Role("Role " + email, "desc", false);
		for (String code : codes) {
			role.grant(permissionRepository.findAll().stream().filter(p -> p.getCode().equals(code)).findFirst()
					.orElseGet(() -> permissionRepository.save(new Permission(code, "test", null))));
		}
		role = roleRepository.save(role);
		membershipRepository.save(new OrganisationMembership(user, person, role, null, null, owner));
		TenantContext.clear();
		return user;
	}

	private void asCaller(Organisation org, User caller) {
		TenantContext.set(org.getId(), caller.getId());
	}

	private void setting(Organisation org, User caller, boolean viaEmail) {
		asCaller(org, caller);
		configurationService.update(GlobalConfigKey.ADMIN_PASSWORD_RESET_VIA_EMAIL.name(), String.valueOf(viaEmail));
	}

	private boolean sessionRevoked(Long id) {
		return userSessionRepository.findById(id).orElseThrow().isRevoked();
	}

	private List<AuditLog> resetAudits(Long userId) {
		return auditLogRepository.findAll().stream()
				.filter(a -> "ADMIN_PASSWORD_RESET".equals(a.getAction()) && userId.equals(a.getEntityId())).toList();
	}

	@Test
	void emailPathSendsResetAndRevokesSessions() {
		Organisation org = newOrg();
		User admin = member(org, "admin@apr.test", false);
		User target = member(org, "t@apr.test", false);
		setting(org, admin, true);
		UserSession session = sessionService.startSession(target.getId());

		AdminPasswordResetService.Result result = service.reset(target.getId());

		assertThat(result.method()).isEqualTo(AdminPasswordResetService.Method.EMAIL_LINK);
		assertThat(result.temporaryPassword()).isNull();
		assertThat(emailOutboxRepository.findAll()).anyMatch(e -> "t@apr.test".equals(e.getRecipient()));
		assertThat(sessionRevoked(session.getId())).isTrue();
		assertThat(userSessionRepository.findById(session.getId()).orElseThrow().getRevokeReason()).isEqualTo(SessionRevokeReason.PASSWORD_RESET);
		// Password untouched on the email path.
		assertThat(ENCODER.matches(OLD_PASSWORD, userRepository.findById(target.getId()).orElseThrow().getPasswordHash())).isTrue();
		assertThat(resetAudits(target.getId())).hasSize(1);
	}

	@Test
	void temporaryPasswordPathSetsPasswordForcesChangeAndRevokesSessions() {
		Organisation org = newOrg();
		User admin = member(org, "admin@apr.test", false);
		User target = member(org, "t@apr.test", false);
		setting(org, admin, false);
		UserSession session = sessionService.startSession(target.getId());

		AdminPasswordResetService.Result result = service.reset(target.getId());

		assertThat(result.method()).isEqualTo(AdminPasswordResetService.Method.TEMPORARY_PASSWORD);
		String temporary = result.temporaryPassword();
		assertThat(temporary).hasSizeGreaterThanOrEqualTo(12);
		assertThat(temporary).matches(".*[A-Z].*").matches(".*[a-z].*").matches(".*\\d.*").matches(".*[^A-Za-z0-9].*");
		User reloaded = userRepository.findById(target.getId()).orElseThrow();
		assertThat(ENCODER.matches(OLD_PASSWORD, reloaded.getPasswordHash())).isFalse();
		assertThat(ENCODER.matches(temporary, reloaded.getPasswordHash())).isTrue();
		assertThat(reloaded.isMustChangePassword()).isTrue();
		assertThat(sessionRevoked(session.getId())).isTrue();
	}

	@Test
	void auditRowRecordsTheMethodOnly() {
		Organisation org = newOrg();
		User admin = member(org, "admin@apr.test", false);
		User target = member(org, "t@apr.test", false);
		setting(org, admin, false);

		String temporary = service.reset(target.getId()).temporaryPassword();

		List<AuditLog> audits = resetAudits(target.getId());
		assertThat(audits).hasSize(1);
		String json = String.valueOf(audits.get(0).getAfterValue()) + audits.get(0).getBeforeValue();
		assertThat(json).contains("TEMPORARY_PASSWORD").doesNotContain(temporary).doesNotContainIgnoringCase("password\":");
	}

	@Test
	void nonOwnerCannotResetOwner() {
		Organisation org = newOrg();
		User admin = member(org, "admin@apr.test", false);
		User owner = member(org, "owner@apr.test", true);
		asCaller(org, admin);

		assertThatThrownBy(() -> service.reset(owner.getId())).isInstanceOf(AuthorizationDeniedException.class);
		assertThat(ENCODER.matches(OLD_PASSWORD, userRepository.findById(owner.getId()).orElseThrow().getPasswordHash())).isTrue();
	}

	@Test
	void ownerCanResetAnotherOwner() {
		Organisation org = newOrg();
		User owner1 = member(org, "o1@apr.test", true);
		User owner2 = member(org, "o2@apr.test", true);
		setting(org, owner1, false);

		assertThat(service.reset(owner2.getId()).method()).isEqualTo(AdminPasswordResetService.Method.TEMPORARY_PASSWORD);
	}

	@Test
	void userInAnotherOrganisationIsNotFound() {
		Organisation org = newOrg();
		Organisation other = newOrg();
		User admin = member(org, "admin@apr.test", false);
		User stranger = member(other, "s@apr.test", false);
		asCaller(org, admin);

		assertThatThrownBy(() -> service.reset(stranger.getId())).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void adminCannotResetThemselves() {
		Organisation org = newOrg();
		User admin = member(org, "admin@apr.test", false);
		asCaller(org, admin);

		assertThatThrownBy(() -> service.reset(admin.getId())).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void disabledUserIsRejected() {
		Organisation org = newOrg();
		User admin = member(org, "admin@apr.test", false);
		User target = member(org, "t@apr.test", false);
		asCaller(org, admin);
		User loaded = userRepository.findById(target.getId()).orElseThrow();
		loaded.setStatus(UserStatus.DISABLED);
		userRepository.save(loaded);

		assertThatThrownBy(() -> service.reset(target.getId())).isInstanceOf(InvalidRequestException.class)
				.hasMessageContaining("disabled");
	}

	@Test
	void limitedManagerCannotResetAnAllFunctionsUser() {
		Organisation org = newOrg();
		User manager = member(org, "mgr@apr.test", false, "MEMBERSHIP_MANAGE");
		User boss = member(org, "boss@apr.test", false, "ALL_FUNCTIONS");
		setting(org, manager, false);

		assertThatThrownBy(() -> service.reset(boss.getId())).isInstanceOf(AuthorizationDeniedException.class)
				.hasMessageContaining("more access");
		assertThat(ENCODER.matches(OLD_PASSWORD, userRepository.findById(boss.getId()).orElseThrow().getPasswordHash())).isTrue();
	}

	@Test
	void limitedManagerCannotResetAnotherManagerOrBroaderUser() {
		Organisation org = newOrg();
		User manager = member(org, "mgr@apr.test", false, "MEMBERSHIP_MANAGE");
		User otherManager = member(org, "mgr2@apr.test", false, "MEMBERSHIP_MANAGE");
		User broader = member(org, "b@apr.test", false, "MEMBERSHIP_MANAGE_X", "FEE_VIEW");
		setting(org, manager, false);

		assertThatThrownBy(() -> service.reset(otherManager.getId())).isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> service.reset(broader.getId())).isInstanceOf(AuthorizationDeniedException.class);
	}

	@Test
	void managerCanResetAUserWhosePermissionsTheyHold() {
		Organisation org = newOrg();
		User manager = member(org, "mgr@apr.test", false, "MEMBERSHIP_MANAGE", "FEE_VIEW");
		User target = member(org, "t@apr.test", false, "FEE_VIEW");
		setting(org, manager, false);

		assertThat(service.reset(target.getId()).method()).isEqualTo(AdminPasswordResetService.Method.TEMPORARY_PASSWORD);
	}

	@Test
	void ownerCanResetAnAllFunctionsUser() {
		Organisation org = newOrg();
		User owner = member(org, "own@apr.test", true);
		User boss = member(org, "boss@apr.test", false, "ALL_FUNCTIONS");
		setting(org, owner, false);

		assertThat(service.reset(boss.getId()).method()).isEqualTo(AdminPasswordResetService.Method.TEMPORARY_PASSWORD);
	}

	@Test
	void allFunctionsHolderCanResetAManager() {
		Organisation org = newOrg();
		User boss = member(org, "boss@apr.test", false, "ALL_FUNCTIONS");
		User manager = member(org, "mgr@apr.test", false, "MEMBERSHIP_MANAGE");
		setting(org, boss, false);

		assertThat(service.reset(manager.getId()).method()).isEqualTo(AdminPasswordResetService.Method.TEMPORARY_PASSWORD);
	}

	@Test
	void temporaryPasswordPathInvalidatesOutstandingResetLinks() {
		Organisation org = newOrg();
		User admin = member(org, "admin@apr.test", false);
		User target = member(org, "t@apr.test", false);
		setting(org, admin, true);
		service.reset(target.getId());
		assertThat(passwordResetTokenRepository.findAll()).anyMatch(t -> !t.isConsumed());

		setting(org, admin, false);
		service.reset(target.getId());

		assertThat(passwordResetTokenRepository.findAll()).allMatch(t -> t.isConsumed());
	}
}
