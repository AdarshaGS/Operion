package com.operion.platform.settings;

/** Grouping of platform configuration keys; every key name starts with {@link #prefix()}. */
public enum PlatformConfigModule {

	TENANCY("Tenancy / database routing");

	private final String label;

	PlatformConfigModule(String label) {
		this.label = label;
	}

	public String label() {
		return label;
	}

	public String prefix() {
		return name().toLowerCase() + ".";
	}
}
