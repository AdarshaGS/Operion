package com.operion.platform.settings;

import com.operion.common.persistence.PlatformPlane;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.time.LocalDate;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * One row per overridden {@link PlatformConfigKey}; a missing row means the key's code
 * default. Deliberately not a BaseEntity: the table keeps the shape of the school
 * configuration table. {@code isTrapDoor} is stored and returned but has no behaviour yet.
 */
@Getter
@Entity
@Table(name = "platform_configurations")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@PlatformPlane
public class PlatformConfiguration {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "module", nullable = false, length = 50)
	private String module;

	@Column(name = "name", nullable = false, length = 100, updatable = false)
	private String name;

	@Column(name = "\"value\"", columnDefinition = "text")
	private String value;

	@Column(name = "date_value")
	private LocalDate dateValue;

	@Column(name = "enabled", nullable = false)
	private boolean enabled;

	@Column(name = "is_trap_door", nullable = false)
	private boolean trapDoor;

	@Column(name = "description", length = 300)
	private String description;

	@Version
	@Column(name = "version", nullable = false)
	private Integer version;

	@Column(name = "lastmodified_date")
	private Instant lastModified;

	PlatformConfiguration(PlatformConfigKey key) {
		this.module = key.module().name();
		this.name = key.keyName();
		this.description = key.description();
	}

	void change(String value, boolean enabled, LocalDate dateValue) {
		this.value = value;
		this.enabled = enabled;
		this.dateValue = dateValue;
	}

	@PrePersist
	@PreUpdate
	void touch() {
		this.lastModified = Instant.now();
	}
}
