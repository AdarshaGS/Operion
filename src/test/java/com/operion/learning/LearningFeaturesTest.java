package com.operion.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.operion.authorization.AuthorizationDeniedException;
import com.operion.configuration.GlobalConfigKey;
import com.operion.configuration.GlobalConfigurationService;
import org.junit.jupiter.api.Test;

/** Quizzes and leaderboards are off until the organisation turns them on; the guard tells the caller which one is missing. */
class LearningFeaturesTest {

	private final GlobalConfigurationService config = mock(GlobalConfigurationService.class);
	private final LearningFeatures features = new LearningFeatures(config);

	@Test
	void bothFeaturesDefaultToOffAndAreRefused() {
		assertThat(GlobalConfigKey.LEARNING_QUIZZES.defaultValue()).isEqualTo("false");
		assertThat(GlobalConfigKey.LEARNING_LEADERBOARDS.defaultValue()).isEqualTo("false");
		assertThat(GlobalConfigKey.LEARNING_QUIZZES.module()).isEqualTo("learning");
		assertThatThrownBy(features::requireQuizzes).isInstanceOf(AuthorizationDeniedException.class).hasMessageContaining("Quizzes");
		assertThatThrownBy(features::requireLeaderboards).isInstanceOf(AuthorizationDeniedException.class).hasMessageContaining("leaderboards");
	}

	@Test
	void eachSwitchOnlyOpensItsOwnFeature() {
		when(config.isEnabled(GlobalConfigKey.LEARNING_QUIZZES)).thenReturn(true);
		features.requireQuizzes();
		assertThat(features.quizzesEnabled()).isTrue();
		assertThat(features.leaderboardsEnabled()).isFalse();
		assertThatThrownBy(features::requireLeaderboards).isInstanceOf(AuthorizationDeniedException.class);

		when(config.isEnabled(GlobalConfigKey.LEARNING_LEADERBOARDS)).thenReturn(true);
		features.requireLeaderboards();
	}
}
