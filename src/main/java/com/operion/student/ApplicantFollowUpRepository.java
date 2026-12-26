package com.operion.student;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant filtering is applied by Hibernate's @TenantId on the entity. */
public interface ApplicantFollowUpRepository extends JpaRepository<ApplicantFollowUp, Long> {

	List<ApplicantFollowUp> findByApplicantIdOrderByFollowUpDateDescIdDesc(Long applicantId);
}
