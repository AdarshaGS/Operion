package com.operion.hostel.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record AddBedRequest(@NotBlank @Size(max = 30) String label) {
}
