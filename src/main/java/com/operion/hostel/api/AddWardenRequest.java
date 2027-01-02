package com.operion.hostel.api;

import java.time.LocalDate;

import com.operion.hostel.HostelWardenRole;
import jakarta.validation.constraints.NotNull;

public record AddWardenRequest(@NotNull Long staffProfileId, @NotNull HostelWardenRole role, @NotNull LocalDate fromDate) {
}
