package com.operion.academic;

import java.time.LocalDate;

import com.operion.common.TenantScopedEntity;
import com.operion.organisation.AcademicYear;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** An optional slice of an academic year (term / semester / quarter). Terms of one year never overlap. */
@Getter
@Entity
@Table(name = "academic_terms", uniqueConstraints = {
		@UniqueConstraint(name = "uq_academic_terms_year_seq", columnNames = { "organisation_id", "academic_year_id", "sequence_no" }),
		@UniqueConstraint(name = "uq_academic_terms_year_name", columnNames = { "organisation_id", "academic_year_id", "name" }) })
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AcademicTerm extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "academic_year_id")
	private AcademicYear academicYear;

	@Column(nullable = false, length = 100)
	private String name;

	@Column(name = "sequence_no", nullable = false)
	private int sequenceNo;

	@Column(name = "start_date", nullable = false)
	private LocalDate startDate;

	@Column(name = "end_date", nullable = false)
	private LocalDate endDate;

	public AcademicTerm(AcademicYear academicYear, String name, int sequenceNo, LocalDate startDate, LocalDate endDate) {
		this.academicYear = academicYear;
		update(name, sequenceNo, startDate, endDate);
	}

	public void update(String name, int sequenceNo, LocalDate startDate, LocalDate endDate) {
		this.name = name;
		this.sequenceNo = sequenceNo;
		this.startDate = startDate;
		this.endDate = endDate;
	}
}
