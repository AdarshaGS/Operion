package com.operion.hostel;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface HostelRoomRepository extends JpaRepository<HostelRoom, Long> {

	List<HostelRoom> findByHostelId(Long hostelId);

	boolean existsByHostelIdAndRoomNumberIgnoreCase(Long hostelId, String roomNumber);
}
