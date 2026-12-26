package com.operion.identity.auth;

import java.time.Instant;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, Long> {

	List<RefreshToken> findByRevokedFalse();

	List<RefreshToken> findByUserIdAndRevokedFalse(Long userId);

	List<RefreshToken> findBySessionIdAndRevokedFalse(Long sessionId);

	/** Housekeeping: removes tokens that can never be redeemed again (revoked, or past expiry). Tenant-scoped
	 * like every query here - the caller sets TenantContext to one organisation per call. */
	@Transactional
	@Modifying(clearAutomatically = true, flushAutomatically = true)
	@Query("delete from RefreshToken t where t.revoked = true or t.expiresAt < :cutoff")
	int deleteSpent(@Param("cutoff") Instant cutoff);

	/** Retention: removes the refresh tokens of sessions that are themselves being purged (FK fk_refresh_tokens_session).
	 * Tenant-scoped like every query here. */
	@Transactional
	@Modifying(clearAutomatically = true, flushAutomatically = true)
	@Query("delete from RefreshToken t where t.sessionId in :sessionIds")
	int deleteBySessionIds(@Param("sessionIds") java.util.Collection<Long> sessionIds);

	/** Atomic single-use gate for rotation: 1 only for the caller whose UPDATE flips the row. */
	@Transactional
	@Modifying(clearAutomatically = true, flushAutomatically = true)
	@Query("update RefreshToken t set t.revoked = true where t.id = :id and t.revoked = false")
	int revokeIfActive(@Param("id") Long id);

	@Transactional
	@Modifying(clearAutomatically = true, flushAutomatically = true)
	@Query("update RefreshToken t set t.revoked = true where t.sessionId = :sessionId and t.revoked = false")
	int revokeAllBySessionId(@Param("sessionId") Long sessionId);

	/** Pre-sessions tokens (session_id null) that no session revoke would otherwise reach. */
	@Transactional
	@Modifying(clearAutomatically = true, flushAutomatically = true)
	@Query("update RefreshToken t set t.revoked = true where t.userId = :userId and t.sessionId is null and t.revoked = false")
	int revokeAllSessionlessForUser(@Param("userId") Long userId);
}
