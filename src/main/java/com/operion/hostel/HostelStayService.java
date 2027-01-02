package com.operion.hostel;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import com.operion.academic.SchoolClass;
import com.operion.audit.AuditLogService;
import com.operion.calendar.WorkingDayService;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.finance.FeeCategory;
import com.operion.finance.FeeCategoryRepository;
import com.operion.finance.FeeCategoryStatus;
import com.operion.finance.FeeCategoryType;
import com.operion.finance.FeeChargeService;
import com.operion.finance.FeeService;
import com.operion.finance.FeeStructure;
import com.operion.finance.FeeStructureGroup;
import com.operion.finance.FeeStructureGroupRepository;
import com.operion.finance.FeeStructureGroupStatus;
import com.operion.finance.FeeStructureRepository;
import com.operion.finance.FeeStructureStatus;
import com.operion.finance.Invoice;
import com.operion.finance.InvoiceRepository;
import com.operion.finance.StudentFeeAssignment;
import com.operion.finance.StudentFeeAssignmentRepository;
import com.operion.finance.StudentFeeAssignmentStatus;
import com.operion.modules.AppModule;
import com.operion.modules.ModuleAccessService;
import com.operion.organisation.AcademicYearGuard;
import com.operion.student.Student;
import com.operion.student.StudentEnrollment;
import com.operion.student.StudentEnrollmentRepository;
import com.operion.student.StudentExitListener;
import com.operion.student.StudentRepository;
import com.operion.student.StudentStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Allotting, changing and vacating beds. Locks are always taken in the order bed, student, stay: the bed so two people
 * allotting it are taken one after the other, the student so they cannot be given a bed while leaving the school. The
 * unique keys on hostel_stays are the backstop. A hostel fee goes through the
 * normal Fees machinery, which invoices it at once, and ending the stay stops the instalments not invoiced yet.
 */
@Service
public class HostelStayService implements StudentExitListener {

	private static final int MAX_REASON = 500;

	private final HostelBedRepository bedRepository;
	private final HostelStayRepository stayRepository;
	private final HostelSetupService setupService;
	private final HostelAccess access;
	private final StudentRepository studentRepository;
	private final StudentEnrollmentRepository enrollmentRepository;
	private final FeeCategoryRepository feeCategoryRepository;
	private final FeeStructureRepository feeStructureRepository;
	private final FeeStructureGroupRepository feeStructureGroupRepository;
	private final StudentFeeAssignmentRepository feeAssignmentRepository;
	private final InvoiceRepository invoiceRepository;
	private final FeeService feeService;
	private final FeeChargeService feeChargeService;
	private final ModuleAccessService moduleAccessService;
	private final WorkingDayService workingDayService;
	private final AuditLogService auditLogService;

	public HostelStayService(HostelBedRepository bedRepository, HostelStayRepository stayRepository,
			HostelSetupService setupService, HostelAccess access,
			StudentRepository studentRepository, StudentEnrollmentRepository enrollmentRepository,
			FeeCategoryRepository feeCategoryRepository, FeeStructureRepository feeStructureRepository,
			FeeStructureGroupRepository feeStructureGroupRepository, StudentFeeAssignmentRepository feeAssignmentRepository,
			InvoiceRepository invoiceRepository, FeeService feeService, FeeChargeService feeChargeService,
			ModuleAccessService moduleAccessService,
			WorkingDayService workingDayService, AuditLogService auditLogService) {
		this.bedRepository = bedRepository;
		this.stayRepository = stayRepository;
		this.setupService = setupService;
		this.access = access;
		this.studentRepository = studentRepository;
		this.enrollmentRepository = enrollmentRepository;
		this.feeCategoryRepository = feeCategoryRepository;
		this.feeStructureRepository = feeStructureRepository;
		this.feeStructureGroupRepository = feeStructureGroupRepository;
		this.feeAssignmentRepository = feeAssignmentRepository;
		this.invoiceRepository = invoiceRepository;
		this.feeService = feeService;
		this.feeChargeService = feeChargeService;
		this.moduleAccessService = moduleAccessService;
		this.workingDayService = workingDayService;
		this.auditLogService = auditLogService;
	}

