package com.operion.platform.crm.api;

import java.time.Duration;

import com.operion.common.ClientIpResolver;
import com.operion.common.InvalidRequestException;
import com.operion.common.SlidingWindowRateLimiter;
import com.operion.common.TooManyRequestsException;
import com.operion.platform.crm.LeadService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Unauthenticated "book a walkthrough" form on the marketing home page, whitelisted (POST only) in
 * JwtAuthenticationInterceptor.isPublic(). Creates an unowned INBOUND lead for the sales team. Returns no ids.
 */
@RestController
@RequestMapping("/api/v1/public/walkthrough-requests")
public class PublicWalkthroughRequestController {

	private final LeadService leadService;
	private final ClientIpResolver clientIpResolver;
	private final SlidingWindowRateLimiter perIpLimiter;
	private final SlidingWindowRateLimiter globalLimiter;

	@Autowired
	public PublicWalkthroughRequestController(LeadService leadService, ClientIpResolver clientIpResolver) {
		this(leadService, clientIpResolver, new SlidingWindowRateLimiter(5, Duration.ofHours(1), 10_000),
				new SlidingWindowRateLimiter(200, Duration.ofHours(1), 1));
	}

	PublicWalkthroughRequestController(LeadService leadService, ClientIpResolver clientIpResolver,
			SlidingWindowRateLimiter perIpLimiter, SlidingWindowRateLimiter globalLimiter) {
		this.leadService = leadService;
		this.clientIpResolver = clientIpResolver;
		this.perIpLimiter = perIpLimiter;
		this.globalLimiter = globalLimiter;
	}

	@PostMapping
	@ResponseStatus(HttpStatus.ACCEPTED)
	public void submit(@Valid @RequestBody SubmitWalkthroughRequest request, HttpServletRequest httpRequest) {
		String clientIp = clientIpResolver.resolve(httpRequest);
		if (!perIpLimiter.tryAcquire(clientIp) || !globalLimiter.tryAcquire("global")) {
			throw new TooManyRequestsException("Too many requests. Please try again later.");
		}
		if (request.website() != null && !request.website().isBlank()) {
			return; // Honeypot tripped: look successful to the bot, store nothing.
		}
		if (!request.hasValidShape()) {
			throw new InvalidRequestException("Please check the name, school name and mobile number.");
		}
		leadService.createInboundWalkthroughRequest(request.name(), request.mobile(), request.schoolName(), request.studentCount(),
				request.packs());
	}
}
