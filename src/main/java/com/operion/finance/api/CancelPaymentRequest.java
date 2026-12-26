package com.operion.finance.api;

public record CancelPaymentRequest(String reason, Long approvedBy) {
}
