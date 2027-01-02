package com.operion.hostel.api;

import com.operion.hostel.HostelGenderPolicy;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record UpdateHostelRequest(@NotBlank @Size(max = 100) String name, @NotNull HostelGenderPolicy genderPolicy) {
}
