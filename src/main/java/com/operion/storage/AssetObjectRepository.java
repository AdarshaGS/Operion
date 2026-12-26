package com.operion.storage;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AssetObjectRepository extends JpaRepository<AssetObject, Long> {

	/** Only sees the current organisation's files: the tenant filter applies as on every tenant-scoped entity. */
	boolean existsByReference(String reference);
}
