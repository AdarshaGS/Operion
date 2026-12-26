package com.operion.payroll;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-scoped by the entity's @TenantId filter. */
public interface TdsSettingsRepository extends JpaRepository<TdsSettings, Long> {

	Optional<TdsSettings> findFirstByEffectiveFromLessThanEqualOrderByEffectiveFromDesc(LocalDate date);

	Optional<TdsSettings> findByEffectiveFrom(LocalDate effectiveFrom);

	List<TdsSettings> findAllByOrderByEffectiveFromDesc();
}
