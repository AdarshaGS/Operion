package com.operion.learning.api;

import java.time.LocalDate;
import java.util.List;

import com.operion.common.TenantContext;
import com.operion.learning.LearningAccessService;
import com.operion.learning.LearningOverviewService;
import com.operion.learning.LearningOverviewService.Overview;
import com.operion.learning.LearningOverviewService.TeacherWithoutHomework;
import com.operion.learning.api.SyllabusResponses.SummaryResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The principal's overview. No {@code @RequirePermission}: LearningOverviewService checks manager/viewer on the resolved actor. */
@RestController
@RequestMapping("/api/v1/learning/overview")
public class LearningOverviewController {

	public record TeacherWithoutHomeworkResponse(Long personId, String name, List<String> sections, LocalDate lastAssignedOn) {

		static TeacherWithoutHomeworkResponse from(TeacherWithoutHomework t) {
			return new TeacherWithoutHomeworkResponse(t.personId(), t.name(), t.sections(), t.lastAssignedOn());
		}
	}

	public record OverviewResponse(long plansAwaitingReview, int homeworkDays, List<SummaryResponse> syllabusBehind,
			List<TeacherWithoutHomeworkResponse> teachersWithoutHomework) {

		static OverviewResponse from(Overview o) {
			return new OverviewResponse(o.plansAwaitingReview(), o.homeworkDays(),
					o.syllabusBehind().stream().map(SummaryResponse::from).toList(),
					o.teachersWithoutHomework().stream().map(TeacherWithoutHomeworkResponse::from).toList());
		}
	}

	private final LearningOverviewService overviewService;
	private final LearningAccessService accessService;

	public LearningOverviewController(LearningOverviewService overviewService, LearningAccessService accessService) {
		this.overviewService = overviewService;
		this.accessService = accessService;
	}

	@GetMapping
	public OverviewResponse overview(@RequestParam(required = false) Long campusId,
			@RequestParam(required = false) Long academicYearId) {
		var actor = accessService.resolve(TenantContext.getActorId());
		return OverviewResponse.from(overviewService.overview(actor, campusId, academicYearId));
	}
}
