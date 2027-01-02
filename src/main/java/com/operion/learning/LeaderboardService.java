package com.operion.learning;

import com.operion.common.InvalidRequestException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import com.operion.authorization.AuthorizationDeniedException;
import com.operion.examination.MarksEntry;
import com.operion.examination.MarksEntryRepository;
import com.operion.identity.PersonRepository;
import com.operion.student.AdmissionFeeGate;
import com.operion.student.StudentEnrollment;
import com.operion.student.StudentEnrollmentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Leaderboards and reward-granting (#231). Student boards are per section and kept as separate
 * tracks (quiz vs academic assessment vs rewards) - they are never blended into one score.
 */
@Service
@Transactional
public class LeaderboardService {

	public enum Track {
		QUIZ,
		ACADEMIC,
		REWARD
	}

	public record BoardEntry(StudentEnrollment enrollment, double score, int rank) {
	}

	/** A student's own position on one track; rank is null when they have no score on it yet. */
	public record Standing(Integer rank, int of, Double score) {
	}

	static final int MAX_REWARD_POINTS = 100;

	private final StudentEnrollmentRepository enrollmentRepository;
	private final QuizRepository quizRepository;
	private final QuizAttemptRepository attemptRepository;
	private final MarksEntryRepository marksEntryRepository;
	private final StudentRewardRepository rewardRepository;
	private final PersonRepository personRepository;
	private final AdmissionFeeGate admissionFeeGate;

	public LeaderboardService(StudentEnrollmentRepository enrollmentRepository, QuizRepository quizRepository,
			QuizAttemptRepository attemptRepository, MarksEntryRepository marksEntryRepository, StudentRewardRepository rewardRepository,
			PersonRepository personRepository, AdmissionFeeGate admissionFeeGate) {
		this.enrollmentRepository = enrollmentRepository;
		this.quizRepository = quizRepository;
		this.attemptRepository = attemptRepository;
		this.marksEntryRepository = marksEntryRepository;
		this.rewardRepository = rewardRepository;
		this.personRepository = personRepository;
		this.admissionFeeGate = admissionFeeGate;
	}

	@Transactional(readOnly = true)
	public List<BoardEntry> studentBoard(LearningActor actor, Long sectionId, Track track) {
		actor.requireReadSection(sectionId);
		return board(sectionId, track);
	}

	/** Where one child stands in their section on every track, without exposing anyone else. */
	@Transactional(readOnly = true)
	public Map<Track, Standing> standing(StudentEnrollment enrollment) {
		Map<Track, Standing> result = new EnumMap<>(Track.class);
		for (Track track : Track.values()) {
			List<BoardEntry> entries = board(enrollment.getSection().getId(), track);
			BoardEntry mine = entries.stream().filter(e -> e.enrollment().getId().equals(enrollment.getId())).findFirst().orElse(null);
			result.put(track, new Standing(mine == null ? null : mine.rank(), entries.size(), mine == null ? null : mine.score()));
		}
		return result;
	}

	/** Current students of a section the caller can read - the pick list for granting a reward. */
	@Transactional(readOnly = true)
	public List<StudentEnrollment> sectionStudents(LearningActor actor, Long sectionId) {
		actor.requireReadSection(sectionId);
		return enrollmentRepository.findBySectionIdAndCurrentTrue(sectionId).stream()
				.sorted(Comparator.comparing((StudentEnrollment e) -> e.getRollNumber() == null ? Integer.MAX_VALUE : e.getRollNumber())).toList();
	}

	public StudentReward grant(LearningActor actor, Long enrollmentId, String title, int points, String reason, Instant now) {
		StudentEnrollment enrollment = enrollmentRepository.findById(enrollmentId)
				.orElseThrow(() -> new IllegalArgumentException("Enrollment not found: " + enrollmentId));
		if (!enrollment.isCurrent()) {
			throw new InvalidRequestException("Rewards can only be granted to currently enrolled students");
		}
		if (!actor.managesSection(enrollment.getSection().getId()) && !actor.teaches(enrollment.getSection().getId())) {
			throw new AuthorizationDeniedException("You do not teach this student's section");
		}
		admissionFeeGate.requireAllowed(enrollment, "grant a reward");
		if (title == null || title.isBlank() || title.trim().length() > 200) {
			throw new InvalidRequestException("A reward needs a title of up to 200 characters");
		}
		if (points < 1 || points > MAX_REWARD_POINTS) {
			throw new InvalidRequestException("Points must be between 1 and " + MAX_REWARD_POINTS);
		}
		if (reason != null && reason.length() > 1000) {
			throw new InvalidRequestException("The reason is too long");
		}
		return rewardRepository.save(new StudentReward(enrollment.getStudent(), title.trim(),
				points, reason == null || reason.isBlank() ? null : reason.trim(), personRepository.findById(actor.personId()).orElseThrow(), now));
	}

	@Transactional(readOnly = true)
	public List<StudentReward> rewardsInSection(LearningActor actor, Long sectionId) {
		actor.requireReadSection(sectionId);
		List<Long> studentIds = enrollmentRepository.findBySectionIdAndCurrentTrue(sectionId).stream().map(e -> e.getStudent().getId()).toList();
		return studentIds.isEmpty() ? List.of() : rewardRepository.findByStudentIdInOrderByGrantedAtDescIdDesc(studentIds);
	}

	@Transactional(readOnly = true)
	public List<StudentReward> rewardsOf(Long studentId) {
		return rewardRepository.findByStudentIdOrderByGrantedAtDescIdDesc(studentId);
	}

	private List<BoardEntry> board(Long sectionId, Track track) {
		List<StudentEnrollment> enrollments = enrollmentRepository.findBySectionIdAndCurrentTrue(sectionId);
		Map<Long, Double> scores = switch (track) {
			case QUIZ -> quizScores(sectionId);
			case ACADEMIC -> academicScores(sectionId);
			case REWARD -> rewardScores(enrollments);
		};
		List<StudentEnrollment> scored = enrollments.stream().filter(e -> scores.containsKey(e.getStudent().getId()))
				.sorted(Comparator.comparingDouble((StudentEnrollment e) -> scores.get(e.getStudent().getId())).reversed()
						.thenComparing(e -> e.getRollNumber() == null ? Integer.MAX_VALUE : e.getRollNumber()))
				.toList();
		List<BoardEntry> result = new ArrayList<>();
		for (int i = 0; i < scored.size(); i++) {
			double score = scores.get(scored.get(i).getStudent().getId());
			int rank = i > 0 && result.get(i - 1).score() == score ? result.get(i - 1).rank() : i + 1;
			result.add(new BoardEntry(scored.get(i), score, rank));
		}
		return result;
	}

	/** Average quiz percentage across the student's attempts at published quizzes of the section. */
	private Map<Long, Double> quizScores(Long sectionId) {
		List<Long> quizIds = quizRepository.findBySectionIdAndStatusOrderByOpensAtDescIdDesc(sectionId, QuizStatus.PUBLISHED).stream().map(Quiz::getId).toList();
		if (quizIds.isEmpty()) {
			return Map.of();
		}
		return attemptRepository.findByQuizIdIn(quizIds).stream()
				.collect(Collectors.groupingBy(a -> a.getStudent().getId(), Collectors.averagingDouble(QuizAttempt::percentage)));
	}

	/** Total marks obtained over total maximum marks across the exams the student sat (absences excluded). */
	private Map<Long, Double> academicScores(Long sectionId) {
		Map<Long, double[]> sums = new HashMap<>();
		for (MarksEntry m : marksEntryRepository.findByStudentEnrollmentSectionId(sectionId)) {
			if (m.isAbsent()) {
				continue;
			}
			double[] s = sums.computeIfAbsent(m.getStudentEnrollment().getStudent().getId(), k -> new double[2]);
			s[0] += m.getMarksObtained();
			s[1] += m.getExamSchedule().getMaxMarks();
		}
		Map<Long, Double> result = new HashMap<>();
		sums.forEach((studentId, s) -> {
			if (s[1] > 0) {
				result.put(studentId, s[0] * 100.0 / s[1]);
			}
		});
		return result;
	}

	private Map<Long, Double> rewardScores(List<StudentEnrollment> enrollments) {
		List<Long> studentIds = enrollments.stream().map(e -> e.getStudent().getId()).toList();
		if (studentIds.isEmpty()) {
			return Map.of();
		}
		return rewardRepository.findByStudentIdInOrderByGrantedAtDescIdDesc(studentIds).stream()
				.collect(Collectors.groupingBy(r -> r.getStudent().getId(), Collectors.summingDouble(StudentReward::getPoints)));
	}
}
