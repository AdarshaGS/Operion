package com.operion.identity.auth.api;

import java.util.List;

import com.operion.common.TenantContext;
import com.operion.common.api.PageResponse;
import com.operion.identity.auth.SessionAdminService;
import com.operion.identity.auth.SessionRevokeReason;
import com.operion.identity.auth.UserSessionService;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Self-service: the caller's own sign-ins and login history. Authenticated but deliberately without
 * {@code @RequirePermission} (like /auth/me) - every user may see and end their own sessions. The user is always
 * {@code TenantContext.getActorId()}; there is no user id in any path, so another user's data cannot be named.
 */
@RestController
@RequestMapping("/api/v1/me")
public class MySessionController {

	private final UserSessionService userSessionService;
	private final SessionAdminService sessionAdminService;

	public MySessionController(UserSessionService userSessionService, SessionAdminService sessionAdminService) {
		this.userSessionService = userSessionService;
		this.sessionAdminService = sessionAdminService;
	}

	@GetMapping("/sessions")
	public List<SessionResponse> sessions() {
		Long currentSessionId = TenantContext.getSessionId();
		return userSessionService.listActive(TenantContext.getActorId()).stream()
				.map(session -> SessionResponse.from(session, currentSessionId)).toList();
	}

	/** 404 for a session that is not the caller's. Revoking the current one is allowed (it acts as a logout). */
	@DeleteMapping("/sessions/{id}")
	public AckResponse revoke(@PathVariable Long id) {
		Long userId = TenantContext.getActorId();
		var session = userSessionService.find(userId, id).orElseThrow(() -> new IllegalArgumentException("No session with id " + id));
		userSessionService.revoke(session, SessionRevokeReason.LOGOUT, userId);
		return new AckResponse("Session signed out");
	}

	@PostMapping("/sessions/sign-out-others")
	public AckResponse signOutOthers() {
		Long userId = TenantContext.getActorId();
		userSessionService.revokeOthers(userId, TenantContext.getSessionId(), SessionRevokeReason.SIGN_OUT_OTHERS, userId);
		return new AckResponse("Signed out of other sessions");
	}

	@GetMapping("/login-history")
	public PageResponse<LoginEventResponse> loginHistory(@RequestParam(required = false) Integer page,
			@RequestParam(required = false) Integer size) {
		return PageResponse.from(sessionAdminService.historyForUser(TenantContext.getActorId(), null, page, size)
				.map(LoginEventResponse::from));
	}
}
