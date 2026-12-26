package com.operion.organisation.api;

import com.operion.organisation.DatabaseMode;
import com.operion.organisation.DatabaseStatus;
import com.operion.organisation.DedicatedDatabaseService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** Platform-admin endpoints (/api/v1/platform/** is platform-admin only) for an organisation's dedicated school database. The password is accepted but never returned. */
@RestController
public class DedicatedDatabaseController {

	public record DatabaseCredentialsRequest(@NotBlank @Size(max = 500) String jdbcUrl,
			@NotBlank @Size(max = 100) String username, @Size(max = 200) String password) {
	}

	public record TestConnectionRequest(@Size(max = 500) String jdbcUrl, @Size(max = 100) String username,
			@Size(max = 200) String password) {
	}

	public record DatabaseResponse(Long organisationId, DatabaseMode mode, DatabaseStatus status, String jdbcUrl,
			String username, boolean hasPassword, Instant createdAt, Instant updatedAt) {

		static DatabaseResponse from(DedicatedDatabaseService.View v) {
			return new DatabaseResponse(v.organisationId(), v.mode(), v.status(), v.jdbcUrl(), v.username(), v.hasPassword(),
					v.createdAt(), v.updatedAt());
		}
	}

	public record TestConnectionResponse(boolean ok, String failureType) {
	}

	public record ProvisionResponse(DatabaseResponse database, int migrationsApplied, String failureType) {

		static ProvisionResponse from(DedicatedDatabaseService.RegisterResult r) {
			return new ProvisionResponse(DatabaseResponse.from(r.database()), r.migrationsApplied(), r.failureType());
		}
	}

	private final DedicatedDatabaseService service;

	public DedicatedDatabaseController(DedicatedDatabaseService service) {
		this.service = service;
	}

	@GetMapping("/api/v1/platform/organisations/{id}/database")
	public DatabaseResponse get(@PathVariable Long id) {
		return DatabaseResponse.from(service.view(id));
	}

	/** With a body: tests those credentials. With no url in the body: tests the stored ones. */
	@PostMapping("/api/v1/platform/organisations/{id}/database/test-connection")
	public TestConnectionResponse testConnection(@PathVariable Long id,
			@Valid @RequestBody(required = false) TestConnectionRequest request) {
		DedicatedDatabaseService.ConnectionTestResult result = request == null || request.jdbcUrl() == null || request.jdbcUrl().isBlank()
				? service.testStoredConnection(id)
				: service.testConnection(request.jdbcUrl(), request.username(), request.password());
		return new TestConnectionResponse(result.ok(), result.failureType());
	}

	@PutMapping("/api/v1/platform/organisations/{id}/database")
	public ProvisionResponse register(@PathVariable Long id, @Valid @RequestBody DatabaseCredentialsRequest request) {
		return ProvisionResponse.from(service.register(id, request.jdbcUrl(), request.username(), request.password()));
	}

	/** Activates a database the school's rows were already copied into (upgrade runbook); verifies it holds only this organisation's data. */
	@PutMapping("/api/v1/platform/organisations/{id}/database/adopt")
	public ProvisionResponse adopt(@PathVariable Long id, @Valid @RequestBody DatabaseCredentialsRequest request) {
		return ProvisionResponse.from(service.adopt(id, request.jdbcUrl(), request.username(), request.password()));
	}

	@PostMapping("/api/v1/platform/organisations/{id}/database/retry-migration")
	public ProvisionResponse retryMigration(@PathVariable Long id) {
		return ProvisionResponse.from(service.retryMigration(id));
	}

	@DeleteMapping("/api/v1/platform/organisations/{id}/database")
	public void switchToShared(@PathVariable Long id) {
		service.switchToShared(id);
	}
}
