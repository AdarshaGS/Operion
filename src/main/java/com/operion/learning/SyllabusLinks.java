package com.operion.learning;

import com.operion.common.InvalidRequestException;

/** Validation of the optional syllabus-topic link on lesson plans and materials. */
final class SyllabusLinks {

	private SyllabusLinks() {
	}

	/**
	 * Resolves the topic a plan or material wants to link to. The topic must belong to the given class and subject and be
	 * active, except that keeping the link a record already has stays allowed after the topic is archived.
	 */
	static SyllabusTopic resolve(SyllabusTopicRepository repository, Long topicId, Long classId, Long subjectId,
			SyllabusTopic current) {
		if (topicId == null) {
			return null;
		}
		if (current != null && current.getId().equals(topicId)) {
			return current;
		}
		SyllabusTopic topic = repository.findById(topicId)
				.orElseThrow(() -> new InvalidRequestException("Syllabus topic not found: " + topicId));
		if (!topic.isActive()) {
			throw new InvalidRequestException("That syllabus topic has been archived");
		}
		if (subjectId == null || !topic.getSchoolClass().getId().equals(classId) || !topic.getSubject().getId().equals(subjectId)) {
			throw new InvalidRequestException("That syllabus topic is not for this class and subject");
		}
		return topic;
	}
}
