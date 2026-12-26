package com.operion.identity.auth;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import com.operion.common.RequestOrigin;
import com.operion.identity.User;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Owns UserSession lifecycle and the login-event trail. Deliberately not @Transactional (like
 * AuthenticationService): callers set TenantContext first, and each repository call is its own transaction.
 * Every session query is tenant-scoped (UserSession is @TenantId) and filtered by userId on top, so a caller
 * can only ever see or touch their own (or, for an admin, one named user's in the current organisation).
 */
@Service
public class UserSessionService {

	private static final Logger log = LoggerFactory.getLogger(UserSessionService.class);

	private static final java.time.Duration LOCKED_OUT_DEDUPE_WINDOW = java.time.Duration.ofMinutes(15);

	private final UserSessionRepository userSessionRepository;
	private final LoginEventRepository loginEventRepository;
	private final RefreshTokenService refreshTokenService;
	private final JwtService jwtService;

	public UserSessionService(UserSessionRepository userSessionRepository, LoginEventRepository loginEventRepository,
			RefreshTokenService refreshTokenService, JwtService jwtService) {
		this.userSessionRepository = userSessionRepository;
		this.loginEventRepository = loginEventRepository;
		this.refreshTokenService = refreshTokenService;
		this.jwtService = jwtService;
	}

	/** New session for the current request's IP / User-Agent (truncated by UserSession). TenantContext must be set. */
	public UserSession startSession(Long userId) {
		return userSessionRepository.save(new UserSession(userId, RequestOrigin.getIpAddress(), RequestOrigin.getUserAgent()));
	}

	/** Starts a session, issues the session-bound access + refresh tokens and records a SUCCESS event. Used by
	 * every flow that signs a user in (login, invite claims). TenantContext must be set to {@code organisationId}. */
	public LoginResult signIn(User user, Long organisationId) {
		UserSession session = startSession(user.getId());
		try {
			JwtService.IssuedToken issued = jwtService.issue(user.getId(), organisationId, user.getCredentialVersion(), session.getId());
			RefreshTokenService.IssuedRefreshToken refresh = refreshTokenService.issue(user.getId(), session.getId());
			recordLoginEvent(organisationId, user.getId(), user.getEmail(), LoginOutcome.SUCCESS, session.getId());
			return new LoginResult(issued.token(), issued.expiresAt(), refresh.rawToken(), refresh.expiresAt(), user.getId(), organisationId,
					user.isMustChangePassword());
		} catch (RuntimeException ex) {
			// No orphan "active" session for a sign-in that never produced tokens.
			revoke(session, SessionRevokeReason.LOGOUT, user.getId());
			throw ex;
		}
	}

	/** The user's live session, with last-seen/IP/UA refreshed (refresh-token rotation); empty if gone or revoked.
	 * One conditional UPDATE (never load-then-save), so a concurrent revoke can not be overwritten. */
	public Optional<UserSession> touch(Long sessionId, Long userId) {
		int updated = userSessionRepository.touchLive(sessionId, userId, Instant.now(),
				UserSession.truncate(RequestOrigin.getIpAddress(), UserSession.MAX_IP_LENGTH),
				UserSession.truncate(RequestOrigin.getUserAgent(), UserSession.MAX_USER_AGENT_LENGTH));
		if (updated == 0) {
			return Optional.empty();
		}
		return userSessionRepository.findByIdAndUserId(sessionId, userId);
	}

	/** True while the session exists for this user and has not been revoked. */
	public boolean isLive(Long sessionId, Long userId) {
		return userSessionRepository.findByIdAndUserId(sessionId, userId).filter(session -> !session.isRevoked()).isPresent();
	}

	/** Not revoked and seen within the refresh-token lifetime (beyond that its refresh tokens have expired), newest first. */
	public List<UserSession> listActive(Long userId) {
		Instant cutoff = Instant.now().minus(RefreshTokenService.REFRESH_TOKEN_VALIDITY);
		return userSessionRepository.findByUserIdAndRevokedAtIsNullAndLastSeenAtAfterOrderByLastSeenAtDesc(userId, cutoff);
	}

	public Optional<UserSession> find(Long userId, Long sessionId) {
		return userSessionRepository.findByIdAndUserId(sessionId, userId);
	}

	/** Ends one sign-in: marks it revoked (its access tokens then fail in JwtAuthenticationInterceptor) and revokes
	 * its refresh tokens, plus the user's pre-sessions refresh tokens (which no session owns). Idempotent; returns
	 * whether this call is the one that actually revoked the session. TenantContext must be set to the session's organisation. */
	public boolean revoke(UserSession session, SessionRevokeReason reason, Long revokedByUserId) {
		boolean revoked = userSessionRepository.revokeLive(session.getId(), Instant.now(), revokedByUserId, reason) == 1;
		refreshTokenService.revokeAllForSession(session.getId());
		refreshTokenService.revokeSessionlessForUser(session.getUserId());
		return revoked;
	}

	/** Revokes every live session of the user except {@code keepSessionId} (may be null: revoke all), and the user's
	 * pre-sessions refresh tokens. Returns how many sessions this call revoked. */
	public int revokeOthers(Long userId, Long keepSessionId, SessionRevokeReason reason, Long revokedByUserId) {
		int count = 0;
		for (UserSession session : userSessionRepository.findByUserIdAndRevokedAtIsNull(userId)) {
			if (!session.getId().equals(keepSessionId) && revoke(session, reason, revokedByUserId)) {
				count++;
			}
		}
		refreshTokenService.revokeSessionlessForUser(userId);
		return count;
	}

	public int revokeAll(Long userId, SessionRevokeReason reason, Long revokedByUserId) {
		return revokeOthers(userId, null, reason, revokedByUserId);
	}

	/** Appends to the sign-in history. LoginEvent is not tenant-scoped and the repository save is its own
	 * transaction, so it commits even when the sign-in then throws. A failure to record must never turn a
	 * sign-in decision into an error. LOCKED_OUT is written at most once per (organisation, email) per
	 * {@link #LOCKED_OUT_DEDUPE_WINDOW}, so hammering a locked account can not flood the table. */
	public void recordLoginEvent(Long organisationId, Long userId, String email, LoginOutcome outcome, Long sessionId) {
		try {
			if (outcome == LoginOutcome.LOCKED_OUT) {
				String normalised = email == null ? "" : UserSession.truncate(email.toLowerCase(), 255);
				if (loginEventRepository.existsRecent(organisationId, outcome, normalised, Instant.now().minus(LOCKED_OUT_DEDUPE_WINDOW))) {
					return;
				}
			}
			loginEventRepository.save(new LoginEvent(organisationId, userId, email, outcome, sessionId, RequestOrigin.getIpAddress(),
					RequestOrigin.getUserAgent()));
		} catch (RuntimeException ex) {
			// Class name only: the message/toString can carry the email or user agent (PII).
			log.warn("Could not record login event: org={} outcome={} ({})", organisationId, outcome, ex.getClass().getSimpleName());
		}
	}
}
