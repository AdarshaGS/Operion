package com.operion.hostel.api;

import com.operion.hostel.HostelStatus;
import jakarta.validation.constraints.NotNull;

public record ChangeHostelStatusRequest(@NotNull HostelStatus status) {
}
