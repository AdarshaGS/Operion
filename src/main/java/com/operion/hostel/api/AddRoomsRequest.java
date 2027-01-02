package com.operion.hostel.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** roomCount rooms numbered upwards from firstRoomNumber, each with bedsPerRoom beds. */
public record AddRoomsRequest(@Size(max = 50) String floor, @NotBlank @Size(max = 30) String firstRoomNumber, @Size(max = 50) String roomType,
		@NotNull Integer roomCount, @NotNull Integer bedsPerRoom) {
}
