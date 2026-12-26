package com.operion.identity.auth;

import com.operion.authorization.MembershipStatus;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.common.TooManyRequestsException;
import com.operion.identity.User;
import com.operion.identity.UserRepository;
import com.operion.identity.UserStatus;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
public class AuthenticationService {

	private static final Logger log = LoggerFactory.getLogger(AuthenticationService.class);

	private final OrganisationRepository organisationRepository;
	private final UserRepository userRepository;
	private final OrganisationMembershipRepository membershipRepository;
	private final PasswordEncoder passwordEncoder;
	private final JwtService jwtService;
	private final RefreshTokenService refreshTokenService;
	private final LoginAttemptService loginAttemptService;
	private final UserSessionService userSessionService;
	/** A real hash (same encoder, so same cost) of a throwaway value, matched against when no user
	 * resolves, so "unknown email" costs the same bcrypt work as "wrong password". */
	private final String dummyPasswordHash;

	public AuthenticationService(OrganisationRepository organisationRepository, UserRepository userRepository,
			OrganisationMembershipRepository membershipRepository, PasswordEncoder passwordEncoder, JwtService jwtService,
			RefreshTokenService refreshTokenService, LoginAttemptService loginAttemptService,
			UserSessionService userSessionService) {
		this.userSessionService = userSessionService;
		this.organisationRepository = organisationRepository;
		this.userRepository = userRepository;
		this.membershipRepository = membershipRepository;
		this.passwordEncoder = passwordEncoder;
		this.jwtService = jwtService;
		this.refreshTokenService = refreshTokenService;
		this.loginAttemptService = loginAttemptService;
		this.dummyPasswordHash = passwordEncoder.encode("operion-dummy-password-for-timing-parity");
	}

	public LoginResult login(String organisationSlug, String email, String rawPassword) {
		// Deliberately the same error for "no such org", "no such user", "wrong password",
		// "missing password", "inactive status" and "no membership" - distinguishing them lets an
		// attacker enumerate valid slugs/emails/account states. Same reasoning covers the lockout
		// check below: it fails closed with this exact message too, rather than a distinct
		// "too many attempts" response that would itself leak "this email exists".
		AuthenticationFailedException failure = new AuthenticationFailedException("Invalid organisation, email or password");

		Organisation organisation = organisationRepository.findBySlug(organisationSlug).orElseThrow(() -> {
			log.warn("Login failed: org={} email={}", organisationSlug, email);
			return failure;
		});

		if (!organisation.isOpenForSignIn()) {
			throw logFailure(failure, organisation, email, null, LoginOutcome.ORGANISATION_CLOSED);
		}

		// Users, memberships and refresh tokens are tenant-scoped (@TenantId) - identities
		// are per school - so login has to resolve *which* tenant before it can look the
		// user up at all. TenantContext stays set for the whole rest of this method, or
		// these calls silently filter to "no tenant".
		TenantContext.set(organisation.getId(), null);
		try {
			User user = userRepository.findByEmail(email).orElse(null);

			// Lockout is keyed on the *resolved* user when there is one: the database matches emails
			// accent- and case-insensitively, so keying on the typed string would let "jose@x" and
			// "jos\u00e9@x" (one account) each have their own counter. With no user, the key is the
			// accent-stripped email instead. See LoginAttemptService.
			boolean locked = user != null ? loginAttemptService.isLockedForUser(organisation.getId(), user.getId())
					: loginAttemptService.isLocked(organisation.getId(), email);
			if (locked) {
				log.warn("Login rejected (too many recent failures): org={} email={}", organisationSlug, email);
				userSessionService.recordLoginEvent(organisation.getId(), user != null ? user.getId() : null, email, LoginOutcome.LOCKED_OUT, null);
				throw failure;
			}

			// Exactly one bcrypt comparison on every path, whatever went wrong: an unknown email is
			// matched against a dummy hash, and a missing password is matched as "" and then
			// discarded - so neither timing nor status distinguishes them from a wrong password.
			boolean passwordMatches = passwordMatches(rawPassword, user != null ? user.getPasswordHash() : dummyPasswordHash);
			if (user == null || !passwordMatches) {
				throw logFailure(failure, organisation, email, user, LoginOutcome.BAD_CREDENTIALS);
			}

			if (user.getStatus() != UserStatus.ACTIVE) {
				throw logFailure(failure, organisation, email, user, LoginOutcome.INACTIVE_USER);
			}

			TenantContext.set(organisation.getId(), user.getId());
			boolean hasActiveMembership = membershipRepository.findByUserId(user.getId()).stream()
					.anyMatch(membership -> membership.getStatus() == MembershipStatus.ACTIVE);
			if (!hasActiveMembership) {
				throw logFailure(failure, organisation, email, user, LoginOutcome.NO_ACTIVE_MEMBERSHIP);
			}

			LoginResult result = userSessionService.signIn(user, organisation.getId());
			loginAttemptService.recordSuccessForUser(organisation.getId(), user.getId());
			log.info("Login succeeded: org={} userId={}", organisationSlug, user.getId());
			return result;
		} finally {
			TenantContext.clear();
		}
	}

