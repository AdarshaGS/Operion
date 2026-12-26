package com.operion.identity.auth;

import java.time.Instant;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** One sign-in on one device. Refresh tokens and access tokens ("sid" claim) point at it; revoking it
 * cuts both off. Tenant-scoped, so TenantContext must be set before it is touched. */
@Getter
@Entity
@Table(name = "user_sessions")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class UserSession extends TenantScopedEntity {

	public static final int MAX_IP_LENGTH = 64;
	public static final int MAX_USER_AGENT_LENGTH = 512;

	@Column(name = "user_id", nullable = false)
	private Long userId;

	@Column(name = "last_seen_at", nullable = false)
	private Instant lastSeenAt;

	@Column(name = "ip_address", length = MAX_IP_LENGTH)
	private String ipAddress;

	@Column(name = "user_agent", length = MAX_USER_AGENT_LENGTH)
	private String userAgent;

	@Column(name = "revoked_at")
	private Instant revokedAt;

	@Column(name = "revoked_by_user_id")
	private Long revokedByUserId;

	@Enumerated(EnumType.STRING)
	@Column(name = "revoke_reason", length = 32)
	private SessionRevokeReason revokeReason;

	public UserSession(Long userId, String ipAddress, String userAgent) {
		this.userId = userId;
		this.lastSeenAt = Instant.now();
		this.ipAddress = truncate(ipAddress, MAX_IP_LENGTH);
		this.userAgent = truncate(userAgent, MAX_USER_AGENT_LENGTH);
	}

	public boolean isRevoked() {
		return revokedAt != null;
	}

	public void touch(String ipAddress, String userAgent) {
		this.lastSeenAt = Instant.now();
		this.ipAddress = truncate(ipAddress, MAX_IP_LENGTH);
		this.userAgent = truncate(userAgent, MAX_USER_AGENT_LENGTH);
	}

	public void revoke(SessionRevokeReason reason, Long revokedByUserId) {
		this.revokedAt = Instant.now();
		this.revokedByUserId = revokedByUserId;
		this.revokeReason = reason;
	}

	static String truncate(String value, int max) {
		return value == null || value.length() <= max ? value : value.substring(0, max);
	}
}
