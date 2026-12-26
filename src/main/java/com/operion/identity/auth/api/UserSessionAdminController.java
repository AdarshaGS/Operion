package com.operion.identity.auth.api;

import java.time.Instant;
import java.util.List;

import com.operion.authorization.RequirePermission;
import com.operion.common.api.PageResponse;
import com.operion.identity.auth.SessionAdminService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Administrator view of users' sign-ins and the organisation-wide login history; see SessionAdminService for scoping. */
@RestController
@RequestMapping("/api/v1")
public class UserSessionAdminController {

	private final SessionAdminService sessionAdminService;

	public UserSessionAdminController(SessionAdminService sessionAdminService) {
		this.sessionAdminService = sessionAdminService;
	}

	@GetMapping("/users/{userId}/sessions")
	@RequirePermission("MEMBERSHIP_VIEW")
	public List<SessionResponse> sessions(@PathVariable Long userId) {
		return sessionAdminService.activeSessions(userId).stream().map(session -> SessionResponse.from(session, null)).toList();
	}

	@DeleteMapping("/users/{userId}/sessions/{sessionId}")
	@RequirePermission("MEMBERSHIP_MANAGE")
	public AckResponse revoke(@PathVariable Long userId, @PathVariable Long sessionId) {
		sessionAdminService.revokeSession(userId, sessionId);
		return new AckResponse("Session signed out");
	}

	@PostMapping("/users/{userId}/sessions/revoke-all")
	@RequirePermission("MEMBERSHIP_MANAGE")
	public AckResponse revokeAll(@PathVariable Long userId) {
		sessionAdminService.revokeAll(userId);
		return new AckResponse("All sessions signed out");
	}

	@GetMapping("/users/{userId}/login-history")
	@RequirePermission("MEMBERSHIP_VIEW")
	public PageResponse<LoginEventResponse> userHistory(@PathVariable Long userId, @RequestParam(required = false) Integer page,
			@RequestParam(required = false) Integer size) {
		return PageResponse.from(sessionAdminService.historyForMember(userId, page, size).map(LoginEventResponse::from));
	}

	@GetMapping("/login-history")
	@RequirePermission("MEMBERSHIP_VIEW")
	public PageResponse<LoginEventResponse> history(@RequestParam(required = false) Long userId,
			@RequestParam(required = false) String outcome, @RequestParam(required = false) String email,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
			@RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size) {
		return PageResponse.from(sessionAdminService.search(userId, outcome, email, from, to, page, size).map(LoginEventResponse::from));
	}
}
