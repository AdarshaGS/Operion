package com.operion.billing.api;

import java.util.List;

import com.operion.billing.PricingModel;
import com.operion.billing.PricingModelService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Gated purely by living under /api/v1/platform/** (platform-admin token), same as PlanController. */
@RestController
@RequestMapping("/api/v1/platform/pricing-model")
public class PricingModelController {

	private final PricingModelService pricingModelService;

	public PricingModelController(PricingModelService pricingModelService) {
		this.pricingModelService = pricingModelService;
	}

	@GetMapping
	public PricingModelResponse current() {
		return toResponse(pricingModelService.current());
	}

	@PutMapping
	public PricingModelResponse save(@RequestBody SavePricingModelRequest request) {
		return toResponse(pricingModelService.save(request));
	}

	@GetMapping("/history")
	public List<PricingModelResponse> history() {
		return pricingModelService.history().stream().map(this::toResponse).toList();
	}

	private PricingModelResponse toResponse(PricingModel model) {
		return PricingModelResponse.from(model, pricingModelService.createdByEmail(model));
	}
}
