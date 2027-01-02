package com.operion.identity.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.operion.billing.pricing.PriceListRepository;
import com.operion.billing.pricing.PriceListService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** The public price list is reachable without a token (GET only) and exposes no internal fields. */
@SpringBootTest
@AutoConfigureMockMvc
class PublicPriceListAccessTest {

	@Autowired
	private MockMvc mockMvc;
	@Autowired
	private PriceListRepository repository;
	@Autowired
	private PriceListService service;

	private void ensurePublished() {
		// Flyway is off under H2, so v1 is not seeded; publish one if the test database is empty.
		if (repository.findTopByOrderByListVersionDesc().isEmpty()) {
			service.publish(new PriceListService.PublishPriceListCommand(0, new java.math.BigDecimal("20000"), new java.math.BigDecimal("10000"), 3,
					"Prices exclude GST.", "internal note", java.util.List.of(
							new PriceListService.PackInput("CORE", "Core", null, true, new java.math.BigDecimal("100"), 1,
									java.util.List.of("DASHBOARD", "STUDENTS", "ACADEMICS", "ATTENDANCE", "COMPLIANCE", "EXAMINATIONS", "LEARNING",
											"LIBRARY", "FEES", "TRANSPORT", "HOSTEL", "COMMUNICATION", "MESSAGING", "REPORTS", "INVENTORY", "PURCHASE", "SALES",
											"HR", "PAYROLL", "PERFORMANCE"))),
					java.util.List.of()));
		}
	}

	@Test
	void getIsReachableWithoutATokenAndLeaksNothingInternal() throws Exception {
		ensurePublished();
		String body = mockMvc.perform(get("/api/v1/public/price-list")).andExpect(status().isOk())
				.andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("max-age=300")))
				.andExpect(header().exists("ETag")).andReturn().getResponse().getContentAsString();
		assertThat(body).contains("\"packs\"").contains("\"currency\":\"INR\"");
		assertThat(body).doesNotContain("publishedBy").doesNotContain("changeNote").doesNotContain("\"id\"").doesNotContain("internal note");
	}

	@Test
	void matchingEtagGives304() throws Exception {
		ensurePublished();
		String etag = mockMvc.perform(get("/api/v1/public/price-list")).andReturn().getResponse().getHeader("ETag");
		mockMvc.perform(get("/api/v1/public/price-list").header("If-None-Match", etag)).andExpect(status().isNotModified());
	}

	@Test
	void postIsNotServed() throws Exception {
		// Only GET has a handler on this path, so MVC answers 405 before the interceptor runs; the GET-only allow-list entry is what
		// keeps any future non-GET handler here authenticated.
		mockMvc.perform(post("/api/v1/public/price-list").contentType(MediaType.APPLICATION_JSON).content("{}"))
				.andExpect(status().isMethodNotAllowed());
	}
}
