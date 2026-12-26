package com.operion.billing.pricing;

import java.util.List;
import java.util.Optional;

import com.operion.common.persistence.PlatformPlane;
import org.springframework.data.jpa.repository.JpaRepository;

@PlatformPlane
public interface PriceListRepository extends JpaRepository<PriceList, Long> {

	Optional<PriceList> findTopByOrderByListVersionDesc();

	List<PriceList> findAllByOrderByListVersionDesc();

	Optional<PriceList> findByListVersion(int listVersion);
}
