import { api } from "./client";

/** Every rate here is an unverified default; the organisation's CA must confirm them before anything is enabled. */
export interface StatutorySettings {
	/** yyyy-mm-dd; null when the organisation has never saved settings (everything off). */
	effectiveFrom: string | null;
	pfEnabled: boolean;
	esiEnabled: boolean;
	ptEnabled: boolean;
	pfEmployeeRate: number;
	pfEmployerRate: number;
	pfWageCeiling: number;
	pfCapAtCeiling: boolean;
	esiEmployeeRate: number;
	esiEmployerRate: number;
	esiWageThreshold: number;
	ptState: string | null;
	ptSlabsConfigured: boolean;
	defaultStates: string[];
	versions: string[];
}

export type SaveStatutorySettingsRequest = Omit<StatutorySettings, "effectiveFrom" | "ptSlabsConfigured" | "defaultStates" | "versions"> & {
	effectiveFrom: string;
};

export interface PtSlab {
	minGross: number;
	/** Inclusive upper limit; null means no limit. */
	maxGross: number | null;
	monthlyAmount: number;
	monthOverride: number | null;
	monthOverrideAmount: number | null;
}

export interface PtSlabs {
	state: string | null;
	effectiveFrom: string | null;
	slabs: PtSlab[];
}

export interface StaffStatutory {
	staffProfileId: number;
	employeeCode: string;
	/** null for a staff member with no campus. */
	campusId: number | null;
	staffName: string;
	/** Masked to the last four characters in the list; whole on the detail endpoint. */
	pan: string | null;
	uan: string | null;
	esiNumber: string | null;
	pfOptOut: boolean;
	taxRegime: "NEW" | "OLD" | null;
	oldRegimeAnnualDeclared: number | null;
	/** False when the staff member has no details saved yet; every field is then null. */
	exists: boolean;
}

/** A null identifier leaves the stored value unchanged; set the matching clear flag to erase it. */
export interface UpsertStaffStatutoryRequest {
	pan: string | null;
	clearPan?: boolean;
	uan: string | null;
	clearUan?: boolean;
	esiNumber: string | null;
	clearEsiNumber?: boolean;
	pfOptOut: boolean;
	taxRegime: "NEW" | "OLD";
	oldRegimeAnnualDeclared: number | null;
}

export function getStatutorySettings(): Promise<StatutorySettings> {
	return api.get<StatutorySettings>("/api/v1/payroll/statutory-settings");
}

export function saveStatutorySettings(request: SaveStatutorySettingsRequest): Promise<StatutorySettings> {
	return api.put<StatutorySettings>("/api/v1/payroll/statutory-settings", request);
}

export function getPtSlabs(): Promise<PtSlabs> {
	return api.get<PtSlabs>("/api/v1/payroll/pt-slabs");
}

export function savePtSlabs(effectiveFrom: string, slabs: PtSlab[]): Promise<PtSlabs> {
	return api.put<PtSlabs>("/api/v1/payroll/pt-slabs", { effectiveFrom, slabs });
}

export function listStaffStatutory(): Promise<StaffStatutory[]> {
	return api.get<StaffStatutory[]>("/api/v1/payroll/staff-statutory");
}

export function getStaffStatutory(staffProfileId: number): Promise<StaffStatutory> {
	return api.get<StaffStatutory>(`/api/v1/payroll/staff/${staffProfileId}/statutory`);
}

export function saveStaffStatutory(staffProfileId: number, request: UpsertStaffStatutoryRequest): Promise<StaffStatutory> {
	return api.put<StaffStatutory>(`/api/v1/payroll/staff/${staffProfileId}/statutory`, request);
}
