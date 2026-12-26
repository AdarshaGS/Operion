package com.operion.billing;

import java.math.BigDecimal;

import com.operion.common.BaseEntity;
import com.operion.common.persistence.PlatformPlane;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@Entity
@Table(name = "pricing_model_slabs")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@PlatformPlane
public class PricingModelSlab extends BaseEntity {

	@Column(name = "sort_order", nullable = false)
	private int sortOrder;

	@Column(nullable = false, length = 50)
	private String label;

	@Column(name = "min_students", nullable = false)
	private int minStudents;

	/** Null = open-ended top band. */
	@Column(name = "max_students")
	private Integer maxStudents;

	@Column(name = "per_student_per_month", nullable = false, precision = 12, scale = 2)
	private BigDecimal perStudentPerMonth;

	@Column(name = "setup_fee", nullable = false, precision = 12, scale = 2)
	private BigDecimal setupFee;

	public PricingModelSlab(int sortOrder, String label, int minStudents, Integer maxStudents, BigDecimal perStudentPerMonth,
			BigDecimal setupFee) {
		this.sortOrder = sortOrder;
		this.label = label;
		this.minStudents = minStudents;
		this.maxStudents = maxStudents;
		this.perStudentPerMonth = perStudentPerMonth;
		this.setupFee = setupFee;
	}
}
