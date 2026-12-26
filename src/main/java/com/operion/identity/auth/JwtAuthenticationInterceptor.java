package com.operion.identity.auth;

import com.operion.authorization.MembershipStatus;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.common.TenantContext;
import com.operion.identity.User;
import com.operion.identity.UserRepository;
import com.operion.identity.UserStatus;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpMethod;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * Resolves the acting user + organisation from the request's bearer token and
 * populates TenantContext for the duration of the request - the seam every
 * tenant-scoped endpoint needs, flagged as missing in ai-context/erp-system-plan.md §1.6.
 */
@Component
public class JwtAuthenticationInterceptor implements HandlerInterceptor {

	private static final String BEARER_PREFIX = "Bearer ";
	private static final Logger log = LoggerFactory.getLogger(JwtAuthenticationInterceptor.class);

	private final JwtService jwtService;
	private final UserRepository userRepository;
	private final OrganisationRepository organisationRepository;
	private final OrganisationMembershipRepository membershipRepository;
	private final UserSessionRepository userSessionRepository;

	public JwtAuthenticationInterceptor(JwtService jwtService, UserRepository userRepository,
			OrganisationRepository organisationRepository, OrganisationMembershipRepository membershipRepository,
			UserSessionRepository userSessionRepository) {
		this.userSessionRepository = userSessionRepository;
		this.jwtService = jwtService;
		this.userRepository = userRepository;
		this.organisationRepository = organisationRepository;
		this.membershipRepository = membershipRepository;
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		// A CORS preflight never carries the real bearer token - Spring's own CORS
		// processing (WebConfig.addCorsMappings) already validated the origin/method/
		// headers before this interceptor runs, so let it through to be answered as a
		// preflight rather than rejecting it here and breaking every cross-origin call.
		if (HttpMethod.OPTIONS.matches(request.getMethod()) || isPublic(request)) {
			return true;
		}

		String header = request.getHeader("Authorization");
		if (header == null || !header.startsWith(BEARER_PREFIX)) {
			log.warn("Rejected request with no bearer token: {} {}", request.getMethod(), request.getRequestURI());
			response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
			return false;
		}

		try {
			JwtService.TokenPrincipal principal = jwtService.decodeToPrincipal(header.substring(BEARER_PREFIX.length()));
			TenantContext.set(principal.organisationId(), principal.userId());
			TenantContext.setSessionId(principal.sessionId());
			// A signature-valid token outlives the account state it was issued under - disabling
			// a user has to cut off tokens already in their hands, not just future logins.
			User user = userRepository.findById(principal.userId()).orElse(null);
			if (user == null || user.getStatus() != UserStatus.ACTIVE) {
				return reject(response, "a user who is no longer active", principal, request);
			}
			// A password change/reset bumps the user's credential version; a token issued under an
			// older version (e.g. one a thief is holding) stops working at once. A token with no
			// version claim counts as version 0 - see JwtService.
			if (principal.credentialVersion() != user.getCredentialVersion()) {
				return reject(response, "a token issued before the user's last password change", principal, request);
			}
			// A token tied to a session ("sid") dies with it: signing that device out, or "sign out
			// everywhere", must cut off its access token too. Tokens without a "sid" (issued before
			// sessions existed) skip this. Read-only: last-seen is updated on refresh, not per request.
			if (principal.sessionId() != null) {
				boolean sessionActive = userSessionRepository.findByIdAndUserId(principal.sessionId(), principal.userId())
						.map(session -> !session.isRevoked())
						.orElse(false);
				if (!sessionActive) {
					return reject(response, "a revoked or unknown session", principal, request);
				}
			}
			// Same gates login() and refresh() apply, re-checked per request: suspending or
			// archiving the org, or revoking the caller's last membership, must cut off access
			// tokens already issued, not wait out their expiry.
			boolean orgOpen = organisationRepository.findById(principal.organisationId())
					.map(Organisation::isOpenForSignIn)
					.orElse(false);
			if (!orgOpen) {
				return reject(response, "a suspended or archived organisation", principal, request);
			}
			boolean hasActiveMembership = membershipRepository.findByUserId(principal.userId()).stream()
					.anyMatch(membership -> membership.getStatus() == MembershipStatus.ACTIVE);
			if (!hasActiveMembership) {
				return reject(response, "a user with no active membership", principal, request);
			}
			// A login whose password someone else chose may do nothing but read who it is, change the
			// password, sign out or refresh until it has set its own.
			if (user.isMustChangePassword() && !isAllowedWhilePasswordChangeRequired(request)) {
				log.warn("Refused request until password is changed: userId={} {} {}", principal.userId(), request.getMethod(),
						request.getRequestURI());
				TenantContext.clear();
				return rejectPasswordChangeRequired(response);
			}
			return true;
		} catch (InvalidTokenException ex) {
			log.warn("Rejected request with invalid/expired token: {} {} ({})", request.getMethod(), request.getRequestURI(), ex.getMessage());
			response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
			return false;
		} catch (RuntimeException | Error ex) {
			// Spring does not call afterCompletion() for an interceptor whose preHandle threw, and
			// TenantContext is set part-way through this method - so a failure in one of the lookups
			// above (a DB error, say) would otherwise leave this request's tenant on a pooled thread
			// for the next request to inherit.
			TenantContext.clear();
			throw ex;
		}
	}

