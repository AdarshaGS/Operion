package com.operion.billing.pricing.api;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.Comparator;
import java.util.List;

import com.operion.billing.pricing.PriceList;
import com.operion.billing.pricing.PriceListPack;
import com.operion.billing.pricing.PriceListService;
import com.operion.billing.pricing.api.PriceListDtos.ModuleRef;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The marketing site's price card. Public and read-only (GET is allow-listed in JwtAuthenticationInterceptor.isPublic()); it has its own
 * DTO so internal fields (change note, publisher, ids) can never leak, and is cached for 5 minutes.
 */
@RestController
@RequestMapping("/api/v1/public/price-list")
public class PublicPriceListController {

	public record PublicPack(String code, String name, String description, boolean core, BigDecimal pricePerStudentPerYear, int sortOrder,
			List<ModuleRef> modules) {
	}

	public record PublicSlab(int minStudents, BigDecimal discountPercent) {
	}

	public record PublicPriceListResponse(int listVersion, String currency, BigDecimal gstRatePercent, BigDecimal minimumAnnualAmount,
			BigDecimal setupFee, int termsPerYear, String quoteTerms, List<PublicPack> packs, List<PublicSlab> discountSlabs) {
	}

	private final PriceListService service;

	public PublicPriceListController(PriceListService service) {
		this.service = service;
	}

	@GetMapping
	public ResponseEntity<PublicPriceListResponse> get(@RequestHeader(value = "If-None-Match", required = false) String ifNoneMatch) {
		PriceList list = service.current();
		String etag = "\"price-list-v" + list.getListVersion() + "\"";
		CacheControl cache = CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic();
		if (etag.equals(ifNoneMatch)) {
			return ResponseEntity.status(HttpStatus.NOT_MODIFIED).eTag(etag).cacheControl(cache).build();
		}
		return ResponseEntity.ok().eTag(etag).cacheControl(cache).body(toPublic(list, service.defaultGstRate()));
	}

	private static PublicPriceListResponse toPublic(PriceList l, BigDecimal gstRate) {
		return new PublicPriceListResponse(l.getListVersion(), "INR", gstRate, l.getMinimumAnnualAmount(), l.getSetupFee(), l.getTermsPerYear(),
				l.getQuoteTerms(), l.getPacks().stream().map(PublicPriceListController::toPublic).toList(),
				l.getDiscountSlabs().stream().sorted(Comparator.comparingInt(PriceList.DiscountSlab::minStudents))
						.map(s -> new PublicSlab(s.minStudents(), s.discountPercent())).toList());
	}

	private static PublicPack toPublic(PriceListPack p) {
		return new PublicPack(p.getCode(), p.getName(), p.getDescription(), p.isCore(), p.getPricePerStudentPerYear(), p.getSortOrder(),
				p.getModules().stream().sorted().map(ModuleRef::of).toList());
	}
}
