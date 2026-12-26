import { describe, expect, it } from "vitest";
import type { ImportRowResult } from "../../../api/imports";
import { importSuccessMessage } from "./importSuccessMessage";

const row = (n: number, status: ImportRowResult["status"]) => ({ row: n, status, message: "" }) as ImportRowResult;

describe("importSuccessMessage", () => {
	it("counts imported rows", () => {
		expect(importSuccessMessage([row(1, "IMPORTED"), row(2, "IMPORTED"), row(3, "ERROR")])).toBe("2 rows imported");
	});
	it("uses the singular for one row", () => {
		expect(importSuccessMessage([row(1, "IMPORTED")])).toBe("1 row imported");
	});
	it("returns null when nothing was imported, so no green tick shows", () => {
		expect(importSuccessMessage([row(1, "ERROR"), row(2, "DUPLICATE")])).toBeNull();
	});
});
