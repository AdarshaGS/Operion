package com.operion.hostel.api;

import com.operion.hostel.Hostel;

public record HostelResponse(Long id, Long campusId, String campusName, String name, String genderPolicy, String status,
		long bedCount, long occupiedBeds) {

	static HostelResponse from(Hostel hostel, long bedCount, long occupiedBeds) {
		return new HostelResponse(hostel.getId(), hostel.getCampus().getId(), hostel.getCampus().getName(), hostel.getName(),
				hostel.getGenderPolicy().name(), hostel.getStatus().name(), bedCount, occupiedBeds);
	}
}
