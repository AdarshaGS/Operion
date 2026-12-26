package com.operion.common;

import java.util.Arrays;
import java.util.Locale;
import java.util.stream.Collectors;

/** Turns text typed in a search box into a lower-case LIKE pattern. Use it with {@code LIKE :x ESCAPE '!'}. */
public final class LikePattern {

	private LikePattern() {
	}

	/** Partial match on every word, in order, with anything between them: "kiara  sha " becomes "%kiara%sha%", so it finds
	 * "Kiara Sharma" and "Kiara Devi Sharma". Null when there is nothing to search for. */
	public static String words(String text) {
		if (text == null || text.isBlank()) {
			return null;
		}
		return Arrays.stream(text.strip().toLowerCase(Locale.ROOT).split("\\s+")).map(LikePattern::escape)
				.collect(Collectors.joining("%", "%", "%"));
	}

	/** Makes %, _ and the escape character itself match literally. */
	public static String escape(String text) {
		return text.replace("!", "!!").replace("%", "!%").replace("_", "!_");
	}
}
