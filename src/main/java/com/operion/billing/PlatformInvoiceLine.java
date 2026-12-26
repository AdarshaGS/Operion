package com.operion.billing;

import com.operion.common.BaseEntity;
import com.operion.common.persistence.PlatformPlane;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** One line of a platform invoice / credit note. Owned by PlatformInvoice (cascade + orphan removal); computed amounts come from GstCalculator. */
@Getter
@Entity
@Table(name = "platform_invoice_lines")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@PlatformPlane
public class PlatformInvoiceLine extends BaseEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "invoice_id", nullable = false)
	private PlatformInvoice invoice;

	@Column(name = "line_no", nullable = false)
	private int lineNo;

	@Column(nullable = false, length = 500)
	private String description;

	@Column(length = 10)
	private String sac;

	@Column(nullable = false, precision = 12, scale = 3)
	private BigDecimal quantity;

	@Column(name = "unit_price", nullable = false, precision = 12, scale = 2)
	private BigDecimal unitPrice;

	@Column(nullable = false, precision = 12, scale = 2)
	private BigDecimal discount;

	@Column(name = "gst_rate", nullable = false, precision = 5, scale = 2)
	private BigDecimal gstRate;

	@Column(name = "taxable_value", nullable = false, precision = 12, scale = 2)
	private BigDecimal taxableValue;

	@Column(nullable = false, precision = 12, scale = 2)
	private BigDecimal cgst;

	@Column(nullable = false, precision = 12, scale = 2)
	private BigDecimal sgst;

	@Column(nullable = false, precision = 12, scale = 2)
	private BigDecimal igst;

	@Column(name = "line_total", nullable = false, precision = 12, scale = 2)
	private BigDecimal lineTotal;

	public PlatformInvoiceLine(PlatformInvoice invoice, int lineNo, String description, String sac, BigDecimal quantity, BigDecimal unitPrice,
			BigDecimal discount, BigDecimal gstRate) {
		this.invoice = invoice;
		this.lineNo = lineNo;
		this.description = description;
		this.sac = sac;
		this.quantity = quantity;
		this.unitPrice = unitPrice;
		this.discount = discount == null ? BigDecimal.ZERO.setScale(2) : discount;
		this.gstRate = gstRate;
		this.taxableValue = BigDecimal.ZERO.setScale(2);
		this.cgst = BigDecimal.ZERO.setScale(2);
		this.sgst = BigDecimal.ZERO.setScale(2);
		this.igst = BigDecimal.ZERO.setScale(2);
		this.lineTotal = BigDecimal.ZERO.setScale(2);
	}

	void applyComputed(GstCalculator.LineResult result) {
		this.taxableValue = result.taxableValue();
		this.cgst = result.cgst();
		this.sgst = result.sgst();
		this.igst = result.igst();
		this.lineTotal = result.lineTotal();
	}
}