	/** genderConfirmed is the warden's explicit answer when the student's gender is not on record; it is audited. */
	@Transactional
	public HostelStay allot(Long bedId, Long studentId, LocalDate fromDate, Long feeStructureId, boolean genderConfirmed) {
		HostelBed bed = lockFreeBed(bedId);
		requireNotFuture(fromDate);
		Student student = lockStudent(studentId);
		if (stayRepository.existsByStudentIdAndStatus(studentId, HostelStayStatus.ACTIVE)) {
			throw new IllegalStateException("This student already has a hostel bed. Change their bed instead.");
		}
		if (student.getStatus() != StudentStatus.ACTIVE) {
			throw new IllegalStateException("Only an active student can be given a bed");
		}
		if (fromDate.isBefore(student.getAdmissionDate())) {
			throw new InvalidRequestException("The date cannot be before the student was admitted (" + student.getAdmissionDate() + ")");
		}
		StudentEnrollment enrollment = currentEnrollment(studentId);
		AcademicYearGuard.requireOpen(enrollment.getAcademicYear(), "allotting a hostel bed");
		requireSuitable(bed, enrollment, genderConfirmed);
		requireNoOverlap(stayRepository.lastDayOfBed(bedId), fromDate, "This bed");
		requireNoOverlap(stayRepository.lastDayOfStudent(studentId), fromDate, "This student's last bed");

		StudentFeeAssignment feeAssignment = feeStructureId == null ? null
				: feeChargeService.assignAndInvoiceStarted(enrollment, requireHostelFee(feeStructureId), workingDayService.today());
		HostelStay stay = stayRepository.saveAndFlush(new HostelStay(bed, enrollment, feeAssignment, fromDate));
		Map<String, Object> allotted = describe(stay, genderConfirmed);
		if (feeAssignment != null) {
			allotted.put("invoiceIds", invoiceRepository.findByStudentFeeAssignment_StudentEnrollmentId(enrollment.getId()).stream()
					.filter(invoice -> invoice.getStudentFeeAssignment().getFeeStructure().getId().equals(feeStructureId))
					.map(Invoice::getId).toList());
		}
		auditLogService.record("HostelStay", stay.getId(), "HOSTEL_BED_ALLOTTED", null, allotted);
		return stay;
	}

	/** Students who could be given a bed in this hostel now. Those whose gender is not on record are included; allotting asks. */
	@Transactional(readOnly = true)
	public List<StudentEnrollment> candidates(Long hostelId) {
		Hostel hostel = setupService.get(hostelId);
		return stayRepository.findStudentsWithoutBed(hostel.getCampus().getId()).stream().filter(enrollment -> {
			HostelGenderPolicy fits = policyFor(enrollment.getStudent().getPerson().getGender());
			return hostel.getGenderPolicy() == HostelGenderPolicy.MIXED || fits == null || fits == hostel.getGenderPolicy();
		}).toList();
	}

