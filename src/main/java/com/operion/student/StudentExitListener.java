package com.operion.student;

import java.time.LocalDate;

/**
 * Told when a student leaves the school, inside the same transaction, so a service the student was using (a hostel
 * bed) is released together with the exit. A port in the student package, implemented by the services, so student
 * code never depends on them. Runs whether or not the service's module is switched on.
 */
public interface StudentExitListener {

	void studentLeft(Student student, LocalDate exitDate);
}
