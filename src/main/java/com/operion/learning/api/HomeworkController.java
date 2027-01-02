package com.operion.learning.api;

import java.util.List;

import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.learning.Homework;
import com.operion.learning.HomeworkService;
import com.operion.learning.LearningAccessService;
import com.operion.storage.AssetStorageService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * No {@code @RequirePermission}: shared by admins (LEARNING_VIEW/MANAGE) and portal teachers,
 * who carry no such codes - LearningAccessService resolves which sections the caller may touch.
 */
@RestController
@RequestMapping("/api/v1/learning/homework")
public class HomeworkController {

	private final HomeworkService homeworkService;
	private final LearningAccessService accessService;
	private final AssetStorageService storage;

	public HomeworkController(HomeworkService homeworkService, LearningAccessService accessService, AssetStorageService storage) {
		this.homeworkService = homeworkService;
		this.accessService = accessService;
		this.storage = storage;
	}

	@GetMapping
	public List<HomeworkResponse> list(@RequestParam(required = false) Long sectionId) {
		var actor = accessService.resolve(TenantContext.getActorId());
		return homeworkService.list(actor, sectionId).stream().map(v -> HomeworkResponse.from(v, storage)).toList();
	}

	@PostMapping("/sections")
	public List<HomeworkResponse> createForSections(@RequestBody AssignHomeworkSectionsRequest request) {
		var actor = accessService.resolve(TenantContext.getActorId());
		requireStored(request.attachmentRef());
		List<Homework> created = homeworkService.assignToSections(actor, request.sectionIds(), request.subjectId(),
				request.title(), request.description(), request.dueDate(), request.attachmentRef());
		return homeworkService.viewsOf(created).stream().map(v -> HomeworkResponse.from(v, storage)).toList();
	}

	@PutMapping("/{id}")
	public HomeworkResponse update(@PathVariable Long id, @RequestBody UpdateHomeworkRequest request) {
		var actor = accessService.resolve(TenantContext.getActorId());
		requireStored(request.attachmentRef());
		Homework h = homeworkService.update(actor, id, request.title(), request.description(), request.dueDate(),
				request.attachmentRef());
		return HomeworkResponse.from(homeworkService.viewOf(h), storage);
	}

	/** An attachment must be a file this organisation uploaded, never a path or a made-up name. */
	private void requireStored(String attachmentRef) {
		if (attachmentRef != null && !attachmentRef.isBlank() && !storage.exists(attachmentRef)) {
			throw new InvalidRequestException("The attachment does not refer to an uploaded file");
		}
	}

	@PutMapping("/{id}/checks")
	public List<HomeworkTrackingRowResponse> saveChecks(@PathVariable Long id, @RequestBody SaveHomeworkChecksRequest request) {
		var actor = accessService.resolve(TenantContext.getActorId());
		var inputs = request.checks() == null ? null : request.checks().stream()
				.map(c -> c == null ? null : new HomeworkService.CheckInput(c.studentId(), c.result(), c.note())).toList();
		return homeworkService.saveChecks(actor, id, inputs).stream().map(r -> HomeworkTrackingRowResponse.from(r, storage)).toList();
	}

	@PostMapping("/{id}/cancel")
	public HomeworkResponse cancel(@PathVariable Long id) {
		var actor = accessService.resolve(TenantContext.getActorId());
		Homework h = homeworkService.cancel(actor, id);
		return HomeworkResponse.from(homeworkService.viewOf(h), storage);
	}

	@GetMapping("/{id}/submissions")
	public List<HomeworkTrackingRowResponse> submissions(@PathVariable Long id) {
		var actor = accessService.resolve(TenantContext.getActorId());
		return homeworkService.tracking(actor, id).stream().map(r -> HomeworkTrackingRowResponse.from(r, storage)).toList();
	}

	@PostMapping("/submissions/{submissionId}/review")
	public HomeworkTrackingRowResponse.Reviewed review(@PathVariable Long submissionId, @RequestBody ReviewRequest request) {
		var actor = accessService.resolve(TenantContext.getActorId());
		var s = homeworkService.review(actor, submissionId, request.feedback());
		return new HomeworkTrackingRowResponse.Reviewed(s.getId(), s.getStatus().name(), s.getFeedback());
	}
}
