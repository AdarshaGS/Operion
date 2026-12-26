package com.operion.identity.auth.api;

import java.time.Instant;

import com.operion.identity.auth.LoginEvent;
import com.operion.identity.auth.LoginOutcome;

public record LoginEventResponse(Long id, Instant createdAt, LoginOutcome outcome, String email, Long userId, String ipAddress,
		String userAgent) {

	public static LoginEventResponse from(LoginEvent event) {
		return new LoginEventResponse(event.getId(), event.getCreatedAt(), event.getOutcome(), event.getEmail(), event.getUserId(),
				event.getIpAddress(), event.getUserAgent());
	}
}
