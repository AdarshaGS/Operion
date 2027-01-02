package com.operion.configuration;

/** Registry of the known per-organisation settings. A missing row in global_configurations means {@link #defaultValue}. */
public enum GlobalConfigKey {

	PAYROLL_SECOND_APPROVER_REQUIRED("Maker checker approval for payroll runs",
			"When on, the person who submits a payroll run cannot approve it. Turn off for schools with a single administrator.",
			"payroll", GlobalConfigType.BOOLEAN, "true"),

	PERIOD_ATTENDANCE_ENABLED("Period-wise attendance",
			"When on, teachers also mark attendance for each timetable period, alongside the daily register. Daily attendance stays the official record.",
			"attendance", GlobalConfigType.BOOLEAN, "false"),

	ADMIN_PASSWORD_RESET_VIA_EMAIL("Reset admin password by email link",
			"When on, resetting a user's password sends them an email link to choose a new one. When off, the admin gets a one-time temporary password to hand over, and the user must change it at next sign-in.",
			"access", GlobalConfigType.BOOLEAN, "true"),

	STAFF_PERFORMANCE_SELF_VIEW("Staff can see their own performance",
			"When on, staff can see their own scorecard and appraisal, rate themselves and add goals. When off, only people who manage or review performance can see them.",
			"performance", GlobalConfigType.BOOLEAN, "false"),

	LEARNING_QUIZZES("Quizzes",
			"When on, teachers can set quizzes and parents can have their children take them. Quizzes need parents to be able to sign in to the parent portal, so leave this off until they can.",
			"learning", GlobalConfigType.BOOLEAN, "false"),

	LEARNING_LEADERBOARDS("Student leaderboards and rewards",
			"When on, teachers and admins can see student leaderboards and give rewards, and parents can see where their child stands. Leaderboards rank students within a section.",
			"learning", GlobalConfigType.BOOLEAN, "false");

	private final String label;
	private final String description;
	private final String module;
	private final GlobalConfigType type;
	private final String defaultValue;

	GlobalConfigKey(String label, String description, String module, GlobalConfigType type, String defaultValue) {
		this.label = label;
		this.description = description;
		this.module = module;
		this.type = type;
		this.defaultValue = defaultValue;
	}

	public String label() { return label; }

	public String description() { return description; }

	public String module() { return module; }

	public GlobalConfigType type() { return type; }

	public String defaultValue() { return defaultValue; }
}
