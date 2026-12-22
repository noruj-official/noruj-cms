// What the CSV import preview endpoint (POST /api/pages/:id/import/csv?preview=1) and the import itself answer.

export type CsvPreview = {
	rows: number;
	existing_rows?: number;
	row_limit: number;
	columns: { index: number; name: string; inferred: string; samples: string[]; match: { id: string; name: string; type: string } | null }[];
};
export type CsvImportResult = { rows: number; added_properties: number; skipped: number; warnings: string[] };
