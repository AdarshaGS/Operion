package com.operion.hostel;

import com.operion.common.TenantScopedEntity;
import com.operion.organisation.Campus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** A hostel building (or wing) on one campus. Only students of that campus can stay in it. */
@Getter
@Entity
@Table(name = "hostels", uniqueConstraints = {
		@UniqueConstraint(name = "uq_hostels_campus_name", columnNames = { "organisation_id", "campus_id", "name" }) })
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Hostel extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "campus_id")
	private Campus campus;

	@Column(nullable = false, length = 100)
	private String name;

	@Enumerated(EnumType.STRING)
	@Column(name = "gender_policy", nullable = false, length = 20)
	private HostelGenderPolicy genderPolicy;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private HostelStatus status;

	public Hostel(Campus campus, String name, HostelGenderPolicy genderPolicy) {
		this.campus = campus;
		this.name = name;
		this.genderPolicy = genderPolicy;
		this.status = HostelStatus.ACTIVE;
	}

	void describe(String name, HostelGenderPolicy genderPolicy) {
		this.name = name;
		this.genderPolicy = genderPolicy;
	}

	void changeStatus(HostelStatus status) {
		this.status = status;
	}
}
