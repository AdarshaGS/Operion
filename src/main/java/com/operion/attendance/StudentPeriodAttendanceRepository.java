package com.operion.attendance;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface StudentPeriodAttendanceRepository extends JpaRepository<StudentPeriodAttendance, Long> {

	List<StudentPeriodAttendance> findByRegisterId(Long registerId);

	List<StudentPeriodAttendance> findByRegisterIdIn(Collection<Long> registerIds);
}
