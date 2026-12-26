package com.operion.billing;

import com.operion.common.persistence.PlatformPlane;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

@PlatformPlane
public interface PlatformDocumentCounterRepository extends JpaRepository<PlatformDocumentCounter, Long> {

	boolean existsByDocumentTypeAndFinancialYear(PlatformDocumentType documentType, String financialYear);

	/** Locked so two concurrent issues in the same (type, FY) never hand out the same number. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	Optional<PlatformDocumentCounter> findByDocumentTypeAndFinancialYear(PlatformDocumentType documentType, String financialYear);
}
