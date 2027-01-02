package com.operion.learning.api;

import java.time.LocalDate;
import java.util.List;

import com.operion.common.TenantContext;
import com.operion.learning.LearningAccessService;
import com.operion.learning.SyllabusService;
import com.operion.learning.SyllabusService.TopicInput;
import com.operion.learning.api.SyllabusResponses.SummaryResponse;
import com.operion.learning.api.SyllabusResponses.SyllabusResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * No {@code @RequirePermission}: shared by admins (LEARNING_VIEW/MANAGE) and portal teachers, who carry no such codes -
 * SyllabusService scopes every call through the resolved LearningActor.
 */
@RestController
@RequestMapping("/api/v1/learning/syllabus")
public class SyllabusController {

	public record TopicRequest(String chapter, String title, LocalDate plannedDate) {
		TopicInput toInput() {
			return new TopicInput(chapter, title, plannedDate);
		}
	}

	public record AddTopicsRequest(Long classId, Long subjectId, List<TopicRequest> topics) {
	}

	public record OrderRequest(Long classId, Long subjectId, List<Long> topicIds) {
	}

	public record ProgressRequest(Long sectionId, LocalDate completedOn) {
	}

	private final SyllabusService syllabusService;
	private final LearningAccessService accessService;

	public SyllabusController(SyllabusService syllabusService, LearningAccessService accessService) {
		this.syllabusService = syllabusService;
		this.accessService = accessService;
	}

	@GetMapping
	public SyllabusResponse get(@RequestParam Long classId, @RequestParam Long subjectId) {
		var actor = accessService.resolve(TenantContext.getActorId());
		return SyllabusResponse.from(syllabusService.get(actor, classId, subjectId));
	}

	@GetMapping("/summary")
	public List<SummaryResponse> summary() {
		var actor = accessService.resolve(TenantContext.getActorId());
		return syllabusService.summary(actor).stream().map(SummaryResponse::from).toList();
	}

	@PostMapping("/topics")
	public SyllabusResponse addTopics(@RequestBody AddTopicsRequest request) {
		var actor = accessService.resolve(TenantContext.getActorId());
		List<TopicInput> inputs = request.topics() == null ? null
				: request.topics().stream().map(t -> t == null ? null : t.toInput()).toList();
		return SyllabusResponse.from(syllabusService.addTopics(actor, request.classId(), request.subjectId(), inputs));
	}

	@PutMapping("/topics/{id}")
	public SyllabusResponse updateTopic(@PathVariable Long id, @RequestBody TopicRequest request) {
		var actor = accessService.resolve(TenantContext.getActorId());
		return SyllabusResponse.from(syllabusService.updateTopic(actor, id, request.toInput()));
	}

	@PutMapping("/order")
	public SyllabusResponse reorder(@RequestBody OrderRequest request) {
		var actor = accessService.resolve(TenantContext.getActorId());
		return SyllabusResponse.from(syllabusService.reorder(actor, request.classId(), request.subjectId(), request.topicIds()));
	}

	@PostMapping("/topics/{id}/archive")
	public SyllabusResponse archive(@PathVariable Long id) {
		var actor = accessService.resolve(TenantContext.getActorId());
		return SyllabusResponse.from(syllabusService.archive(actor, id));
	}

	@PutMapping("/topics/{id}/progress")
	public SyllabusResponse setProgress(@PathVariable Long id, @RequestBody ProgressRequest request) {
		var actor = accessService.resolve(TenantContext.getActorId());
		return SyllabusResponse.from(syllabusService.setProgress(actor, id, request.sectionId(), request.completedOn()));
	}
}
