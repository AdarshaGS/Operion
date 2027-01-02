package com.operion.billing.pricing.api;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;

import com.operion.billing.pricing.PriceCalculator.Quote;
import com.operion.billing.pricing.PriceList;
import com.operion.billing.pricing.PriceListPack;
import com.operion.billing.pricing.PriceListService.PackInput;
import com.operion.billing.pricing.PriceListService.PublishPriceListCommand;
import com.operion.billing.pricing.PriceListService.SlabInput;
import com.operion.modules.AppModule;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

/** Request and response shapes for the platform price list. The public price list uses its own, smaller DTO (see PublicPriceListController). */
public final class PriceListDtos {

	private PriceListDtos() {
	}

	public record ModuleRef(String code, String label) {

		public static ModuleRef of(String code) {
			return new ModuleRef(code, AppModule.fromCode(code).map(AppModule::label).orElse(code));
		}
	}

	public record PackResponse(String code, String name, String description, boolean core, BigDecimal pricePerStudentPerYear, int sortOrder,
			List<ModuleRef> modules) {

		static PackResponse from(PriceListPack p) {
			return new PackResponse(p.getCode(), p.getName(), p.getDescription(), p.isCore(), p.getPricePerStudentPerYear(), p.getSortOrder(),
					p.getModules().stream().sorted().map(ModuleRef::of).toList());
		}
	}

	public record SlabResponse(int minStudents, BigDecimal discountPercent) {
	}

	/** availableModules is every module, so one added since this list was published can still be put in a pack. */
	public record PriceListResponse(int listVersion, Instant publishedAt, String publishedByEmail, String changeNote,
			BigDecimal minimumAnnualAmount, BigDecimal setupFee, int termsPerYear, String quoteTerms, List<PackResponse> packs,
			List<SlabResponse> discountSlabs, List<ModuleRef> availableModules) {

		public static PriceListResponse from(PriceList l, String publishedByEmail) {
			return new PriceListResponse(l.getListVersion(), l.getPublishedAt(), publishedByEmail, l.getChangeNote(), l.getMinimumAnnualAmount(),
					l.getSetupFee(), l.getTermsPerYear(), l.getQuoteTerms(), l.getPacks().stream().map(PackResponse::from).toList(),
					l.getDiscountSlabs().stream().sorted(Comparator.comparingInt(PriceList.DiscountSlab::minStudents))
							.map(s -> new SlabResponse(s.minStudents(), s.discountPercent())).toList(),
					Arrays.stream(AppModule.values()).map(module -> new ModuleRef(module.name(), module.label())).toList());
		}
	}

	public record PackRequest(String code, String name, String description, boolean core, BigDecimal pricePerStudentPerYear,
			Integer sortOrder, List<String> modules) {
	}

	public record SlabRequest(Integer minStudents, BigDecimal discountPercent) {
	}

	public record PublishPriceListRequest(@NotNull Integer basedOnVersion, BigDecimal minimumAnnualAmount, BigDecimal setupFee,
			Integer termsPerYear, String quoteTerms, String changeNote, @Valid List<PackRequest> packs, @Valid List<SlabRequest> discountSlabs) {

		public PublishPriceListCommand toCommand() {
			return new PublishPriceListCommand(basedOnVersion, minimumAnnualAmount, setupFee, termsPerYear, quoteTerms, changeNote,
					packs == null ? null : packs.stream().map(p -> p == null ? null
							: new PackInput(p.code(), p.name(), p.description(), p.core(), p.pricePerStudentPerYear(), p.sortOrder(), p.modules())).toList(),
					discountSlabs == null ? null : discountSlabs.stream().map(s -> s == null ? null : new SlabInput(s.minStudents(), s.discountPercent())).toList());
		}
	}

	public record QuoteRequest(Integer listVersion, List<String> packCodes, @NotNull Integer students, BigDecimal discountPercent) {
	}

	public record PackLineResponse(String code, String name, boolean core, BigDecimal listPrice, BigDecimal agreedPrice, BigDecimal annualAmount) {
	}

	public record PriceQuoteResponse(List<PackLineResponse> packs, BigDecimal discountPercent, BigDecimal ratePerStudent, BigDecimal packsAnnual,
			BigDecimal minimumAnnual, BigDecimal minimumTopUp, BigDecimal yearlyValue, BigDecimal setupFee) {

		public static PriceQuoteResponse from(Quote q) {
			return new PriceQuoteResponse(
					q.packs().stream().map(p -> new PackLineResponse(p.code(), p.name(), p.core(), p.listPrice(), p.agreedPrice(), p.annualAmount()))
							.toList(),
					q.discountPercent(), q.ratePerStudent(), q.packsAnnual(), q.minimumAnnual(), q.minimumTopUp(), q.yearlyValue(), q.setupFee());
		}
	}
}
