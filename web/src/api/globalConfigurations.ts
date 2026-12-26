import { api } from "./client";

export interface GlobalConfigurationItem {
	key: string;
	label: string;
	description: string;
	module: string;
	type: "BOOLEAN";
	/** "true" or "false". */
	value: string;
	defaultValue: string;
	updatedAt: string | null;
}

export function listGlobalConfigurations(): Promise<GlobalConfigurationItem[]> {
	return api.get<GlobalConfigurationItem[]>("/api/v1/settings/global-configurations");
}

export function updateGlobalConfiguration(key: string, value: string): Promise<GlobalConfigurationItem> {
	return api.put<GlobalConfigurationItem>(`/api/v1/settings/global-configurations/${encodeURIComponent(key)}`, { value });
}
