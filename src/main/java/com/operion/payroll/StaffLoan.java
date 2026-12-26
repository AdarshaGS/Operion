package com.operion.payroll;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.operion.common.InvalidRequestException;
import com.operion.common.TenantScopedEntity;
import com.operion.hr.StaffProfile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * A loan or salary advance to a staff member, recovered by a fixed monthly instalment through payroll. Recovery is only
 * recorded when a payroll run is approved (see {@link StaffLoanRecovery}); outstanding = principal - recovered.
 */
@Getter
@Entity
@Table(name = "staff_loans")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class StaffLoan extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "staff_profile_id")
	private StaffProfile staffProfile;

	@Enumerated(EnumType.STRING)
	@Column(name = "loan_type", nullable = false, length = 20)
	private StaffLoanType loanType;

	@Column(nullable = false, precision = 12, scale = 2)
	private BigDecimal principal;

	@Column(name = "monthly_installment", nullable = false, precision = 12, scale = 2)
	private BigDecimal monthlyInstallment;

	/** First of the month from which recovery starts. */
	@Column(name = "start_month", nullable = false)
	private LocalDate startMonth;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private StaffLoanStatus status;

	@Column(name = "recovered_amount", nullable = false, precision = 12, scale = 2)
	private BigDecimal recoveredAmount = BigDecimal.ZERO;

	@Column(length = 255)
	private String note;

	@Column(name = "close_note", length = 255)
	private String closeNote;

	@Version
	@Column(nullable = false)
	private Long version;

	public StaffLoan(StaffProfile staffProfile, StaffLoanType loanType, BigDecimal principal,
			BigDecimal monthlyInstallment, LocalDate startMonth, String note) {
		this.staffProfile = staffProfile;
		this.loanType = loanType;
		this.principal = principal;
		this.monthlyInstallment = monthlyInstallment;
		this.startMonth = startMonth;
		this.note = note;
		this.status = StaffLoanStatus.ACTIVE;
	}

	public BigDecimal outstanding() {
		return principal.subtract(recoveredAmount);
	}

	public void cancel() {
		if (status != StaffLoanStatus.ACTIVE) {
			throw new IllegalStateException("Only an active loan can be cancelled");
		}
		if (recoveredAmount.signum() > 0) {
			throw new IllegalStateException("This loan already has recoveries and cannot be cancelled - close it instead");
		}
		status = StaffLoanStatus.CANCELLED;
	}

	/** Manual close: written off or settled outside payroll. */
	public void close(String closeNote) {
		if (status != StaffLoanStatus.ACTIVE) {
			throw new IllegalStateException("Only an active loan can be closed");
		}
		if (closeNote == null || closeNote.isBlank()) {
			throw new InvalidRequestException("A note is required to close a loan");
		}
		this.closeNote = closeNote.trim();
		status = StaffLoanStatus.CLOSED;
	}

	/** Payroll approval: adds one recovery and closes the loan once the principal is fully recovered. */
	void recover(BigDecimal amount) {
		recoveredAmount = recoveredAmount.add(amount);
		if (recoveredAmount.compareTo(principal) >= 0 && status == StaffLoanStatus.ACTIVE) {
			status = StaffLoanStatus.CLOSED;
		}
	}

	/** A superseded run's recovery is undone; a loan that had closed by full recovery becomes active again. */
	void reverseRecovery(BigDecimal amount) {
		boolean closedByRecovery = status == StaffLoanStatus.CLOSED && closeNote == null
				&& recoveredAmount.compareTo(principal) >= 0;
		if (recoveredAmount.compareTo(amount) < 0) {
			throw new IllegalStateException("Cannot reverse a recovery of " + amount.toPlainString()
					+ ": only " + recoveredAmount.toPlainString() + " has been recovered on this loan");
		}
		recoveredAmount = recoveredAmount.subtract(amount);
		if (closedByRecovery && recoveredAmount.compareTo(principal) < 0) {
			status = StaffLoanStatus.ACTIVE;
		}
	}

	boolean closedByFullRecovery() {
		return status == StaffLoanStatus.CLOSED && closeNote == null && recoveredAmount.compareTo(principal) >= 0;
	}
}
