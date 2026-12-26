package com.operion.identity.auth;

/** What a sign-in attempt ended in. Internal only: the client always sees the same generic failure. */
public enum LoginOutcome {
	SUCCESS, BAD_CREDENTIALS, LOCKED_OUT, INACTIVE_USER, NO_ACTIVE_MEMBERSHIP, ORGANISATION_CLOSED
}
