package com.operion.billing;

import com.operion.common.persistence.PlatformPlane;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

@PlatformPlane
public interface PlatformInvoiceRepository extends JpaRepository<PlatformInvoice, Long> {

	List<PlatformInvoice> findByOrganisationIdOrderByPeriodStartDesc(Long organisationId);

	/** Locks the row so issue/correct on the same invoice serialise. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select i from PlatformInvoice i where i.id = :id")
	Optional<PlatformInvoice> findForUpdate(@Param("id") Long id);

	/** Platform-wide listing (the platform plane is the one place cross-organisation reads are allowed); both filters optional. */
	@Query("select i from PlatformInvoice i where (:type is null or i.documentType = :type) and (:status is null or i.status = :status) order by i.id desc")
	List<PlatformInvoice> search(@Param("type") PlatformDocumentType type, @Param("status") PlatformInvoiceStatus status);

	/** Platform-wide income query (cross-organisation by design, like search): documents of one type/status paid in [from, to). */
	List<PlatformInvoice> findByDocumentTypeAndStatusAndPaidAtGreaterThanEqualAndPaidAtLessThan(PlatformDocumentType documentType,
			PlatformInvoiceStatus status, Instant from, Instant to);
}
