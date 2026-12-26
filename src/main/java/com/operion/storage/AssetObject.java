package com.operion.storage;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** Which organisation an uploaded file belongs to. The bytes stay in the storage backend under {@code reference}. */
@Getter
@Entity
@Table(name = "asset_objects")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AssetObject extends TenantScopedEntity {

	@Column(nullable = false, updatable = false, unique = true, length = 64)
	private String reference;

	public AssetObject(String reference) {
		this.reference = reference;
	}
}
