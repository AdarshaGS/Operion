package com.operion.platform.settings;

import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.StaleUpdateException;
import com.operion.common.persistence.PlatformTransactional;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;

/**
 * System-wide, module-grouped platform configuration. Effective value = stored value only
 * if the row exists, is enabled and its date (if any) has been reached; otherwise the
 * key's code default. The {@code isTrapDoor} flag is stored and returned but is not
 * editable through the API and has no behaviour yet.
 */
@Service
public class PlatformConfigurationService {

	/** One key with its metadata, effective value and the stored row fields (null when no row exists). */
	public record Item(PlatformConfigKey key, String effectiveValue, boolean overridden, String storedValue, boolean enabled,
			LocalDate dateValue, boolean trapDoor, Integer version, Instant lastModified) {
	}

	private final PlatformConfigurationRepository repository;
	private final AuditLogService auditLogService;
	private final ApplicationEventPublisher eventPublisher;

	public PlatformConfigurationService(PlatformConfigurationRepository repository, AuditLogService auditLogService,
			ApplicationEventPublisher eventPublisher) {
		this.repository = repository;
		this.auditLogService = auditLogService;
		this.eventPublisher = eventPublisher;
	}

	@PlatformTransactional(readOnly = true)
	public Map<PlatformConfigModule, List<Item>> list(Optional<PlatformConfigModule> module) {
		Map<PlatformConfigModule, List<Item>> grouped = new LinkedHashMap<>();
		for (PlatformConfigModule m : PlatformConfigModule.values()) {
			if (module.isPresent() && module.get() != m) {
				continue;
			}
			List<Item> items = new ArrayList<>();
			for (PlatformConfigKey key : PlatformConfigKey.values()) {
				if (key.module() == m) {
					items.add(toItem(key, repository.findByName(key.keyName()).orElse(null)));
				}
			}
			grouped.put(m, items);
		}
		return grouped;
	}

	@PlatformTransactional(readOnly = true)
	public boolean getBoolean(PlatformConfigKey key) {
		requireType(key, PlatformConfigType.BOOLEAN);
		return Boolean.parseBoolean(effective(key));
	}

	@PlatformTransactional(readOnly = true)
	public int getInt(PlatformConfigKey key) {
		requireType(key, PlatformConfigType.INTEGER);
		return Integer.parseInt(effective(key));
	}

	@PlatformTransactional(readOnly = true)
	public String getChoice(PlatformConfigKey key) {
		requireType(key, PlatformConfigType.CHOICE);
		return effective(key);
	}

	@PlatformTransactional
	public Item update(String name, String value, boolean enabled, LocalDate dateValue, Integer expectedVersion) {
		PlatformConfigKey key = PlatformConfigKey.find(name)
				.orElseThrow(() -> new IllegalArgumentException("Unknown configuration key"));
		String normalised = validate(key, value);
		PlatformConfiguration row = repository.findByName(name).orElse(null);
		Map<String, Object> before = null;
		if (row == null) {
			row = new PlatformConfiguration(key);
		} else {
			if (expectedVersion == null) {
				throw new InvalidRequestException("version is required when updating an existing configuration");
			}
			if (!expectedVersion.equals(row.getVersion())) {
				throw new StaleUpdateException("Configuration was changed by someone else - reload and try again");
			}
			before = snapshot(row);
		}
		row.change(normalised, enabled, dateValue);
		row = repository.saveAndFlush(row);
		auditLogService.record("PlatformConfiguration", row.getId(), "UPDATE", before, snapshot(row));
		eventPublisher.publishEvent(new PlatformConfigurationChangedEvent(name));
		return toItem(key, row);
	}

	private Map<String, Object> snapshot(PlatformConfiguration row) {
		Map<String, Object> map = new LinkedHashMap<>();
		map.put("name", row.getName());
		map.put("value", row.getValue());
		map.put("enabled", row.isEnabled());
		map.put("dateValue", row.getDateValue() == null ? null : row.getDateValue().toString());
		return map;
	}

	private String effective(PlatformConfigKey key) {
		return repository.findByName(key.keyName()).map(row -> effectiveOf(key, row)).orElse(key.defaultValue());
	}

	private String effectiveOf(PlatformConfigKey key, PlatformConfiguration row) {
		boolean active = row != null && row.isEnabled() && row.getValue() != null
				&& (row.getDateValue() == null || !row.getDateValue().isAfter(LocalDate.now()));
		return active ? row.getValue() : key.defaultValue();
	}

	private Item toItem(PlatformConfigKey key, PlatformConfiguration row) {
		String effective = effectiveOf(key, row);
		if (row == null) {
			return new Item(key, effective, false, null, false, null, false, null, null);
		}
		return new Item(key, effective, !effective.equals(key.defaultValue()) || (row.isEnabled() && row.getValue() != null),
				row.getValue(), row.isEnabled(), row.getDateValue(), row.isTrapDoor(), row.getVersion(), row.getLastModified());
	}

	private void requireType(PlatformConfigKey key, PlatformConfigType type) {
		if (key.type() != type) {
			throw new IllegalStateException("Configuration key is not of type " + type);
		}
	}

	private String validate(PlatformConfigKey key, String value) {
		if (value == null || value.isBlank()) {
			throw new InvalidRequestException("value is required");
		}
		String v = value.trim();
		switch (key.type()) {
			case BOOLEAN:
				if (!v.equalsIgnoreCase("true") && !v.equalsIgnoreCase("false")) {
					throw new InvalidRequestException("value must be true or false");
				}
				return v.toLowerCase(Locale.ROOT);
			case INTEGER:
				int parsed;
				try {
					parsed = Integer.parseInt(v);
				} catch (NumberFormatException e) {
					throw new InvalidRequestException("value must be a whole number");
				}
				if (parsed < key.min() || parsed > key.max()) {
					throw new InvalidRequestException("value must be between " + key.min() + " and " + key.max());
				}
				return Integer.toString(parsed);
			default:
				String upper = v.toUpperCase(Locale.ROOT);
				if (!key.allowedValues().contains(upper)) {
					throw new InvalidRequestException("value must be one of " + key.allowedValues());
				}
				return upper;
		}
	}
}
