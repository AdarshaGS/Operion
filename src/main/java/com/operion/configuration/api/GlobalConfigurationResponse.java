package com.operion.configuration.api;

import java.time.Instant;

import com.operion.configuration.GlobalConfigurationService;

public record GlobalConfigurationResponse(String key, String label, String description, String module, String type,
		String value, String defaultValue, Instant updatedAt) {

	static GlobalConfigurationResponse from(GlobalConfigurationService.Item item) {
		return new GlobalConfigurationResponse(item.key().name(), item.key().label(), item.key().description(),
				item.key().module(), item.key().type().name(), item.value(), item.key().defaultValue(), item.updatedAt());
	}
}
