'use client';

import React, { useState, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useBusiness } from '@/lib/hooks/use-business';
import {
  CSV_TARGET_FIELD_OPTIONS,
  SAMPLE_CSV_TEMPLATE,
  checkSafeCsvText,
  normalizeAndValidateCsvRows,
  parseCsvString,
  suggestDeterministicMapping,
  validateCsvFileMeta,
  type CsvTargetField,
} from '@/lib/csv-import';
import {
  aggregateCategoryRatings,
  computeReviewSummaryStats,
  detectRepeatedComplaints,
} from '@/lib/analytics';
import { downloadReviewsCsv } from '@/lib/reports/csv-generator';
import { downloadEvaluationPdf } from '@/lib/reports/pdf-generator';
import type { AnalysisData, Review } from '@/lib/types';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Upload,
  FileSpreadsheet,
  Download,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  ArrowRight,
  FileDown,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';

type MappingMode = 'ai' | 'deterministic' | 'manual';

export default function ImportReviewsPage() {
  const { business } = useBusiness();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [fileMeta, setFileMeta] = useState<{ name: string; size: number } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [malformedLines, setMalformedLines] = useState<number[]>([]);

  const [mapping, setMapping] = useState<Record<string, CsvTargetField>>({});
  const [mappingMode, setMappingMode] = useState<MappingMode>('deterministic');
  const [mappingStatus, setMappingStatus] = useState<string | null>(null);
  const [mappingLoading, setMappingLoading] = useState(false);
  const [useAiMapping, setUseAiMapping] = useState(true);

  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<number>(0);
  const [importResult, setImportResult] = useState<{
    batchId: string;
    importedCount: number;
    duplicateCount: number;
    skippedInvalidCount: number;
    errors: string[];
    importedIds: string[];
    importedPreviewReviews: Review[];
  } | null>(null);

  // Post-import AI analysis state
  const [analyzingImported, setAnalyzingImported] = useState(false);
  const [postAnalysis, setPostAnalysis] = useState<AnalysisData | null>(null);
  const [postAnalysisError, setPostAnalysisError] = useState<string | null>(null);

  const handleDownloadTemplate = () => {
    const blob = new Blob(['\uFEFF' + SAMPLE_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'feedback360-review-import-template.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);
  };

  const resetAll = () => {
    setFileMeta(null);
    setFileError(null);
    setHeaders([]);
    setRawRows([]);
    setMalformedLines([]);
    setMapping({});
    setMappingStatus(null);
    setImportResult(null);
    setImportProgress(0);
    setPostAnalysis(null);
    setPostAnalysisError(null);
  };

  const runColumnMapping = async (
    csvHeaders: string[],
    csvRows: string[][],
    preferAi: boolean
  ) => {
    setMappingLoading(true);
    setMappingStatus(null);
    try {
      const res = await fetch('/api/reviews/import/map', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          headers: csvHeaders,
          sampleRows: csvRows.slice(0, 3),
          useAI: preferAi,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.mapping) {
        setMapping(json.mapping);
        setMappingMode(json.mode === 'ai' ? 'ai' : 'deterministic');
        setMappingStatus(json.message || null);
      } else {
        setMapping(suggestDeterministicMapping(csvHeaders, csvRows.slice(0, 3)));
        setMappingMode('deterministic');
        setMappingStatus('Applied local deterministic column mapping.');
      }
    } catch {
      setMapping(suggestDeterministicMapping(csvHeaders, csvRows.slice(0, 3)));
      setMappingMode('deterministic');
      setMappingStatus('Applied local deterministic column mapping.');
    } finally {
      setMappingLoading(false);
    }
  };

  const processFile = async (file: File) => {
    resetAll();
    const metaErr = validateCsvFileMeta(file);
    if (metaErr) {
      setFileError(metaErr);
      return;
    }

    try {
      const text = await file.text();
      const safeErr = checkSafeCsvText(text);
      if (safeErr) {
        setFileError(safeErr);
        return;
      }

      const parsed = parseCsvString(text);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        setFileError('CSV file must include a header row and at least one review row.');
        return;
      }

      setFileMeta({ name: file.name, size: file.size });
      setHeaders(parsed.headers);
      setRawRows(parsed.rows);
      setMalformedLines(parsed.malformedRowIndices);

      await runColumnMapping(parsed.headers, parsed.rows, useAiMapping);
    } catch {
      setFileError('Failed to read the CSV file. Ensure it is UTF-8 encoded text.');
    }
  };

  const validation = useMemo(() => {
    if (headers.length === 0 || rawRows.length === 0) return null;
    return normalizeAndValidateCsvRows(headers, rawRows, mapping);
  }, [headers, rawRows, mapping]);

  const mappedFieldsSet = useMemo(() => new Set(Object.values(mapping)), [mapping]);
  const hasTextMapped = mappedFieldsSet.has('review_text');
  const hasRatingMapped = mappedFieldsSet.has('overall_rating');
  const missingEssentialWarning =
    headers.length > 0 && !hasTextMapped && !hasRatingMapped
      ? 'Map at least "Review Text" or "Overall Rating" before importing.'
      : headers.length > 0 && !hasTextMapped
      ? 'Review Text is currently unmapped — fallback text will be generated from ratings.'
      : headers.length > 0 && !hasRatingMapped
      ? 'Overall Rating is currently unmapped — imported rows will default to 3★ (Neutral).'
      : null;

  const handleConfirmImport = async () => {
    if (!business?.id || !validation) return;
    const validRecords = validation.records.filter((r) => r.isValid);
    if (validRecords.length === 0) return;

    setImporting(true);
    setImportProgress(25);
    setFileError(null);

    try {
      const res = await fetch('/api/reviews/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: business.id,
          filename: fileMeta?.name || 'reviews.csv',
          mapping_mode: mappingMode,
          column_mapping: mapping,
          rows: validRecords,
        }),
      });
      setImportProgress(85);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'CSV import failed.');
      }
      setImportProgress(100);

      const previewReviews: Review[] = validRecords
        .slice(0, json.importedCount || validRecords.length)
        .map((r, i) => ({
          id: json.importedIds?.[i] || `imp-${i}`,
          business_id: business.id,
          customer_name: r.customer_name,
          customer_email: r.customer_email,
          rating: r.rating,
          comment: r.comment,
          sentiment: r.rating >= 4 ? 'positive' : r.rating === 3 ? 'neutral' : 'negative',
          source: 'csv_import',
          category_ratings: r.category_ratings,
          status: 'new',
          created_at: r.created_at,
        }));

      setImportResult({
        batchId: json.batchId,
        importedCount: json.importedCount || 0,
        duplicateCount:
          (json.duplicateCount || 0) + (validation.summary.duplicateInFileRows || 0),
        skippedInvalidCount:
          (json.skippedInvalidCount || 0) + (validation.summary.invalidRows || 0),
        errors: json.errors || [],
        importedIds: json.importedIds || [],
        importedPreviewReviews: previewReviews,
      });
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Failed to import reviews.');
    } finally {
      setImporting(false);
    }
  };

  const handleRunPostImportAI = async () => {
    if (!business?.id || !importResult?.importedIds?.length) return;
    setAnalyzingImported(true);
    setPostAnalysisError(null);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: business.id,
          review_ids: importResult.importedIds.slice(0, 50),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.data) {
        throw new Error(json.error || 'AI analysis could not be completed.');
      }
      setPostAnalysis(json.data);
    } catch (err) {
      setPostAnalysisError(
        err instanceof Error
          ? err.message
          : 'AI analysis is unavailable right now. Your imported reviews are saved and ready to use.'
      );
    } finally {
      setAnalyzingImported(false);
    }
  };

  const importedStats = useMemo(
    () =>
      importResult?.importedPreviewReviews
        ? computeReviewSummaryStats(importResult.importedPreviewReviews)
        : null,
    [importResult]
  );

  const importedCategories = useMemo(
    () =>
      importResult?.importedPreviewReviews
        ? aggregateCategoryRatings(importResult.importedPreviewReviews)
        : [],
    [importResult]
  );

  const importedComplaints = useMemo(
    () =>
      importResult?.importedPreviewReviews
        ? detectRepeatedComplaints(importResult.importedPreviewReviews)
        : [],
    [importResult]
  );

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <FileSpreadsheet className="h-6 w-6 text-indigo-600" />
            Smart CSV Review Import
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Import existing customer review spreadsheets into <strong>{business.name}</strong> with AI or manual column mapping.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleDownloadTemplate} className="gap-1.5">
            <Download className="h-4 w-4" />
            Download CSV Template
          </Button>
          {fileMeta && (
            <Button variant="ghost" size="sm" onClick={resetAll} className="gap-1.5">
              <RotateCcw className="h-4 w-4" />
              Start Over
            </Button>
          )}
        </div>
      </div>

      {fileError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
            <span>{fileError}</span>
          </div>
          <button onClick={() => setFileError(null)} className="opacity-70 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* STEP 1: Upload Interface & Template Preview */}
      {!importResult && headers.length === 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Upload CSV Dataset</CardTitle>
              <CardDescription>
                Accepts <code className="font-mono">.csv</code> UTF-8 files up to 5 MB (max 2,000 rows per batch).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) processFile(dropped);
                }}
                className={`border-2 border-dashed rounded-2xl p-8 text-center transition-colors ${
                  dragActive
                    ? 'border-indigo-500 bg-indigo-50/70'
                    : 'border-slate-300 bg-slate-50/50 hover:border-indigo-400'
                }`}
              >
                <div className="h-12 w-12 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center mx-auto mb-3">
                  <Upload className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-slate-900">
                  Drag and drop your CSV file here
                </p>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  Different column names like &quot;Feedback&quot;, &quot;Stars&quot;, or &quot;Client Email&quot; are mapped automatically.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const selected = e.target.files?.[0];
                    if (selected) processFile(selected);
                  }}
                />
                <Button type="button" onClick={() => fileInputRef.current?.click()}>
                  Browse CSV File
                </Button>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-indigo-50/60 border border-indigo-100 text-xs text-indigo-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useAiMapping}
                  onChange={(e) => setUseAiMapping(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <strong>Use AI-assisted column mapping when available</strong> — Sends only CSV headers and 3 masked sample rows to your configured AI provider. Uncheck to use local deterministic mapping only.
                </span>
              </label>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Sample CSV Format</CardTitle>
              <CardDescription>Matches the Feedback360 import template</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <pre className="p-3 rounded-xl bg-slate-900 text-slate-100 text-[11px] overflow-x-auto leading-relaxed">
                {SAMPLE_CSV_TEMPLATE.trim()}
              </pre>
              <div className="flex items-start gap-2 text-xs text-slate-500">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  At minimum, each row needs review text or a 1–5 overall rating. Existing reviews are never overwritten.
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* STEP 2: Column Mapping + Preview + Validation */}
      {!importResult && headers.length > 0 && validation && (
        <div className="space-y-6">
          {/* File Metadata & Mapping Banner */}
          <Card className="p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-sm text-slate-900">{fileMeta?.name}</p>
                    <Badge variant="default" className="text-[10px]">
                      {((fileMeta?.size || 0) / 1024).toFixed(1)} KB
                    </Badge>
                    <Badge variant={mappingMode === 'ai' ? 'success' : 'info'} className="text-[10px]">
                      {mappingMode === 'ai'
                        ? 'AI Suggested Mapping'
                        : mappingMode === 'manual'
                        ? 'Manual Mapping'
                        : 'Deterministic Fallback Mapping'}
                    </Badge>
                  </div>
                  {mappingStatus && <p className="text-xs text-slate-500 mt-0.5">{mappingStatus}</p>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  loading={mappingLoading}
                  onClick={() => runColumnMapping(headers, rawRows, true)}
                  className="gap-1.5"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Re-detect with AI
                </Button>
              </div>
            </div>
          </Card>

          {malformedLines.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Detected {malformedLines.length} row(s) with mismatched column counts (CSV lines:{' '}
                {malformedLines.slice(0, 8).join(', ')}). Check the preview below before confirming.
              </span>
            </div>
          )}

          {missingEssentialWarning && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{missingEssentialWarning}</span>
            </div>
          )}

          {/* Column Mapping Table */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Column Mapping ({headers.length} CSV columns)</CardTitle>
              <CardDescription>
                Verify or manually adjust how each CSV column maps to Feedback360 fields.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {headers.map((header, idx) => {
                  const sampleVal = rawRows.find((r) => r[idx])?.[idx] || '';
                  return (
                    <div key={header} className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800 truncate" title={header}>
                          {header}
                        </span>
                        <span className="text-[10px] text-slate-400">Col {idx + 1}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">
                        Sample: <span className="italic">{sampleVal || '(empty)'}</span>
                      </p>
                      <select
                        aria-label={`Map column ${header}`}
                        value={mapping[header] || 'skip'}
                        onChange={(e) => {
                          const val = e.target.value as CsvTargetField;
                          setMapping((prev) => ({ ...prev, [header]: val }));
                          setMappingMode('manual');
                        }}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500"
                      >
                        {CSV_TARGET_FIELD_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Validation Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: 'Total Rows', value: validation.summary.totalRows, tone: 'text-slate-900' },
              { label: 'Valid Ready', value: validation.summary.validRows, tone: 'text-emerald-600' },
              { label: 'Invalid Rows', value: validation.summary.invalidRows, tone: 'text-red-600' },
              { label: 'In-File Duplicates', value: validation.summary.duplicateInFileRows, tone: 'text-amber-600' },
              { label: 'Missing Optional', value: validation.summary.missingOptionalRows, tone: 'text-indigo-600' },
            ].map((m) => (
              <Card key={m.label} className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{m.label}</p>
                <p className={`text-2xl font-bold mt-1 ${m.tone}`}>{m.value}</p>
              </Card>
            ))}
          </div>

          {/* Preview Table */}
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">Data Preview &amp; Validation (First 15 Rows)</CardTitle>
                <CardDescription>
                  Invalid and duplicate rows are highlighted and will be skipped automatically.
                </CardDescription>
              </div>
              <Button
                onClick={handleConfirmImport}
                loading={importing}
                disabled={validation.summary.validRows === 0 || (!hasTextMapped && !hasRatingMapped)}
                className="gap-2 shrink-0"
              >
                <CheckCircle2 className="h-4 w-4" />
                Confirm &amp; Import {validation.summary.validRows} Reviews
              </Button>
            </CardHeader>
            {importing && (
              <div className="px-6 pb-3">
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${importProgress}%` }}
                  />
                </div>
              </div>
            )}
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-y border-slate-200 text-slate-600 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Row</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Customer</th>
                      <th className="px-4 py-2.5">Rating</th>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Review Text</th>
                      <th className="px-4 py-2.5">Categories / Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {validation.records.slice(0, 15).map((rec) => (
                      <tr
                        key={rec.rowNumber}
                        className={!rec.isValid ? 'bg-red-50/60' : 'hover:bg-slate-50/60'}
                      >
                        <td className="px-4 py-2.5 font-mono text-slate-500">#{rec.rowNumber}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {rec.isValid ? (
                            <Badge variant="success" className="text-[10px]">Valid</Badge>
                          ) : rec.isDuplicateInFile ? (
                            <Badge variant="warning" className="text-[10px]">Duplicate</Badge>
                          ) : (
                            <Badge variant="danger" className="text-[10px]">Invalid</Badge>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900">{rec.customer_name || 'Anonymous'}</div>
                          {rec.customer_email && (
                            <div className="text-[10px] text-slate-400">{rec.customer_email}</div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-bold text-amber-600">{rec.rating} ★</td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">
                          {rec.created_at.slice(0, 10)}
                        </td>
                        <td className="px-4 py-2.5 max-w-xs truncate text-slate-700" title={rec.comment}>
                          {rec.comment}
                        </td>
                        <td className="px-4 py-2.5 text-[11px]">
                          {rec.errorReason ? (
                            <span className="text-red-700 font-medium">{rec.errorReason}</span>
                          ) : rec.category_ratings ? (
                            <span className="text-slate-600">
                              {Object.entries(rec.category_ratings)
                                .map(([k, v]) => `${k}:${v}`)
                                .join(', ')}
                            </span>
                          ) : rec.warnings.length > 0 ? (
                            <span className="text-amber-700">{rec.warnings[0]}</span>
                          ) : (
                            <span className="text-emerald-600">Ready</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* STEP 3: Import Summary & Post-Import AI Analysis */}
      {importResult && (
        <div className="space-y-6">
          <Card className="border-emerald-200 bg-emerald-50/40">
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="h-10 w-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <div>
                    <CardTitle className="text-lg text-emerald-950">
                      CSV Import Complete — {importResult.importedCount} Review(s) Imported
                    </CardTitle>
                    <CardDescription className="text-emerald-800/80">
                      Imported into <strong>{business.name}</strong>. Skipped {importResult.duplicateCount} duplicate(s) and {importResult.skippedInvalidCount} invalid row(s).
                    </CardDescription>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    onClick={handleRunPostImportAI}
                    loading={analyzingImported}
                    disabled={importResult.importedCount === 0}
                    className="gap-1.5"
                  >
                    <Sparkles className="h-4 w-4" />
                    Run AI Analysis on Imported
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={importResult.importedPreviewReviews.length === 0}
                    onClick={() =>
                      downloadEvaluationPdf(
                        {
                          business,
                          reviews: importResult.importedPreviewReviews,
                          analysis: postAnalysis,
                          periodLabel: `CSV Import (${fileMeta?.name || 'Batch'})`,
                          startDate: new Date().toISOString().slice(0, 10),
                          endDate: new Date().toISOString().slice(0, 10),
                        },
                        `${business.slug}-csv-import-report.pdf`
                      )
                    }
                    className="gap-1.5"
                  >
                    <FileDown className="h-4 w-4" />
                    PDF Report
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={importResult.importedPreviewReviews.length === 0}
                    onClick={() =>
                      downloadReviewsCsv(
                        importResult.importedPreviewReviews,
                        business.name,
                        `${business.slug}-imported-reviews.csv`
                      )
                    }
                    className="gap-1.5"
                  >
                    <Download className="h-4 w-4" />
                    Export CSV
                  </Button>
                  <Link href="/reviews">
                    <Button size="sm" variant="secondary" className="gap-1.5">
                      Open Reviews
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                </div>
              </div>
            </CardHeader>
          </Card>

          {postAnalysisError && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">AI Analysis Notice</p>
                <p className="mt-0.5">{postAnalysisError}</p>
              </div>
            </div>
          )}

          {/* Imported Batch Deterministic Summary */}
          {importedStats && importedStats.total > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Imported Sentiment Distribution</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span>Positive</span>
                    <span className="font-bold text-emerald-600">
                      {importedStats.positive} ({importedStats.positivePercent}%)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Neutral</span>
                    <span className="font-bold text-amber-600">
                      {importedStats.neutral} ({importedStats.neutralPercent}%)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Negative</span>
                    <span className="font-bold text-red-600">
                      {importedStats.negative} ({importedStats.negativePercent}%)
                    </span>
                  </div>
                  <div className="pt-2 border-t flex justify-between">
                    <span>Average Rating</span>
                    <span className="font-bold text-slate-900">{importedStats.averageRating.toFixed(2)} / 5</span>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Category Performance</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {importedCategories.length === 0 ? (
                    <p className="text-slate-400">No category columns were mapped in this CSV.</p>
                  ) : (
                    importedCategories.map((c) => (
                      <div key={c.category} className="flex justify-between">
                        <span className="text-slate-700">{c.category}</span>
                        <span className="font-bold text-slate-900">{c.average.toFixed(2)} / 5 ({c.count})</span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Common Complaints Detected</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {importedComplaints.length === 0 ? (
                    <p className="text-slate-400">No recurring complaints detected in this batch.</p>
                  ) : (
                    importedComplaints.slice(0, 5).map((item) => (
                      <div key={item.issue} className="flex justify-between">
                        <span>{item.issue}</span>
                        <Badge variant="danger" className="text-[10px]">{item.count}x</Badge>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* Live AI Post-Import Insights */}
          {postAnalysis && (
            <Card className="border-indigo-200">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-indigo-600" />
                  AI Analysis of Imported Reviews
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                {postAnalysis.summary && (
                  <p className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-100 text-slate-800">
                    {postAnalysis.summary}
                  </p>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <p className="font-semibold text-emerald-700 uppercase mb-1.5">Positive Themes</p>
                    {(postAnalysis.strengths || []).map((s, i) => (
                      <p key={i} className="mb-1">• {s}</p>
                    ))}
                  </div>
                  <div>
                    <p className="font-semibold text-red-700 uppercase mb-1.5">Complaints &amp; Concerns</p>
                    {(postAnalysis.key_concerns || []).map((c, i) => (
                      <p key={i} className="mb-1">• {c}</p>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