	/**
	 * Gives each student, in the order listed, the next free bed of the room (or of the whole hostel, room by room); with a
	 * bedId, only that bed. Every rule of a single allotment applies to each of them, and one refusal leaves nobody
	 * allotted. With a feeCategoryId, each is given that fee at the amount set for their class.
	 */
	@Transactional
	public List<HostelStay> allotMany(Long hostelId, Long roomId, Long bedId, List<Long> studentIds, LocalDate fromDate, Long feeCategoryId,
			boolean genderConfirmed) {
		if (new HashSet<>(studentIds).size() != studentIds.size()) {
			throw new InvalidRequestException("The same student is listed twice");
		}
		// The same lock order as a single allotment: beds first, then students, each by id. All before any ordinary read, so
		// those reads see what anyone we waited for has saved.
		List<HostelBed> beds = bedRepository.lockByHostel(hostelId);
		studentIds.stream().sorted().forEach(this::lockStudent);
		setupService.get(hostelId);
		if (roomId != null && beds.stream().noneMatch(bed -> bed.getRoom().getId().equals(roomId))) {
			throw new IllegalArgumentException("No hostel room with id " + roomId);
		}
		if (bedId != null && beds.stream().noneMatch(bed -> bed.getId().equals(bedId))) {
			throw new IllegalArgumentException("No hostel bed with id " + bedId);
		}
		Set<Long> taken = stayRepository.findResidents(hostelId).stream().map(stay -> stay.getBed().getId()).collect(Collectors.toSet());
		List<HostelBed> free = beds.stream()
				.filter(bed -> roomId == null || bed.getRoom().getId().equals(roomId))
				.filter(bed -> bedId == null || bed.getId().equals(bedId))
				.filter(bed -> bed.getStatus() == HostelBedStatus.ACTIVE && bed.getRoom().getStatus() == HostelStatus.ACTIVE)
				.filter(bed -> !taken.contains(bed.getId()))
				.sorted(Comparator.comparing((HostelBed bed) -> bed.getRoom().getId()).thenComparing(HostelBed::getId))
				.toList();
		if (free.size() < studentIds.size()) {
			if (bedId != null) {
				throw new IllegalStateException(free.isEmpty() ? "This bed is no longer free" : "One bed holds one student");
			}
			throw new IllegalStateException("Only " + free.size() + " beds are free, for " + studentIds.size() + " students. Nobody was allotted.");
		}
		List<HostelStay> stays = new ArrayList<>();
		for (int i = 0; i < studentIds.size(); i++) {
			Student student = lockStudent(studentIds.get(i));
			String name = student.getPerson().getFirstName() + (student.getPerson().getLastName() == null ? "" : " " + student.getPerson().getLastName());
			try {
				stays.add(allot(free.get(i).getId(), student.getId(), fromDate, feeCategoryId == null ? null : feeOfClass(student.getId(), feeCategoryId),
						genderConfirmed && !isGenderRecorded(student)));
			} catch (InvalidRequestException refused) {
				throw new InvalidRequestException(name + ": " + refused.getMessage());
			} catch (IllegalStateException refused) {
				throw new IllegalStateException(name + ": " + refused.getMessage(), refused);
			}
		}
		return stays;
	}

	/** Never guesses a charge: the class must have exactly one amount for the chosen fee. */
	private Long feeOfClass(Long studentId, Long feeCategoryId) {
		if (!feesOn()) {
			throw new InvalidRequestException("Fees is switched off, so no hostel fee can be given");
		}
		List<FeeStructure> options = feeOptions(studentId).stream().filter(fee -> fee.getFeeCategory().getId().equals(feeCategoryId)).toList();
		if (options.size() != 1) {
			throw new InvalidRequestException(options.isEmpty() ? "No amount is set for this hostel fee in this student's class"
					: "This student's class has more than one amount for this hostel fee. Correct it in Fees first.");
		}
		return options.get(0).getId();
	}

	/** One hostel fee, with the amount set for each class (by class id) that has exactly one, as allotting requires. */
	public record HostelFee(FeeCategory category, Map<Long, BigDecimal> amountByClass) {
	}

	/** The school's hostel fees and their amounts for the classes of the students who could be allotted; empty when Fees is off. */
	@Transactional(readOnly = true)
	public List<HostelFee> hostelFees(Long hostelId) {
		Map<Long, SchoolClass> classes = new LinkedHashMap<>();
		candidates(hostelId).forEach(enrollment -> classes.putIfAbsent(enrollment.getSection().getSchoolClass().getId(),
				enrollment.getSection().getSchoolClass()));
		if (!feesOn()) {
			return List.of();
		}
		List<FeeStructure> structures = classes.values().stream().flatMap(this::feesOfClass).toList();
		return feeCategoryRepository.findByStatus(FeeCategoryStatus.ACTIVE).stream()
				.filter(category -> category.getCategoryType() == FeeCategoryType.HOSTEL)
				.map(category -> new HostelFee(category, amountByClass(structures.stream()
						.filter(fee -> fee.getFeeCategory().getId().equals(category.getId())).toList())))
				.toList();
	}

	private static Map<Long, BigDecimal> amountByClass(List<FeeStructure> fees) {
		Map<Long, List<FeeStructure>> byClass = fees.stream()
				.collect(Collectors.groupingBy(fee -> fee.getFeeStructureGroup().getSchoolClass().getId()));
		return byClass.entrySet().stream().filter(entry -> entry.getValue().size() == 1)
				.collect(Collectors.toMap(Map.Entry::getKey, entry -> entry.getValue().get(0).getAmount()));
	}

