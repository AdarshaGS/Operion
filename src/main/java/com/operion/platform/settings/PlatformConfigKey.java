package com.operion.platform.settings;

import java.util.List;
import java.util.Optional;

/** Typed registry of platform configuration keys; the code default applies when no enabled row exists. */
public enum PlatformConfigKey {

	TENANCY_DEDICATED_ENABLED("tenancy.dedicated.enabled", "Dedicated databases", PlatformConfigModule.TENANCY, PlatformConfigType.BOOLEAN, "false",
			"Master switch for dedicated per-institution databases.", 0, 0, List.of()),
	TENANCY_DEFAULT_MODE("tenancy.default_mode", "Default database mode", PlatformConfigModule.TENANCY, PlatformConfigType.CHOICE, "SHARED",
			"Database mode for an organisation with no database row.", 0, 0, List.of("SHARED", "DEDICATED")),
	TENANCY_UNKNOWN_ORG_POLICY("tenancy.unknown_org_policy", "Unknown organisation policy", PlatformConfigModule.TENANCY, PlatformConfigType.CHOICE, "REJECT",
			"What to do with a request for an organisation the registry does not know.", 0, 0, List.of("REJECT")),
	TENANCY_POOL_MAX_SIZE_PER_ORG("tenancy.pool.max_size_per_org", "Connections per dedicated database", PlatformConfigModule.TENANCY, PlatformConfigType.INTEGER, "5",
			"Maximum connections in each dedicated database pool.", 1, 50, List.of()),
	TENANCY_POOL_MAX_DEDICATED_POOLS("tenancy.pool.max_dedicated_pools", "Maximum dedicated databases connected", PlatformConfigModule.TENANCY, PlatformConfigType.INTEGER, "20",
			"Maximum number of dedicated database pools held open at once.", 1, 500, List.of()),
	TENANCY_MIGRATE_ON_STARTUP("tenancy.migrate_on_startup", "Migrate dedicated databases on startup", PlatformConfigModule.TENANCY, PlatformConfigType.CHOICE, "ACTIVE_ONLY",
			"Which dedicated databases get school migrations applied at startup.", 0, 0, List.of("ALL", "ACTIVE_ONLY", "NONE")),
	TENANCY_REGISTRY_CACHE_TTL_SECONDS("tenancy.registry.cache_ttl_seconds", "Routing cache refresh (seconds)", PlatformConfigModule.TENANCY, PlatformConfigType.INTEGER, "60",
			"Seconds the organisation-to-database registry is cached.", 5, 3600, List.of());

	private final String keyName;
	private final String label;
	private final PlatformConfigModule module;
	private final PlatformConfigType type;
	private final String defaultValue;
	private final String description;
	private final int min;
	private final int max;
	private final List<String> allowedValues;

	PlatformConfigKey(String keyName, String label, PlatformConfigModule module, PlatformConfigType type, String defaultValue,
			String description, int min, int max, List<String> allowedValues) {
		this.keyName = keyName;
		this.label = label;
		this.module = module;
		this.type = type;
		this.defaultValue = defaultValue;
		this.description = description;
		this.min = min;
		this.max = max;
		this.allowedValues = allowedValues;
	}

	public String keyName() { return keyName; }
	public String label() { return label; }
	public PlatformConfigModule module() { return module; }
	public PlatformConfigType type() { return type; }
	public String defaultValue() { return defaultValue; }
	public String description() { return description; }
	public int min() { return min; }
	public int max() { return max; }
	public List<String> allowedValues() { return allowedValues; }

	public static Optional<PlatformConfigKey> find(String name) {
		for (PlatformConfigKey key : values()) {
			if (key.keyName.equals(name)) {
				return Optional.of(key);
			}
		}
		return Optional.empty();
	}
}
