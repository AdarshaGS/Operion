package com.operion.student;

import java.util.EnumSet;
import java.util.Set;

public enum ApplicantStatus {
	ENQUIRY,
	APPLICATION,
	ASSESSMENT,
	OFFERED,
	WAITLISTED,
	CONVERTED,
	REJECTED,
	WITHDRAWN;

	/** Statuses where the application is still live (not yet converted, rejected or withdrawn). */
	public static final Set<ApplicantStatus> OPEN = EnumSet.of(ENQUIRY, APPLICATION, ASSESSMENT, OFFERED, WAITLISTED);

	/**
	 * Moves allowed through the generic transition endpoint. OFFERED -> CONVERTED is deliberately absent: it only
	 * happens through the convert path.
	 */
	public Set<ApplicantStatus> allowedNext() {
		return switch (this) {
			case ENQUIRY -> EnumSet.of(APPLICATION, WAITLISTED, REJECTED, WITHDRAWN);
			case APPLICATION -> EnumSet.of(ASSESSMENT, OFFERED, WAITLISTED, REJECTED, WITHDRAWN);
			case ASSESSMENT -> EnumSet.of(OFFERED, WAITLISTED, REJECTED, WITHDRAWN);
			case OFFERED -> EnumSet.of(WAITLISTED, REJECTED, WITHDRAWN);
			case WAITLISTED -> EnumSet.of(OFFERED, REJECTED, WITHDRAWN);
			case CONVERTED, REJECTED, WITHDRAWN -> EnumSet.noneOf(ApplicantStatus.class);
		};
	}
}
