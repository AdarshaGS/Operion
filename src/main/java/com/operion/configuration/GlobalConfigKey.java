package com.operion.configuration;

/** Registry of the known per-organisation settings. A missing row in global_configurations means {@link #defaultValue}. */
public enum GlobalConfigKey {

	PAYROLL_SECOND_APPROVER_REQUIRED("Second person must approve payroll runs",
			"When on, the person who submits a payroll run cannot approve it. Turn off for schools with a single administrator.",
			"payroll", GlobalConfigType.BOOLEAN, "true"),

	PERIOD_ATTENDANCE_ENABLED("Period-wise attendance",
			"When on, teachers also mark attendance for each timetable period, alongside the daily register. Daily attendance stays the official record.",
			"attendance", GlobalConfigType.BOOLEAN, "false"),

	ADMIN_PASSWORD_RESET_VIA_EMAIL("Admin password reset by email link",
			"When on, resetting a user's password sends them an email link to choose a new one. When off, the admin gets a one-time temporary password to hand over, and the user must change it at next sign-in.",
			"access", GlobalConfigType.BOOLEAN, "true");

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
