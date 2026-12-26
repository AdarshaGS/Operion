import { api } from "./client";

export interface OrganisationConfigurationResponse {
	timezone: string | null;
	defaultCurrency: string | null;
	dateFormat: string | null;
	workingDaysMask: number;
	logoUrl: string | null;
	primaryColor: string | null;
}

export interface UpdateOrganisationConfigurationRequest {
	timezone: string | null;
	defaultCurrency: string | null;
	dateFormat: string | null;
	workingDaysMask: number;
	/** Optional: the logo is edited on the Organisation profile; leave unset so this save doesn't touch it. */
	logoUrl?: string | null;
	primaryColor: string | null;
}

export function getOrganisationSettings(): Promise<OrganisationConfigurationResponse> {
	return api.get<OrganisationConfigurationResponse>("/api/v1/organisations/settings");
}

export function updateOrganisationSettings(
	request: UpdateOrganisationConfigurationRequest,
): Promise<OrganisationConfigurationResponse> {
	return api.patch<OrganisationConfigurationResponse>("/api/v1/organisations/settings", request);
}
