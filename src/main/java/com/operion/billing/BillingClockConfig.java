package com.operion.billing;

import java.time.Clock;
import java.time.ZoneId;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** The clock platform invoicing reads "today" from. Tests swap in a fixed clock to exercise financial-year boundaries. */
@Configuration
public class BillingClockConfig {

	@Bean
	public Clock billingClock() {
		return Clock.system(ZoneId.of("Asia/Kolkata"));
	}
}
