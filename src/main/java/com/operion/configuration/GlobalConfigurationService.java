package com.operion.configuration;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GlobalConfigurationService {

	/** A setting as shown on the settings page: its registry entry plus this organisation's value. */
	public record Item(GlobalConfigKey key, String value, Instant updatedAt) {
	}

	private final GlobalConfigurationRepository repository;
	private final AuditLogService auditLogService;

	public GlobalConfigurationService(GlobalConfigurationRepository repository, AuditLogService auditLogService) {
		this.repository = repository;
		this.auditLogService = auditLogService;
	}

	@Transactional(readOnly = true)
	public List<Item> list() {
		Map<String, GlobalConfiguration> rows = repository.findAll().stream()
				.collect(Collectors.toMap(GlobalConfiguration::getConfigKey, Function.identity(), (a, b) -> a));
		return Arrays.stream(GlobalConfigKey.values()).map(key -> toItem(key, rows.get(key.name()))).toList();
	}

	@Transactional(readOnly = true)
	public boolean isEnabled(GlobalConfigKey key) {
		return Boolean.parseBoolean(repository.findByConfigKey(key.name()).map(GlobalConfiguration::getConfigValue)
				.orElse(key.defaultValue()));
	}

	/** Unknown key is a 404 (IllegalArgumentException); a value the key's type does not accept is a 400. */
	@Transactional
	public Item update(String keyName, String value) {
		GlobalConfigKey key = Arrays.stream(GlobalConfigKey.values()).filter(k -> k.name().equals(keyName)).findFirst()
				.orElseThrow(() -> new IllegalArgumentException("Unknown configuration " + keyName));
		String normalised = normalise(key, value);
		GlobalConfiguration row = repository.findByConfigKey(key.name()).orElse(null);
		String before = row == null ? key.defaultValue() : row.getConfigValue();
		if (row == null) {
			row = new GlobalConfiguration(key.module(), key.name(), normalised);
		}
		else {
			row.changeValue(normalised);
		}
		GlobalConfiguration saved = repository.save(row);
		auditLogService.record("GlobalConfiguration", saved.getId(), "UPDATE",
				Map.of("key", key.name(), "value", before), Map.of("key", key.name(), "value", normalised));
		return toItem(key, saved);
	}

	private static String normalise(GlobalConfigKey key, String value) {
		if (key.type() == GlobalConfigType.BOOLEAN) {
			if ("true".equals(value) || "false".equals(value)) {
				return value;
			}
			throw new InvalidRequestException(key.label() + " must be \"true\" or \"false\"");
		}
		throw new InvalidRequestException("Unsupported configuration type");
	}

	private static Item toItem(GlobalConfigKey key, GlobalConfiguration row) {
		return new Item(key, row == null ? key.defaultValue() : row.getConfigValue(), row == null ? null : row.getUpdatedAt());
	}
}
