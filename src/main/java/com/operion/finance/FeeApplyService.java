package com.operion.finance;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.academic.SchoolClassStatus;
import com.operion.common.InvalidRequestException;
import com.operion.finance.FeeApplyClassWorker.Command;
import com.operion.finance.FeeApplyClassWorker.Outcome;
import com.operion.finance.FeeService.InstallmentInput;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.student.StudentEnrollment;
import com.operion.student.StudentEnrollmentRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * "Add a fee" for EVERYONE, chosen CLASSes or chosen STUDENTs. Deliberately not transactional: it validates the whole
 * request, then hands each class to {@link FeeApplyClassWorker} (one transaction per class), so one class failing is
 * reported as FAILED and the others still stand. Every id is resolved through tenant-scoped repositories.
 */
@Service
public class FeeApplyService {

	public static final String FAILED = "FAILED";
	private static final int MAX_INSTALLMENTS = 24;
	private static final int MAX_PICKED = 500;
	private static final Logger log = LoggerFactory.getLogger(FeeApplyService.class);

	/** With a {@code campusId}, nobody outside that campus can be charged, whichever scope is used; null means all campuses. */
	public record ApplyRequest(Long academicYearId, Long feeCategoryId, BigDecimal amount, List<InstallmentInput> installments,
			String appliesTo, List<Long> schoolClassIds, List<Long> studentIds, boolean dryRun, Long campusId) {
	}

	public record ClassResult(Long schoolClassId, String classLabel, String status, int studentsToCharge, int alreadyCharged, String message) {
	}

	public record ApplyResult(boolean dryRun, int studentsToCharge, int alreadyCharged, BigDecimal totalAmount, List<ClassResult> classes) {
	}

	private final AcademicYearRepository academicYearRepository;
	private final SchoolClassRepository schoolClassRepository;
	private final FeeCategoryRepository feeCategoryRepository;
	private final StudentEnrollmentRepository studentEnrollmentRepository;
	private final FeeApplyClassWorker worker;

	public FeeApplyService(AcademicYearRepository academicYearRepository, SchoolClassRepository schoolClassRepository,
			FeeCategoryRepository feeCategoryRepository, StudentEnrollmentRepository studentEnrollmentRepository, FeeApplyClassWorker worker) {
		this.academicYearRepository = academicYearRepository;
		this.schoolClassRepository = schoolClassRepository;
		this.feeCategoryRepository = feeCategoryRepository;
		this.studentEnrollmentRepository = studentEnrollmentRepository;
		this.worker = worker;
	}

