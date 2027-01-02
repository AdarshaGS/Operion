import { api } from "./client";

export type GenderPolicy = "BOYS" | "GIRLS" | "MIXED";
export const GENDER_POLICY_LABEL: Record<GenderPolicy, string> = { BOYS: "Boys", GIRLS: "Girls", MIXED: "Boys and girls" };
export type HostelStatus = "ACTIVE" | "INACTIVE";
export type BedStatus = "ACTIVE" | "MAINTENANCE" | "RETIRED";
export type WardenRole = "WARDEN" | "ASSISTANT";

export interface HostelResponse {
	id: number;
	campusId: number;
	campusName: string;
	name: string;
	genderPolicy: GenderPolicy;
	status: HostelStatus;
	/** Usable beds. */
	bedCount: number;
	occupiedBeds: number;
}

export interface BedResponse {
	id: number;
	label: string;
	status: BedStatus;
	stayId: number | null;
	studentId: number | null;
	studentName: string | null;
}

export interface RoomResponse {
	id: number;
	hostelId: number;
	floor: string | null;
	roomNumber: string;
	roomType: string | null;
	status: HostelStatus;
	beds: BedResponse[];
}

export interface WardenResponse {
	id: number;
	hostelId: number;
	staffProfileId: number;
	staffName: string;
	role: WardenRole;
	fromDate: string;
	toDate: string | null;
}

export interface StayResponse {
	id: number;
	hostelId: number;
	hostelName: string;
	roomNumber: string;
	bedId: number;
	bedLabel: string;
	studentId: number;
	studentName: string;
	className: string | null;
	sectionName: string | null;
	fromDate: string;
	toDate: string | null;
	status: "ACTIVE" | "ENDED";
	endReason: string | null;
	feeStructureId: number | null;
	feeName: string | null;
}

export interface OpenInvoiceResponse {
	invoiceId: number;
	invoiceNumber: string;
	dueDate: string;
	outstanding: number;
}

export interface HostelFeeResponse {
	feeCategoryId: number;
	name: string;
	/** A class missing here has no amount set for this fee yet. */
	amounts: { schoolClassId: number; amount: number }[];
}

export interface WardenOptionResponse {
	staffProfileId: number;
	name: string;
	employeeCode: string;
}

export interface HostelRequest {
	name: string;
	genderPolicy: GenderPolicy;
}

export interface CreateHostelRequest extends HostelRequest {
	campusId: number;
}

export interface RoomRequest {
	floor: string | null;
	roomNumber: string;
	roomType: string | null;
}

export interface CreateRoomsRequest {
	floor: string | null;
	/** Later rooms count up from this: 101, 102, 103. */
	firstRoomNumber: string;
	roomType: string | null;
	roomCount: number;
	bedsPerRoom: number;
}

/** A student with no bed yet who could stay in the hostel. */
export interface CandidateResponse {
	studentId: number;
	studentName: string;
	admissionNumber: string;
	academicYearId: number;
	schoolClassId: number;
	className: string;
	sectionName: string;
	/** False when the person allotting must confirm the hostel is right for them. */
	genderRecorded: boolean;
}

export interface AllotStudentsRequest {
	/** Null fills free beds anywhere in the hostel. */
	roomId: number | null;
	/** Set to fill this one bed. */
	bedId: number | null;
	studentIds: number[];
	fromDate: string;
	/** The hostel fee to give each student, at their class's amount; null for none. */
	feeCategoryId: number | null;
	genderConfirmed: boolean;
}

export interface ChangeBedRequest {
	bedId: number;
	date: string;
	genderConfirmed: boolean;
}

const base = "/api/v1/hostels";

export function listHostels(campusId: number | null = null): Promise<HostelResponse[]> {
	return api.get<HostelResponse[]>(campusId === null ? base : `${base}?campusId=${campusId}`);
}

export function createHostel(request: CreateHostelRequest): Promise<HostelResponse> {
	return api.post<HostelResponse>(base, request);
}

export function updateHostel(id: number, request: HostelRequest): Promise<HostelResponse> {
	return api.put<HostelResponse>(`${base}/${id}`, request);
}

export function setHostelStatus(id: number, status: HostelStatus): Promise<HostelResponse> {
	return api.post<HostelResponse>(`${base}/${id}/status`, { status });
}

