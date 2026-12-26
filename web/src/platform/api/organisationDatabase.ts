import { platformApi } from "./platformClient";

export type DatabaseMode = "SHARED" | "DEDICATED";
export type DatabaseStatus = "PROVISIONING" | "ACTIVE" | "UNAVAILABLE";

export interface OrganisationDatabaseResponse {
	organisationId: number;
	mode: DatabaseMode;
	status: DatabaseStatus | null;
	jdbcUrl: string | null;
	username: string | null;
	hasPassword: boolean;
	createdAt: string | null;
	updatedAt: string | null;
}

export interface DatabaseCredentials {
	jdbcUrl: string;
	username: string;
	password: string;
}

export interface TestConnectionResponse {
	ok: boolean;
	failureType: string | null;
}

export interface ProvisionResponse {
	database: OrganisationDatabaseResponse;
	migrationsApplied: number;
	failureType: string | null;
}

const base = (orgId: number) => `/api/v1/platform/organisations/${orgId}/database`;

export function getOrganisationDatabase(orgId: number): Promise<OrganisationDatabaseResponse> {
	return platformApi.get<OrganisationDatabaseResponse>(base(orgId));
}

/** Pass credentials to test them, or nothing to test the stored ones. */
export function testOrganisationDatabaseConnection(orgId: number, credentials?: DatabaseCredentials): Promise<TestConnectionResponse> {
	return platformApi.post<TestConnectionResponse>(`${base(orgId)}/test-connection`, credentials);
}

export function registerOrganisationDatabase(orgId: number, credentials: DatabaseCredentials): Promise<ProvisionResponse> {
	return platformApi.put<ProvisionResponse>(base(orgId), credentials);
}

export function adoptOrganisationDatabase(orgId: number, credentials: DatabaseCredentials): Promise<ProvisionResponse> {
	return platformApi.put<ProvisionResponse>(`${base(orgId)}/adopt`, credentials);
}

export function retryOrganisationDatabaseMigration(orgId: number): Promise<ProvisionResponse> {
	return platformApi.post<ProvisionResponse>(`${base(orgId)}/retry-migration`);
}

export function switchOrganisationDatabaseToShared(orgId: number): Promise<void> {
	return platformApi.delete(base(orgId));
}
