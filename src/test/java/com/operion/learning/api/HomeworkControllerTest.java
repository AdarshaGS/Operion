package com.operion.learning.api;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.util.List;

import com.operion.common.InvalidRequestException;
import com.operion.learning.HomeworkService;
import com.operion.learning.LearningAccessService;
import com.operion.storage.AssetStorageService;
import org.junit.jupiter.api.Test;

class HomeworkControllerTest {

	private final HomeworkService service = mock(HomeworkService.class);
	private final AssetStorageService storage = mock(AssetStorageService.class);
	private final HomeworkController controller = new HomeworkController(service, mock(LearningAccessService.class), storage);

	@Test
	void refusesAnAttachmentThatWasNotUploaded() {
		when(storage.exists("../secret")).thenReturn(false);
		LocalDate due = LocalDate.of(2027, 1, 10);
		assertThatThrownBy(() -> controller.createForSections(new AssignHomeworkSectionsRequest(List.of(1L), 1L, "T", null, due, "../secret")))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> controller.update(1L, new UpdateHomeworkRequest("T", null, due, "../secret")))
				.isInstanceOf(InvalidRequestException.class);
		verify(service, never()).assignToSections(any(), any(), any(), any(), any(), any(), any());
		verify(service, never()).update(any(), any(), any(), any(), any(), any());
	}
}
