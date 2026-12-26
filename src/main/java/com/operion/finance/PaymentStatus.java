package com.operion.finance;

public enum PaymentStatus {
	CLEARED,
	BOUNCED,
	/** Voided by staff as a mistake; reverses the books only, never returns money. */
	CANCELLED
}
