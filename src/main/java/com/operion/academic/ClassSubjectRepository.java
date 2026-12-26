package com.operion.academic;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface ClassSubjectRepository extends JpaRepository<ClassSubject, Long> {

	List<ClassSubject> findBySchoolClassId(Long schoolClassId);

	Optional<ClassSubject> findBySchoolClassIdAndSubjectId(Long schoolClassId, Long subjectId);
}
