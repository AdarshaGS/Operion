package com.operion.support.api;

import com.operion.common.InvalidRequestException;
import com.operion.support.SupportTicketPriority;

final class SupportTicketPriorityParser {

	private SupportTicketPriorityParser() {
	}

	/** Blank/null means "not provided" (null). */
	static SupportTicketPriority parse(String raw) {
		if (raw == null || raw.isBlank()) {
			return null;
		}
		try {
			return SupportTicketPriority.valueOf(raw.trim().toUpperCase());
		} catch (IllegalArgumentException ex) {
			throw new InvalidRequestException("Unknown priority " + raw);
		}
	}
}
