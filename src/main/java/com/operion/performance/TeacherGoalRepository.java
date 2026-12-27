package com.operion.performance;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TeacherGoalRepository extends JpaRepository<TeacherGoal, Long> {

	List<TeacherGoal> findByCycleIdAndTeacherIdOrderByIdAsc(Long cycleId, Long teacherPersonId);

	/** Every goal in one cycle with its teacher loaded, for the cycle overview. */
	@Query("select g from TeacherGoal g join fetch g.teacher where g.cycle.id = :cycleId")
	List<TeacherGoal> findByCycleIdWithTeacher(@Param("cycleId") Long cycleId);

	/** The goal's cycle without loading either, so the cycle can be locked before its status is read. */
	@Query("select g.cycle.id from TeacherGoal g where g.id = :id")
	Optional<Long> findCycleIdById(@Param("id") Long id);

	/** Which people have a goal in which cycle - ids only, for the cycles list. */
	@Query("select new com.operion.performance.TeacherGoalRepository$GoalTeacher(g.cycle.id, g.teacher.id) from TeacherGoal g")
	List<GoalTeacher> findAllGoalTeachers();

	record GoalTeacher(Long cycleId, Long teacherId) {
	}
}
