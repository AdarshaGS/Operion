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

/** A room. Its capacity is the number of ACTIVE beds, never stored, so the two cannot disagree. */
@Getter
@Entity
@Table(name = "hostel_rooms", uniqueConstraints = {
		@UniqueConstraint(name = "uq_hostel_rooms_number", columnNames = { "hostel_id", "room_number" }) })
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class HostelRoom extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "hostel_id")
	private Hostel hostel;

	/** Nullable - a single-storey hostel has no floors to name. */
	@Column(name = "floor_name", length = 50)
	private String floor;

	@Column(name = "room_number", nullable = false, length = 30)
	private String roomNumber;

	/** Nullable - the school's own label, e.g. "Two-sharing AC". */
	@Column(name = "room_type", length = 50)
	private String roomType;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private HostelStatus status;

	public HostelRoom(Hostel hostel, String floor, String roomNumber, String roomType) {
		this.hostel = hostel;
		this.floor = floor;
		this.roomNumber = roomNumber;
		this.roomType = roomType;
		this.status = HostelStatus.ACTIVE;
	}

	void describe(String floor, String roomNumber, String roomType) {
		this.floor = floor;
		this.roomNumber = roomNumber;
		this.roomType = roomType;
	}

	void changeStatus(HostelStatus status) {
		this.status = status;
	}
}
