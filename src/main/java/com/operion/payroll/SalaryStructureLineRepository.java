package com.operion.payroll;

import java.util.List;

import java.util.Collection;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SalaryStructureLineRepository extends JpaRepository<SalaryStructureLine, Long> {

	List<SalaryStructureLine> findBySalaryStructureId(Long salaryStructureId);

	/** The lines of many structures with their components, in one query. */
	@Query("select l from SalaryStructureLine l join fetch l.component where l.salaryStructure.id in :structureIds")
	List<SalaryStructureLine> findWithComponentsByStructureIds(@Param("structureIds") Collection<Long> structureIds);
}
