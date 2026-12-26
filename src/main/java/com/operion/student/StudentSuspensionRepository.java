package com.operion.student;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface StudentSuspensionRepository extends JpaRepository<StudentSuspension, Long> {

	List<StudentSuspension> findByStudentIdOrderByFromDateDesc(Long studentId);

	/** Records that could cover the date: started on/before it. The caller filters on the effective end. */
	List<StudentSuspension> findByStudentIdInAndFromDateLessThanEqual(Collection<Long> studentIds, LocalDate date);
}
