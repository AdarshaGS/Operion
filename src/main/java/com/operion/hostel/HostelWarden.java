package com.operion.hostel;

import java.time.LocalDate;

import com.operion.common.TenantScopedEntity;
import com.operion.hr.StaffProfile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** Who looks after a hostel, and when. Decides which hostels a person without HOSTEL_SETUP can see (HostelAccess). */
@Getter
@Entity
@Table(name = "hostel_wardens")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class HostelWarden extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "hostel_id")
	private Hostel hostel;

	@ManyToOne(optional = false)
	@JoinColumn(name = "staff_profile_id")
	private StaffProfile staffProfile;

	@Enumerated(EnumType.STRING)
	@Column(name = "warden_role", nullable = false, length = 20)
	private HostelWardenRole role;

	@Column(name = "from_date", nullable = false)
	private LocalDate fromDate;

	/** Nullable - the last day on duty; null while it is open-ended. */
	@Column(name = "to_date")
	private LocalDate toDate;

	public HostelWarden(Hostel hostel, StaffProfile staffProfile, HostelWardenRole role, LocalDate fromDate) {
		this.hostel = hostel;
		this.staffProfile = staffProfile;
		this.role = role;
		this.fromDate = fromDate;
	}

	void end(LocalDate toDate) {
		if (this.toDate != null) {
			throw new IllegalStateException("This warden's duty has already been ended");
		}
		this.toDate = toDate;
	}
}
