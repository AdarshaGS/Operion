package com.operion.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.operion.common.InvalidRequestException;
import org.junit.jupiter.api.Test;

class GstinValidatorTest {

	/** Builds a GSTIN with the correct check digit from state + PAN + entity number, so the test does not hard-code the algorithm's output. */
	private static String build(String state, String pan, char entity) {
		String first14 = state + pan + entity + "Z";
		return first14 + GstinValidator.checkDigit(first14 + "0");
	}

	@Test
	void realPublicGstinsValidate() {
		assertThatCode(() -> GstinValidator.validate("27AAPFU0939F1ZV", "27", "AAPFU0939F")).doesNotThrowAnyException();
		assertThatCode(() -> GstinValidator.validate("29AAGCB7383J1Z4", "29", null)).doesNotThrowAnyException();
	}

	@Test
	void constructedGstinsValidate() {
		String ka = build("29", "ABCDE1234F", '1');
		assertThat(ka).isEqualTo("29ABCDE1234F1ZW");
		assertThatCode(() -> GstinValidator.validate(ka, "29", "ABCDE1234F")).doesNotThrowAnyException();
		String letterEntity = build("07", "AAACR5055K", 'A');
		assertThatCode(() -> GstinValidator.validate(letterEntity, null, null)).doesNotThrowAnyException();
	}

	@Test
	void wrongChecksumIsRejected() {
		assertThatThrownBy(() -> GstinValidator.validate("29ABCDE1234F1Z5", null, null)).isInstanceOf(InvalidRequestException.class)
				.hasMessageContaining("checksum");
	}

	@Test
	void badFormatIsRejected() {
		for (String bad : new String[] { "", "29ABCDE1234F1Z", "29ABCDE1234F1XW", "ABABCDE1234F1ZW", "29abcde1234f1zw", "29ABCDE1234F0ZW" }) {
			assertThatThrownBy(() -> GstinValidator.validate(bad, null, null)).isInstanceOf(InvalidRequestException.class)
					.hasMessageContaining("format");
		}
		assertThatThrownBy(() -> GstinValidator.validate(null, null, null)).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void unknownStateCodeIsRejected() {
		String gstin = build("99", "ABCDE1234F", '1');
		assertThatThrownBy(() -> GstinValidator.validate(gstin, null, null)).hasMessageContaining("state code");
	}

	@Test
	void stateMismatchIsRejected() {
		assertThatThrownBy(() -> GstinValidator.validate("29ABCDE1234F1ZW", "27", null)).hasMessageContaining("does not match");
	}

	@Test
	void panMismatchIsRejected() {
		assertThatThrownBy(() -> GstinValidator.validate("29ABCDE1234F1ZW", "29", "ZZZZZ9999Z")).hasMessageContaining("PAN");
	}

	@Test
	void normaliseTrimsAndUppercases() {
		assertThat(GstinValidator.normalise("  29abcde1234f1zw ")).isEqualTo("29ABCDE1234F1ZW");
		assertThat(GstinValidator.normalise(null)).isNull();
	}

	@Test
	void stateLookup() {
		assertThat(IndianState.fromCode("29")).contains(IndianState.KARNATAKA);
		assertThat(IndianState.fromCode("97").orElseThrow().displayName()).isEqualTo("Other Territory");
		assertThat(IndianState.fromCode("00")).isEmpty();
		assertThat(IndianState.fromCode("39")).isEmpty();
	}
}
