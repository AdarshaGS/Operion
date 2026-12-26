package com.operion.storage;

import java.util.Optional;

import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

/**
 * The storage every caller gets: records the uploading organisation on store() and treats another organisation's file as
 * absent, so neither a download, nor saving its reference on a record, nor rendering it into a PDF can reach it.
 */
@Service
@Primary
public class TenantAssetStorageService implements AssetStorageService {

	private final LocalDiskAssetStorageService storage;
	private final AssetObjectRepository assetObjectRepository;

	public TenantAssetStorageService(LocalDiskAssetStorageService storage, AssetObjectRepository assetObjectRepository) {
		this.storage = storage;
		this.assetObjectRepository = assetObjectRepository;
	}

	@Override
	public String store(MultipartFile file) {
		String reference = storage.store(file);
		assetObjectRepository.save(new AssetObject(reference));
		return reference;
	}

	@Override
	public String resolveUrl(String reference) {
		return storage.resolveUrl(reference);
	}

	@Override
	public boolean exists(String reference) {
		return storage.exists(reference) && assetObjectRepository.existsByReference(reference);
	}

	@Override
	public Optional<byte[]> read(String reference) {
		return exists(reference) ? storage.read(reference) : Optional.empty();
	}
}
