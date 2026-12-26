package com.operion.identity.auth;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

/**
 * Issues and rotates refresh tokens - same raw-token-shown-once, bcrypt-hash-stored
 * convention as PortalInviteService's invite tokens. Rotation (the old token is revoked
 * the moment a new pair is issued from it) means a leaked-and-replayed refresh token is
 * usable exactly once before the legitimate client's next refresh invalidates it.
 */
@Service
public class RefreshTokenService {

	public static final Duration REFRESH_TOKEN_VALIDITY = Duration.ofDays(30);

	private final RefreshTokenRepository refreshTokenRepository;
	private final PasswordEncoder passwordEncoder;
	private final SecureRandom secureRandom = new SecureRandom();

	public RefreshTokenService(RefreshTokenRepository refreshTokenRepository, PasswordEncoder passwordEncoder) {
		this.refreshTokenRepository = refreshTokenRepository;
		this.passwordEncoder = passwordEncoder;
	}

	/** Caller must already have TenantContext set (from login()'s or refresh()'s own
	 * org-slug resolution) - this entity is tenant-scoped like every other. */
	public IssuedRefreshToken issue(Long userId) {
		return issue(userId, null);
	}

	/** As {@link #issue(Long)}, tied to the sign-in (UserSession) it belongs to; null for none. */
	public IssuedRefreshToken issue(Long userId, Long sessionId) {
		String rawToken = generateToken();
		RefreshToken token = refreshTokenRepository.save(
				new RefreshToken(userId, sessionId, passwordEncoder.encode(rawToken), Instant.now().plus(REFRESH_TOKEN_VALIDITY)));
		return new IssuedRefreshToken(rawToken, token.getExpiresAt());
	}

	/** Finds the still-valid token matching the given raw value and revokes it in the same
	 * step (rotation) - within the org TenantContext already scopes queries to. Empty if no
	 * match, expired, or already used/revoked; the caller treats all three identically. */
	public Optional<ConsumedRefreshToken> consumeAndRevoke(String rawToken) {
		return refreshTokenRepository.findByRevokedFalse().stream()
				.filter(candidate -> passwordEncoder.matches(rawToken, candidate.getTokenHash()))
				.findFirst()
				.filter(RefreshToken::isValid)
				// Atomic: of two concurrent redemptions of the same token only the one whose UPDATE flips the row proceeds.
				.filter(token -> refreshTokenRepository.revokeIfActive(token.getId()) == 1)
				.map(token -> new ConsumedRefreshToken(token.getUserId(), token.getSessionId()));
	}

	/** "Sign out everywhere" - revokes every still-active refresh token for this user, not
	 * just one. The frontend never stores the refresh token it's issued (only the access
	 * token), so logout has no single token to target and instead invalidates all of them,
	 * under the TenantContext the caller's own bearer token already resolved. */
	public void revokeAllForUser(Long userId) {
		refreshTokenRepository.findByUserIdAndRevokedFalse(userId).forEach(token -> {
			token.revoke();
			refreshTokenRepository.save(token);
		});
	}

	/** Revokes every still-active refresh token of one sign-in (session), leaving the user's others alone. */
	public void revokeAllForSession(Long sessionId) {
		refreshTokenRepository.revokeAllBySessionId(sessionId);
	}

	/** Revokes the user's pre-sessions refresh tokens (no session id), which a per-session revoke cannot reach. */
	public void revokeSessionlessForUser(Long userId) {
		refreshTokenRepository.revokeAllSessionlessForUser(userId);
	}

	private String generateToken() {
		byte[] bytes = new byte[32];
		secureRandom.nextBytes(bytes);
		return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
	}

	/** sessionId is null for a token issued before sessions existed. */
	public record ConsumedRefreshToken(Long userId, Long sessionId) {
	}

	public record IssuedRefreshToken(String rawToken, Instant expiresAt) {
	}
}
