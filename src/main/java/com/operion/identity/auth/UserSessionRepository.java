package com.operion.identity.auth;

import java.util.List;
import java.util.Optional;

import java.time.Instant;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

/** Tenant-scoped (@TenantId) like every repository on a TenantScopedEntity. */
public interface UserSessionRepository extends JpaRepository<UserSession, Long> {

	Optional<UserSession> findByIdAndUserId(Long id, Long userId);

	List<UserSession> findByUserIdAndRevokedAtIsNull(Long userId);

	/** Live sign-ins: not revoked and seen since {@code seenAfter} (older ones can no longer refresh, so they are dead). */
	List<UserSession> findByUserIdAndRevokedAtIsNullAndLastSeenAtAfterOrderByLastSeenAtDesc(Long userId, java.time.Instant seenAfter);

	/** Retention page: sessions revoked, or last seen, before {@code cutoff}. */
	@org.springframework.data.jpa.repository.Query("select s.id from UserSession s where s.revokedAt < :cutoff "
			+ "or (s.revokedAt is null and s.lastSeenAt < :cutoff)")
	List<Long> findPurgeableIds(@org.springframework.data.repository.query.Param("cutoff") java.time.Instant cutoff,
			org.springframework.data.domain.Pageable page);

	/** Targeted refresh of last-seen/IP/UA on a still-live session. A single conditional UPDATE (never load-then-save) so a
	 * concurrent revoke can not be overwritten. Returns 0 rows when the session is gone, not the user's, or revoked. */
	@Transactional
	@Modifying(clearAutomatically = true, flushAutomatically = true)
	@Query("update UserSession s set s.lastSeenAt = :now, s.ipAddress = :ip, s.userAgent = :ua "
			+ "where s.id = :id and s.userId = :userId and s.revokedAt is null")
	int touchLive(@Param("id") Long id, @Param("userId") Long userId, @Param("now") Instant now, @Param("ip") String ip,
			@Param("ua") String ua);

	/** Revokes one live session. Returns 1 only for the call that actually flipped it (0 = already revoked / not found). */
	@Transactional
	@Modifying(clearAutomatically = true, flushAutomatically = true)
	@Query("update UserSession s set s.revokedAt = :now, s.revokedByUserId = :by, s.revokeReason = :reason "
			+ "where s.id = :id and s.revokedAt is null")
	int revokeLive(@Param("id") Long id, @Param("now") Instant now, @Param("by") Long revokedByUserId,
			@Param("reason") SessionRevokeReason reason);
}
