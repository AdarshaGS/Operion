package com.operion.payroll;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface StaffLoanRecoveryRepository extends JpaRepository<StaffLoanRecovery, Long> {

	List<StaffLoanRecovery> findByLoanIdOrderByRecoveryMonthAscIdAsc(Long loanId);

	List<StaffLoanRecovery> findByPayrollRunId(Long payrollRunId);
}
