package com.operion.billing.expense;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.operion.common.BaseEntity;
import com.operion.common.persistence.PlatformPlane;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** One operator expense, recorded ex-GST with the GST paid held separately (input credit). Operator-owned, platform-wide. */
@Getter
@Entity
@Table(name = "expenses")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@PlatformPlane
public class Expense extends BaseEntity {

	@Column(name = "expense_date", nullable = false)
	private LocalDate expenseDate;

	@ManyToOne(optional = false, fetch = FetchType.EAGER)
	@JoinColumn(name = "category_id")
	private ExpenseCategory category;

	@Column(nullable = false, length = 150)
	private String vendor;

	@Column(name = "amount_excl_gst", nullable = false, precision = 12, scale = 2)
	private BigDecimal amountExclGst;

	@Column(name = "gst_paid", nullable = false, precision = 12, scale = 2)
	private BigDecimal gstPaid;

	@Enumerated(EnumType.STRING)
	@Column(name = "payment_mode", nullable = false, length = 20)
	private PaymentMode paymentMode;

	@Column(length = 100)
	private String reference;

	@Column(length = 1000)
	private String note;

	@Column(name = "repeats_monthly", nullable = false)
	private boolean repeatsMonthly;

	/** Id of the first expense in a monthly series; null for one-off expenses. */
	@Column(name = "series_id")
	private Long seriesId;

	@Version
	@Column(nullable = false)
	private Long version;

	public Expense(LocalDate expenseDate, ExpenseCategory category, String vendor, BigDecimal amountExclGst, BigDecimal gstPaid,
			PaymentMode paymentMode, String reference, String note, boolean repeatsMonthly, Long seriesId) {
		update(expenseDate, category, vendor, amountExclGst, gstPaid, paymentMode, reference, note, repeatsMonthly);
		this.seriesId = seriesId;
	}

	public void update(LocalDate expenseDate, ExpenseCategory category, String vendor, BigDecimal amountExclGst, BigDecimal gstPaid,
			PaymentMode paymentMode, String reference, String note, boolean repeatsMonthly) {
		this.expenseDate = expenseDate;
		this.category = category;
		this.vendor = vendor;
		this.amountExclGst = amountExclGst;
		this.gstPaid = gstPaid;
		this.paymentMode = paymentMode;
		this.reference = reference;
		this.note = note;
		this.repeatsMonthly = repeatsMonthly;
	}

	public void assignSeries(Long seriesId) {
		this.seriesId = seriesId;
	}
}
