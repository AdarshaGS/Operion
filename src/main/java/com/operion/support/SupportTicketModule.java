package com.operion.support;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.operion.common.InvalidRequestException;
import com.operion.modules.AppModule;
import com.operion.support.api.SupportTicketModuleOption;

/** Which product area a ticket is about: a core area that is always on and so not in the {@link AppModule}
 * catalogue ("GENERAL", "SETTINGS"), or the name of an {@link AppModule}. */
public final class SupportTicketModule {

	public static final String GENERAL = "GENERAL";
	public static final String GENERAL_LABEL = "General / other";
	public static final String SETTINGS = "SETTINGS";

	/** Always-on areas offered before the switchable modules, in this order. */
	private static final Map<String, String> CORE_AREAS = new LinkedHashMap<>();

	static {
		CORE_AREAS.put(GENERAL, GENERAL_LABEL);
		CORE_AREAS.put(SETTINGS, "Settings");
	}

	private SupportTicketModule() {
	}

	/** Null/blank becomes GENERAL; anything else must be GENERAL or an AppModule name (case-insensitive). */
	public static String parse(String raw) {
		if (raw == null || raw.isBlank()) {
			return GENERAL;
		}
		String code = raw.trim().toUpperCase();
		if (CORE_AREAS.containsKey(code)) {
			return code;
		}
		try {
			return AppModule.valueOf(code).name();
		} catch (IllegalArgumentException ex) {
			throw new InvalidRequestException("Unknown module " + raw);
		}
	}

	/** Label for a stored code; null for null (legacy tickets). */
	public static String label(String code) {
		if (code == null) {
			return null;
		}
		if (CORE_AREAS.containsKey(code)) {
			return CORE_AREAS.get(code);
		}
		try {
			return AppModule.valueOf(code).label();
		} catch (IllegalArgumentException ex) {
			return code;
		}
	}

	public static List<SupportTicketModuleOption> options() {
		List<SupportTicketModuleOption> options = new ArrayList<>();
		CORE_AREAS.forEach((code, label) -> options.add(new SupportTicketModuleOption(code, label)));
		for (AppModule module : AppModule.values()) {
			options.add(new SupportTicketModuleOption(module.name(), module.label()));
		}
		return options;
	}
}
