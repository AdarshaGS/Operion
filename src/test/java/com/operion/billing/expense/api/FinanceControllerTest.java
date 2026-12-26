package com.operion.billing.expense.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import com.jayway.jsonpath.JsonPath;
import com.operion.platform.PlatformAdmin;
import com.operion.platform.PlatformAdminRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Through the real interceptor chain (like OrganisationCreationAccessTest): auth lives in the platform interceptor, and the
 * 400/409 mapping in ApiExceptionHandler, so a standalone controller would prove neither.
 */
@SpringBootTest
@AutoConfigureMockMvc
class FinanceControllerTest {

	private static final String BASE = "/api/v1/platform/finance";
	private static final String ADMIN_PASSWORD = "platform-admin-pass-1";

	@Autowired
	private MockMvc mockMvc;
	@Autowired
	private PlatformAdminRepository platformAdminRepository;
	@Autowired
	private PasswordEncoder passwordEncoder;

	private String platformToken() throws Exception {
		String email = "fin-admin-" + UUID.randomUUID() + "@operion.platform";
		platformAdminRepository.save(new PlatformAdmin("Finance Admin", email, passwordEncoder.encode(ADMIN_PASSWORD)));
		String response = mockMvc.perform(post("/api/v1/platform/auth/login").contentType(MediaType.APPLICATION_JSON)
						.content("{\"email\":\"" + email + "\",\"password\":\"" + ADMIN_PASSWORD + "\"}"))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		return "Bearer " + JsonPath.read(response, "$.token");
	}

	private long createCategory(String token) throws Exception {
		String response = mockMvc.perform(post(BASE + "/categories").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
						.content("{\"name\":\"Cat " + UUID.randomUUID() + "\",\"costType\":\"SHARED_FIXED\",\"sortOrder\":1}"))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		return ((Number) JsonPath.read(response, "$.id")).longValue();
	}

	private static String expenseJson(long categoryId, String date, String amount, boolean repeats, String extra) {
		return "{\"expenseDate\":\"" + date + "\",\"categoryId\":" + categoryId + ",\"vendor\":\"Vendor\",\"amountExclGst\":" + amount
				+ ",\"gstPaid\":18,\"paymentMode\":\"UPI\",\"reference\":null,\"note\":null,\"repeatsMonthly\":" + repeats + extra + "}";
	}

	@Test
	void everyFinanceRouteNeedsAPlatformToken() throws Exception {
		mockMvc.perform(get(BASE + "/summary").param("fy", "26-27")).andExpect(status().isUnauthorized());
		mockMvc.perform(get(BASE + "/expenses/due-recurring")).andExpect(status().isUnauthorized());
		mockMvc.perform(post(BASE + "/expenses").contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnauthorized());
	}

	@Test
	void aNegativeAmountIsABadRequest() throws Exception {
		String token = platformToken();
		long category = createCategory(token);

		mockMvc.perform(post(BASE + "/expenses").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
				.content(expenseJson(category, "2026-04-05", "-5", false, ""))).andExpect(status().isBadRequest());
	}

	@Test
	void aStaleVersionIsAConflict() throws Exception {
		String token = platformToken();
		long category = createCategory(token);
		String created = mockMvc.perform(post(BASE + "/expenses").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
						.content(expenseJson(category, "2026-04-05", "100", false, "")))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		int id = JsonPath.read(created, "$.id");
		int version = JsonPath.read(created, "$.version");

		mockMvc.perform(put(BASE + "/expenses/" + id).header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
				.content(expenseJson(category, "2026-04-05", "200", false, ",\"version\":" + (version + 7)))).andExpect(status().isConflict());
		mockMvc.perform(post(BASE + "/expenses/" + id + "/stop-repeating").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
				.content("{\"version\":" + (version + 7) + "}")).andExpect(status().isConflict());
	}

	@Test
	void summaryForAFinancialYearIsOk() throws Exception {
		String token = platformToken();

		mockMvc.perform(get(BASE + "/summary").param("fy", "26-27").header("Authorization", token)).andExpect(status().isOk())
				.andExpect(jsonPath("$.financialYear").value("26-27")).andExpect(jsonPath("$.categories").isArray())
				.andExpect(jsonPath("$.totalBudget").exists()).andExpect(jsonPath("$.gstPaid").exists());
		mockMvc.perform(get(BASE + "/summary").param("fy", "26-28").header("Authorization", token)).andExpect(status().isBadRequest());
	}

	@Test
	void dueRecurringReturnsTheLatestExpenseIdAndVersionWithTheSeriesAndThisMonthsDate() throws Exception {
		String token = platformToken();
		long category = createCategory(token);
		String created = mockMvc.perform(post(BASE + "/expenses").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
						.content(expenseJson(category, "2020-01-05", "100", true, "")))
				.andExpect(status().isOk()).andExpect(jsonPath("$.seriesId").isNumber()).andReturn().getResponse().getContentAsString();
		int id = JsonPath.read(created, "$.id");
		int version = JsonPath.read(created, "$.version");

		String due = mockMvc.perform(get(BASE + "/expenses/due-recurring").header("Authorization", token)).andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString();
		net.minidev.json.JSONArray item = JsonPath.read(due, "$[?(@.id==" + id + ")]");
		org.assertj.core.api.Assertions.assertThat(item).hasSize(1);
		java.util.Map<?, ?> row = (java.util.Map<?, ?>) item.get(0);
		org.assertj.core.api.Assertions.assertThat(row.get("seriesId")).isEqualTo(id);
		org.assertj.core.api.Assertions.assertThat(row.get("version")).isEqualTo(version);
		org.assertj.core.api.Assertions.assertThat((String) row.get("expenseDate")).endsWith("-01");
		org.assertj.core.api.Assertions.assertThat(row.get("categoryName")).isNotNull();
		org.assertj.core.api.Assertions.assertThat(row.get("costType")).isEqualTo("SHARED_FIXED");

		mockMvc.perform(post(BASE + "/expenses/" + id + "/stop-repeating").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
				.content("{\"version\":" + version + "}")).andExpect(status().isOk()).andExpect(jsonPath("$.repeatsMonthly").value(false))
				.andExpect(jsonPath("$.expenseDate").value("2020-01-05"));
	}
}
