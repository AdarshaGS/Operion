package com.operion.attendance;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface PeriodAttendanceRegisterRepository extends JpaRepository<PeriodAttendanceRegister, Long> {

	Optional<PeriodAttendanceRegister> findBySectionIdAndAttendanceDateAndPeriodId(Long sectionId, LocalDate date, Long periodId);

	List<PeriodAttendanceRegister> findBySectionIdAndAttendanceDate(Long sectionId, LocalDate date);

	List<PeriodAttendanceRegister> findBySectionIdAndAttendanceDateBetweenAndStatus(
			Long sectionId, LocalDate from, LocalDate to, PeriodRegisterStatus status);
}
