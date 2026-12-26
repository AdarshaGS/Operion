package com.operion.hr;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface LeaveTypeRepository extends JpaRepository<LeaveType, Long> {

	List<LeaveType> findByStatus(LeaveTypeStatus status);

	Optional<LeaveType> findByCodeIgnoreCaseAndStatus(String code, LeaveTypeStatus status);
}
