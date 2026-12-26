package com.operion.identity.auth;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** Insert-only sign-in history. Not a TenantScopedEntity (same reasoning as {@link LoginAttempt}): failures
 * are written on a path where the tenant may not be bound, so organisation_id is explicit. */
@Getter
@Entity
@Table(name = "login_events")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class LoginEvent {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "organisation_id", nullable = false)
	private Long organisationId;

	@Column(name = "user_id")
	private Long userId;

	@Column(nullable = false)
	private String email;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 32)
	private LoginOutcome outcome;

	@Column(name = "session_id")
	private Long sessionId;

	@Column(name = "ip_address", length = UserSession.MAX_IP_LENGTH)
	private String ipAddress;

	@Column(name = "user_agent", length = UserSession.MAX_USER_AGENT_LENGTH)
	private String userAgent;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt = Instant.now();

	public LoginEvent(Long organisationId, Long userId, String email, LoginOutcome outcome, Long sessionId, String ipAddress,
			String userAgent) {
		this.organisationId = organisationId;
		this.userId = userId;
		this.email = email == null ? "" : UserSession.truncate(email.toLowerCase(), 255);
		this.outcome = outcome;
		this.sessionId = sessionId;
		this.ipAddress = UserSession.truncate(ipAddress, UserSession.MAX_IP_LENGTH);
		this.userAgent = UserSession.truncate(userAgent, UserSession.MAX_USER_AGENT_LENGTH);
	}
}