	public ApplyResult apply(ApplyRequest request) {
		if (request == null || request.academicYearId() == null || request.feeCategoryId() == null || request.amount() == null
				|| request.installments() == null || request.appliesTo() == null) {
			throw new InvalidRequestException("Academic year, fee category, amount, instalments and who it applies to are all required");
		}
		FeeAppliesTo scope;
		try {
			scope = FeeAppliesTo.valueOf(request.appliesTo());
		} catch (IllegalArgumentException ex) {
			throw new InvalidRequestException("Who the fee applies to must be EVERYONE, CLASS or STUDENT");
		}
		FeeService.validateStructureInput(request.amount(), request.installments(), null);
		if (request.installments().size() > MAX_INSTALLMENTS) {
			throw new InvalidRequestException("A fee can have at most " + MAX_INSTALLMENTS + " instalments");
		}
		FeeCategory category = feeCategoryRepository.findById(request.feeCategoryId())
				.orElseThrow(() -> new InvalidRequestException("The fee category was not found"));
		if (category.getStatus() != FeeCategoryStatus.ACTIVE) {
			throw new InvalidRequestException("The fee category is not active");
		}
		if (category.getCategoryType() == FeeCategoryType.TRANSPORT) {
			throw new InvalidRequestException("Transport fees are charged through transport assignment, not here");
		}
		// For whole classes a hostel fee only gets its amount here (see FeeApplyClassWorker); students are charged by allotment.
		if (category.getCategoryType() == FeeCategoryType.HOSTEL && scope == FeeAppliesTo.STUDENT) {
			throw new InvalidRequestException("A student is charged the hostel fee through hostel bed allotment. Set its amount for a class here.");
		}
		AcademicYear year = academicYearRepository.findById(request.academicYearId())
				.orElseThrow(() -> new InvalidRequestException("The academic year was not found"));
		if (year.isClosed()) {
			throw new InvalidRequestException("This academic year is closed, so fees cannot be added to it");
		}

		List<SchoolClass> yearClasses = schoolClassRepository.findByAcademicYearId(year.getId()).stream()
				.filter(c -> request.campusId() == null || (c.getCampus() != null && request.campusId().equals(c.getCampus().getId()))).toList();
		Set<Long> allowedClassIds = yearClasses.stream().map(SchoolClass::getId).collect(Collectors.toSet());
		Map<Long, List<Long>> studentsByClass = new LinkedHashMap<>();
		List<Long> classIds;
		if (scope == FeeAppliesTo.STUDENT) {
			Set<Long> studentIds = distinct(request.studentIds());
			if (studentIds.isEmpty()) {
				throw new InvalidRequestException("Choose at least one student");
			}
			if (studentIds.size() > MAX_PICKED) {
				throw new InvalidRequestException("Choose at most " + MAX_PICKED + " students at a time, or apply the fee to their class");
			}
			List<StudentEnrollment> enrollments = studentEnrollmentRepository.findCurrentOfActiveStudentsByIds(year.getId(), studentIds);
			Set<Long> found = enrollments.stream().map(e -> e.getStudent().getId()).collect(Collectors.toSet());
			if (!found.containsAll(studentIds)) {
				throw new InvalidRequestException("Every chosen student needs a current, active enrolment in this academic year");
			}
			for (StudentEnrollment e : enrollments) {
				studentsByClass.computeIfAbsent(e.getSection().getSchoolClass().getId(), k -> new ArrayList<>()).add(e.getStudent().getId());
			}
			if (!allowedClassIds.containsAll(studentsByClass.keySet())) {
				throw new InvalidRequestException("Every chosen student must belong to the selected campus");
			}
			classIds = studentsByClass.keySet().stream().sorted().toList();
		} else {
			if (scope == FeeAppliesTo.EVERYONE) {
				classIds = yearClasses.stream().filter(c -> c.getStatus() == SchoolClassStatus.ACTIVE).map(SchoolClass::getId).sorted().toList();
				if (classIds.isEmpty()) {
					throw new InvalidRequestException(request.campusId() == null ? "This academic year has no active classes"
							: "The selected campus has no active classes in this academic year");
				}
			} else {
				Set<Long> chosen = distinct(request.schoolClassIds());
				if (chosen.isEmpty()) {
					throw new InvalidRequestException("Choose at least one class");
				}
				if (!allowedClassIds.containsAll(chosen)) {
					throw new InvalidRequestException(request.campusId() == null ? "Every chosen class must belong to this academic year"
							: "Every chosen class must belong to this academic year and the selected campus");
				}
				classIds = chosen.stream().sorted().toList();
			}
		}

		List<ClassResult> results = new ArrayList<>();
		for (Long classId : classIds) {
			Command command = new Command(year.getId(), classId, category.getId(), request.amount(), request.installments(), scope,
					studentsByClass.get(classId));
			results.add(runClass(command, request.dryRun()));
		}
		results.sort(Comparator.comparing(ClassResult::schoolClassId));
		int toCharge = 0;
		int already = 0;
		for (ClassResult r : results) {
			if (!FeeApplyClassWorker.CONFLICT.equals(r.status()) && !FAILED.equals(r.status())) {
				toCharge += r.studentsToCharge();
				already += r.alreadyCharged();
			}
		}
		return new ApplyResult(request.dryRun(), toCharge, already, request.amount().multiply(BigDecimal.valueOf(toCharge)), results);
	}

	private ClassResult runClass(Command command, boolean dryRun) {
		try {
			Outcome o = dryRun ? worker.preview(command) : worker.apply(command);
			return new ClassResult(command.schoolClassId(), o.classLabel(), o.status(), o.studentsToCharge(), o.alreadyCharged(), o.message());
		} catch (RuntimeException ex) {
			// Detail stays out of the response and out of the log line: it can carry student data.
			log.error("Applying a fee to class {} failed ({})", command.schoolClassId(), ex.getClass().getSimpleName());
			String label;
			try {
				label = worker.labelOf(command.schoolClassId());
			} catch (RuntimeException ignored) {
				label = "Class";
			}
			return new ClassResult(command.schoolClassId(), label, FAILED, 0, 0, "This class could not be updated. Nothing was charged for it; please try again.");
		}
	}

	private static Set<Long> distinct(List<Long> ids) {
		Set<Long> result = new LinkedHashSet<>();
		if (ids != null) {
			for (Long id : ids) {
				if (id == null) {
					throw new InvalidRequestException("Ids must not be empty");
				}
				result.add(id);
			}
		}
		return result;
	}
}
