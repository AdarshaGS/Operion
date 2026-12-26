import { platformApi } from "./platformClient";

export type PlatformConfigType = "BOOLEAN" | "INTEGER" | "CHOICE";

export interface PlatformConfigurationItem {
	name: string;
	label: string;
	module: string;
	type: PlatformConfigType;
	description: string;
	defaultValue: string;
	min: number | null;
	max: number | null;
	allowedValues: string[] | null;
	effectiveValue: string;
	value: string | null;
	enabled: boolean;
	dateValue: string | null;
	trapDoor: boolean;
	version: number | null;
	lastModified: string | null;
}

export interface PlatformConfigurationGroup {
	module: string;
	label: string;
	items: PlatformConfigurationItem[];
}

export interface UpdatePlatformConfigurationBody {
	value: string | null;
	enabled: boolean;
	dateValue: string | null;
	version: number | null;
}

export function listPlatformConfigurations(module?: string): Promise<PlatformConfigurationGroup[]> {
	const query = module ? `?module=${encodeURIComponent(module)}` : "";
	return platformApi.get<PlatformConfigurationGroup[]>(`/api/v1/platform/configurations${query}`);
}

export function updatePlatformConfiguration(
	name: string,
	body: UpdatePlatformConfigurationBody,
): Promise<PlatformConfigurationItem> {
	return platformApi.put<PlatformConfigurationItem>(`/api/v1/platform/configurations/${encodeURIComponent(name)}`, body);
}
