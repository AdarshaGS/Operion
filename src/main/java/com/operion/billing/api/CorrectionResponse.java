package com.operion.billing.api;

/** Result of correcting an issued invoice: the credit note that reverses it, and the new pre-filled draft. */
public record CorrectionResponse(PlatformInvoiceResponse creditNote, PlatformInvoiceResponse newDraft) {
}
