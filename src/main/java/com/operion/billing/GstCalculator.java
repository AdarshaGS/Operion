package com.operion.billing;

import com.operion.common.InvalidRequestException;
import com.operion.document.pdf.MoneyText;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

/**
 * Pure GST maths for platform invoices. Per line: taxable = r2(qty x price - discount) (must be >= 0);
 * INTRA cgst = sgst = r2(taxable x rate / 200), INTER igst = r2(taxable x rate / 100); r2 is HALF_UP to paise.
 * Totals are the sum of lines; the grand total rounds the exact total to the rupee (HALF_UP) and the difference is round_off.
 */
public final class GstCalculator {

	private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2);

	private GstCalculator() {
	}

	public record LineInput(BigDecimal quantity, BigDecimal unitPrice, BigDecimal discount, BigDecimal gstRate) {
	}

	public record LineResult(BigDecimal taxableValue, BigDecimal cgst, BigDecimal sgst, BigDecimal igst, BigDecimal lineTotal) {
	}

	public record Result(SupplyType supplyType, List<LineResult> lines, BigDecimal taxableTotal, BigDecimal cgstTotal, BigDecimal sgstTotal,
			BigDecimal igstTotal, BigDecimal exactTotal, BigDecimal roundOff, BigDecimal grandTotal) {

		public String amountInWords() {
			return MoneyText.inWords(grandTotal, "INR");
		}
	}

	public static SupplyType supplyType(String supplierStateCode, String placeOfSupplyStateCode) {
		return supplierStateCode != null && supplierStateCode.equals(placeOfSupplyStateCode) ? SupplyType.INTRA : SupplyType.INTER;
	}

	public static Result calculate(SupplyType supplyType, List<LineInput> inputs) {
		if (supplyType == null) {
			throw new InvalidRequestException("Supply type is required");
		}
		List<LineResult> lines = new ArrayList<>();
		BigDecimal taxable = ZERO;
		BigDecimal cgst = ZERO;
		BigDecimal sgst = ZERO;
		BigDecimal igst = ZERO;
		for (LineInput in : inputs) {
			BigDecimal qty = require(in.quantity(), "Quantity");
			BigDecimal price = require(in.unitPrice(), "Unit price");
			BigDecimal discount = in.discount() == null ? BigDecimal.ZERO : in.discount();
			BigDecimal rate = require(in.gstRate(), "GST rate");
			if (qty.signum() < 0 || price.signum() < 0 || discount.signum() < 0 || rate.signum() < 0) {
				throw new InvalidRequestException("Quantity, unit price, discount and GST rate cannot be negative");
			}
			BigDecimal lineTaxable = r2(qty.multiply(price).subtract(discount));
			if (lineTaxable.signum() < 0) {
				throw new InvalidRequestException("Discount cannot exceed the line value");
			}
			BigDecimal lineCgst = ZERO;
			BigDecimal lineSgst = ZERO;
			BigDecimal lineIgst = ZERO;
			if (supplyType == SupplyType.INTRA) {
				lineCgst = r2(lineTaxable.multiply(rate).divide(BigDecimal.valueOf(200)));
				lineSgst = lineCgst;
			} else {
				lineIgst = r2(lineTaxable.multiply(rate).divide(BigDecimal.valueOf(100)));
			}
			BigDecimal lineTotal = lineTaxable.add(lineCgst).add(lineSgst).add(lineIgst);
			lines.add(new LineResult(lineTaxable, lineCgst, lineSgst, lineIgst, lineTotal));
			taxable = taxable.add(lineTaxable);
			cgst = cgst.add(lineCgst);
			sgst = sgst.add(lineSgst);
			igst = igst.add(lineIgst);
		}
		BigDecimal exact = taxable.add(cgst).add(sgst).add(igst);
		BigDecimal grand = exact.setScale(0, RoundingMode.HALF_UP).setScale(2);
		BigDecimal roundOff = grand.subtract(exact);
		return new Result(supplyType, List.copyOf(lines), taxable, cgst, sgst, igst, exact, roundOff, grand);
	}

	private static BigDecimal require(BigDecimal value, String name) {
		if (value == null) {
			throw new InvalidRequestException(name + " is required");
		}
		return value;
	}

	private static BigDecimal r2(BigDecimal value) {
		return value.setScale(2, RoundingMode.HALF_UP);
	}
}
