package com.operion.hr;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface StaffBankDetailRepository extends JpaRepository<StaffBankDetail, Long> {

	Optional<StaffBankDetail> findByStaffProfileId(Long staffProfileId);

	/** Tenant-scoped by the entity's @TenantId filter, like every other query. */
	List<StaffBankDetail> findByStaffProfileIdIn(Collection<Long> staffProfileIds);
}
