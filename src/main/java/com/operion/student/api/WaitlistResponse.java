package com.operion.student.api;

import java.util.List;

import com.operion.student.ApplicantWaitlistService;

public record WaitlistResponse(Long gradeLevelId, Long academicYearId, SeatsInfo seats, List<ApplicantResponse> entries) {

	/** Information only - nothing blocks an offer when {@code available} is zero. */
	public record SeatsInfo(Integer capacity, long enrolled, Integer available) {
	}

	static WaitlistResponse from(ApplicantWaitlistService.Waitlist w) {
		var s = w.seats();
		return new WaitlistResponse(w.gradeLevelId(), w.academicYearId(),
				new SeatsInfo(s.capacity(), s.enrolled(), s.available()),
				w.entries().stream().map(ApplicantResponse::from).toList());
	}
}
