package com.operion.hostel;

import com.operion.common.TenantScopedEntity;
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

/** One bed. Whether it is taken is read from its active HostelStay, not stored here. */
@Getter
@Entity
@Table(name = "hostel_beds", uniqueConstraints = {
		@UniqueConstraint(name = "uq_hostel_beds_label", columnNames = { "hostel_room_id", "label" }) })
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class HostelBed extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "hostel_room_id")
	private HostelRoom room;

	@Column(nullable = false, length = 30)
	private String label;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private HostelBedStatus status;

	public HostelBed(HostelRoom room, String label) {
		this.room = room;
		this.label = label;
		this.status = HostelBedStatus.ACTIVE;
	}

	void changeStatus(HostelBedStatus status) {
		this.status = status;
	}
}
