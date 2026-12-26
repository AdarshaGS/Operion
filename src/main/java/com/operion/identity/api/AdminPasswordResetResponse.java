package com.operion.identity.api;

/** method is EMAIL_LINK or TEMPORARY_PASSWORD; temporaryPassword is non-null only for the latter and is shown once. */
public record AdminPasswordResetResponse(String method, String temporaryPassword) {
}
