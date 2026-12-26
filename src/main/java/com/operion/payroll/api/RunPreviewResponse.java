package com.operion.payroll.api;

import java.util.List;

public record RunPreviewResponse(int includedCount, List<PayrollRunResponse.SkippedStaff> skippedStaff) {
}
