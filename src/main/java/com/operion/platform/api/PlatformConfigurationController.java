package com.operion.platform.api;

import com.operion.common.InvalidRequestException;
import com.operion.platform.settings.PlatformConfigKey;
import com.operion.platform.settings.PlatformConfigModule;
import com.operion.platform.settings.PlatformConfigurationService;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Platform-admin configuration endpoints (the /api/v1/platform/** namespace is platform-admin only, like PlatformSettingsController). */
@RestController
public class PlatformConfigurationController {

	public record UpdatePlatformConfigurationRequest(String value, Boolean enabled, LocalDate dateValue, Integer version) {
	}

	public record ConfigurationItemResponse(String name, String module, String type, String description, String defaultValue,
			Integer min, Integer max, List<String> allowedValues, String effectiveValue, String value, boolean enabled,
			LocalDate dateValue, boolean trapDoor, Integer version, Instant lastModified, String label) {

		static ConfigurationItemResponse from(PlatformConfigurationService.Item i) {
			PlatformConfigKey k = i.key();
			boolean numeric = k.type() == com.operion.platform.settings.PlatformConfigType.INTEGER;
			return new ConfigurationItemResponse(k.keyName(), k.module().name(), k.type().name(), k.description(),
					k.defaultValue(), numeric ? k.min() : null, numeric ? k.max() : null, k.allowedValues(),
					i.effectiveValue(), i.storedValue(), i.enabled(), i.dateValue(), i.trapDoor(), i.version(), i.lastModified(), k.label());
		}
	}

	public record ConfigurationGroupResponse(String module, String label, List<ConfigurationItemResponse> items) {
	}

	private final PlatformConfigurationService service;

	public PlatformConfigurationController(PlatformConfigurationService service) {
		this.service = service;
	}

	@GetMapping("/api/v1/platform/configurations")
	public List<ConfigurationGroupResponse> list(@RequestParam(required = false) String module) {
		Optional<PlatformConfigModule> filter = Optional.empty();
		if (module != null && !module.isBlank()) {
			try {
				filter = Optional.of(PlatformConfigModule.valueOf(module.trim().toUpperCase(Locale.ROOT)));
			} catch (IllegalArgumentException e) {
				throw new InvalidRequestException("Unknown module");
			}
		}
		List<ConfigurationGroupResponse> groups = new ArrayList<>();
		service.list(filter).forEach((m, items) -> groups.add(new ConfigurationGroupResponse(m.name(), m.label(),
				items.stream().map(ConfigurationItemResponse::from).toList())));
		return groups;
	}

	@PutMapping("/api/v1/platform/configurations/{name}")
	public ConfigurationItemResponse update(@PathVariable String name, @RequestBody UpdatePlatformConfigurationRequest request) {
		return ConfigurationItemResponse.from(service.update(name, request.value(),
				request.enabled() != null && request.enabled(), request.dateValue(), request.version()));
	}
}
