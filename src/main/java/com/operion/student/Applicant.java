package com.operion.student;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

import com.operion.academic.GradeLevel;
import com.operion.common.TenantScopedEntity;
import com.operion.identity.Person;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * A prospective student before admission is decided - deliberately separate from
 * {@link Student}, not a pre-admission StudentStatus, since admissionNumber/admissionDate
 * are NOT NULL there and would be meaningless for an inquiry that never converts. Backed
 * by a Person (same identity table every org member uses) so converting to a Student
 * needs no name/DOB/gender re-entry.
 */
@Getter
@Entity
@Table(name = "applicants")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Applicant extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "person_id")
	private Person person;

	@Column(name = "inquiry_date", nullable = false)
	private LocalDate inquiryDate;

	/** Nullable - free-form, same convention as Student.admissionSource. */
	private String source;

	/** Nullable. */
	private String notes;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private ApplicantStatus status;

	/** Nullable - the grade the guardian is applying for (public inquiry form). */
	@ManyToOne
	@JoinColumn(name = "desired_grade_id")
	private GradeLevel desiredGrade;

	@Column(name = "guardian_name")
	private String guardianName;

	@Column(name = "guardian_phone")
	private String guardianPhone;

	@Column(name = "guardian_email")
	private String guardianEmail;

	@Column(name = "rejection_reason")
	private String rejectionReason;

	@Column(name = "reviewed_at")
	private Instant reviewedAt;

	@Column(name = "target_academic_year_id")
	private Long targetAcademicYearId;

	@Column(name = "waitlist_position")
	private Integer waitlistPosition;

	@Column(name = "next_follow_up_date")
	private LocalDate nextFollowUpDate;

	@Column(name = "follow_up_owner_id")
	private Long followUpOwnerId;

	@Column(name = "verified_by_user_id")
	private Long verifiedByUserId;

	@Column(name = "verified_at")
	private Instant verifiedAt;

	@Column(name = "admission_fee_amount", precision = 12, scale = 2)
	private BigDecimal admissionFeeAmount;

	@Column(name = "admission_fee_mode", length = 30)
	private String admissionFeeMode;

	@Column(name = "admission_fee_reference", length = 100)
	private String admissionFeeReference;

	@Column(name = "admission_fee_paid_on")
	private LocalDate admissionFeePaidOn;

	@Column(name = "admission_fee_recorded_by_user_id")
	private Long admissionFeeRecordedByUserId;

	@Column(name = "verification_notes", length = 1000)
	private String verificationNotes;

	public Applicant(Person person, LocalDate inquiryDate, String source, String notes) {
		this.person = person;
		this.inquiryDate = inquiryDate;
		this.source = source;
		this.notes = notes;
		this.status = ApplicantStatus.ENQUIRY;
	}

	public void recordInquiryDetails(GradeLevel desiredGrade, String guardianName, String guardianPhone, String guardianEmail) {
		this.desiredGrade = desiredGrade;
		recordGuardianContact(guardianName, guardianPhone, guardianEmail);
	}

	/** Changes what was verified, so any verification is cleared. */
	public void recordGuardianContact(String guardianName, String guardianPhone, String guardianEmail) {
		this.guardianName = guardianName;
		this.guardianPhone = guardianPhone;
		this.guardianEmail = guardianEmail;
		clearVerification();
	}

	public boolean isVerified() {
		return verifiedAt != null;
	}

	public void markVerified(Long userId, String notes) {
		this.verifiedByUserId = userId;
		this.verifiedAt = Instant.now();
		this.verificationNotes = notes;
	}

	/** Any later change to what was verified invalidates the verification. */
	public void clearVerification() {
		this.verifiedByUserId = null;
		this.verifiedAt = null;
		this.verificationNotes = null;
	}

	/** Informational only: never consulted when converting. */
	public void recordAdmissionFee(BigDecimal amount, String mode, String reference, LocalDate paidOn, Long userId) {
		this.admissionFeeAmount = amount;
		this.admissionFeeMode = mode;
		this.admissionFeeReference = reference;
		this.admissionFeePaidOn = paidOn;
		this.admissionFeeRecordedByUserId = userId;
	}

	/**
	 * The one stage-move method, checked against {@link ApplicantStatus#allowedNext()}. CONVERTED is never reachable
	 * here - see {@link #markConverted()}.
	 */
	public void transitionTo(ApplicantStatus to, String reason) {
		if (!status.allowedNext().contains(to)) {
			throw new IllegalStateException("An applicant at " + status + " cannot move to " + to);
		}
		boolean closing = to == ApplicantStatus.REJECTED || to == ApplicantStatus.WITHDRAWN;
		if (closing && (reason == null || reason.isBlank())) {
			throw new IllegalStateException("A reason is required to " + (to == ApplicantStatus.REJECTED ? "reject" : "withdraw"));
		}
		this.status = to;
		this.reviewedAt = Instant.now();
		if (to == ApplicantStatus.REJECTED) {
			this.rejectionReason = reason.trim();
		}
	}

	public void markConverted() {
		if (status != ApplicantStatus.OFFERED) {
			throw new IllegalStateException("Only an applicant with an offer can be converted");
		}
		this.status = ApplicantStatus.CONVERTED;
	}

	public void scheduleFollowUp(LocalDate nextFollowUpDate, Long ownerId) {
		this.nextFollowUpDate = nextFollowUpDate;
		this.followUpOwnerId = ownerId;
	}

	public void assignWaitlistPosition(Integer position) {
		this.waitlistPosition = position;
	}

	public void assignTargetAcademicYear(Long academicYearId) {
		this.targetAcademicYearId = academicYearId;
	}
}
