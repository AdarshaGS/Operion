package com.operion.student;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface ApplicantStageHistoryRepository extends JpaRepository<ApplicantStageHistory, Long> {

	List<ApplicantStageHistory> findByApplicantIdOrderByChangedAtAscIdAsc(Long applicantId);
}
