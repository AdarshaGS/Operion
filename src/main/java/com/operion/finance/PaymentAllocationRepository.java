package com.operion.finance;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PaymentAllocationRepository extends JpaRepository<PaymentAllocation, Long> {

	List<PaymentAllocation> findByPaymentId(Long paymentId);

	/** Ids only: loading the allocations would also load their invoices, which then keep the values read before the lock. */
	@Query("select a.invoice.id from PaymentAllocation a where a.payment.id = :paymentId order by a.invoice.id")
	List<Long> findInvoiceIdsByPaymentId(@Param("paymentId") Long paymentId);

	List<PaymentAllocation> findByInvoiceId(Long invoiceId);

	/** Payment carries no student/enrollment FK of its own (a single payment can cover
	 * several invoices) - this is the join back to a student's payment history (#133). */
	List<PaymentAllocation> findByInvoice_StudentFeeAssignment_StudentEnrollmentId(Long studentEnrollmentId);

	/** Every allocation to any of the student's invoices, across all their enrollments (years). */
	List<PaymentAllocation> findByInvoice_StudentFeeAssignment_StudentEnrollment_Student_Id(Long studentId);
}
