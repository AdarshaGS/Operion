package com.operion.student;

import com.operion.audit.AuditLogService;
import com.operion.organisation.AcademicYearRepository;

/** Wires a real {@link ApplicantService} with real collaborators, as the container would. */
public final class ApplicantServiceTestFactory {

	private ApplicantServiceTestFactory() {
	}

	public static ApplicantService build(ApplicantRepository applicantRepository, StudentService studentService,
			ApplicantDocumentRepository documentRepository, AuditLogService audit, AdmissionEnrollmentPort port,
			ApplicantStageHistoryRepository historyRepository, AcademicYearRepository academicYearRepository,
			com.operion.academic.SectionRepository sectionRepository, StudentEnrollmentRepository enrollmentRepository,
			ApplicantAssessmentRepository assessmentRepository, AdmissionSettingsRepository settingsRepository) {
		ApplicantWaitlistService waitlist = new ApplicantWaitlistService(applicantRepository, academicYearRepository,
				sectionRepository, enrollmentRepository, audit);
		ApplicantVerificationService verification = new ApplicantVerificationService(applicantRepository,
				documentRepository, assessmentRepository, settingsRepository, audit);
		return new ApplicantService(applicantRepository, studentService, documentRepository, audit, port,
				historyRepository, waitlist, settingsRepository, assessmentRepository, academicYearRepository,
				verification);
	}

	/** Same wiring, wrapped in the transaction proxy the container would add (so {@code @Transactional} is honoured). */
	public static ApplicantService buildTransactional(ApplicantRepository applicantRepository,
			StudentService studentService, ApplicantDocumentRepository documentRepository, AuditLogService audit,
			AdmissionEnrollmentPort port, ApplicantStageHistoryRepository historyRepository,
			AcademicYearRepository academicYearRepository, com.operion.academic.SectionRepository sectionRepository,
			StudentEnrollmentRepository enrollmentRepository, ApplicantAssessmentRepository assessmentRepository,
			AdmissionSettingsRepository settingsRepository,
			org.springframework.transaction.PlatformTransactionManager transactionManager) {
		ApplicantService target = build(applicantRepository, studentService, documentRepository, audit, port,
				historyRepository, academicYearRepository, sectionRepository, enrollmentRepository, assessmentRepository,
				settingsRepository);
		org.springframework.aop.framework.ProxyFactory factory = new org.springframework.aop.framework.ProxyFactory(target);
		factory.setProxyTargetClass(true);
		factory.addAdvice(new org.springframework.transaction.interceptor.TransactionInterceptor(transactionManager,
				new org.springframework.transaction.annotation.AnnotationTransactionAttributeSource()));
		return (ApplicantService) factory.getProxy();
	}
}
