package com.operion.learning.api;

import java.time.LocalDate;

import com.operion.common.TenantContext;
import com.operion.learning.ClassDiaryService;
import com.operion.learning.LearningAccessService;
import com.operion.learning.api.DiaryResponses.ClassDiaryResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * No {@code @RequirePermission}: shared by admins and portal teachers - ClassDiaryService scopes every call through the
 * resolved LearningActor.
 */
@RestController
@RequestMapping("/api/v1/learning/diary")
public class ClassDiaryController {

	public record SaveDiaryRequest(Long sectionId, Long subjectId, LocalDate date, String taught, Long syllabusTopicId) {
	}

	private final ClassDiaryService diaryService;
	private final LearningAccessService accessService;

	public ClassDiaryController(ClassDiaryService diaryService, LearningAccessService accessService) {
		this.diaryService = diaryService;
		this.accessService = accessService;
	}

	@GetMapping
	public ClassDiaryResponse get(@RequestParam Long sectionId, @RequestParam LocalDate date) {
		var actor = accessService.resolve(TenantContext.getActorId());
		return ClassDiaryResponse.from(diaryService.get(actor, sectionId, date));
	}

	@PutMapping
	public ClassDiaryResponse save(@RequestBody SaveDiaryRequest request) {
		var actor = accessService.resolve(TenantContext.getActorId());
		return ClassDiaryResponse.from(diaryService.save(actor, request.sectionId(), request.subjectId(), request.date(),
				request.taught(), request.syllabusTopicId()));
	}
}
