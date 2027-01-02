import type { BedResponse } from "../../api/hostels";

/** Who is in the bed, or why nobody is. */
export function bedNote(bed: BedResponse): string {
	if (bed.status === "MAINTENANCE") return "Under maintenance";
	if (bed.status === "RETIRED") return "Retired";
	return bed.stayId !== null ? (bed.studentName ?? "Occupied") : "Free";
}
