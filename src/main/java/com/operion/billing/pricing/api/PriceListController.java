package com.operion.billing.pricing.api;

import java.util.HashSet;
import java.util.List;

import com.operion.billing.pricing.PriceList;
import com.operion.billing.pricing.PriceListService;
import com.operion.billing.pricing.api.PriceListDtos.PriceListResponse;
import com.operion.billing.pricing.api.PriceListDtos.PriceQuoteResponse;
import com.operion.billing.pricing.api.PriceListDtos.PublishPriceListRequest;
import com.operion.billing.pricing.api.PriceListDtos.QuoteRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The platform price list (versioned packs, slabs and quote terms). Auth is the platform JWT interceptor on /api/v1/platform/**. */
@RestController
@RequestMapping("/api/v1/platform/price-lists")
public class PriceListController {

	private final PriceListService service;

	public PriceListController(PriceListService service) {
		this.service = service;
	}

	@GetMapping("/current")
	public PriceListResponse current() {
		return respond(service.current());
	}

	@GetMapping
	public List<PriceListResponse> history() {
		return service.history().stream().map(this::respond).toList();
	}

	@GetMapping("/{listVersion}")
	public PriceListResponse get(@PathVariable int listVersion) {
		return respond(service.get(listVersion));
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	public PriceListResponse publish(@Valid @RequestBody PublishPriceListRequest request) {
		return respond(service.publish(request.toCommand()));
	}

	@PostMapping("/quote")
	public PriceQuoteResponse quote(@Valid @RequestBody QuoteRequest request) {
		return PriceQuoteResponse.from(service.quote(request.listVersion(),
				request.packCodes() == null ? new HashSet<>() : new HashSet<>(request.packCodes()), request.students(), request.discountPercent()));
	}

	private PriceListResponse respond(PriceList list) {
		return PriceListResponse.from(list, service.publishedByEmail(list));
	}
}
