package com.operion.configuration;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** One override of a {@link GlobalConfigKey} for the current organisation. */
@Getter
@Entity
@Table(name = "global_configurations")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class GlobalConfiguration extends TenantScopedEntity {

	/** The module the setting belongs to, copied from {@link GlobalConfigKey#module()} when the row is created. */
	@Column(name = "module", nullable = false, length = 50)
	private String module;

	@Column(name = "config_key", nullable = false, length = 100)
	private String configKey;

	@Column(name = "config_value", nullable = false, length = 500)
	private String configValue;

	public GlobalConfiguration(String module, String configKey, String configValue) {
		this.module = module;
		this.configKey = configKey;
		this.configValue = configValue;
	}

	public void changeValue(String configValue) {
		this.configValue = configValue;
	}
}
