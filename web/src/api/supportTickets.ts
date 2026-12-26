import { api } from "./client";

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

export interface RaiseSupportTicketRequest {
	subject: string;
	description: string | null;
	priority: string;
	module?: string | null;
}

export function listSupportTickets(): Promise<SupportTicketResponse[]> {
	return api.get<SupportTicketResponse[]>("/api/v1/support-tickets");
}

export function getSupportTicket(id: number): Promise<SupportTicketResponse> {
	return api.get<SupportTicketResponse>(`/api/v1/support-tickets/${id}`);
}

export function raiseSupportTicket(request: RaiseSupportTicketRequest): Promise<SupportTicketResponse> {
	return api.post<SupportTicketResponse>("/api/v1/support-tickets", request);
}

export interface SupportTicketModule {
	code: string;
	label: string;
}

export function listSupportTicketModules(): Promise<SupportTicketModule[]> {
	return api.get<SupportTicketModule[]>("/api/v1/support-tickets/modules");
}

export interface UpdateSupportTicketRequest {
	subject: string;
	description: string | null;
	priority: string;
	module: string | null;
}

export function updateSupportTicket(id: number, request: UpdateSupportTicketRequest): Promise<SupportTicketResponse> {
	return api.patch<SupportTicketResponse>(`/api/v1/support-tickets/${id}`, request);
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
	return api.get<SupportTicketComment[]>(`/api/v1/support-tickets/${id}/comments`);
}

export function addSupportTicketComment(id: number, body: string): Promise<SupportTicketComment> {
	return api.post<SupportTicketComment>(`/api/v1/support-tickets/${id}/comments`, { body });
}
