package com.operion.hostel;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface HostelRepository extends JpaRepository<Hostel, Long> {

	List<Hostel> findAllByOrderByNameAsc();

	boolean existsByCampusIdAndNameIgnoreCase(Long campusId, String name);
}
