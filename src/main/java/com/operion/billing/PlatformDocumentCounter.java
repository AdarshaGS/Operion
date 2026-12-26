package com.operion.billing;

import com.operion.common.BaseEntity;
import com.operion.common.persistence.PlatformPlane;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** Gapless numbering sequence per (document type, financial year), incremented under the repository's pessimistic write lock. */
@Getter
@Entity
@Table(name = "platform_document_counters", uniqueConstraints = @UniqueConstraint(columnNames = { "document_type", "financial_year" }))
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@PlatformPlane
public class PlatformDocumentCounter extends BaseEntity {

	@Enumerated(EnumType.STRING)
	@Column(name = "document_type", nullable = false, length = 20)
	private PlatformDocumentType documentType;

	@Column(name = "financial_year", nullable = false, length = 5, columnDefinition = "char(5)")
	private String financialYear;

	@Column(name = "next_number", nullable = false)
	private long nextNumber;

	public PlatformDocumentCounter(PlatformDocumentType documentType, String financialYear) {
		this.documentType = documentType;
		this.financialYear = financialYear;
		this.nextNumber = 1;
	}

	/** Must only be called while holding the repository's pessimistic write lock on this row. */
	public long consumeNext() {
		long number = nextNumber;
		nextNumber++;
		return number;
	}
}
