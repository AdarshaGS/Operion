package com.operion.identity.auth.api;

import java.time.Instant;

import com.operion.identity.auth.UserSession;

public record SessionResponse(Long id, Instant createdAt, Instant lastSeenAt, String ipAddress, String userAgent, boolean current) {

	public static SessionResponse from(UserSession session, Long currentSessionId) {
		return new SessionResponse(session.getId(), session.getCreatedAt(), session.getLastSeenAt(), session.getIpAddress(),
				session.getUserAgent(), session.getId().equals(currentSessionId));
	}
}
