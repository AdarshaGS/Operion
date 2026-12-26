package com.operion.examination;

/** A write touched a section whose year results are FINALISED. Extends IllegalStateException so ApiExceptionHandler maps it to a 409. */
public class ResultsFinalisedException extends IllegalStateException {

	public ResultsFinalisedException(String sectionLabel) {
		super("Results for " + sectionLabel + " are finalised for this year; reopen them to change marks");
	}
}
