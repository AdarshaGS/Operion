package com.operion.billing;

import java.util.regex.Pattern;

import com.operion.common.InvalidRequestException;

/** Format, state-code and checksum validation of a GSTIN (and, for the platform's own profile, PAN consistency). */
public final class GstinValidator {

	private static final Pattern FORMAT = Pattern.compile("^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$");
	private static final String CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

	private GstinValidator() {
	}

	public static String normalise(String gstin) {
		return gstin == null ? null : gstin.trim().toUpperCase();
	}

	/**
	 * Validates an already-normalised GSTIN. {@code profileStateCode} (nullable) must equal the GSTIN's state;
	 * {@code pan} (nullable) must equal characters 3-12.
	 */
	public static void validate(String gstin, String profileStateCode, String pan) {
		if (gstin == null || !FORMAT.matcher(gstin).matches()) {
			throw new InvalidRequestException("GSTIN must be 15 characters in the standard GSTIN format");
		}
		if (IndianState.fromCode(gstin.substring(0, 2)).isEmpty()) {
			throw new InvalidRequestException("GSTIN starts with an unknown state code " + gstin.substring(0, 2));
		}
		if (checkDigit(gstin) != gstin.charAt(14)) {
			throw new InvalidRequestException("GSTIN checksum is wrong - please re-check the number");
		}
		if (profileStateCode != null && !gstin.startsWith(profileStateCode)) {
			throw new InvalidRequestException("GSTIN state code " + gstin.substring(0, 2) + " does not match the selected state " + profileStateCode);
		}
		if (pan != null && !gstin.substring(2, 12).equals(pan)) {
			throw new InvalidRequestException("GSTIN does not contain the PAN " + pan);
		}
	}

	/** The expected 15th character for the first 14 characters of {@code gstin}. */
	public static char checkDigit(String gstin) {
		int sum = 0;
		for (int i = 0; i < 14; i++) {
			int value = CHARSET.indexOf(gstin.charAt(i));
			int product = value * (i % 2 == 0 ? 1 : 2);
			sum += product / 36 + product % 36;
		}
		return CHARSET.charAt((36 - sum % 36) % 36);
	}
}
