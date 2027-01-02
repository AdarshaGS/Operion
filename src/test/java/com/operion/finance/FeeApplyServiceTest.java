package com.operion.finance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.customfield.CustomFieldDefinitionRepository;
import com.operion.customfield.CustomFieldService;
import com.operion.finance.FeeApplyService.ApplyRequest;
import com.operion.finance.FeeApplyService.ApplyResult;
import com.operion.finance.FeeService.InstallmentInput;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.modules.ModuleAccessService;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import com.operion.student.AdmissionFeeClearanceMode;
import com.operion.student.AdmissionSettings;
import com.operion.student.AdmissionSettingsRepository;
import com.operion.student.Student;
import com.operion.student.StudentDocumentRepository;
import com.operion.student.StudentEnrollment;
import com.operion.student.StudentEnrollmentRepository;
import com.operion.student.StudentExitRepository;
import com.operion.student.StudentIdGenerator;
import com.operion.student.StudentRepository;
import com.operion.student.StudentService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/** Real rows end to end: the "add a fee" flow (EVERYONE / CLASS / STUDENT) and how it meets later joiners and the admission workflow. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, FeeService.class, StudentIdGenerator.class, AdmissionFeeService.class,
		FeeChargeService.class, FeeApplyService.class, FeeApplyClassWorker.class, AdmissionFeeClearanceService.class,
		ModuleAccessService.class, FeeApplyServiceTest.Wiring.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class FeeApplyServiceTest {

	@TestConfiguration
	static class Wiring {
		@Bean
		AuditLogService auditLogService(AuditLogRepository repository) {
			return new AuditLogService(repository, new ObjectMapper());
		}

		@Bean
		StudentService studentService(StudentRepository studentRepository, StudentEnrollmentRepository studentEnrollmentRepository,
				StudentDocumentRepository studentDocumentRepository, StudentExitRepository studentExitRepository,
				SectionRepository sectionRepository, GradeLevelRepository gradeLevelRepository, StudentIdGenerator studentIdGenerator,
				AuditLogService auditLogService, CustomFieldDefinitionRepository customFieldDefinitionRepository) {
			return new StudentService(studentRepository, studentEnrollmentRepository, studentDocumentRepository, studentExitRepository,
					sectionRepository, gradeLevelRepository, null, null, studentIdGenerator, auditLogService,
					new CustomFieldService(customFieldDefinitionRepository, new ObjectMapper()));
		}
	}

	@Autowired private FeeApplyService applyService;
	@Autowired private FeeService feeService;
	@Autowired private AdmissionFeeService admissionFeeService;
	@Autowired private StudentService studentService;
	@Autowired private AdmissionSettingsRepository admissionSettingsRepository;
	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private CampusRepository campusRepository;
	@Autowired private AcademicYearRepository academicYearRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private GradeLevelRepository gradeLevelRepository;
	@Autowired private SchoolClassRepository schoolClassRepository;
	@Autowired private SectionRepository sectionRepository;
	@Autowired private StudentEnrollmentRepository studentEnrollmentRepository;
	@Autowired private StudentFeeAssignmentRepository assignmentRepository;
	@Autowired private InvoiceRepository invoiceRepository;
	@Autowired private FeeStructureRepository structureRepository;
	@Autowired private FeeStructureGroupRepository groupRepository;
	@Autowired private FeeChargeService chargeService;

	private Organisation organisation;
	private AcademicYear year;
	private SchoolClass classA;
	private SchoolClass classB;
	private Section sectionA;
	private Section sectionB;
	private StudentEnrollment a1;
	private StudentEnrollment a2;
	private StudentEnrollment b1;
	private FeeCategory lab;
	private int sequence;

	private static final List<InstallmentInput> TWO = List.of(new InstallmentInput(1, LocalDate.of(2025, 8, 1), new BigDecimal("400.00")),
			new InstallmentInput(2, LocalDate.of(2025, 11, 1), new BigDecimal("600.00")));

	@BeforeEach
	void setUp() {
		TenantContext.clear();
		organisation = organisationRepository.save(new Organisation("Apply School", "Apply Trust", "apply-" + System.nanoTime()));
		TenantContext.set(organisation.getId(), null);
		year = academicYearRepository.save(new AcademicYear("2025-2026", LocalDate.of(2025, 6, 1), LocalDate.of(2026, 4, 30)));
		Campus campus = campusRepository.save(new Campus("Main Campus", "MAIN"));
		GradeLevel g5 = gradeLevelRepository.save(new GradeLevel("Grade 5", 5, null));
		GradeLevel g6 = gradeLevelRepository.save(new GradeLevel("Grade 6", 6, null));
		classA = schoolClassRepository.save(new SchoolClass(year, campus, g5, null));
		classB = schoolClassRepository.save(new SchoolClass(year, campus, g6, null));
		sectionA = sectionRepository.save(new Section(classA, "A", 40, null));
		sectionB = sectionRepository.save(new Section(classB, "A", 40, null));
		a1 = enrol(admit(), sectionA);
		a2 = enrol(admit(), sectionA);
		b1 = enrol(admit(), sectionB);
		lab = feeService.createCategory("LAB", "Lab Fee", null, FeeCategoryType.GENERAL);
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private Student admit() {
		int n = ++sequence;
		Person person = personRepository.save(new Person("Student" + n, "Test"));
		return studentService.admit(person, "ADM-" + System.nanoTime() + "-" + n, LocalDate.of(2025, 5, 1), null, null, null, null, null, null,
				"Indian", null, null, null, null);
	}

	private StudentEnrollment enrol(Student student, Section section) {
		return studentService.enroll(student, year, section, ++sequence, LocalDate.of(2025, 6, 1));
	}

	private void setMode(AdmissionFeeClearanceMode mode) {
		AdmissionSettings settings = admissionSettingsRepository.findByOrganisationId(organisation.getId()).orElseGet(AdmissionSettings::new);
		settings.setFeeClearanceMode(mode);
		admissionSettingsRepository.save(settings);
	}

	private ApplyResult apply(FeeCategory category, String scope, List<Long> classIds, List<Long> studentIds, boolean dryRun) {
		return applyService.apply(new ApplyRequest(year.getId(), category.getId(), new BigDecimal("1000.00"), TWO, scope, classIds, studentIds, dryRun, null));
	}

	private ApplyResult applyAt(Campus campus, String scope, List<Long> classIds, List<Long> studentIds) {
		return applyService.apply(new ApplyRequest(year.getId(), lab.getId(), new BigDecimal("1000.00"), TWO, scope, classIds, studentIds, false, campus.getId()));
	}

	private List<Invoice> invoicesOf(StudentEnrollment e) {
		return invoiceRepository.findAll().stream().filter(i -> i.getStudentFeeAssignment().getStudentEnrollment().getId().equals(e.getId())).toList();
	}

	private List<StudentFeeAssignment> assignmentsOf(StudentEnrollment e) {
		return assignmentRepository.findByStudentEnrollmentIdAndStatus(e.getId(), StudentFeeAssignmentStatus.ACTIVE);
	}

	private FeeStructure lineIn(SchoolClass schoolClass, FeeCategory category) {
		FeeStructureGroup g = groupRepository.findByAcademicYearIdAndSchoolClassId(year.getId(), schoolClass.getId()).get(0);
		return structureRepository.findByFeeStructureGroupId(g.getId()).stream()
				.filter(l -> l.getFeeCategory().getId().equals(category.getId())).findFirst().orElseThrow();
	}

	@Test
	void everyoneChargesEveryActiveClassWithAllInstalments() {
		ApplyResult result = apply(lab, "EVERYONE", null, null, false);
		assertThat(result.studentsToCharge()).isEqualTo(3);
		assertThat(result.totalAmount()).isEqualByComparingTo("3000.00");
		assertThat(result.classes()).hasSize(2).allMatch(c -> c.status().equals("NEW"));
		for (StudentEnrollment e : List.of(a1, a2, b1)) {
			assertThat(assignmentsOf(e)).hasSize(1);
			assertThat(invoicesOf(e)).hasSize(2).noneMatch(Invoice::isAdmissionInvoice);
		}
		assertThat(lineIn(classA, lab).getAppliesTo()).isEqualTo(FeeAppliesTo.EVERYONE);
	}

	@Test
	void aSelectedCampusNeverChargesAnotherCampus() {
		Campus north = campusRepository.save(new Campus("North Campus", "NORTH"));
		SchoolClass northClass = schoolClassRepository.save(new SchoolClass(year, north, classA.getGradeLevel(), null));
		StudentEnrollment n1 = enrol(admit(), sectionRepository.save(new Section(northClass, "A", 40, null)));

		assertThatThrownBy(() -> applyAt(north, "CLASS", List.of(classA.getId()), null))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("selected campus");
		assertThatThrownBy(() -> applyAt(north, "STUDENT", null, List.of(n1.getStudent().getId(), a1.getStudent().getId())))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("selected campus");
		assertThat(invoiceRepository.findAll()).isEmpty();

		assertThat(applyAt(north, "EVERYONE", null, null).studentsToCharge()).isEqualTo(1);
		assertThat(invoicesOf(n1)).hasSize(2);
		for (StudentEnrollment e : List.of(a1, a2, b1)) {
			assertThat(invoicesOf(e)).isEmpty();
		}
	}

	@Test
	void classChargesOnlyTheChosenClass() {
		ApplyResult result = apply(lab, "CLASS", List.of(classA.getId(), classA.getId()), null, false);
		assertThat(result.studentsToCharge()).isEqualTo(2);
		assertThat(result.classes()).hasSize(1);
		assertThat(assignmentsOf(b1)).isEmpty();
		assertThat(lineIn(classA, lab).getAppliesTo()).isEqualTo(FeeAppliesTo.CLASS);
	}

	@Test
	void studentChargesOnlyThePickedStudents() {
		ApplyResult result = apply(lab, "STUDENT", null, List.of(a1.getStudent().getId(), b1.getStudent().getId()), false);
		assertThat(result.studentsToCharge()).isEqualTo(2);
		assertThat(assignmentsOf(a1)).hasSize(1);
		assertThat(assignmentsOf(a2)).isEmpty();
		assertThat(invoicesOf(b1)).hasSize(2);
		assertThat(lineIn(classA, lab).getAppliesTo()).isEqualTo(FeeAppliesTo.STUDENT);
	}

	@Test
	void dryRunWritesNothing() {
		ApplyResult result = apply(lab, "EVERYONE", null, null, true);
		assertThat(result.dryRun()).isTrue();
		assertThat(result.studentsToCharge()).isEqualTo(3);
		assertThat(groupRepository.findAll()).isEmpty();
		assertThat(structureRepository.findAll()).isEmpty();
		assertThat(assignmentRepository.findAll()).isEmpty();
		assertThat(invoiceRepository.findAll()).isEmpty();
	}

	@Test
	void rerunChargesNobodyTwice() {
		apply(lab, "EVERYONE", null, null, false);
		ApplyResult again = apply(lab, "EVERYONE", null, null, false);
		assertThat(again.studentsToCharge()).isZero();
		assertThat(again.alreadyCharged()).isEqualTo(3);
		assertThat(again.classes()).allMatch(c -> c.status().equals("EXISTING"));
		assertThat(invoiceRepository.findAll()).hasSize(6);
	}

	@Test
	void aDifferentAmountIsAConflictAndWritesNothing() {
		apply(lab, "CLASS", List.of(classA.getId()), null, false);
		List<InstallmentInput> other = List.of(new InstallmentInput(1, LocalDate.of(2025, 8, 1), new BigDecimal("1200.00")));
		ApplyResult result = applyService.apply(new ApplyRequest(year.getId(), lab.getId(), new BigDecimal("1200.00"), other, "EVERYONE", null, null, false, null));
		assertThat(result.classes()).anyMatch(c -> c.schoolClassId().equals(classA.getId()) && c.status().equals("CONFLICT") && c.message() != null);
		// class B is new and still charged; class A's counts are excluded
		assertThat(result.studentsToCharge()).isEqualTo(1);
		assertThat(lineIn(classA, lab).getAmount()).isEqualByComparingTo("1000.00");
		assertThat(lineIn(classA, lab).getAppliesTo()).isEqualTo(FeeAppliesTo.CLASS);
	}

	@Test
	void scopeOnlyWidensAndStudentNeverChangesIt() {
		apply(lab, "STUDENT", null, List.of(a1.getStudent().getId()), false);
		assertThat(lineIn(classA, lab).getAppliesTo()).isEqualTo(FeeAppliesTo.STUDENT);
		apply(lab, "CLASS", List.of(classA.getId()), null, false);
		assertThat(lineIn(classA, lab).getAppliesTo()).isEqualTo(FeeAppliesTo.CLASS);
		apply(lab, "STUDENT", null, List.of(a2.getStudent().getId()), false);
		assertThat(lineIn(classA, lab).getAppliesTo()).isEqualTo(FeeAppliesTo.CLASS);
		apply(lab, "EVERYONE", null, null, false);
		assertThat(lineIn(classA, lab).getAppliesTo()).isEqualTo(FeeAppliesTo.EVERYONE);
	}

	@Test
	void aLaterJoinerIsChargedForEveryoneEvenWithModeOffButNotForStudent() {
		setMode(AdmissionFeeClearanceMode.OFF);
		FeeCategory flagged = feeService.createCategory("EXTRA", "Extra Fee", null, FeeCategoryType.GENERAL, true);
		apply(lab, "EVERYONE", null, null, false);
		apply(flagged, "STUDENT", null, List.of(a1.getStudent().getId()), false);

		StudentEnrollment joiner = admissionFeeService.enroll(admit(), year, sectionA, ++sequence, LocalDate.of(2025, 7, 1));
		assertThat(assignmentsOf(joiner)).hasSize(1);
		assertThat(assignmentsOf(joiner).get(0).getFeeStructure().getFeeCategory().getId()).isEqualTo(lab.getId());
		assertThat(invoicesOf(joiner)).hasSize(2).noneMatch(Invoice::isAdmissionInvoice);
	}

	@Test
	void aJoinerInTrackModeWithAFlaggedCategoryGetsNoDuplicateInvoice() {
		setMode(AdmissionFeeClearanceMode.TRACK);
		FeeCategory flagged = feeService.createCategory("ADM", "Admission Fee", null, FeeCategoryType.GENERAL, true);
		apply(flagged, "CLASS", List.of(classA.getId()), null, false);

		StudentEnrollment joiner = admissionFeeService.enroll(admit(), year, sectionA, ++sequence, LocalDate.of(2025, 7, 1));
		List<Invoice> invoices = invoicesOf(joiner);
		assertThat(assignmentsOf(joiner)).hasSize(1);
		assertThat(invoices).hasSize(2);
		assertThat(invoices.stream().filter(Invoice::isAdmissionInvoice)).hasSize(1);
		assertThat(invoices.stream().map(i -> i.getFeeStructureInstallment().getId()).distinct()).hasSize(2);
	}

	@Test
	void applyClassFeesInvoicesNewScopeLinesAndLeavesLegacyAssignOnly() {
		FeeCategory legacyCategory = feeService.createCategory("LEGACY", "Legacy Fee", null, FeeCategoryType.GENERAL, true);
		FeeStructureGroup group = feeService.createFeeStructureGroup("Grade 5 Fees", year, classA);
		FeeStructure legacy = feeService.createFeeStructure(group, legacyCategory, new BigDecimal("1000.00"), TWO);
		apply(lab, "CLASS", List.of(classA.getId()), null, false);

		StudentEnrollment fresh = enrol(admit(), sectionA);
		admissionFeeService.applyClassFees(fresh);

		List<StudentFeeAssignment> assigned = assignmentsOf(fresh);
		assertThat(assigned).hasSize(2);
		assertThat(invoicesOf(fresh)).hasSize(2)
				.allMatch(i -> i.getStudentFeeAssignment().getFeeStructure().getFeeCategory().getId().equals(lab.getId()));
		assertThat(assigned).anyMatch(a -> a.getFeeStructure().getId().equals(legacy.getId()));
	}

	@Test
	void aStudentWhoAlreadyHoldsTheCategoryInAnotherStructureIsSkipped() {
		apply(lab, "CLASS", List.of(classA.getId()), null, false);
		// a re-enrolled student keeps the row but now sits in class B
		ReflectionTestUtils.setField(a1, "section", sectionB);
		studentEnrollmentRepository.save(a1);
		ApplyResult result = apply(lab, "CLASS", List.of(classB.getId()), null, false);
		assertThat(result.alreadyCharged()).isEqualTo(1);
		assertThat(result.studentsToCharge()).isEqualTo(1);
		assertThat(assignmentsOf(a1)).hasSize(1);
	}

	@Test
	void aClosedYearIsRefused() {
		AcademicYear closing = academicYearRepository.findById(year.getId()).orElseThrow();
		closing.close();
		academicYearRepository.save(closing);
		assertThatThrownBy(() -> apply(lab, "EVERYONE", null, null, true)).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void transportCategoriesAreRefusedForEveryOption() {
		FeeCategory bus = feeService.createCategory("BUS", "Bus Fee", null, FeeCategoryType.TRANSPORT);
		assertThatThrownBy(() -> apply(bus, "EVERYONE", null, null, false)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> apply(bus, "CLASS", List.of(classA.getId()), null, false)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> apply(bus, "STUDENT", null, List.of(a1.getStudent().getId()), false)).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void aHostelFeeIsPricedForTheClassButChargesNobody() {
		FeeCategory bed = feeService.createCategory("HOSTELFEE", "Hostel Fee", null, FeeCategoryType.HOSTEL);
		assertThatThrownBy(() -> apply(bed, "STUDENT", null, List.of(a1.getStudent().getId()), false)).isInstanceOf(InvalidRequestException.class)
				.hasMessageContaining("hostel bed allotment");
		long assignmentsBefore = assignmentRepository.count();
		long invoicesBefore = invoiceRepository.count();

		assertThat(apply(bed, "CLASS", List.of(classA.getId()), null, true).studentsToCharge()).isZero();
		var applied = apply(bed, "CLASS", List.of(classA.getId()), null, false);
		assertThat(applied.classes()).extracting(FeeApplyService.ClassResult::status).containsExactly("NEW");
		assertThat(apply(bed, "EVERYONE", null, null, false).studentsToCharge()).isZero();

		assertThat(assignmentRepository.count()).isEqualTo(assignmentsBefore);
		assertThat(invoiceRepository.count()).isEqualTo(invoicesBefore);
		assertThat(structureRepository.findAll()).filteredOn(l -> l.getFeeCategory().getId().equals(bed.getId()))
				.isNotEmpty().allMatch(l -> l.getAppliesTo() == null);
		// Nor is a student who joins later.
		assertThat(chargeService.classWideLines(year, classA)).noneMatch(l -> l.getFeeCategory().getId().equals(bed.getId()));
	}

	@Test
	void anotherOrganisationsClassAndStudentAreRefused() {
		Organisation other = organisationRepository.save(new Organisation("Other School", "Other Trust", "other-" + System.nanoTime()));
		TenantContext.set(other.getId(), null);
		AcademicYear otherYear = academicYearRepository.save(new AcademicYear("2025-2026", LocalDate.of(2025, 6, 1), LocalDate.of(2026, 4, 30)));
		Campus campus = campusRepository.save(new Campus("Other Campus", "OTH"));
		GradeLevel grade = gradeLevelRepository.save(new GradeLevel("Grade 5", 5, null));
		SchoolClass otherClass = schoolClassRepository.save(new SchoolClass(otherYear, campus, grade, null));
		Section otherSection = sectionRepository.save(new Section(otherClass, "A", 40, null));
		StudentEnrollment foreign = studentService.enroll(admit(), otherYear, otherSection, 1, LocalDate.of(2025, 6, 1));
		TenantContext.set(organisation.getId(), null);

		assertThatThrownBy(() -> apply(lab, "CLASS", List.of(otherClass.getId()), null, false)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> apply(lab, "STUDENT", null, List.of(foreign.getStudent().getId()), false)).isInstanceOf(InvalidRequestException.class);
		assertThat(invoiceRepository.findAll()).isEmpty();
	}
}
