package com.operion.search.api;

import com.operion.search.SearchResultType;

/**
 * One row of the top-bar search. {@code id} is the record the row opens: a GUARDIAN row opens the child, so it carries
 * the student's id. {@code parentId} is the class of a SECTION, null otherwise.
 */
public record SearchResultResponse(SearchResultType type, Long id, Long parentId, String label, String sublabel) {
}
