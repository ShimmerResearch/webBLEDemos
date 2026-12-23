/** The files the firmware writes beside a data file (an event file, an audio WAV, an audio
 * fingerprint file), read into records of named fields by the shimmer-logandstream library through
 * its C ABI. */
/** @internal Use `LogAndStream.parseEventFile()`, `parseAudioWavHeader()` or
 * `parseAudioFingerprintFile()`. What the core's handle `r` holds, the handle freed after. */
export function readFileRecords(core, r) {
    if (!r)
        throw new Error("the shimmer-logandstream library read no file");
    try {
        const records = Array.from({ length: core.fileRecordsRecordCount(r) }, (_, record) => {
            const fields = {};
            for (let i = 0, n = core.fileRecordsFieldCount(r, record); i < n; i++) {
                const key = core.fileRecordsFieldKey(r, record, i) ?? "";
                fields[key] = core.fileRecordsFieldText(r, record, i) ?? core.fileRecordsFieldNumber(r, record, i);
            }
            return fields;
        });
        return { refusal: core.fileRecordsRefusal(r), records };
    }
    finally {
        core.fileRecordsFree(r);
    }
}
//# sourceMappingURL=fileRecords.js.map