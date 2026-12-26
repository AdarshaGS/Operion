package com.operion.payroll;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-scoped by the entity's @TenantId filter. */
public interface PayrollStatutorySettingsRepository extends JpaRepository<PayrollStatutorySettings, Long> {

	Optional<PayrollStatutorySettings> findFirstByEffectiveFromLessThanEqualOrderByEffectiveFromDesc(LocalDate date);

	Optional<PayrollStatutorySettings> findByEffectiveFrom(LocalDate effectiveFrom);

	List<PayrollStatutorySettings> findAllByOrderByEffectiveFromDesc();
}
