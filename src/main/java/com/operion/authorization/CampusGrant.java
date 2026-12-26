package com.operion.authorization;

/** One ACTIVE, non-portal membership's contribution to a caller's campus scope - see {@link CampusScope}.
 * {@code campusId} is null for an organisation-wide membership; {@code allFunctionsCode} is non-null only
 * when the membership's role holds ALL_FUNCTIONS. */
public record CampusGrant(boolean owner, Long campusId, String allFunctionsCode) {
}
