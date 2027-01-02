package com.operion.hostel.api;

import com.operion.identity.Person;

final class HostelNames {

	private HostelNames() {
	}

	static String of(Person person) {
		return person.getLastName() == null ? person.getFirstName() : (person.getFirstName() + " " + person.getLastName()).trim();
	}
}
