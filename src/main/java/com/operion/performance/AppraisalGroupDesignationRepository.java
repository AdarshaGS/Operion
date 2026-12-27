package com.operion.performance;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AppraisalGroupDesignationRepository extends JpaRepository<AppraisalGroupDesignation, Long> {

	List<AppraisalGroupDesignation> findByGroupId(Long groupId);
}
