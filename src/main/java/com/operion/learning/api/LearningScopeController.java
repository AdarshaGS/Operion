package com.operion.learning.api;

import java.util.List;

import com.operion.common.TenantContext;
import com.operion.learning.LearningAccessService;
import com.operion.learning.LearningFeatures;
import com.operion.learning.LearningScopeService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/learning/scope")
public class LearningScopeController {

	public record SectionOption(Long sectionId, Long classId, String className, String sectionName, List<Long> writableSubjectIds, Long campusId, Long academicYearId) {
	}

	public record SubjectOption(Long id, String name) {
	}

	public record ScopeResponse(boolean manager, boolean reviewer, List<SectionOption> sections, List<SubjectOption> subjects,
			boolean quizzesEnabled, boolean leaderboardsEnabled, boolean overviewVisible) {
	}

	private final LearningAccessService accessService;
	private final LearningScopeService scopeService;

	private final LearningFeatures features;

	public LearningScopeController(LearningAccessService accessService, LearningScopeService scopeService, LearningFeatures features) {
		this.features = features;
		this.accessService = accessService;
		this.scopeService = scopeService;
	}

	@GetMapping
	public ScopeResponse scope() {
		var scope = scopeService.scopeFor(accessService.resolve(TenantContext.getActorId()));
		return new ScopeResponse(scope.manager(), scope.reviewer(),
				scope.sections().stream().map(s -> new SectionOption(s.section().getId(), s.section().getSchoolClass().getId(),
						com.operion.learning.Labels.className(s.section()), s.section().getName(), s.writableSubjectIds(),
						s.section().getSchoolClass().getCampus().getId(), s.section().getSchoolClass().getAcademicYear().getId())).toList(),
				scope.subjects().stream().map(s -> new SubjectOption(s.getId(), s.getName())).toList(),
				features.quizzesEnabled(), features.leaderboardsEnabled(), scope.overviewVisible());
	}
}
