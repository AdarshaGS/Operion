package com.operion.hostel.api;

import com.operion.hostel.HostelBed;
import com.operion.hostel.HostelStay;

public record HostelBedResponse(Long id, String label, String status, Long stayId, Long studentId, String studentName) {

	/** stay is the bed's active stay, null when it is free. */
	static HostelBedResponse from(HostelBed bed, HostelStay stay) {
		return new HostelBedResponse(bed.getId(), bed.getLabel(), bed.getStatus().name(), stay == null ? null : stay.getId(),
				stay == null ? null : stay.getStudent().getId(), stay == null ? null : HostelNames.of(stay.getStudent().getPerson()));
	}
}
