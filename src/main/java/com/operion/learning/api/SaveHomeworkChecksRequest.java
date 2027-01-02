package com.operion.learning.api;

import java.util.List;

import com.operion.learning.HomeworkCheckResult;

/** A null result clears the student's existing check. */
public record SaveHomeworkChecksRequest(List<Check> checks) {

	public record Check(Long studentId, HomeworkCheckResult result, String note) {
	}
}
