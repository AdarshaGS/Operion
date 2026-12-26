package com.operion.finance;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;

public interface FeeCategoryRepository extends JpaRepository<FeeCategory, Long> {

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select c from FeeCategory c where c.id = :id")
	Optional<FeeCategory> findByIdForUpdate(@Param("id") Long id);

	List<FeeCategory> findByStatus(FeeCategoryStatus status);

	Optional<FeeCategory> findByNameIgnoreCase(String name);

	Optional<FeeCategory> findByCodeIgnoreCase(String code);
}
