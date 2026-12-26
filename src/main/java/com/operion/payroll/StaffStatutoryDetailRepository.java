package com.operion.payroll;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

/** Tenant-scoped by the entity's @TenantId filter. */
public interface StaffStatutoryDetailRepository extends JpaRepository<StaffStatutoryDetail, Long> {

	Optional<StaffStatutoryDetail> findByStaffProfileId(Long staffProfileId);
}
