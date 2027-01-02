package com.operion.learning;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface HomeworkCheckRepository extends JpaRepository<HomeworkCheck, Long> {

	List<HomeworkCheck> findByHomeworkId(Long homeworkId);

	List<HomeworkCheck> findByHomeworkIdIn(Collection<Long> homeworkIds);
}
