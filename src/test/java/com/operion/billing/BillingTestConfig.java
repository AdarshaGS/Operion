package com.operion.billing;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;

import com.operion.audit.AuditLogService;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import tools.jackson.databind.ObjectMapper;

/**
 * Wires the real platform-invoicing beans (so @PlatformTransactional and the pessimistic locks behave as in the app) into a
 * {@code @DataJpaTest}, with a clock the test can move to exercise financial-year boundaries.
 */
@TestConfiguration
@Import({ PlatformInvoiceService.class, BillingProfileService.class, PlatformDocumentNumberService.class,
		PlatformDocumentCounterInitializer.class, AuditLogService.class })
public class BillingTestConfig {

	@Bean
	public ObjectMapper objectMapper() {
		return new ObjectMapper();
	}

	@Bean
	public MutableClock billingClock() {
		return new MutableClock(Instant.parse("2026-04-10T04:30:00Z"));
	}

	/** Settable clock in Asia/Kolkata. */
	public static final class MutableClock extends Clock {

		private volatile Instant now;

		MutableClock(Instant now) {
			this.now = now;
		}

		public void set(Instant instant) {
			this.now = instant;
		}

		@Override
		public ZoneId getZone() {
			return ZoneId.of("Asia/Kolkata");
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return Clock.fixed(now, zone);
		}

		@Override
		public Instant instant() {
			return now;
		}
	}
}
