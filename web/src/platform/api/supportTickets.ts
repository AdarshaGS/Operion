import { platformApi } from "./platformClient";

export interface SupportTicketResponse {
	id: number;
	organisationId: number;
	subject: string;
	description: string | null;
	status: string;
	priority: string;
	requesterEmail: string;
	assigneeEmail: string | null;
	createdAt: string;
	module: string | null;
	moduleLabel: string | null;
}

export interface CreateSupportTicketRequest {
	organisationId: number;
	subject: string;
	description: string | null;
	priority: string;
	requesterEmail: string;
	module?: string | null;
}

export function listSupportTickets(): Promise<SupportTicketResponse[]> {
	return platformApi.get<SupportTicketResponse[]>("/api/v1/platform/support-tickets");
}

export function getSupportTicket(id: number): Promise<SupportTicketResponse> {
	return platformApi.get<SupportTicketResponse>(`/api/v1/platform/support-tickets/${id}`);
}

export function createSupportTicket(request: CreateSupportTicketRequest): Promise<SupportTicketResponse> {
	return platformApi.post<SupportTicketResponse>("/api/v1/platform/support-tickets", request);
}

export function changeSupportTicketStatus(id: number, status: string): Promise<SupportTicketResponse> {
	return platformApi.patch<SupportTicketResponse>(`/api/v1/platform/support-tickets/${id}/status`, { status });
}

export function assignSupportTicket(id: number, assigneeEmail: string): Promise<SupportTicketResponse> {
	return platformApi.patch<SupportTicketResponse>(`/api/v1/platform/support-tickets/${id}/assignee`, { assigneeEmail });
}

export interface SupportTicketModule {
	code: string;
	label: string;
}

export function listSupportTicketModules(): Promise<SupportTicketModule[]> {
	return platformApi.get<SupportTicketModule[]>("/api/v1/platform/support-tickets/modules");
}

export interface UpdateSupportTicketRequest {
	subject: string;
	description: string | null;
	priority: string;
	module: string | null;
}

export function updateSupportTicket(id: number, request: UpdateSupportTicketRequest): Promise<SupportTicketResponse> {
	return platformApi.patch<SupportTicketResponse>(`/api/v1/platform/support-tickets/${id}`, request);
}

export interface SupportTicketComment {
	id: number;
	ticketId: number;
	authorType: "SCHOOL" | "PLATFORM";
	authorEmail: string | null;
	body: string;
	createdAt: string;
}

export function listSupportTicketComments(id: number): Promise<SupportTicketComment[]> {
	return platformApi.get<SupportTicketComment[]>(`/api/v1/platform/support-tickets/${id}/comments`);
}

export function addSupportTicketComment(id: number, body: string): Promise<SupportTicketComment> {
	return platformApi.post<SupportTicketComment>(`/api/v1/platform/support-tickets/${id}/comments`, { body });
}
