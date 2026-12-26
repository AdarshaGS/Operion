package com.operion.student;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.util.List;

import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.identity.PersonRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import com.operion.storage.AssetStorageService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/** Admissions pipeline batch A3: applicant document upload, verification and carry-over on conversion. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class ApplicantDocumentTest {

	@Autowired
	private com.operion.organisation.AcademicYearRepository academicYearRepository;
	@Autowired
	private com.operion.academic.SectionRepository sectionRepository;
	@Autowired
	private StudentEnrollmentRepository enrollmentRepository;
	@Autowired
	private ApplicantAssessmentRepository assessmentRepository;
	@Autowired
	private AdmissionSettingsRepository settingsRepository;
	@Autowired
	private OrganisationRepository organisationRepository;
	@Autowired
	private PersonRepository personRepository;
	@Autowired
	private ApplicantRepository applicantRepository;
	@Autowired
	private ApplicantDocumentRepository documentRepository;
	@Autowired
	private GradeLevelRepository gradeLevelRepository;
	@Autowired
	private AuditLogRepository auditLogRepository;
	@Autowired
	private ApplicantStageHistoryRepository historyRepository;
	@Autowired
	private PlatformTransactionManager transactionManager;

	private TransactionTemplate tx;
	private ApplicantService applicantService;
	private ApplicantInquiryService inquiryService;
	private ApplicantDocumentService documentService;
	private StudentService studentService;
	private GradeLevel grade;

	@BeforeEach
	void setUp() {
		AuditLogService audit = new AuditLogService(auditLogRepository, new ObjectMapper());
		studentService = mock(StudentService.class);
		applicantService = ApplicantServiceTestFactory.buildTransactional(applicantRepository, studentService, documentRepository,
				audit, null, historyRepository, academicYearRepository, sectionRepository, enrollmentRepository,
				assessmentRepository, settingsRepository, transactionManager);
		AssetStorageService assets = mock(AssetStorageService.class);
		when(assets.exists(any())).thenAnswer(i -> ((String) i.getArgument(0)).startsWith("ref-"));
		when(assets.resolveUrl(any())).thenAnswer(i -> "/uploads/" + i.getArgument(0));
		documentService = new ApplicantDocumentService(applicantRepository, documentRepository, assets, audit);
		inquiryService = new ApplicantInquiryService(personRepository, applicantRepository, gradeLevelRepository);
		tx = new TransactionTemplate(transactionManager);
	}

	@AfterEach
	void clearTenant() {
		auditLogRepository.deleteAll();
		TenantContext.clear();
	}

	private Applicant applicant(String slug) {
		Organisation organisation = organisationRepository.save(new Organisation("School", "School Trust", slug));
		TenantContext.set(organisation.getId(), null);
		grade = gradeLevelRepository.save(new GradeLevel("Grade 1", 1, null));
		return inquiryService.submit("Asha", "Rao", LocalDate.of(2018, 4, 2), "F", grade.getId(), "Mr Rao",
				"9999999999", null, null);
	}

	private ApplicantDocument upload(Applicant a, String type, String ref) {
		return tx.execute(s -> documentService.upload(a.getId(), type, ref, ref + ".pdf", "application/pdf"));
	}

	private ApplicantDocument verifyDoc(Applicant a, Long docId, DocumentVerificationStatus status, String reason) {
		return tx.execute(s -> documentService.verify(a.getId(), docId, status, reason));
	}

	@Test
	void uploadStoresPendingFileAndAudits() {
		Applicant a = applicant("doc-up");
		ApplicantDocument d = upload(a, "PHOTO", "ref-1");
		assertThat(d.getVerificationStatus()).isEqualTo(DocumentVerificationStatus.PENDING);
		assertThat(d.isActive()).isTrue();
		assertThat(documentService.list(a.getId())).hasSize(1);
		assertThat(applicantService.documents(a.getId()).get("PHOTO")).isTrue();
		assertThat(auditLogRepository.findAll()).anyMatch(l -> "APPLICANT_DOCUMENT_UPLOADED".equals(l.getAction()));
		assertThatThrownBy(() -> upload(a, "PHOTO", "elsewhere")).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> upload(a, "NOPE", "ref-2")).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> tx.execute(s -> documentService.upload(a.getId(), "PHOTO", "ref-3", "x.exe",
				"application/x-msdownload"))).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void reUploadSupersedesPreviousActiveRow() {
		Applicant a = applicant("doc-re");
		ApplicantDocument first = upload(a, "PHOTO", "ref-1");
		ApplicantDocument second = upload(a, "PHOTO", "ref-2");
		List<ApplicantDocument> list = documentService.list(a.getId());
		assertThat(list).hasSize(2);
		assertThat(list.get(0).getId()).isEqualTo(second.getId());
		assertThat(list.get(0).isActive()).isTrue();
		assertThat(list.get(1).getId()).isEqualTo(first.getId());
		assertThat(list.get(1).isActive()).isFalse();
		assertThatThrownBy(() -> verifyDoc(a, first.getId(), DocumentVerificationStatus.VERIFIED, null))
				.isInstanceOf(IllegalStateException.class);
	}

	@Test
	void verifyAndRejectNeedReasonForRejection() {
		Applicant a = applicant("doc-ver");
		ApplicantDocument d = upload(a, "PHOTO", "ref-1");
		assertThatThrownBy(() -> verifyDoc(a, d.getId(), DocumentVerificationStatus.REJECTED, " "))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> verifyDoc(a, d.getId(), DocumentVerificationStatus.PENDING, null))
				.isInstanceOf(InvalidRequestException.class);
		ApplicantDocument rejected = verifyDoc(a, d.getId(), DocumentVerificationStatus.REJECTED, "blurry");
		assertThat(rejected.getRejectionReason()).isEqualTo("blurry");
		ApplicantDocument ok = verifyDoc(a, d.getId(), DocumentVerificationStatus.VERIFIED, null);
		assertThat(ok.getVerificationStatus()).isEqualTo(DocumentVerificationStatus.VERIFIED);
		assertThat(ok.getRejectionReason()).isNull();
		assertThat(ok.getVerifiedAt()).isNotNull();
		assertThat(auditLogRepository.findAll()).anyMatch(l -> "APPLICANT_DOCUMENT_VERIFIED".equals(l.getAction()));
	}

	@Test
	void documentOfAnotherApplicantIsNotFound() {
		Applicant a = applicant("doc-x");
		ApplicantDocument d = upload(a, "PHOTO", "ref-1");
		Applicant other = inquiryService.submit("Ravi", "Rao", LocalDate.of(2018, 5, 2), "M", grade.getId(), "Mr Rao",
				"9999999998", null, null);
		assertThatThrownBy(() -> verifyDoc(other, d.getId(), DocumentVerificationStatus.VERIFIED, null))
				.isInstanceOf(IllegalArgumentException.class);
		assertThat(documentService.list(other.getId())).isEmpty();
	}

	@Test
	void uploadBlockedOnClosedApplicant() {
		Applicant a = applicant("doc-closed");
		tx.execute(s -> applicantService.reject(a, "no seats"));
		assertThatThrownBy(() -> upload(a, "PHOTO", "ref-1")).isInstanceOf(IllegalStateException.class);
	}

	@Test
	void conversionCopiesOnlyVerifiedActiveDocuments() {
		Applicant a = applicant("doc-conv");
		ApplicantDocument photo = upload(a, "PHOTO", "ref-1");
		ApplicantDocument address = upload(a, "ADDRESS_PROOF", "ref-2");
		ApplicantDocument birth = upload(a, "BIRTH_CERTIFICATE", "ref-3");
		ApplicantDocument transfer = upload(a, "TRANSFER_CERTIFICATE", "ref-4");
		verifyDoc(a, photo.getId(), DocumentVerificationStatus.VERIFIED, null);
		verifyDoc(a, address.getId(), DocumentVerificationStatus.VERIFIED, null);
		verifyDoc(a, transfer.getId(), DocumentVerificationStatus.REJECTED, "illegible");
		ApplicantDocument oldBirth = birth;
		verifyDoc(a, oldBirth.getId(), DocumentVerificationStatus.VERIFIED, null);
		ApplicantDocument newBirth = upload(a, "BIRTH_CERTIFICATE", "ref-5"); // supersedes the verified one
		verifyDoc(a, newBirth.getId(), DocumentVerificationStatus.VERIFIED, null);
		tx.execute(s -> applicantService.transition(a, ApplicantStatus.APPLICATION, null, null));
		tx.execute(s -> applicantService.transition(a, ApplicantStatus.OFFERED, null, null));
		tx.execute(s -> {
			Applicant fresh = applicantRepository.findById(a.getId()).orElseThrow();
			fresh.markVerified(1L, null); // conversion requires a verified record
			return applicantRepository.save(fresh);
		});

		Student student = mock(Student.class);
		StudentDocument copied = mock(StudentDocument.class);
		when(studentService.admit(any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(),
				any(), any())).thenReturn(student);
		when(studentService.addDocument(any(), any(), any(), any(), any())).thenReturn(copied);

		tx.execute(s -> applicantService.convert(applicantRepository.findById(a.getId()).orElseThrow(), "ADM-1",
				LocalDate.now(), null, null, null, null, null, null, null, null, null, null, null));

		verify(studentService, times(1)).addDocument(eq(student), eq("PHOTO"), eq("ref-1"), any(), any());
		verify(studentService, times(1)).addDocument(eq(student), eq("ADDRESS_PROOF"), eq("ref-2"), any(), any());
		verify(studentService, times(1)).addDocument(eq(student), eq("BIRTH_CERTIFICATE"), eq("ref-5"), any(), any());
		verify(studentService, times(3)).addDocument(any(), any(), any(), any(), any());
		verify(studentService, times(3)).verifyDocument(eq(copied), eq(DocumentVerificationStatus.VERIFIED), any());
		verify(studentService, never()).addDocument(any(), eq("TRANSFER_CERTIFICATE"), any(), any(), any());
		verify(studentService, never()).addDocument(any(), any(), eq("ref-3"), any(), any());
	}
}
