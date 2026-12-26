package com.operion.finance;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface RefundRepository extends JpaRepository<Refund, Long> {

	List<Refund> findByPaymentId(Long paymentId);

	/** One student's refunds, oldest first. Tenant-scoped like every query on a TenantScopedEntity. */
	List<Refund> findByInvoice_StudentFeeAssignment_StudentEnrollmentIdOrderByRefundDateAscIdAsc(Long studentEnrollmentId);
}
