package com.operion.finance;

/**
 * Who a fee line applies to. EVERYONE and CLASS lines charge the class's current students and anyone who
 * joins later; a STUDENT line charges only the students it was applied to, never automatically.
 */
public enum FeeAppliesTo {
	STUDENT(1),
	CLASS(2),
	EVERYONE(3);

	private final int breadth;

	FeeAppliesTo(int breadth) {
		this.breadth = breadth;
	}

	/** True for the scopes that follow later joiners (EVERYONE, CLASS). */
	public boolean followsJoiners() {
		return this != STUDENT;
	}

	/** Scope only widens: STUDENT, then CLASS, then EVERYONE. A null current scope (a legacy line) is the narrowest. */
	public boolean widens(FeeAppliesTo current) {
		return current == null || breadth > current.breadth;
	}
}
