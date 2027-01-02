package com.operion.hostel.api;

import java.time.LocalDate;
import java.util.List;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Without a roomId or bedId, the free beds of the whole hostel are filled. feeCategoryId is the hostel fee to give each
 * student; null adds no fee.
 */
public record AllotStudentsRequest(Long roomId, Long bedId, @NotEmpty @Size(max = 200) List<@NotNull Long> studentIds, @NotNull LocalDate fromDate,
		Long feeCategoryId, Boolean genderConfirmed) {
}
