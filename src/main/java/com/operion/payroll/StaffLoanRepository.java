package com.operion.payroll;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface StaffLoanRepository extends JpaRepository<StaffLoan, Long> {

	List<StaffLoan> findAllByOrderByIdDesc();

	List<StaffLoan> findByStatusOrderByIdDesc(StaffLoanStatus status);

	List<StaffLoan> findByStaffProfileIdOrderByIdDesc(Long staffProfileId);

	List<StaffLoan> findByStaffProfileIdAndStatusOrderByIdDesc(Long staffProfileId, StaffLoanStatus status);

	List<StaffLoan> findByStaffProfileIdAndStatusOrderByIdAsc(Long staffProfileId, StaffLoanStatus status);
}
