package com.operion.finance;

import java.math.BigDecimal;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.audit.AuditLogService;
import com.operion.finance.FeeService.InstallmentInput;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.student.StudentEnrollment;
import com.operion.student.StudentEnrollmentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Applies (or previews) one fee for one class in its own transaction, so a failure in one class is rolled back on its
 * own and never undoes the others. Called only from {@link FeeApplyService}, which has already validated the request.
 */
@Service
public class FeeApplyClassWorker {

	public static final String NEW = "NEW";
	public static final String EXISTING = "EXISTING";
	public static final String CONFLICT = "CONFLICT";

	/** {@code studentIds} null means every current student of the class. */
	public record Command(Long academicYearId, Long schoolClassId, Long feeCategoryId, BigDecimal amount,
			List<InstallmentInput> installments, FeeAppliesTo appliesTo, List<Long> studentIds) {
	}

	public record Outcome(String classLabel, String status, int studentsToCharge, int alreadyCharged, String message) {
	}

	private final AcademicYearRepository academicYearRepository;
	private final SchoolClassRepository schoolClassRepository;
	private final FeeCategoryRepository feeCategoryRepository;
	private final FeeStructureGroupRepository feeStructureGroupRepository;
	private final FeeStructureRepository feeStructureRepository;
	private final StudentEnrollmentRepository studentEnrollmentRepository;
	private final StudentFeeAssignmentRepository studentFeeAssignmentRepository;
	private final FeeService feeService;
	private final FeeChargeService feeChargeService;
	private final AuditLogService auditLogService;

	public FeeApplyClassWorker(AcademicYearRepository academicYearRepository, SchoolClassRepository schoolClassRepository,
			FeeCategoryRepository feeCategoryRepository, FeeStructureGroupRepository feeStructureGroupRepository,
			FeeStructureRepository feeStructureRepository, StudentEnrollmentRepository studentEnrollmentRepository,
			StudentFeeAssignmentRepository studentFeeAssignmentRepository, FeeService feeService, FeeChargeService feeChargeService,
			AuditLogService auditLogService) {
		this.academicYearRepository = academicYearRepository;
		this.schoolClassRepository = schoolClassRepository;
		this.feeCategoryRepository = feeCategoryRepository;
		this.feeStructureGroupRepository = feeStructureGroupRepository;
		this.feeStructureRepository = feeStructureRepository;
		this.studentEnrollmentRepository = studentEnrollmentRepository;
		this.studentFeeAssignmentRepository = studentFeeAssignmentRepository;
		this.feeService = feeService;
		this.feeChargeService = feeChargeService;
		this.auditLogService = auditLogService;
	}

	@Transactional(readOnly = true)
	public String labelOf(Long schoolClassId) {
		return schoolClassRepository.findById(schoolClassId).map(SchoolClass::label).orElse("Class");
	}

	@Transactional(readOnly = true)
	public Outcome preview(Command command) {
		return run(command, false);
	}

	@Transactional
	public Outcome apply(Command command) {
		return run(command, true);
	}

	private Outcome run(Command command, boolean write) {
		AcademicYear year = academicYearRepository.findById(command.academicYearId()).orElseThrow();
		SchoolClass schoolClass = schoolClassRepository.findById(command.schoolClassId()).orElseThrow();
		FeeCategory category = feeCategoryRepository.findById(command.feeCategoryId()).orElseThrow();
		String label = schoolClass.label();

		List<FeeStructureGroup> groups = feeStructureGroupRepository.findByAcademicYearIdAndSchoolClassId(year.getId(), schoolClass.getId());
		FeeStructureGroup group = groups.stream().filter(g -> g.getStatus() == FeeStructureGroupStatus.ACTIVE).findFirst().orElse(null);
		if (group == null && !groups.isEmpty()) {
			return conflict(label, "This class's fee group is not active, so nothing was changed.");
		}
		FeeStructure line = null;
		if (group != null) {
			line = feeStructureRepository.findByFeeStructureGroupId(group.getId()).stream()
					.filter(l -> l.getFeeCategory().getId().equals(category.getId())).findFirst().orElse(null);
		}
		if (line != null) {
			if (write) {
				line = feeStructureRepository.findByIdForUpdate(line.getId()).orElse(line);
			}
			if (line.getStatus() != FeeStructureStatus.ACTIVE) {
				return conflict(label, "This class already has this fee, but it is not active, so nothing was changed.");
			}
			if (line.getAmount().compareTo(command.amount()) != 0) {
				return conflict(label, "This class already has this fee at a different amount, so nothing was changed.");
			}
		}

		// A hostel fee is only priced for the class: nobody is charged until they are given a bed.
		boolean priceOnly = category.getCategoryType().isServiceCharge();
		List<StudentEnrollment> targets = priceOnly ? List.of() : command.studentIds() == null
				? studentEnrollmentRepository.findCurrentOfActiveStudentsInClass(year.getId(), schoolClass.getId())
				: studentEnrollmentRepository.findCurrentOfActiveStudentsByIds(year.getId(), command.studentIds()).stream()
						.filter(e -> e.getSection().getSchoolClass().getId().equals(schoolClass.getId())).toList();
		Set<Long> charged = new HashSet<>();
		if (!targets.isEmpty()) {
			studentFeeAssignmentRepository.findActiveByCategoryAndEnrollmentIds(category.getId(), targets.stream().map(StudentEnrollment::getId).toList())
					.forEach(a -> charged.add(a.getStudentEnrollment().getId()));
		}
		List<StudentEnrollment> toCharge = targets.stream().filter(e -> !charged.contains(e.getId())).toList();
		int already = targets.size() - toCharge.size();
		String status = line == null ? NEW : EXISTING;
		if (!write) {
			return new Outcome(label, status, toCharge.size(), already, null);
		}

		if (group == null) {
			group = feeService.createFeeStructureGroup(label + " Fees " + year.getName(), year, schoolClass);
		}
		if (line == null) {
			PaymentFrequency frequency = command.installments().size() == 1 ? PaymentFrequency.ONE_SHOT : PaymentFrequency.MONTHLY;
			line = feeService.createFeeStructure(group, category, command.amount(), command.installments(), frequency, null);
			if (!priceOnly) {
				line.widenAppliesTo(command.appliesTo());
			}
		} else if (!priceOnly && command.appliesTo() != FeeAppliesTo.STUDENT && line.widenAppliesTo(command.appliesTo())) {
			feeStructureRepository.save(line);
		}
		List<FeeStructureInstallment> installments = feeChargeService.installmentsOf(line);
		for (StudentEnrollment enrollment : toCharge) {
			feeChargeService.assignAndInvoiceAll(enrollment, line, installments);
		}
		auditLogService.record("FeeStructure", line.getId(), "APPLIED", null,
				Map.of("appliesTo", command.appliesTo().name(), "studentsCharged", toCharge.size()));
		return new Outcome(label, status, toCharge.size(), already, null);
	}

	private static Outcome conflict(String label, String message) {
		return new Outcome(label, CONFLICT, 0, 0, message);
	}
}
