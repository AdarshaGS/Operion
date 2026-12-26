package com.operion.identity.api;

import java.util.List;

import com.operion.authorization.OrganisationMembership;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.authorization.RequirePermission;
import com.operion.common.TenantContext;
import com.operion.common.EnumParam;
import com.operion.identity.User;
import com.operion.identity.UserRepository;
import com.operion.identity.UserService;
import com.operion.identity.UserStatus;
import com.operion.identity.auth.AdminPasswordResetService;
import com.operion.identity.auth.EmailVerificationService;
import com.operion.identity.auth.SessionRevokeReason;
import com.operion.identity.auth.StaffInviteService;
import com.operion.identity.auth.UserSessionService;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Creates login identities for people who need to sign in - a precursor to granting an
 * OrganisationMembership, since a membership requires an existing User. Gated the same as
 * membership management: creating a login is part of the "give someone access" action, not
 * a separate concern. User is deliberately global (see User's own javadoc) - the unique
 * email constraint means re-using an email that already has a login elsewhere surfaces as
 * a plain 409, same as every other duplicate-key case in this codebase.
 *
 * list()/get() scope to users who hold at least one OrganisationMembership (any status,
 * not just ACTIVE - a revoked membership still means "this user has history with this
 * org") in the caller's own org. User itself carries no organisation_id to filter on
 * directly (that's the whole point of it being global), so the only tenant boundary
 * available is via OrganisationMembership, which is @TenantId-scoped. Without this,
 * every login's email on the entire platform - across every organisation - would be
 * visible to any caller with MEMBERSHIP_MANAGE in their own org alone.
 */
@RestController
@RequestMapping("/api/v1/users")
@RequirePermission("MEMBERSHIP_MANAGE")
public class UserController {

	private final UserRepository userRepository;
	private final OrganisationMembershipRepository membershipRepository;
	private final PasswordEncoder passwordEncoder;
	private final UserService userService;
	private final UserSessionService userSessionService;
	private final StaffInviteService staffInviteService;
	private final EmailVerificationService emailVerificationService;
	private final AdminPasswordResetService adminPasswordResetService;

	public UserController(UserRepository userRepository, OrganisationMembershipRepository membershipRepository,
			PasswordEncoder passwordEncoder, UserService userService, UserSessionService userSessionService, StaffInviteService staffInviteService,
			EmailVerificationService emailVerificationService, AdminPasswordResetService adminPasswordResetService) {
		this.userRepository = userRepository;
		this.membershipRepository = membershipRepository;
		this.passwordEncoder = passwordEncoder;
		this.userService = userService;
		this.userSessionService = userSessionService;
		this.staffInviteService = staffInviteService;
		this.emailVerificationService = emailVerificationService;
		this.adminPasswordResetService = adminPasswordResetService;
	}

	/** How members are onboarded: the admin sets the password (min 8 chars, validated on
	 * CreateUserRequest), it is stored hashed, and the user is ACTIVE straight away - they
	 * sign in with it as soon as a membership is granted. No invite token is involved
	 * (contrast invite() below, which creates a PENDING user). The email-verification
	 * issued here is non-blocking - login never requires it. */
	@PostMapping
	public UserResponse create(@Valid @RequestBody CreateUserRequest request) {
		// Name the clash instead of letting the unique key surface as a generic "conflicts with an existing one".
		String email = request.email().trim();
		if (userRepository.findByEmail(email).isPresent()) {
			throw new IllegalStateException("A login with the email " + email + " already exists");
		}
		String phone = request.phone() == null || request.phone().isBlank() ? null : request.phone().trim();
		if (phone != null && userRepository.existsByPhone(phone)) {
			throw new IllegalStateException("A login with the phone number " + phone + " already exists");
		}
		User user = new User(email, phone, passwordEncoder.encode(request.password()));
		user.setMustChangePassword(true);
		user = userRepository.save(user);
		emailVerificationService.issue(user.getId());
		return UserResponse.from(user);
	}

	/** Preferred path for onboarding a new staff login - see StaffInviteService. Unlike
	 * create() above, the admin never sees or sets the real password. Also issues an email
	 * verification token, same as create() - this is the primary user-creation path now
	 * that it exists, so #48's "on create" trigger has to fire here too, not just from the
	 * older direct-password endpoint. */
	@PostMapping("/invite")
	public StaffInviteResponse invite(@Valid @RequestBody InviteUserRequest request) {
		StaffInviteService.IssuedInvite invite = staffInviteService.issue(request.email(), request.phone());
		emailVerificationService.issue(invite.userId());
		return new StaffInviteResponse(invite.userId(), invite.inviteId(), invite.rawToken(), invite.expiresAt(), invite.emailSent());
	}

	@GetMapping
	public List<UserResponse> list() {
		return membershipRepository.findAll().stream()
				.map(OrganisationMembership::getUser)
				.distinct()
				.map(UserResponse::from)
				.toList();
	}

	@GetMapping("/{id}")
	public UserResponse get(@PathVariable Long id) {
		requireInCurrentOrg(id);
		return UserResponse.from(userRepository.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("No user with id " + id)));
	}

	@PutMapping("/{id}")
	public UserResponse update(@PathVariable Long id, @Valid @RequestBody UpdateUserRequest request) {
		requireInCurrentOrg(id);
		return UserResponse.from(userService.update(id, request.email(), request.phone(), TenantContext.getActorId()));
	}

	/** Also the deactivate path (status=DISABLED) - see UserService.changeStatus. */
	@PostMapping("/{id}/status")
	public UserResponse changeStatus(@PathVariable Long id, @RequestBody ChangeUserStatusRequest request) {
		requireInCurrentOrg(id);
		UserStatus status = EnumParam.parse(UserStatus.class, request.status());
		User updated = userService.changeStatus(id, status);
		if (status != UserStatus.ACTIVE) {
			// A disabled account must not keep live sessions (access tokens would otherwise last until expiry).
			userSessionService.revokeAll(id, SessionRevokeReason.ACCOUNT_DISABLED, TenantContext.getActorId());
		}
		return UserResponse.from(updated);
	}

	/** Re-issues a claim link for a member who never claimed their original invite - see
	 * StaffInviteService.reissue(). */
	@PostMapping("/{id}/resend-invite")
	public StaffInviteResponse resendInvite(@PathVariable Long id) {
		// A pending invitee has no membership yet - the org's own invite is the proof they belong to it.
		if (!staffInviteService.hasInviteInCurrentOrg(id)) {
			requireInCurrentOrg(id);
		}
		StaffInviteService.IssuedInvite invite = staffInviteService.reissue(id);
		return new StaffInviteResponse(invite.userId(), invite.inviteId(), invite.rawToken(), invite.expiresAt(), invite.emailSent());
	}

	/** Admin-initiated password reset; the method (emailed link or one-time temporary password) follows the
	 * ADMIN_PASSWORD_RESET_VIA_EMAIL setting - see AdminPasswordResetService. */
	@PostMapping("/{id}/reset-password")
	public ResponseEntity<AdminPasswordResetResponse> resetPassword(@PathVariable Long id) {
		AdminPasswordResetService.Result result = adminPasswordResetService.reset(id);
		// The body may carry a one-time password: keep it out of every cache.
		return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "no-store").header(HttpHeaders.PRAGMA, "no-cache")
				.body(new AdminPasswordResetResponse(result.method().name(), result.temporaryPassword()));
	}

	/** User is global, so every by-id write must first prove the target has a membership in
	 * the caller's org (membership lookups are @TenantId-scoped) - otherwise one org's admin
	 * could edit, disable or re-invite (and receive the claim token for) another org's login. */
	private void requireInCurrentOrg(Long userId) {
		if (membershipRepository.findByUserId(userId).isEmpty()) {
			throw new IllegalArgumentException("No user with id " + userId);
		}
	}
}
