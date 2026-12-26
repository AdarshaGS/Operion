package com.operion.identity.auth;

import java.security.SecureRandom;
import java.util.List;
import java.util.Map;
import java.util.Set;

import com.operion.audit.AuditLogService;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.authorization.MembershipStatus;
import com.operion.authorization.OrganisationMembership;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.configuration.GlobalConfigKey;
import com.operion.configuration.GlobalConfigurationService;
import com.operion.identity.User;
import com.operion.identity.UserRepository;
import com.operion.identity.UserStatus;
import com.operion.organisation.OrganisationRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * An administrator resets another user's password, either by emailing them the normal reset link or by issuing a
 * one-time temporary password, depending on ADMIN_PASSWORD_RESET_VIA_EMAIL. The temporary password is returned to the
 * caller once; it is never logged, never audited and stored only as a hash. Accounts are per organisation (User is
 * tenant-scoped, the same email at two schools is two independent accounts), so a user outside the caller's
 * organisation is simply not found (the same 404 as one that does not exist) and a temporary password is only ever
 * valid in the caller's own organisation. Delegation: the actor may only reset a user whose permissions they hold
 * themselves; the Owner and ALL_FUNCTIONS holders can reset anyone but the Owner (Owner only resets Owner).
 */
@Service
public class AdminPasswordResetService {

	public enum Method { EMAIL_LINK, TEMPORARY_PASSWORD }

	/** {@code temporaryPassword} is null for EMAIL_LINK. */
	public record Result(Method method, String temporaryPassword) {
	}

	static final int TEMP_PASSWORD_LENGTH = 16;
	private static final String UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
	private static final String LOWER = "abcdefghijkmnopqrstuvwxyz";
	private static final String DIGITS = "23456789";
	private static final String SYMBOLS = "!@#$%^&*-_=+";
	private static final String ALL = UPPER + LOWER + DIGITS + SYMBOLS;

	private final OrganisationMembershipRepository membershipRepository;
	private final UserRepository userRepository;
	private final OrganisationRepository organisationRepository;
	private final PasswordEncoder passwordEncoder;
	private final PasswordResetService passwordResetService;
	private final PasswordResetTokenRepository passwordResetTokenRepository;
	private final RefreshTokenService refreshTokenService;
	private final UserSessionService userSessionService;
	private final GlobalConfigurationService configurationService;
	private final AuditLogService auditLogService;
	private final SecureRandom secureRandom = new SecureRandom();

	public AdminPasswordResetService(OrganisationMembershipRepository membershipRepository, UserRepository userRepository,
			OrganisationRepository organisationRepository, PasswordEncoder passwordEncoder, PasswordResetService passwordResetService,
			PasswordResetTokenRepository passwordResetTokenRepository, RefreshTokenService refreshTokenService, UserSessionService userSessionService,
			GlobalConfigurationService configurationService, AuditLogService auditLogService) {
		this.membershipRepository = membershipRepository;
		this.userRepository = userRepository;
		this.organisationRepository = organisationRepository;
		this.passwordEncoder = passwordEncoder;
		this.passwordResetService = passwordResetService;
		this.passwordResetTokenRepository = passwordResetTokenRepository;
		this.refreshTokenService = refreshTokenService;
		this.userSessionService = userSessionService;
		this.configurationService = configurationService;
		this.auditLogService = auditLogService;
	}

	@Transactional
	public Result reset(Long userId) {
		List<OrganisationMembership> memberships = membershipRepository.findByUserId(userId);
		if (memberships.isEmpty()) {
			throw new IllegalArgumentException("No user with id " + userId);
		}
		Long actorId = TenantContext.getActorId();
		if (userId.equals(actorId)) {
			throw new InvalidRequestException("You cannot reset your own password here; use Change password instead");
		}
		boolean actorIsOwner = membershipRepository.existsByUserIdAndStatusAndOwner(actorId, MembershipStatus.ACTIVE, true);
		boolean targetIsOwner = memberships.stream().anyMatch(OrganisationMembership::isOwner);
		if (targetIsOwner && !actorIsOwner) {
			throw new AuthorizationDeniedException("Only the organisation Owner can reset the Owner's password");
		}
		requireOutranks(actorId, actorIsOwner, userId);
		User user = userRepository.findById(userId).orElseThrow(() -> new IllegalArgumentException("No user with id " + userId));
		if (user.getStatus() != UserStatus.ACTIVE) {
			throw new InvalidRequestException("This user's login is " + user.getStatus().name().toLowerCase()
					+ "; only active users can have their password reset");
		}

		Result result;
		if (configurationService.isEnabled(GlobalConfigKey.ADMIN_PASSWORD_RESET_VIA_EMAIL)) {
			String slug = organisationRepository.findById(TenantContext.getOrganisationId())
					.orElseThrow(() -> new IllegalStateException("Organisation not found")).getSlug();
			passwordResetService.issueForAdmin(user, slug);
			result = new Result(Method.EMAIL_LINK, null);
		}
		else {
			String temporary = generateTemporaryPassword();
			user.setPasswordHash(passwordEncoder.encode(temporary));
			user.setMustChangePassword(true);
			userRepository.save(user);
			// A link emailed earlier must not outlive the reset (it would let its holder set a new password).
			passwordResetTokenRepository.consumeAllForUser(userId);
			result = new Result(Method.TEMPORARY_PASSWORD, temporary);
		}

		refreshTokenService.revokeAllForUser(userId);
		userSessionService.revokeAll(userId, SessionRevokeReason.PASSWORD_RESET, actorId);
		// The method only: never the password or the link.
		auditLogService.record("User", userId, "ADMIN_PASSWORD_RESET", null, Map.of("method", result.method().name()));
		return result;
	}

	/** Privilege-escalation guard: without it MEMBERSHIP_MANAGE alone is a path to taking over any more-privileged
	 * account. The Owner may reset anyone; others only a user whose permissions they hold themselves, and never a
	 * user who holds ALL_FUNCTIONS or MEMBERSHIP_MANAGE unless the actor holds ALL_FUNCTIONS. */
	private void requireOutranks(Long actorId, boolean actorIsOwner, Long targetId) {
		if (actorIsOwner) {
			return;
		}
		Set<String> actorCodes = membershipRepository.findActivePermissionCodesForUser(actorId);
		if (actorCodes.contains("ALL_FUNCTIONS")) {
			return;
		}
		Set<String> targetCodes = membershipRepository.findActivePermissionCodesForUser(targetId);
		boolean privilegedTarget = targetCodes.contains("ALL_FUNCTIONS") || targetCodes.contains("MEMBERSHIP_MANAGE");
		if (privilegedTarget || !actorCodes.containsAll(targetCodes)) {
			throw new AuthorizationDeniedException(
					"You cannot reset the password of a user who has more access than you; ask the Owner or an administrator");
		}
	}

	/** 16 characters with at least one of each class, shuffled; satisfies the 8-72 character password rule. */
	String generateTemporaryPassword() {
		char[] chars = new char[TEMP_PASSWORD_LENGTH];
		String[] required = { UPPER, LOWER, DIGITS, SYMBOLS };
		for (int i = 0; i < chars.length; i++) {
			String pool = i < required.length ? required[i] : ALL;
			chars[i] = pool.charAt(secureRandom.nextInt(pool.length()));
		}
		for (int i = chars.length - 1; i > 0; i--) {
			int j = secureRandom.nextInt(i + 1);
			char tmp = chars[i];
			chars[i] = chars[j];
			chars[j] = tmp;
		}
		return new String(chars);
	}
}
