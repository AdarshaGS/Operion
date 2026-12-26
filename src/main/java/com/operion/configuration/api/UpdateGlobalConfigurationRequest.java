package com.operion.configuration.api;

import jakarta.validation.constraints.NotNull;

public record UpdateGlobalConfigurationRequest(@NotNull String value) {
}
