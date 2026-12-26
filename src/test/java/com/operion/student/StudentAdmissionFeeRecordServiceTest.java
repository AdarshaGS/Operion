package com.operion.student;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Optional;

import com.operion.identity.Person;
import org.junit.jupiter.api.Test;

class StudentAdmissionFeeRecordServiceTest {

	private final StudentRepository studentRepository = mock(StudentRepository.class);
	private final ApplicantRepository applicantRepository = mock(ApplicantRepository.class);
	private final StudentAdmissionFeeRecordService service = new StudentAdmissionFeeRecordService(studentRepository,
			applicantRepository);

	@Test
	void returnsNullFieldsWhenNoApplicantFeeRecorded() {
		Student student = mock(Student.class);
		Person person = mock(Person.class);
		when(person.getId()).thenReturn(5L);
		when(student.getPerson()).thenReturn(person);
		when(studentRepository.findById(1L)).thenReturn(Optional.of(student));
		when(applicantRepository.findFirstByPersonIdAndStatusOrderByIdDesc(5L, ApplicantStatus.CONVERTED))
				.thenReturn(Optional.empty());
		var r = service.get(1L);
		assertThat(r.amount()).isNull();
		assertThat(r.mode()).isNull();
		assertThat(r.reference()).isNull();
		assertThat(r.paidOn()).isNull();
	}

	@Test
	void unknownStudentIsRejected() {
		when(studentRepository.findById(9L)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> service.get(9L)).isInstanceOf(IllegalArgumentException.class);
	}
}
