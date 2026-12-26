package com.operion.configuration.api;

import java.util.List;

import com.operion.authorization.RequirePermission;
import com.operion.configuration.GlobalConfigurationService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/settings/global-configurations")
public class GlobalConfigurationController {

	private final GlobalConfigurationService service;

	public GlobalConfigurationController(GlobalConfigurationService service) {
		this.service = service;
	}

	@GetMapping
	@RequirePermission("ORGANISATION_MANAGE")
	public List<GlobalConfigurationResponse> list() {
		return service.list().stream().map(GlobalConfigurationResponse::from).toList();
	}

	@PutMapping("/{key}")
	@RequirePermission("ORGANISATION_MANAGE")
	public GlobalConfigurationResponse update(@PathVariable String key,
			@Valid @RequestBody UpdateGlobalConfigurationRequest request) {
		return GlobalConfigurationResponse.from(service.update(key, request.value()));
	}
}
