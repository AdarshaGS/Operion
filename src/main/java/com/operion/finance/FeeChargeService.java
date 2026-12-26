package com.operion.finance;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

import com.operion.academic.SchoolClass;
import com.operion.organisation.AcademicYear;
import com.operion.student.StudentEnrollment;
import org.springframework.stereotype.Service;

/**
 * The charging steps shared by the apply-fee flow and the admission workflow: which fee lines follow a class's
 * students, whether an enrollment already carries a fee category, and assigning + invoicing a line. It opens no
 * transaction of its own - it runs inside the caller's, so a failure leaves nothing half-charged.
 */
@Service
public class FeeChargeService {

	private final FeeService feeService;
	private final FeeStructureGroupRepository feeStructureGroupRepository;
	private final FeeStructureRepository feeStructureRepository;
	private final FeeStructureInstallmentRepository feeStructureInstallmentRepository;
	private final StudentFeeAssignmentRepository studentFeeAssignmentRepository;
	private final InvoiceRepository invoiceRepository;

	public FeeChargeService(FeeService feeService, FeeStructureGroupRepository feeStructureGroupRepository,
			FeeStructureRepository feeStructureRepository, FeeStructureInstallmentRepository feeStructureInstallmentRepository,
			StudentFeeAssignmentRepository studentFeeAssignmentRepository, InvoiceRepository invoiceRepository) {
		this.feeService = feeService;
		this.feeStructureGroupRepository = feeStructureGroupRepository;
		this.feeStructureRepository = feeStructureRepository;
		this.feeStructureInstallmentRepository = feeStructureInstallmentRepository;
		this.studentFeeAssignmentRepository = studentFeeAssignmentRepository;
		this.invoiceRepository = invoiceRepository;
	}

	/**
	 * Active EVERYONE/CLASS lines, in id order, of the class and year's active groups whose category is active and
	 * not a transport category - the lines every current and future student of the class is charged.
	 */
	public List<FeeStructure> classWideLines(AcademicYear academicYear, SchoolClass schoolClass) {
		List<FeeStructure> lines = new ArrayList<>();
		for (FeeStructureGroup group : feeStructureGroupRepository.findByAcademicYearIdAndSchoolClassId(academicYear.getId(), schoolClass.getId())) {
			if (group.getStatus() != FeeStructureGroupStatus.ACTIVE) {
				continue;
			}
			for (FeeStructure line : feeStructureRepository.findByFeeStructureGroupId(group.getId())) {
				FeeCategory category = line.getFeeCategory();
				if (line.getStatus() == FeeStructureStatus.ACTIVE && line.followsJoiners()
						&& category.getCategoryType() != FeeCategoryType.TRANSPORT && category.getStatus() == FeeCategoryStatus.ACTIVE) {
					lines.add(line);
				}
			}
		}
		lines.sort(Comparator.comparing(FeeStructure::getId));
		return lines;
	}

	/** True when the enrollment holds an ACTIVE assignment for the line's fee category, from any structure. */
	public boolean hasCategoryAssignment(StudentEnrollment enrollment, FeeStructure line) {
		return studentFeeAssignmentRepository.existsByStudentEnrollmentIdAndStatusAndFeeStructure_FeeCategory_Id(
				enrollment.getId(), StudentFeeAssignmentStatus.ACTIVE, line.getFeeCategory().getId());
	}

	/** The line's instalments in number order - load once per line and pass to {@link #assignAndInvoiceAll}. */
	public List<FeeStructureInstallment> installmentsOf(FeeStructure line) {
		return feeStructureInstallmentRepository.findByFeeStructureIdOrderByInstallmentNumber(line.getId());
	}

	/** Assigns the line to the enrollment and invoices every instalment (none flagged as an admission invoice). */
	public StudentFeeAssignment assignAndInvoiceAll(StudentEnrollment enrollment, FeeStructure line, List<FeeStructureInstallment> installments) {
		StudentFeeAssignment assignment = feeService.assignFee(enrollment, line, null, null, null);
		invoiceMissing(assignment, installments);
		return assignment;
	}

	/** Invoices each instalment the assignment has no invoice for yet (never flagged as an admission invoice). */
	public void invoiceMissing(StudentFeeAssignment assignment, List<FeeStructureInstallment> installments) {
		for (FeeStructureInstallment installment : installments) {
			if (invoiceRepository.findByStudentFeeAssignmentIdAndFeeStructureInstallmentId(assignment.getId(), installment.getId()).isEmpty()) {
				feeService.generateInvoice(assignment, installment, false);
			}
		}
	}
}
