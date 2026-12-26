package com.operion.payroll.api;

public record StructureStaffResponse(Long staffProfileId, String employeeCode, String name, boolean hasStructure) {
}
