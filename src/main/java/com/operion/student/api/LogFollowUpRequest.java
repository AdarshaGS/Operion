package com.operion.student.api;

import java.time.LocalDate;

import com.operion.student.FollowUpChannel;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record LogFollowUpRequest(@NotNull LocalDate followUpDate, @NotNull FollowUpChannel channel,
		@Size(max = 2000) String notes, @Size(max = 500) String outcome, LocalDate nextFollowUpDate,
		Long assignedUserId) {
}