	public static boolean isGenderRecorded(Student student) {
		return policyFor(student.getPerson().getGender()) != null;
	}

	/**
	 * Ends the stay and starts another in the new bed. The same fee carries over, so nothing is charged twice. Checked
	 * against the student's current class, not the one at allotment: they may have been promoted while in the bed.
	 */
	@Transactional
	public HostelStay changeBed(Long stayId, Long newBedId, LocalDate date, boolean genderConfirmed) {
		HostelBed newBed = lockFreeBed(newBedId);
		lockStudent(stayRepository.findStudentId(stayId).orElseThrow(() -> noStay(stayId)));
		HostelStay current = lockOwnStay(stayId);
		requireNotFuture(date);
		requireActive(current);
		requireNotBeforeStart(current, date);
		StudentEnrollment enrollment = currentEnrollment(current.getStudent().getId());
		AcademicYearGuard.requireOpen(enrollment.getAcademicYear(), "changing a hostel bed");
		requireSuitable(newBed, enrollment, genderConfirmed);
		requireNoOverlap(stayRepository.lastDayOfBed(newBedId), date, "This bed");

		Map<String, Object> before = describe(current, false);
		current.end(date, "Changed bed");
		// Flushed first: a flush runs INSERTs before UPDATEs, and the one-active key would see two active stays.
		stayRepository.saveAndFlush(current);
		HostelStay next = stayRepository.saveAndFlush(new HostelStay(newBed, enrollment, current.getStudentFeeAssignment(), date));
		auditLogService.record("HostelStay", next.getId(), "HOSTEL_BED_CHANGED", before, describe(next, genderConfirmed));
		return next;
	}

	/** No closed-year guard: a bed must stay releasable after the year it was allotted in is closed. */
	@Transactional
	public HostelStay vacate(Long stayId, LocalDate toDate, String reason) {
		HostelStay stay = lockOwnStay(stayId);
		requireNotFuture(toDate);
		requireActive(stay);
		requireNotBeforeStart(stay, toDate);
		if (reason == null || reason.isBlank() || reason.length() > MAX_REASON) {
			throw new InvalidRequestException("Give a reason of up to " + MAX_REASON + " characters");
		}
		return endStay(stay, toDate, reason.trim(), "HOSTEL_BED_VACATED");
	}

	@Override
	@Transactional
	public void studentLeft(Student student, LocalDate exitDate) {
		lockStudent(student.getId());
		stayRepository.findActiveByStudentForUpdate(student.getId()).ifPresent(stay -> {
			// An exit can be recorded ahead of its date, but the bed is free from today.
			LocalDate today = workingDayService.today();
			LocalDate lastDay = exitDate.isAfter(today) ? today : exitDate;
			endStay(stay, lastDay.isBefore(stay.getFromDate()) ? stay.getFromDate() : lastDay, "Left the school", "HOSTEL_BED_RELEASED_ON_EXIT");
		});
	}

	/** Refuses a stay the caller may not see. Called before a change, so that its locks are never taken for someone else's stay. */
	@Transactional(readOnly = true)
	public void requireVisible(Long stayId) {
		visibleStay(stayId);
	}

	@Transactional(readOnly = true)
	public List<HostelStay> history(Long studentId) {
		List<HostelStay> stays = stayRepository.findHistory(studentId);
		List<Long> visible = access.visible(stays.stream().map(stay -> stay.getBed().getRoom().getHostel()).distinct().toList()).stream()
				.map(Hostel::getId).toList();
		return stays.stream().filter(stay -> visible.contains(stay.getBed().getRoom().getHostel().getId())).toList();
	}

	/** Unpaid invoices of the stay's hostel fee. They stay due after vacating; only later instalments stop. */
	@Transactional(readOnly = true)
	public List<Invoice> openInvoices(Long stayId) {
		HostelStay stay = visibleStay(stayId);
		if (stay.getStudentFeeAssignment() == null) {
			return List.of();
		}
		Long structureId = stay.getStudentFeeAssignment().getFeeStructure().getId();
		return invoiceRepository.findByStudentFeeAssignment_StudentEnrollmentId(stay.getStudentFeeAssignment().getStudentEnrollment().getId()).stream()
				.filter(invoice -> invoice.getStudentFeeAssignment().getFeeStructure().getId().equals(structureId))
				.filter(invoice -> invoice.getOutstanding().compareTo(BigDecimal.ZERO) > 0)
				.toList();
	}

