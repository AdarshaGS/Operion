package com.operion.hostel.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UpdateRoomRequest(@Size(max = 50) String floor, @NotBlank @Size(max = 30) String roomNumber, @Size(max = 50) String roomType) {
}
