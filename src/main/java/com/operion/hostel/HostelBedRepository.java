package com.operion.hostel;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface HostelBedRepository extends JpaRepository<HostelBed, Long> {

	/** Row locks that serialise allotting a bed against allotting, retiring or closing the same one. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT b FROM HostelBed b WHERE b.id = :id")
	Optional<HostelBed> findByIdForUpdate(@Param("id") Long id);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT b FROM HostelBed b WHERE b.room.id = :roomId ORDER BY b.id")
	List<HostelBed> lockByRoom(@Param("roomId") Long roomId);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT b FROM HostelBed b WHERE b.room.hostel.id = :hostelId ORDER BY b.id")
	List<HostelBed> lockByHostel(@Param("hostelId") Long hostelId);

	@Query("SELECT b FROM HostelBed b JOIN FETCH b.room WHERE b.room.hostel.id = :hostelId ORDER BY b.id")
	List<HostelBed> findByHostel(@Param("hostelId") Long hostelId);

	boolean existsByRoomIdAndLabelIgnoreCase(Long roomId, String label);

	/** [hostel id, usable beds]: active beds of active rooms. */
	@Query("""
			SELECT b.room.hostel.id, COUNT(b) FROM HostelBed b
			WHERE b.room.hostel.id IN :hostelIds AND b.status = com.operion.hostel.HostelBedStatus.ACTIVE
			  AND b.room.status = com.operion.hostel.HostelStatus.ACTIVE
			GROUP BY b.room.hostel.id
			""")
	List<Object[]> countUsableByHostel(@Param("hostelIds") Collection<Long> hostelIds);
}
