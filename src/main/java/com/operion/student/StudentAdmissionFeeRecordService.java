package com.operion.student;

import java.math.BigDecimal;
import java.time.LocalDate;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Read-only: the admission fee noted on the applicant a student was admitted from (records only). */
@Service
public class StudentAdmissionFeeRecordService {

	/** All fields are null when no applicant-stage fee was recorded. */
	public record AdmissionFeeRecord(BigDecimal amount, String mode, String reference, LocalDate paidOn) {
		static AdmissionFeeRecord none() {
			return new AdmissionFeeRecord(null, null, null, null);
		}
	}

	private final StudentRepository studentRepository;
	private final ApplicantRepository applicantRepository;

	public StudentAdmissionFeeRecordService(StudentRepository studentRepository, ApplicantRepository applicantRepository) {
		this.studentRepository = studentRepository;
		this.applicantRepository = applicantRepository;
	}

	@Transactional(readOnly = true)
	public AdmissionFeeRecord get(Long studentId) {
		Student student = studentRepository.findById(studentId)
				.orElseThrow(() -> new IllegalArgumentException("No student with id " + studentId));
		return applicantRepository
				.findFirstByPersonIdAndStatusOrderByIdDesc(student.getPerson().getId(), ApplicantStatus.CONVERTED)
				.filter(a -> a.getAdmissionFeeAmount() != null)
				.map(a -> new AdmissionFeeRecord(a.getAdmissionFeeAmount(), a.getAdmissionFeeMode(),
						a.getAdmissionFeeReference(), a.getAdmissionFeePaidOn()))
				.orElseGet(AdmissionFeeRecord::none);
	}
}
