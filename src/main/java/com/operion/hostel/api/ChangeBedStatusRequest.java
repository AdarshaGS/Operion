package com.operion.hostel.api;

import com.operion.hostel.HostelBedStatus;
import jakarta.validation.constraints.NotNull;

public record ChangeBedStatusRequest(@NotNull HostelBedStatus status) {
}
