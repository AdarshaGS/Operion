package com.operion.hostel.api;

import java.util.List;

import com.operion.hostel.HostelRoom;

public record HostelRoomResponse(Long id, Long hostelId, String floor, String roomNumber, String roomType, String status,
		List<HostelBedResponse> beds) {

	static HostelRoomResponse from(HostelRoom room, List<HostelBedResponse> beds) {
		return new HostelRoomResponse(room.getId(), room.getHostel().getId(), room.getFloor(), room.getRoomNumber(), room.getRoomType(),
				room.getStatus().name(), beds);
	}
}