	private static boolean reject(HttpServletResponse response, String reason, JwtService.TokenPrincipal principal,
			HttpServletRequest request) {
		log.warn("Rejected request from {}: userId={} orgId={} {} {}", reason, principal.userId(), principal.organisationId(),
				request.getMethod(), request.getRequestURI());
		TenantContext.clear();
		response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
		return false;
	}

	private static boolean isAllowedWhilePasswordChangeRequired(HttpServletRequest request) {
		String path = request.getRequestURI();
		String method = request.getMethod();
		return ("GET".equalsIgnoreCase(method) && path.equals("/api/v1/auth/me"))
				|| ("PUT".equalsIgnoreCase(method) && path.equals("/api/v1/auth/password"))
				|| ("POST".equalsIgnoreCase(method) && (path.equals("/api/v1/auth/logout") || path.equals("/api/v1/auth/logout-all")
						|| path.equals("/api/v1/auth/refresh")));
	}

	private static boolean rejectPasswordChangeRequired(HttpServletResponse response) {
		response.setStatus(HttpServletResponse.SC_FORBIDDEN);
		response.setContentType("application/json");
		response.setCharacterEncoding("UTF-8");
		try {
			response.getWriter().write("{\"error\":\"You must change your password before continuing\",\"code\":\"PASSWORD_CHANGE_REQUIRED\"}");
		} catch (java.io.IOException ex) {
			throw new java.io.UncheckedIOException(ex);
		}
		return false;
	}

	@Override
	public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
		// Stashed as a request attribute (not read straight from TenantContext) because
		// RequestLoggingFilter's own post-chain code runs after this method - by then
		// TenantContext.clear() below has already wiped the ThreadLocal.
		request.setAttribute("operion.actorUserId", TenantContext.getActorId());
		TenantContext.clear();
	}

	// Organisation creation is NOT public: only a platform admin may create one, through
	// /api/v1/platform/organisations (PlatformAuthenticationInterceptor).
	// claim-invite is the bootstrap shape for a Guardian: PortalInviteService
	// resolves the org from the request body's slug itself, exactly like login() does,
	// since there is no token yet to carry it. claim-staff-invite is the identical shape for
	// StaffInviteService. password-reset/request+confirm and verify-email are the same
	// again - a caller who forgot their password or is confirming their email by definition
	// has no valid access token either. Payment links are the same shape again, but with the
	// org slug carried in the URL path instead (see
	// FeePaymentGatewayService.getLinkStatus/initiateCheckout) - a parent opening a
	// "pay this invoice" link has no login at all, by design. The Razorpay webhook is a
	// different kind of public: it trusts an HMAC signature instead of a slug+token,
	// verified inside FeePaymentGatewayService.handleWebhook - never a bearer token,
	// since the caller is Razorpay's own servers, not a browser. The three
	// /api/v1/webhooks/{resend,brevo}/... paths are the same shape of public, trusted
	// only after NotificationDeliveryWebhookService verifies each provider's own
	// signature/secret - see that class's doc. /api/v1/job-applications is the same
	// shape again for a public "apply for this org's open role" form - the applicant has
	// no login at all, and carries the org slug in the request body (JobApplication's
	// own equivalent of ClaimInviteRequest.organisationSlug) since there is no token to
	// resolve it from. Only POST and GET .../subjects are public - list/approve/reject
	// stay staff-only. GET .../subjects (#286) feeds that same form's specialization
	// dropdown from the hiring org's subject catalog - same trust tier as submit(),
	// resolves the org the same way (slug, no token), and returns only id/name.
	private boolean isPublic(HttpServletRequest request) {
		String path = request.getRequestURI();
		if (path.equals("/api/v1/auth/login") || path.equals("/api/v1/auth/claim-invite") || path.equals("/api/v1/auth/refresh")
				|| path.equals("/api/v1/auth/claim-staff-invite") || path.equals("/api/v1/auth/password-reset/request")
				|| path.equals("/api/v1/auth/password-reset/confirm") || path.equals("/api/v1/auth/verify-email")) {
			return true;
		}
		if (path.startsWith("/api/v1/fees/payment-links/") || path.startsWith("/api/v1/webhooks/")) {
			return true;
		}
		// Public admission inquiry form (#218/#219): org resolved by slug in the path, no login.
		if (path.matches("/api/v1/public/orgs/[^/]+/admission-inquiries(/form-options)?")) {
			return true;
		}
		// Marketing home page "book a walkthrough" form: creates an unowned CRM lead; POST only, rate limited.
		if (path.equals("/api/v1/public/walkthrough-requests") && "POST".equalsIgnoreCase(request.getMethod())) {
			return true;
		}
		// Marketing price card: the current published price list; GET only (a read-only, cached projection with no internal fields).
		if (path.equals("/api/v1/public/price-list") && "GET".equalsIgnoreCase(request.getMethod())) {
			return true;
		}
		// Certificate verification (target of the QR on a certificate): org by slug, unguessable token, minimal fields.
		if (path.matches("/api/v1/public/orgs/[^/]+/certificates/[^/]+") && "GET".equalsIgnoreCase(request.getMethod())) {
			return true;
		}
		if (path.equals("/api/v1/job-applications") && "POST".equalsIgnoreCase(request.getMethod())) {
			return true;
		}
		return path.equals("/api/v1/job-applications/subjects") && "GET".equalsIgnoreCase(request.getMethod());
	}
}
