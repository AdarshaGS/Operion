package com.operion.platform.crm.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import java.time.Duration;

import com.operion.common.ClientIpResolver;
import com.operion.common.SlidingWindowRateLimiter;
import com.operion.common.InvalidRequestException;
import com.operion.common.TooManyRequestsException;
import com.operion.platform.crm.LeadService;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class PublicWalkthroughRequestControllerTest {

	private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();
	private LeadService leadService;
	private PublicWalkthroughRequestController controller;

	@BeforeEach
	void setUp() {
		leadService = mock(LeadService.class);
		controller = new PublicWalkthroughRequestController(leadService, new ClientIpResolver(""),
				new SlidingWindowRateLimiter(5, Duration.ofHours(1), 100), new SlidingWindowRateLimiter(200, Duration.ofHours(1), 1));
	}

	private static MockHttpServletRequest from(String ip) {
		MockHttpServletRequest request = new MockHttpServletRequest();
		request.setRemoteAddr(ip);
		return request;
	}

	private static SubmitWalkthroughRequest body(String mobile, String website) {
		return new SubmitWalkthroughRequest("Asha Rao", mobile, "Greenfield Academy", 300, website, null);
	}

	@Test
	void validRequestCreatesALead() {
		controller.submit(body("+91 98765 43210", null), from("1.1.1.1"));
		verify(leadService).createInboundWalkthroughRequest("Asha Rao", "+91 98765 43210", "Greenfield Academy", 300, null);
	}

	@Test
	void packsAreValidatedAndPassedOn() {
		SubmitWalkthroughRequest ok = new SubmitWalkthroughRequest("Asha Rao", "9876543210", "School", 300, null,
				java.util.List.of("STAFF", "FEES_OPS"));
		assertThat(validator.validate(ok)).isEmpty();
		controller.submit(ok, from("1.1.1.1"));
		verify(leadService).createInboundWalkthroughRequest("Asha Rao", "9876543210", "School", 300, java.util.List.of("STAFF", "FEES_OPS"));
		assertThat(validator.validate(new SubmitWalkthroughRequest("Asha Rao", "9876543210", "School", 300, null,
				java.util.List.of("bad code")))).isNotEmpty();
		assertThat(validator.validate(new SubmitWalkthroughRequest("Asha Rao", "9876543210", "School", 300, null,
				java.util.Collections.nCopies(11, "STAFF")))).isNotEmpty();
	}

	@Test
	void honeypotStoresNothing() {
		controller.submit(body("+91 98765 43210", "http://spam.example"), from("1.1.1.1"));
		verify(leadService, never()).createInboundWalkthroughRequest(anyString(), anyString(), anyString(), any(), any());
	}

	@Test
	void invalidMobilesAreRejected() {
		for (String bad : new String[] { "abc1234567", "12345", "123456789", "1234567890123456", "12-34-56;DROP", "" }) {
			assertThat(validator.validate(body(bad, null)).isEmpty() && body(bad, null).hasValidShape())
					.as("mobile '%s'", bad).isFalse();
		}
		assertThat(validator.validate(body("(022) 1234-5678", null))).isEmpty();
	}

	@Test
	void tooFewDigitsIsABadRequestNotANotFound() {
		// IllegalArgumentException maps to 404 in ApiExceptionHandler; this must be InvalidRequestException (400).
		assertThatThrownBy(() -> controller.submit(body("12345 67", null), from("4.4.4.4"))).isInstanceOf(InvalidRequestException.class);
		verify(leadService, never()).createInboundWalkthroughRequest(anyString(), anyString(), anyString(), any(), any());
	}

	@Test
	void studentCountOutOfRangeIsRejected() {
		assertThat(validator.validate(new SubmitWalkthroughRequest("Asha", "9876543210", "School", 0, null, null))).isNotEmpty();
		assertThat(validator.validate(new SubmitWalkthroughRequest("Asha", "9876543210", "School", 100001, null, null))).isNotEmpty();
	}

	@Test
	void sixthRequestFromTheSameIpIsRateLimited() {
		for (int i = 0; i < 5; i++) {
			controller.submit(body("9876543210", null), from("2.2.2.2"));
		}
		assertThatThrownBy(() -> controller.submit(body("9876543210", null), from("2.2.2.2"))).isInstanceOf(TooManyRequestsException.class);
		verify(leadService, times(5)).createInboundWalkthroughRequest(anyString(), anyString(), anyString(), any(), any());
		controller.submit(body("9876543210", null), from("3.3.3.3")); // another caller is unaffected
	}
}
