package com.operion.billing;

import com.operion.organisation.DocumentNumberFormatter;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import com.operion.common.persistence.PersistenceConfig;

/** Hands out the next gapless platform document number. Joins the caller's transaction, so a rollback releases the number. */
@Service
public class PlatformDocumentNumberService {

	private final PlatformDocumentCounterRepository counterRepository;
	private final PlatformDocumentCounterInitializer counterInitializer;

	public PlatformDocumentNumberService(PlatformDocumentCounterRepository counterRepository,
			PlatformDocumentCounterInitializer counterInitializer) {
		this.counterRepository = counterRepository;
		this.counterInitializer = counterInitializer;
	}

	public record Issued(long sequence, String number) {
	}

	/** @param format template containing {FY} and {SEQ[:n]}, e.g. OP/{FY}/{SEQ:4} */
	@Transactional(transactionManager = PersistenceConfig.PLATFORM_TRANSACTION_MANAGER, propagation = Propagation.REQUIRED)
	public Issued next(PlatformDocumentType type, String financialYear, String format) {
		if (!counterRepository.existsByDocumentTypeAndFinancialYear(type, financialYear)) {
			try {
				counterInitializer.create(type, financialYear);
			} catch (DataIntegrityViolationException alreadyCreated) {
				// a concurrent issue created it first - fine
			}
		}
		PlatformDocumentCounter counter = counterRepository.findByDocumentTypeAndFinancialYear(type, financialYear)
				.orElseThrow(() -> new IllegalStateException("Counter row missing after creation"));
		long sequence = counter.consumeNext();
		counterRepository.save(counter);
		String template = format.replace("{FY}", financialYear);
		return new Issued(sequence, DocumentNumberFormatter.format(template, sequence, null, 0));
	}
}
