package com.operion.hr;

import java.time.LocalDate;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface LeaveCreditRepository extends JpaRepository<LeaveCredit, Long> {

	boolean existsByStaffProfileIdAndLeaveTypeIdAndCreditMonth(Long staffProfileId, Long leaveTypeId, LocalDate creditMonth);

	List<LeaveCredit> findByLeaveTypeIdAndCreditMonthGreaterThanEqual(Long leaveTypeId, LocalDate creditMonth);

	List<LeaveCredit> findByStaffProfileIdAndLeaveTypeIdAndAcademicYearIdOrderByCreditMonth(Long staffProfileId, Long leaveTypeId, Long academicYearId);
}