	/** Always performs the bcrypt comparison. A null password is compared as "" (the result is
	 * discarded) rather than letting the encoder throw, and an encoder rejection of the input
	 * (bcrypt refuses over-long passwords) counts as a mismatch, not a 500/404. */
	private boolean passwordMatches(String rawPassword, String hash) {
		try {
			boolean matches = passwordEncoder.matches(rawPassword == null ? "" : rawPassword, hash);
			return rawPassword != null && matches;
		} catch (IllegalArgumentException ex) {
			return false;
		}
	}

	/** Authenticated - caller already holds a valid access token for this exact userId, so
	 * (unlike login()) the "current password is wrong" message can be specific: there's no
	 * enumeration risk in telling someone their own password back to themselves.
	 *
	 * Deliberately IllegalStateException (-> 409, see ApiExceptionHandler), not
	 * AuthenticationFailedException (-> 401) - this is a business-rule rejection by an
	 * already-authenticated caller, the same shape as RoleService.changeStatus's
	 * "can't deactivate the system-default role" or PortalInvite.claim()'s
	 * "already claimed", not an authentication failure. web/src/api/client.ts treats *any*
	 * 401 on a request carrying a session as "the session itself is invalid" and clears it
	 * - a 401 here for a simple wrong-current-password typo would silently log the caller
	 * out and show a generic "session expired" instead of the real message, which is
	 * exactly the bug this codebase's own ApiExceptionHandler javadoc warns never to cause
	 * ("never issues one for a business rule"). */
	public void changePassword(Long userId, String currentPassword, String newPassword) {
		// Keyed per user (and, in the controller, per IP): a stolen access token must not be a free
		// oracle for the account's current password. Throttled callers get 429, which - unlike the
		// login path - leaks nothing, since the caller is already authenticated as this user.
		Long organisationId = TenantContext.getOrganisationId();
		if (loginAttemptService.isPasswordChangeLocked(organisationId, userId)) {
			throw new TooManyRequestsException("Too many incorrect password attempts. Try again later.");
		}
		User user = userRepository.findById(userId).orElseThrow(() -> new IllegalArgumentException("No user with id " + userId));
		if (!passwordMatches(currentPassword, user.getPasswordHash())) {
			loginAttemptService.recordPasswordChangeFailure(organisationId, userId);
			throw new WrongCurrentPasswordException();
		}
		if (user.isMustChangePassword() && passwordMatches(newPassword, user.getPasswordHash())) {
			throw new InvalidRequestException("Choose a new password different from the temporary one");
		}
		loginAttemptService.recordPasswordChangeSuccess(organisationId, userId);
		// setPasswordHash bumps credentialVersion, which cuts off every access token issued before this
		// point (JwtAuthenticationInterceptor); the refresh tokens are revoked here so they cannot mint
		// new ones. The caller's own session goes with them - they sign in again with the new password.
		user.setPasswordHash(passwordEncoder.encode(newPassword));
		user.setMustChangePassword(false);
		userRepository.save(user);
		refreshTokenService.revokeAllForUser(userId);
		userSessionService.revokeAll(userId, SessionRevokeReason.PASSWORD_CHANGED, userId);
	}

