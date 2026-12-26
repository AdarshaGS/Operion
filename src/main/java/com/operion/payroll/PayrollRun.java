package com.operion.payroll;

import java.time.Instant;
import java.time.YearMonth;

import com.operion.common.TenantScopedEntity;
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
 * One month's payroll. DRAFT -> SUBMITTED (awaiting review; a reviewer can return it to DRAFT) -> FINALIZED
 * (locked, on approval) -> SUPERSEDED (only when a correction run
 * for the same month is finalized). A correction is a new run pointing back at the one it
 * replaces - finalized payslips are never edited, same lock-then-explicit-correction shape as
 * published report cards.
 */
@Getter
@Entity
@Table(name = "payroll_runs")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PayrollRun extends TenantScopedEntity {

	@Column(name = "pay_year", nullable = false)
	private int payYear;

	@Column(name = "pay_month", nullable = false)
	private int payMonth;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private PayrollRunStatus status;

	/** Set on a correction run: the finalized run it will replace once finalized itself. */
	@ManyToOne
	@JoinColumn(name = "supersedes_run_id")
	private PayrollRun supersedes;

	@Column(name = "finalized_at")
	private Instant finalizedAt;

	public PayrollRun(YearMonth period, PayrollRun supersedes) {
		this.payYear = period.getYear();
		this.payMonth = period.getMonthValue();
		this.supersedes = supersedes;
		this.status = PayrollRunStatus.DRAFT;
	}

	@Column(name = "submitted_by")
	private Long submittedBy;

	@Column(name = "submitted_at")
	private Instant submittedAt;

	@Column(name = "approved_by")
	private Long approvedBy;

	@Column(name = "approved_at")
	private Instant approvedAt;

	/** The latest return note; cleared on re-submit (earlier notes stay in the audit log). */
	@Column(name = "return_note", length = 500)
	private String returnNote;

	public YearMonth period() {
		return YearMonth.of(payYear, payMonth);
	}

	public void submit(Long actorId) {
		if (status != PayrollRunStatus.DRAFT) {
			throw new IllegalStateException("Only a draft payroll run can be submitted");
		}
		this.status = PayrollRunStatus.SUBMITTED;
		this.submittedBy = actorId;
		this.submittedAt = Instant.now();
		this.returnNote = null;
	}

	public void returnToDraft(String note) {
		if (status != PayrollRunStatus.SUBMITTED) {
			throw new IllegalStateException("Only a submitted payroll run can be returned");
		}
		this.status = PayrollRunStatus.DRAFT;
		this.returnNote = note;
	}

	public void approve(Long actorId) {
		if (status != PayrollRunStatus.SUBMITTED) {
			throw new IllegalStateException("Only a submitted payroll run can be approved");
		}
		this.status = PayrollRunStatus.FINALIZED;
		this.approvedBy = actorId;
		this.approvedAt = Instant.now();
		this.finalizedAt = this.approvedAt;
	}

	public void markSuperseded() {
		if (status != PayrollRunStatus.FINALIZED) {
			throw new IllegalStateException("Only a finalized payroll run can be superseded");
		}
		this.status = PayrollRunStatus.SUPERSEDED;
	}
}
