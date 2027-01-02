package com.operion.learning;

import com.operion.authorization.AuthorizationDeniedException;
import com.operion.configuration.GlobalConfigKey;
import com.operion.configuration.GlobalConfigurationService;
import org.springframework.stereotype.Component;

/** The two optional learning features an organisation switches on in its settings; both are off until then. */
@Component
public class LearningFeatures {

	private final GlobalConfigurationService configurationService;

	public LearningFeatures(GlobalConfigurationService configurationService) {
		this.configurationService = configurationService;
	}

	public boolean quizzesEnabled() {
		return configurationService.isEnabled(GlobalConfigKey.LEARNING_QUIZZES);
	}

	public boolean leaderboardsEnabled() {
		return configurationService.isEnabled(GlobalConfigKey.LEARNING_LEADERBOARDS);
	}

	public void requireQuizzes() {
		if (!quizzesEnabled()) {
			throw new AuthorizationDeniedException("Quizzes are not turned on for this organisation");
		}
	}

	public void requireLeaderboards() {
		if (!leaderboardsEnabled()) {
			throw new AuthorizationDeniedException("Student leaderboards and rewards are not turned on for this organisation");
		}
	}
}