	/** Signs out the caller's current sign-in only (TenantContext holds the caller's org, actor and session). */
	public void logout(Long userId, Long sessionId) {
		userSessionService.find(userId, sessionId).ifPresent(session -> userSessionService.revoke(session, SessionRevokeReason.LOGOUT, userId));
	}

	/** Signs the caller out of every device. */
	public void logoutAll(Long userId) {
		refreshTokenService.revokeAllForUser(userId);
		userSessionService.revokeAll(userId, SessionRevokeReason.SIGN_OUT_ALL, userId);
	}

	/**
	 * Public/unauthenticated, same shape as login() - a caller with an expired access
	 * token has no valid bearer token to carry the org, so the slug travels explicitly in
	 * the request body instead, exactly like PortalInviteService.claim(). Rotates on every
	 * call: the presented refresh token is revoked the moment a new pair is issued from it.
	 */
	public LoginResult refresh(String organisationSlug, String rawRefreshToken) {
		AuthenticationFailedException invalid = new AuthenticationFailedException("Invalid or expired refresh token");

		Organisation organisation = organisationRepository.findBySlug(organisationSlug).orElseThrow(() -> invalid);
		if (!organisation.isOpenForSignIn()) {
			throw invalid;
		}
		TenantContext.set(organisation.getId(), null);
		try {
			RefreshTokenService.ConsumedRefreshToken consumed = refreshTokenService.consumeAndRevoke(rawRefreshToken)
					.orElseThrow(() -> invalid);
			Long userId = consumed.userId();
			User user = userRepository.findById(userId).orElseThrow(() -> invalid);
			// Same account-state gate as login(): a disabled user or revoked membership must not
			// keep a session alive just because a refresh token was issued before the change.
			if (user.getStatus() != UserStatus.ACTIVE) {
				throw invalid;
			}
			TenantContext.set(organisation.getId(), user.getId());
			boolean hasActiveMembership = membershipRepository.findByUserId(user.getId()).stream()
					.anyMatch(membership -> membership.getStatus() == MembershipStatus.ACTIVE);
			if (!hasActiveMembership) {
				throw invalid;
			}

			// The token's session must still be live; a pre-sessions token (no session id) gets one now.
			UserSession session = consumed.sessionId() == null ? userSessionService.startSession(user.getId())
					: userSessionService.touch(consumed.sessionId(), user.getId()).orElseThrow(() -> invalid);

			JwtService.IssuedToken issued = jwtService.issue(user.getId(), organisation.getId(), user.getCredentialVersion(), session.getId());
			RefreshTokenService.IssuedRefreshToken refresh = refreshTokenService.issue(user.getId(), session.getId());
			// A revoke that landed between the touch above and this issue would otherwise leave a live refresh
			// token on a revoked session: re-check, and if it is gone kill what was just issued and fail.
			if (!userSessionService.isLive(session.getId(), user.getId())) {
				refreshTokenService.revokeAllForSession(session.getId());
				throw invalid;
			}
			log.info("Token refreshed: org={} userId={}", organisationSlug, user.getId());
			return new LoginResult(issued.token(), issued.expiresAt(), refresh.rawToken(), refresh.expiresAt(), user.getId(),
					organisation.getId(), user.isMustChangePassword());
		} finally {
			TenantContext.clear();
		}
	}

	/** The client-facing message is deliberately identical across every failure cause (see
	 * above), but internal logs can - and should - be more specific, so a real security
	 * review can tell a brute-force attempt on one org apart from a mistyped email. Logs
	 * the org slug and email, never the password. */
	private AuthenticationFailedException logFailure(AuthenticationFailedException failure, Organisation organisation, String email,
			User resolvedUser, LoginOutcome outcome) {
		userSessionService.recordLoginEvent(organisation.getId(), resolvedUser != null ? resolvedUser.getId() : null, email, outcome, null);
		log.warn("Login failed: org={} email={}", organisation.getSlug(), email);
		if (resolvedUser != null) {
			loginAttemptService.recordFailureForUser(organisation.getId(), resolvedUser.getId());
		} else {
			loginAttemptService.recordFailure(organisation.getId(), email);
		}
		return failure;
	}
}
