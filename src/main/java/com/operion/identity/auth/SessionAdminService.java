package com.operion.identity.auth;

import java.time.Instant;
import java.util.List;

import com.operion.audit.AuditLogService;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.authorization.MembershipStatus;
import com.operion.authorization.OrganisationMembership;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Administrator view of a user's sign-ins and the organisation's login history, plus admin revocation.
 * User has no organisation_id, so "is this user in my organisation" is answered through the (tenant-scoped)
 * membership table: no membership here means the same 404 as a nonexistent user, so other organisations'
 * users are never confirmed or returned. Login history is filtered by the caller's organisation id explicitly
 * (LoginEvent is not tenant-scoped). The revoking methods are write transactions (they audit), never readOnly.
 */
@Service
public class SessionAdminService {

	public static final int DEFAULT_PAGE_SIZE = 25;
	public static final int MAX_PAGE_SIZE = 100;

	private final UserSessionService userSessionService;
	private final LoginEventRepository loginEventRepository;
	private final OrganisationMembershipRepository membershipRepository;
	private final AuditLogService auditLogService;

	public SessionAdminService(UserSessionService userSessionService, LoginEventRepository loginEventRepository,
			OrganisationMembershipRepository membershipRepository, AuditLogService auditLogService) {
		this.userSessionService = userSessionService;
		this.loginEventRepository = loginEventRepository;
		this.membershipRepository = membershipRepository;
		this.auditLogService = auditLogService;
	}

	public List<UserSession> activeSessions(Long userId) {
		requireMemberOfCurrentOrganisation(userId);
		return userSessionService.listActive(userId);
	}

	/** Revokes one session of {@code userId}. 404 if the user is not in this organisation or the session is not theirs. */
	@Transactional
	public void revokeSession(Long userId, Long sessionId) {
		requireMayManage(requireMemberOfCurrentOrganisation(userId));
		UserSession session = userSessionService.find(userId, sessionId)
				.orElseThrow(() -> new IllegalArgumentException("No session with id " + sessionId));
		boolean wasActive = !session.isRevoked();
		userSessionService.revoke(session, SessionRevokeReason.ADMIN_REVOKED, TenantContext.getActorId());
		if (wasActive) {
			auditLogService.record("UserSession", sessionId, "ADMIN_REVOKE", java.util.Map.of("userId", userId, "revoked", false),
					java.util.Map.of("userId", userId, "revoked", true));
		}
	}

	/** Revokes every live session of {@code userId}; returns how many. */
	@Transactional
	public int revokeAll(Long userId) {
		requireMayManage(requireMemberOfCurrentOrganisation(userId));
		int revoked = userSessionService.revokeAll(userId, SessionRevokeReason.ADMIN_REVOKED, TenantContext.getActorId());
		auditLogService.record("User", userId, "ADMIN_REVOKE_ALL_SESSIONS", java.util.Map.of("activeSessions", revoked),
				java.util.Map.of("activeSessions", 0));
		return revoked;
	}

	/** A user's own sign-in history (any caller may read their own; the admin endpoint checks membership first). */
	public Page<LoginEvent> historyForUser(Long userId, String outcome, Integer page, Integer size) {
		return search(userId, outcome, null, null, null, page, size);
	}

	/** Admin: one user's history, after confirming they belong to this organisation. */
	public Page<LoginEvent> historyForMember(Long userId, Integer page, Integer size) {
		requireMemberOfCurrentOrganisation(userId);
		return search(userId, null, null, null, null, page, size);
	}

	public Page<LoginEvent> search(Long userId, String outcome, String email, Instant from, Instant to, Integer page, Integer size) {
		LoginOutcome parsed = null;
		if (outcome != null && !outcome.isBlank()) {
			try {
				parsed = LoginOutcome.valueOf(outcome.trim().toUpperCase());
			} catch (IllegalArgumentException ex) {
				throw new InvalidRequestException("Unknown outcome '" + outcome + "'; expected one of " + List.of(LoginOutcome.values()));
			}
		}
		String normalisedEmail = email == null || email.isBlank() ? null : email.trim().toLowerCase();
		int pageSize = size == null ? DEFAULT_PAGE_SIZE : Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
		int pageIndex = page == null ? 0 : Math.max(page, 0);
		return loginEventRepository.search(TenantContext.getOrganisationId(), userId, parsed, normalisedEmail, from, to,
				PageRequest.of(pageIndex, pageSize));
	}

	private List<OrganisationMembership> requireMemberOfCurrentOrganisation(Long userId) {
		List<OrganisationMembership> memberships = membershipRepository.findByUserId(userId);
		if (memberships.isEmpty()) {
			throw new IllegalArgumentException("No user with id " + userId);
		}
		return memberships;
	}

	/** Mirrors MembershipService.revoke's protection of the Owner: only an Owner may sign an Owner out. */
	private void requireMayManage(List<OrganisationMembership> targetMemberships) {
		boolean targetIsOwner = targetMemberships.stream().anyMatch(OrganisationMembership::isOwner);
		if (targetIsOwner
				&& !membershipRepository.existsByUserIdAndStatusAndOwner(TenantContext.getActorId(), MembershipStatus.ACTIVE, true)) {
			throw new AuthorizationDeniedException("Only the organisation Owner can end the Owner's sessions");
		}
	}
}
