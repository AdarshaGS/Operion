package com.operion.billing;

import com.operion.common.persistence.PersistenceConfig;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Creates the first counter row for a (document type, financial year) in its own short platform-plane transaction,
 * committed before the caller takes the pessimistic lock (see FeeDocumentCounterInitializer for why). Separate bean so
 * REQUIRES_NEW goes through the proxy.
 */
@Component
public class PlatformDocumentCounterInitializer {

	private final PlatformDocumentCounterRepository counterRepository;

	public PlatformDocumentCounterInitializer(PlatformDocumentCounterRepository counterRepository) {
		this.counterRepository = counterRepository;
	}

	/** A concurrent creator winning the race surfaces as DataIntegrityViolationException - callers treat that as "it exists now". */
	@Transactional(transactionManager = PersistenceConfig.PLATFORM_TRANSACTION_MANAGER, propagation = Propagation.REQUIRES_NEW)
	public void create(PlatformDocumentType documentType, String financialYear) {
		counterRepository.saveAndFlush(new PlatformDocumentCounter(documentType, financialYear));
	}
}
