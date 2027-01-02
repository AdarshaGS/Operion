package com.operion.learning;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface SyllabusTopicRepository extends JpaRepository<SyllabusTopic, Long> {

	List<SyllabusTopic> findBySchoolClassIdAndSubjectIdAndStatusOrderByOrdinalAscIdAsc(Long schoolClassId, Long subjectId,
			SyllabusTopicStatus status);

	List<SyllabusTopic> findBySchoolClassIdInAndStatus(Collection<Long> schoolClassIds, SyllabusTopicStatus status);
}