	/** The hostel fees set up for the student's class this year; empty when Fees is switched off. */
	@Transactional(readOnly = true)
	public List<FeeStructure> feeOptions(Long studentId) {
		if (!feesOn()) {
			return List.of();
		}
		return enrollmentRepository.findByStudentIdAndCurrentTrue(studentId).stream()
				.flatMap(enrollment -> feesOfClass(enrollment.getSection().getSchoolClass())).toList();
	}

	private Stream<FeeStructure> feesOfClass(SchoolClass schoolClass) {
		return feeStructureGroupRepository.findByAcademicYearIdAndSchoolClassId(schoolClass.getAcademicYear().getId(), schoolClass.getId()).stream()
				.filter(group -> group.getStatus() == FeeStructureGroupStatus.ACTIVE)
				.map(FeeStructureGroup::getId)
				.flatMap(groupId -> feeStructureRepository.findByFeeStructureGroupId(groupId).stream())
				.filter(HostelStayService::isUsableHostelFee);
	}

	private HostelStay endStay(HostelStay stay, LocalDate toDate, String reason, String action) {
		Map<String, Object> before = describe(stay, false);
		stay.end(toDate, reason);
		HostelStay saved = stayRepository.saveAndFlush(stay);
		if (saved.getStudentFeeAssignment() != null) {
			// By structure, not by id: revising a fee after an invoice replaces the assignment row this stay points at.
			// The fee's own enrollment, not the stay's: after a promotion the two differ.
			Long feeEnrollmentId = saved.getStudentFeeAssignment().getStudentEnrollment().getId();
			Long structureId = saved.getStudentFeeAssignment().getFeeStructure().getId();
			feeAssignmentRepository.findByStudentEnrollmentIdAndStatus(feeEnrollmentId, StudentFeeAssignmentStatus.ACTIVE).stream()
					.filter(assignment -> assignment.getFeeStructure().getId().equals(structureId))
					.forEach(feeService::endAssignment);
		}
		auditLogService.record("HostelStay", saved.getId(), action, before, describe(saved, false));
		return saved;
	}

	private HostelBed lockFreeBed(Long bedId) {
		String missing = "No hostel bed with id " + bedId;
		HostelBed bed = bedRepository.findByIdForUpdate(bedId).orElseThrow(() -> new IllegalArgumentException(missing));
		HostelRoom room = bed.getRoom();
		access.require(room.getHostel(), missing);
		if (bed.getStatus() != HostelBedStatus.ACTIVE || room.getStatus() != HostelStatus.ACTIVE
				|| room.getHostel().getStatus() != HostelStatus.ACTIVE) {
			throw new IllegalStateException("This bed is not in use at the moment");
		}
		if (stayRepository.existsByBedIdAndStatus(bedId, HostelStayStatus.ACTIVE)) {
			throw new IllegalStateException("This bed is already taken");
		}
		return bed;
	}

	private Student lockStudent(Long studentId) {
		return studentRepository.findByIdForUpdate(studentId)
				.orElseThrow(() -> new IllegalArgumentException("No student with id " + studentId));
	}

	private StudentEnrollment currentEnrollment(Long studentId) {
		return enrollmentRepository.findByStudentIdAndCurrentTrue(studentId)
				.orElseThrow(() -> new IllegalStateException("This student is not enrolled in a class this year"));
	}

	private HostelStay visibleStay(Long stayId) {
		HostelStay stay = stayRepository.findById(stayId).orElseThrow(() -> noStay(stayId));
		access.require(stay.getBed().getRoom().getHostel(), noStay(stayId).getMessage());
		return stay;
	}

	private HostelStay lockOwnStay(Long stayId) {
		HostelStay stay = stayRepository.findByIdForUpdate(stayId).orElseThrow(() -> noStay(stayId));
		access.require(stay.getBed().getRoom().getHostel(), noStay(stayId).getMessage());
		return stay;
	}

