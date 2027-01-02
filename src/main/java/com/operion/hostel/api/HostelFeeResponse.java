package com.operion.hostel.api;

import java.math.BigDecimal;
import java.util.List;

import com.operion.hostel.HostelStayService;

/** A class missing from amounts has no amount set for this fee yet. */
public record HostelFeeResponse(Long feeCategoryId, String name, List<ClassAmount> amounts) {

	public record ClassAmount(Long schoolClassId, BigDecimal amount) {
	}

	static HostelFeeResponse from(HostelStayService.HostelFee fee) {
		return new HostelFeeResponse(fee.category().getId(), fee.category().getName(), fee.amountByClass().entrySet().stream()
				.map(entry -> new ClassAmount(entry.getKey(), entry.getValue())).toList());
	}
}
