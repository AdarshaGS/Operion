package com.operion.organisation;

/** Readiness of an organisation's dedicated database; only ACTIVE is routable. */
public enum DatabaseStatus {
	PROVISIONING, ACTIVE, UNAVAILABLE
}
