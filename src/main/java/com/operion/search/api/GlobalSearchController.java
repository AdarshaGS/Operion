package com.operion.search.api;

import java.util.List;

import com.operion.search.GlobalSearchService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Top-bar search. Open to every signed-in member on purpose: GlobalSearchService checks permission and module for each
 * kind of result, so a caller with none of them gets an empty list. */
@RestController
@RequestMapping("/api/v1/search")
public class GlobalSearchController {

	private final GlobalSearchService searchService;

	public GlobalSearchController(GlobalSearchService searchService) {
		this.searchService = searchService;
	}

	@GetMapping
	public List<SearchResultResponse> search(@RequestParam("q") String query,
			@RequestParam(value = "academicYearId", required = false) Long academicYearId) {
		return searchService.search(query, academicYearId);
	}
}
