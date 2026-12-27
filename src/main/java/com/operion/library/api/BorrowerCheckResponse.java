package com.operion.library.api;

/** {@code blockedReason} is null when the person may borrow another book. */
public record BorrowerCheckResponse(String blockedReason) {
}
