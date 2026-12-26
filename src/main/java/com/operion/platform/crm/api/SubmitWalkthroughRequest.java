package com.operion.platform.crm.api;

import java.util.List;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Public home-page form body. {@code website} is a honeypot - real users never see or fill it. */
public record SubmitWalkthroughRequest(
		@NotBlank @Size(min = 2, max = 100) String name,
		@NotBlank @Size(min = 7, max = 20) @Pattern(regexp = "[0-9 +()\\-]*", message = "must contain only digits, spaces, +, -, ( and )") String mobile,
		@NotBlank @Size(min = 2, max = 200) String schoolName,
		@Min(1) @Max(100000) Integer studentCount,
		@Size(max = 200) String website,
		@Size(max = 10) List<@Pattern(regexp = "^[A-Z][A-Z0-9_]{1,29}$") String> packs) {

	/** Trimmed-length and digit-count checks that annotations alone can't express; runs after bean validation. */
	public boolean hasValidShape() {
		return name.trim().length() >= 2 && schoolName.trim().length() >= 2 && digitCount(mobile) >= 10 && digitCount(mobile) <= 15;
	}

	private static long digitCount(String value) {
		return value.chars().filter(c -> c >= '0' && c <= '9').count();
	}
}
