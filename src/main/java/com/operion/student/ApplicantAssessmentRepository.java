package com.operion.student;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant filtering is applied by Hibernate's @TenantId on the entity. */
public interface ApplicantAssessmentRepository extends JpaRepository<ApplicantAssessment, Long> {

	Optional<ApplicantAssessment> findByApplicantId(Long applicantId);
}
