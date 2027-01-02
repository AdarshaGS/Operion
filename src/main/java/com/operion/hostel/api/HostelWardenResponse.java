package com.operion.hostel.api;

import java.time.LocalDate;

import com.operion.hostel.HostelWarden;

public record HostelWardenResponse(Long id, Long hostelId, Long staffProfileId, String staffName, String role, LocalDate fromDate,
		LocalDate toDate) {

	static HostelWardenResponse from(HostelWarden warden) {
		return new HostelWardenResponse(warden.getId(), warden.getHostel().getId(), warden.getStaffProfile().getId(),
				HostelNames.of(warden.getStaffProfile().getPerson()), warden.getRole().name(), warden.getFromDate(), warden.getToDate());
	}
}
