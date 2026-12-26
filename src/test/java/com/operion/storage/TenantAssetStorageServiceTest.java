package com.operion.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.file.Path;

import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import com.operion.storage.api.AssetDownloadController;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** SEC-M5: an uploaded file belongs to the organisation that uploaded it and to nobody else. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class TenantAssetStorageServiceTest {

	private static final byte[] PNG = { (byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 1 };

	@TempDir
	Path tempDir;

	@Autowired
	private OrganisationRepository organisationRepository;
	@Autowired
	private AssetObjectRepository assetObjectRepository;

	private LocalDiskAssetStorageService disk;
	private AssetStorageService storage;
	private MockMvc mvc;
	private Long owner;
	private Long other;

	@BeforeEach
	void setUp() {
		disk = new LocalDiskAssetStorageService(tempDir.toString());
		storage = new TenantAssetStorageService(disk, assetObjectRepository);
		mvc = MockMvcBuilders.standaloneSetup(new AssetDownloadController(storage)).build();
		String unique = Long.toString(System.nanoTime());
		owner = organisationRepository.save(new Organisation("A", "A Trust", "asset-a-" + unique)).getId();
		other = organisationRepository.save(new Organisation("B", "B Trust", "asset-b-" + unique)).getId();
		TenantContext.set(owner, 1L);
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private static MockMultipartFile png() {
		return new MockMultipartFile("file", "logo.png", "image/png", PNG);
	}

	@Test
	void theUploadingOrganisationCanDownloadItsFile() throws Exception {
		String reference = storage.store(png());
		mvc.perform(get("/uploads/" + reference)).andExpect(status().isOk()).andExpect(content().bytes(PNG))
				.andExpect(header().string("Content-Type", "image/png"))
				.andExpect(header().string("X-Content-Type-Options", "nosniff"))
				.andExpect(header().string("Cache-Control", containsString("private")));
	}

	@Test
	void anotherOrganisationSeesNoSuchFileAnywhere() throws Exception {
		String reference = storage.store(png());
		TenantContext.set(other, 2L);
		mvc.perform(get("/uploads/" + reference)).andExpect(status().isNotFound());
		assertThat(storage.exists(reference)).isFalse();
		assertThat(storage.read(reference)).isEmpty();
	}

	@Test
	void aFileWithNoRecordedOwnerIsNotServed() throws Exception {
		String reference = disk.store(png());
		mvc.perform(get("/uploads/" + reference)).andExpect(status().isNotFound());
	}

	@Test
	void aNameThatIsNotAStoredReferenceIsNotFound() throws Exception {
		mvc.perform(get("/uploads/{reference}", "..secret.png")).andExpect(status().isNotFound());
		assertThat(storage.read("../application.yml")).isEmpty();
	}
}
