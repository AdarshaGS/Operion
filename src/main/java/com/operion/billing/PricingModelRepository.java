package com.operion.billing;

import java.util.List;
import java.util.Optional;

import com.operion.common.persistence.PlatformPlane;
import org.springframework.data.jpa.repository.JpaRepository;

@PlatformPlane
public interface PricingModelRepository extends JpaRepository<PricingModel, Long> {

	Optional<PricingModel> findTopByOrderByVersionDesc();

	List<PricingModel> findAllByOrderByVersionDesc();
}
