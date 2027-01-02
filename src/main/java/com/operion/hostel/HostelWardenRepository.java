package com.operion.hostel;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface HostelWardenRepository extends JpaRepository<HostelWarden, Long> {

	List<HostelWarden> findByHostelIdOrderByFromDateDesc(Long hostelId);

	/** True when the person is already on duty there on or after the given day. */
	@Query("SELECT COUNT(w) > 0 FROM HostelWarden w WHERE w.hostel.id = :hostelId AND w.staffProfile.id = :staffProfileId "
			+ "AND (w.toDate IS NULL OR w.toDate >= :from)")
	boolean existsOnDutyFrom(@Param("hostelId") Long hostelId, @Param("staffProfileId") Long staffProfileId, @Param("from") LocalDate from);

	/** The hostels a signed-in user looks after on the given day. */
	@Query("""
			SELECT DISTINCT w.hostel.id FROM HostelWarden w
			WHERE w.fromDate <= :on AND (w.toDate IS NULL OR w.toDate >= :on)
			  AND w.staffProfile.status IN (com.operion.hr.StaffProfileStatus.ACTIVE, com.operion.hr.StaffProfileStatus.ON_LEAVE)
			  AND EXISTS (SELECT 1 FROM OrganisationMembership m WHERE m.user.id = :userId
			    AND m.person = w.staffProfile.person AND m.status = com.operion.authorization.MembershipStatus.ACTIVE)
			""")
	Set<Long> findHostelIdsLookedAfterBy(@Param("userId") Long userId, @Param("on") LocalDate on);
}
