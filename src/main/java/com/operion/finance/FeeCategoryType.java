package com.operion.finance;

public enum FeeCategoryType {
	GENERAL,
	TRANSPORT,
	HOSTEL;

	/** Charged through a service allotment (transport assignment, hostel bed), never to a whole class. */
	public boolean isServiceCharge() {
		return this == TRANSPORT || this == HOSTEL;
	}
}