export function listRooms(hostelId: number): Promise<RoomResponse[]> {
	return api.get<RoomResponse[]>(`${base}/${hostelId}/rooms`);
}

export function createRooms(hostelId: number, request: CreateRoomsRequest): Promise<RoomResponse[]> {
	return api.post<RoomResponse[]>(`${base}/${hostelId}/rooms`, request);
}

export function updateRoom(roomId: number, request: RoomRequest): Promise<RoomResponse> {
	return api.put<RoomResponse>(`${base}/rooms/${roomId}`, request);
}

export function setRoomStatus(roomId: number, status: HostelStatus): Promise<RoomResponse> {
	return api.post<RoomResponse>(`${base}/rooms/${roomId}/status`, { status });
}

export function addBed(roomId: number, label: string): Promise<RoomResponse> {
	return api.post<RoomResponse>(`${base}/rooms/${roomId}/beds`, { label });
}

export function setBedStatus(bedId: number, status: BedStatus): Promise<RoomResponse> {
	return api.post<RoomResponse>(`${base}/beds/${bedId}/status`, { status });
}

export function listWardens(hostelId: number): Promise<WardenResponse[]> {
	return api.get<WardenResponse[]>(`${base}/${hostelId}/wardens`);
}

export function listWardenOptions(hostelId: number): Promise<WardenOptionResponse[]> {
	return api.get<WardenOptionResponse[]>(`${base}/${hostelId}/warden-options`);
}

export function addWarden(hostelId: number, request: { staffProfileId: number; role: WardenRole; fromDate: string }): Promise<WardenResponse> {
	return api.post<WardenResponse>(`${base}/${hostelId}/wardens`, request);
}

export function endWarden(wardenId: number, toDate: string): Promise<WardenResponse> {
	return api.post<WardenResponse>(`${base}/wardens/${wardenId}/end`, { toDate });
}

/** Current residents of a hostel. */
export function listHostelResidents(hostelId: number): Promise<StayResponse[]> {
	return api.get<StayResponse[]>(`${base}/stays?hostelId=${hostelId}`);
}

/** One student's full hostel history, newest first as the server sends it. */
export function listStudentStays(studentId: number): Promise<StayResponse[]> {
	return api.get<StayResponse[]>(`${base}/stays?studentId=${studentId}`);
}

export function listCandidates(hostelId: number): Promise<CandidateResponse[]> {
	return api.get<CandidateResponse[]>(`${base}/${hostelId}/candidates`);
}

/** Gives each student the next free bed; if one is refused, nobody is allotted. */
export function allotStudents(hostelId: number, request: AllotStudentsRequest): Promise<StayResponse[]> {
	return api.post<StayResponse[]>(`${base}/${hostelId}/stays`, request);
}

export function changeBed(stayId: number, request: ChangeBedRequest): Promise<StayResponse> {
	return api.post<StayResponse>(`${base}/stays/${stayId}/change-bed`, request);
}

export function vacateStay(stayId: number, request: { toDate: string; reason: string }): Promise<StayResponse> {
	return api.post<StayResponse>(`${base}/stays/${stayId}/vacate`, request);
}

export function listOpenInvoices(stayId: number): Promise<OpenInvoiceResponse[]> {
	return api.get<OpenInvoiceResponse[]>(`${base}/stays/${stayId}/open-invoices`);
}

export function listHostelFees(hostelId: number): Promise<HostelFeeResponse[]> {
	return api.get<HostelFeeResponse[]>(`${base}/${hostelId}/fees`);
}

export interface FreeBed {
	bedId: number;
	bedLabel: string;
	roomId: number;
	roomNumber: string;
}

export function freeBedsOf(rooms: RoomResponse[]): FreeBed[] {
	return rooms
		.filter((room) => room.status === "ACTIVE")
		.flatMap((room) =>
			room.beds.filter((bed) => bed.status === "ACTIVE" && bed.stayId === null).map((bed) => ({ bedId: bed.id, bedLabel: bed.label, roomId: room.id, roomNumber: room.roomNumber })),
		);
}

/** The server asks for a confirmation when the student's gender is not recorded. */
export function isGenderUnrecorded(err: unknown): boolean {
	return err instanceof Error && "status" in err && (err as { status: number }).status === 409 && err.message.toLowerCase().includes("gender is not recorded");
}
