package com.operion.student;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant filtering is applied by Hibernate's @TenantId on the entity. */
public interface ApplicantAssessmentComponentRepository extends JpaRepository<ApplicantAssessmentComponent, Long> {

	List<ApplicantAssessmentComponent> findByAssessmentIdOrderByIdAsc(Long assessmentId);

	void deleteByAssessmentId(Long assessmentId);
}
