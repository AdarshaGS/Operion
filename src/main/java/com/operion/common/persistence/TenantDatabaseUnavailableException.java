package com.operion.common.persistence;

/** An organisation's school database cannot be used right now; surfaced to clients as HTTP 503. */
public class TenantDatabaseUnavailableException extends RuntimeException {

	public TenantDatabaseUnavailableException(String message) {
		super(message);
	}

	public TenantDatabaseUnavailableException(String message, Throwable cause) {
		super(message, cause);
	}

	/** True when the throwable, or anything in its cause chain, is a TenantDatabaseUnavailableException. */
	public static boolean isCause(Throwable throwable) {
		java.util.Set<Throwable> seen = java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<>());
		for (Throwable t = throwable; t != null && seen.add(t); t = t.getCause()) {
			if (t instanceof TenantDatabaseUnavailableException) {
				return true;
			}
		}
		return false;
	}
}
