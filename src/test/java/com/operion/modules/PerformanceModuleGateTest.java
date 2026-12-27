package com.operion.modules;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.List;

import com.operion.common.TenantContext;
import com.operion.performance.api.AppraisalController;
import com.operion.performance.api.KpiController;
import com.operion.performance.api.MyPerformanceController;
import com.operion.performance.api.OverviewController;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.method.HandlerMethod;

/**
 * Bug AUTO-1: performance endpoints must answer 403 while the PERFORMANCE module is off. Every mapped method of every
 * performance controller resolves to that module (by its package) and the interceptor refuses it when it is switched off.
 */
class PerformanceModuleGateTest {

	private static final List<Class<?>> CONTROLLERS = List.of(AppraisalController.class, KpiController.class, OverviewController.class,
			MyPerformanceController.class);

	private final ModuleAccessService accessService = mock(ModuleAccessService.class);
	private final ModuleAccessInterceptor interceptor = new ModuleAccessInterceptor(accessService);

	@AfterEach
	void clear() {
		TenantContext.clear();
	}

	private static List<Method> endpoints() {
		return CONTROLLERS.stream().flatMap(c -> Arrays.stream(c.getDeclaredMethods()))
				.filter(m -> m.isAnnotationPresent(GetMapping.class) || m.isAnnotationPresent(PostMapping.class) || m.isAnnotationPresent(PutMapping.class))
				.toList();
	}

	@Test
	void everyPerformanceEndpointBelongsToThePerformanceModule() {
		assertThat(endpoints()).hasSizeGreaterThan(15);
		for (Method method : endpoints()) {
			assertThat(ModuleAccessInterceptor.resolve(method, method.getDeclaringClass())).as(method.toString()).isEqualTo(AppModule.PERFORMANCE);
		}
	}

	@Test
	void everyPerformanceEndpointIsRefusedWhileTheModuleIsOffAndAllowedWhenItIsOn() throws Exception {
		TenantContext.set(7L, 1L);
		when(accessService.isEnabled(7L, AppModule.PERFORMANCE)).thenReturn(false);
		for (Method method : endpoints()) {
			HandlerMethod handler = new HandlerMethod(mock(method.getDeclaringClass()), method);
			assertThatThrownBy(() -> interceptor.preHandle(new MockHttpServletRequest("GET", "/api/v1/performance/metrics"),
					new MockHttpServletResponse(), handler)).as(method.toString()).isInstanceOf(ModuleDisabledException.class);
		}

		when(accessService.isEnabled(7L, AppModule.PERFORMANCE)).thenReturn(true);
		for (Method method : endpoints()) {
			HandlerMethod handler = new HandlerMethod(mock(method.getDeclaringClass()), method);
			assertThat(interceptor.preHandle(new MockHttpServletRequest("GET", "/x"), new MockHttpServletResponse(), handler)).isTrue();
		}
	}
}