	private FeeStructure requireHostelFee(Long feeStructureId) {
		FeeStructure structure = feeStructureRepository.findById(feeStructureId)
				.orElseThrow(() -> new IllegalArgumentException("No fee structure with id " + feeStructureId));
		if (!feesOn() || !isUsableHostelFee(structure)) {
			throw new InvalidRequestException("Choose an active hostel fee");
		}
		return structure;
	}

	private boolean feesOn() {
		return moduleAccessService.isEnabled(TenantContext.getOrganisationId(), AppModule.FEES);
	}

	private static boolean isUsableHostelFee(FeeStructure structure) {
		return structure.getStatus() == FeeStructureStatus.ACTIVE
				&& structure.getFeeCategory().getCategoryType() == FeeCategoryType.HOSTEL
				&& structure.getFeeCategory().getStatus() == FeeCategoryStatus.ACTIVE;
	}

	private static void requireSuitable(HostelBed bed, StudentEnrollment enrollment, boolean genderConfirmed) {
		Hostel hostel = bed.getRoom().getHostel();
		if (!enrollment.getSection().getSchoolClass().getCampus().getId().equals(hostel.getCampus().getId())) {
			throw new InvalidRequestException("This student belongs to a different campus from the hostel");
		}
		if (hostel.getGenderPolicy() == HostelGenderPolicy.MIXED) {
			return;
		}
		HostelGenderPolicy fits = policyFor(enrollment.getStudent().getPerson().getGender());
		if (fits == null && !genderConfirmed) {
			throw new IllegalStateException("This student's gender is not recorded as male or female. Confirm that this hostel is right for them.");
		}
		if (fits != null && fits != hostel.getGenderPolicy()) {
			throw new InvalidRequestException("This is a " + (hostel.getGenderPolicy() == HostelGenderPolicy.BOYS ? "boys'" : "girls'")
					+ " hostel, which does not match the student's recorded gender");
		}
	}

	/** Person.gender is free text (imports write "MALE", "M", "Male"); null means it does not decide the question. */
	private static HostelGenderPolicy policyFor(String gender) {
		String value = gender == null ? "" : gender.trim().toUpperCase(Locale.ROOT);
		if (Stream.of("MALE", "M", "BOY").anyMatch(value::equals)) {
			return HostelGenderPolicy.BOYS;
		}
		return Stream.of("FEMALE", "F", "GIRL").anyMatch(value::equals) ? HostelGenderPolicy.GIRLS : null;
	}

	private void requireNotFuture(LocalDate date) {
		if (date == null || date.isAfter(workingDayService.today())) {
			throw new InvalidRequestException("Choose a date that is not in the future");
		}
	}

	private static void requireActive(HostelStay stay) {
		if (stay.getStatus() != HostelStayStatus.ACTIVE) {
			throw new IllegalStateException("This hostel stay has already ended");
		}
	}

	private static void requireNotBeforeStart(HostelStay stay, LocalDate date) {
		if (date.isBefore(stay.getFromDate())) {
			throw new InvalidRequestException("The date cannot be before the stay started (" + stay.getFromDate() + ")");
		}
	}

	private static void requireNoOverlap(LocalDate lastDay, LocalDate fromDate, String what) {
		if (lastDay != null && fromDate.isBefore(lastDay)) {
			throw new InvalidRequestException(what + " was in use until " + lastDay + ". Choose that date or later.");
		}
	}

	private static IllegalArgumentException noStay(Long stayId) {
		return new IllegalArgumentException("No hostel stay with id " + stayId);
	}

	private static Map<String, Object> describe(HostelStay stay, boolean genderConfirmed) {
		Map<String, Object> values = new LinkedHashMap<>();
		values.put("studentId", stay.getStudent().getId());
		values.put("bedId", stay.getBed().getId());
		values.put("fromDate", stay.getFromDate().toString());
		values.put("toDate", stay.getToDate() == null ? null : stay.getToDate().toString());
		values.put("status", stay.getStatus().name());
		values.put("reason", stay.getEndReason());
		if (stay.getStudentFeeAssignment() != null) {
			values.put("feeStructureId", stay.getStudentFeeAssignment().getFeeStructure().getId());
			values.put("feeAssignmentId", stay.getStudentFeeAssignment().getId());
		}
		if (genderConfirmed) {
			values.put("genderConfirmed", true);
		}
		return values;
	}
}
