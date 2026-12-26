import { platformApi } from "./platformClient";

export interface CompanyProfile {
	legalName: string | null;
	tradeName: string | null;
	addressLine1: string | null;
	addressLine2: string | null;
	city: string | null;
	stateCode: string | null;
	pincode: string | null;
	gstin: string | null;
	pan: string | null;
	bankName: string | null;
	bankAccountNumber: string | null;
	bankIfsc: string | null;
	bankBranch: string | null;
	logoDataUri: string | null;
	invoiceNumberFormat: string;
	creditNoteNumberFormat: string;
	defaultSac: string | null;
	defaultGstRate: number | null;
	paymentTermsDays: number;
	invoiceFooter: string | null;
	version: number | null;
}

export type CompanyProfileRequest = CompanyProfile;

export interface OrganisationBillingProfile {
	organisationId?: number;
	legalName: string | null;
	addressLine1: string | null;
	addressLine2: string | null;
	city: string | null;
	stateCode: string | null;
	pincode: string | null;
	gstin: string | null;
	contactName: string | null;
	contactEmail: string | null;
	contactPhone: string | null;
	poNumber: string | null;
	version: number | null;
}

export function getCompanyProfile(): Promise<CompanyProfile> {
	return platformApi.get<CompanyProfile>("/api/v1/platform/billing/company-profile");
}

export function updateCompanyProfile(request: CompanyProfileRequest): Promise<CompanyProfile> {
	return platformApi.put<CompanyProfile>("/api/v1/platform/billing/company-profile", request);
}

/** Resolves to null when the school has no billing profile yet (backend answers 404). */
export async function getOrganisationBillingProfile(organisationId: number): Promise<OrganisationBillingProfile | null> {
	try {
		return await platformApi.get<OrganisationBillingProfile>(`/api/v1/platform/organisations/${organisationId}/billing-profile`);
	} catch (err) {
		if (err instanceof Error && (err as { status?: number }).status === 404) {
			return null;
		}
		throw err;
	}
}

export function updateOrganisationBillingProfile(
	organisationId: number,
	request: OrganisationBillingProfile,
): Promise<OrganisationBillingProfile> {
	return platformApi.put<OrganisationBillingProfile>(`/api/v1/platform/organisations/${organisationId}/billing-profile`, request);
}
