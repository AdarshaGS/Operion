package com.operion.platform.settings;

/** Published after a platform configuration key was updated; consumers (e.g. a routing cache) should re-read it. */
public record PlatformConfigurationChangedEvent(String name) {
}
