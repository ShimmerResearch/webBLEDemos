/** The Shimmer3, Shimmer3R and Verisense factory test reports, read test by test by the
 * shimmer-logandstream library through its C ABI. */
/** @internal Use `LogAndStream.parseFactoryTestReport()` or `parseVerisenseFactoryTestReport()`.
 * Reads `text`, a Verisense's report if `verisense`, the report freed after. */
export function parseFactoryTestReport(core, text, verisense = false) {
    const r = verisense ? core.verisenseFactoryTestReportParse(text) : core.factoryTestReportParse(text);
    if (!r)
        throw new Error("the shimmer-logandstream library read no report");
    try {
        const records = Array.from({ length: core.factoryTestReportRecordCount(r) }, (_, i) => readRecord(core, r, i));
        const tests = records.slice(1).map((fields) => {
            const detail = String(fields["detail"] ?? "");
            return {
                ...(typeof fields["number"] === "number" ? { number: fields["number"] } : {}),
                ...(typeof fields["test"] === "string" ? { test: fields["test"] } : {}),
                verdict: String(fields["verdict"] ?? ""),
                detail: detail === "" ? [] : detail.split("\n"),
                fields,
            };
        });
        const failed = Array.from({ length: core.factoryTestReportFailedCount(r) }, (_, i) => {
            const test = core.factoryTestReportFailedTest(r, i);
            return { number: core.factoryTestReportFailedNumber(r, i), ...(test === null ? {} : { test }) };
        });
        return { fields: records[0] ?? {}, tests, failed };
    }
    finally {
        core.factoryTestReportFree(r);
    }
}
/** Record `record`'s fields, in order. */
function readRecord(core, r, record) {
    const fields = {};
    for (let i = 0, n = core.factoryTestReportFieldCount(r, record); i < n; i++) {
        const key = core.factoryTestReportFieldKey(r, record, i) ?? "";
        fields[key] = core.factoryTestReportFieldText(r, record, i) ?? core.factoryTestReportFieldNumber(r, record, i);
    }
    return fields;
}
//# sourceMappingURL=factoryTestReport.js.map