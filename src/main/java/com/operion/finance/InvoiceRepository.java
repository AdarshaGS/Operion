package com.operion.finance;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Collection;
import java.util.Optional;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface InvoiceRepository extends JpaRepository<Invoice, Long> {

	/** Row lock for every balance-changing write (payment, bounce, refund, adjustment, waiver) -
	 * without it two counter clerks paying the same invoice both pass applyPayment's
	 * outstanding-balance guard against the same stale amountPaid and one update is lost. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select i from Invoice i where i.id = :id")
	Optional<Invoice> findByIdForUpdate(@Param("id") Long id);

	Optional<Invoice> findByStudentFeeAssignmentIdAndFeeStructureInstallmentId(Long studentFeeAssignmentId, Long feeStructureInstallmentId);

	List<Invoice> findByStudentFeeAssignmentId(Long studentFeeAssignmentId);

	List<Invoice> findByStudentFeeAssignment_StudentEnrollmentId(Long studentEnrollmentId);

	boolean existsByStudentFeeAssignmentId(Long studentFeeAssignmentId);

	@Query("SELECT COALESCE(SUM(i.totalAmount), 0) FROM Invoice i")
	BigDecimal sumTotalAmount();

	@Query("SELECT COALESCE(SUM(i.amountPaid), 0) FROM Invoice i")
	BigDecimal sumAmountPaid();

	/** Dashboard fee-collection chart - total invoiced per due date from a start date onwards.
	 * Invoices carry no issue date, so due date is the month they're attributed to. */
	@Query("SELECT i.dueDate, SUM(i.totalAmount) FROM Invoice i WHERE i.dueDate >= :fromDate AND i.dueDate <= :toDate GROUP BY i.dueDate")
	List<Object[]> sumTotalAmountByDueDateBetween(@Param("fromDate") LocalDate fromDate, @Param("toDate") LocalDate toDate);

	long countByStatusNotAndDueDateBefore(InvoiceStatus status, LocalDate dueDate);

	/** The demand view (#237) - every not-fully-paid invoice past its due date, optionally
	 * narrowed to one class or one student enrollment. "Not fully paid" is amountPaid <
	 * totalAmount rather than a status check, so it stays correct regardless of how the
	 * outstanding balance moved (payment, bounce, refund, adjustment, or waiver). */
	@Query("SELECT i FROM Invoice i WHERE i.amountPaid < i.totalAmount AND i.dueDate < :asOf "
			+ "AND (:schoolClassId IS NULL OR i.studentFeeAssignment.studentEnrollment.section.schoolClass.id = :schoolClassId) "
			+ "AND (:studentEnrollmentId IS NULL OR i.studentFeeAssignment.studentEnrollment.id = :studentEnrollmentId) "
			+ "ORDER BY i.dueDate ASC")
	List<Invoice> findOverdue(
			@Param("asOf") LocalDate asOf, @Param("schoolClassId") Long schoolClassId, @Param("studentEnrollmentId") Long studentEnrollmentId);

	/** Feeds OverdueInvoiceReminderScheduler (#165) - every overdue invoice that hasn't had
	 * its one-time automatic reminder sent yet. */
	@Query("SELECT i FROM Invoice i WHERE i.amountPaid < i.totalAmount AND i.dueDate < :asOf AND i.overdueReminderSentAt IS NULL")
	List<Invoice> findOverdueWithoutReminder(@Param("asOf") LocalDate asOf);

	/** The Fees page rollup - every invoice (optionally one academic year and one campus), with the graph the
	 * overview walks fetched up front so aggregating thousands of rows doesn't fan out into lazy loads. */
	@Query("SELECT i FROM Invoice i JOIN FETCH i.studentFeeAssignment a JOIN FETCH a.studentEnrollment e JOIN FETCH e.student s JOIN FETCH s.person "
			+ "JOIN FETCH e.section sec JOIN FETCH sec.schoolClass sc JOIN FETCH a.feeStructure fs JOIN FETCH fs.feeCategory "
			+ "WHERE (:academicYearId IS NULL OR i.academicYear.id = :academicYearId) AND (:campusId IS NULL OR sc.campus.id = :campusId)")
	List<Invoice> findForOverview(@Param("academicYearId") Long academicYearId, @Param("campusId") Long campusId);

	/** Admission invoices of one enrollment, locking reads in id order - the clearance recalculation must see the
	 * latest committed amounts of every sibling invoice, which a plain read under REPEATABLE READ would not. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT i FROM Invoice i WHERE i.studentFeeAssignment.studentEnrollment.id = :studentEnrollmentId "
			+ "AND i.admissionInvoice = true ORDER BY i.id")
	List<Invoice> findAdmissionInvoicesForUpdate(@Param("studentEnrollmentId") Long studentEnrollmentId);

	/** Plain-read form of the above, for the clearance read endpoint. */
	@Query("SELECT i FROM Invoice i WHERE i.studentFeeAssignment.studentEnrollment.id = :studentEnrollmentId "
			+ "AND i.admissionInvoice = true ORDER BY i.id")
	List<Invoice> findAdmissionInvoices(@Param("studentEnrollmentId") Long studentEnrollmentId);

	/** Which enrollments the admission invoices among the given ids belong to - read first so the enrollments can be
	 * locked before the invoices (ids never change, so a plain read is safe). */
	@Query("SELECT DISTINCT i.studentFeeAssignment.studentEnrollment.id FROM Invoice i "
			+ "WHERE i.id IN :invoiceIds AND i.admissionInvoice = true")
	List<Long> findAdmissionEnrollmentIdsByInvoiceIds(@Param("invoiceIds") Collection<Long> invoiceIds);
}
