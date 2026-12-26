package com.operion.organisation;

import java.time.Instant;

import com.operion.common.persistence.PlatformPlane;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Platform-side record of where one organisation's school data lives. No row means the
 * platform default mode applies. The password is stored encrypted (never plain text).
 */
@Getter
@Entity
@Table(name = "organisation_database")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@PlatformPlane
public class OrganisationDatabase {

	@Id
	@Column(name = "organisation_id")
	private Long organisationId;

	@Setter
	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private DatabaseMode mode;

	@Setter
	@Column(name = "jdbc_url", length = 500)
	private String jdbcUrl;

	@Setter
	@Column(length = 100)
	private String username;

	@Setter
	@Column(name = "password_enc", columnDefinition = "text")
	private String passwordEnc;

	@Setter
	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private DatabaseStatus status;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	public OrganisationDatabase(Long organisationId, DatabaseMode mode, DatabaseStatus status) {
		this.organisationId = organisationId;
		this.mode = mode;
		this.status = status;
	}

	@PrePersist
	void onCreate() {
		createdAt = Instant.now();
		updatedAt = createdAt;
	}

	@PreUpdate
	void onUpdate() {
		updatedAt = Instant.now();
	}
}
