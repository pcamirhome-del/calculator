import React, { useState } from 'react';
import { Check, Copy, Download, FileText, Trash2, X, History as HistoryIcon } from 'lucide-react';
import { AngleUnit, ExprToken, tokensToPlainText } from '../utils/mathEngine';
import { Language, Translations } from '../utils/i18n';
import { ExpressionRenderer, StackedFraction } from './Display';

export interface HistoryEntry {
  id: string;
  tokens: ExprToken[];
  plainExpr: string;
  decimalResult: string;
  fractionResult: string | null;
  mixedResult: string | null;
  fractionParts: {
    negative: boolean;
    whole: string | null;
    num: string;
    den: string;
  } | null;
  angleUnit: AngleUnit;
  timestamp: number;
}

interface HistoryPanelProps {
  entries: HistoryEntry[];
  onReuseExpression: (entry: HistoryEntry) => void;
  onReuseResult: (entry: HistoryEntry) => void;
  onClearHistory: () => void;
  lang: Language;
  t: Translations;
  onClose?: () => void;
  isDrawer?: boolean;
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob(['\uFEFF' + content], { type: `${mime};charset=utf-8;` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const HistoryPanelContent: React.FC<HistoryPanelProps> = ({
  entries,
  onReuseExpression,
  onReuseResult,
  onClearHistory,
  lang,
  t,
  onClose,
  isDrawer = false,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (entry: HistoryEntry, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(entry.decimalResult);
      setCopiedId(entry.id);
      setTimeout(() => setCopiedId((cur) => (cur === entry.id ? null : cur)), 1500);
    } catch {
      // Clipboard denied silently
    }
  };

  const handleExportCSV = () => {
    if (entries.length === 0) return;
    const header = 'Timestamp,AngleUnit,Expression,DecimalResult,FractionResult,MixedResult';
    const rows = entries.map((e) => {
      const iso = new Date(e.timestamp).toISOString();
      const expr = `"${(e.plainExpr || tokensToPlainText(e.tokens)).replace(/"/g, '""')}"`;
      const dec = `"${e.decimalResult.replace(/"/g, '""')}"`;
      const frac = `"${(e.fractionResult ?? '').replace(/"/g, '""')}"`;
      const mixed = `"${(e.mixedResult ?? '').replace(/"/g, '""')}"`;
      return `${iso},${e.angleUnit},${expr},${dec},${frac},${mixed}`;
    });
    downloadFile(
      `procalc-history-${new Date().toISOString().slice(0, 10)}.csv`,
      [header, ...rows].join('\n'),
      'text/csv',
    );
  };

  const handleExportTXT = () => {
    if (entries.length === 0) return;
    const lines = entries.map((e) => {
      const dt = new Date(e.timestamp).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US');
      const fracNote = e.mixedResult
        ? ` (${e.mixedResult} | ${e.fractionResult})`
        : e.fractionResult
        ? ` (${e.fractionResult})`
        : '';
      return `[${dt} · ${e.angleUnit}]\n${e.plainExpr} = ${e.decimalResult}${fracNote}\n`;
    });
    downloadFile(
      `procalc-history-${new Date().toISOString().slice(0, 10)}.txt`,
      lines.join('\n'),
      'text/plain',
    );
  };

  const formatTime = (ts: number) =>
    new Date(ts).toLocaleTimeString(lang === 'ar' ? 'ar-EG' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-slate-200/80 dark:border-slate-700/60">
        <div className="flex items-center gap-2">
          <HistoryIcon className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            {t.history}
          </h2>
          {entries.length > 0 && (
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              · {entries.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {entries.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleExportCSV}
                title={t.exportCSV}
                className="min-h-[34px] px-2 py-1 rounded-lg text-xs font-medium text-slate-600 hover:text-sky-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-sky-300 dark:hover:bg-slate-800/80 inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={handleExportTXT}
                title={t.exportTXT}
                className="min-h-[34px] px-2 py-1 rounded-lg text-xs font-medium text-slate-600 hover:text-sky-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-sky-300 dark:hover:bg-slate-800/80 inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>TXT</span>
              </button>
              <button
                type="button"
                onClick={onClearHistory}
                title={t.clearHistory}
                aria-label={t.clearHistory}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
          {isDrawer && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Tape */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {entries.length === 0 ? (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center px-6 py-10">
            <HistoryIcon className="w-8 h-8 text-slate-300 dark:text-slate-600 mb-3" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              {t.noHistoryTitle}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-[26ch] leading-relaxed">
              {t.noHistorySub}
            </p>
          </div>
        ) : (
          entries.map((entry) => (
            <div
              key={entry.id}
              className="group rounded-xl p-3 bg-slate-50/90 hover:bg-white dark:bg-slate-800/50 dark:hover:bg-slate-800/85 border border-slate-200/80 dark:border-white/8 hover:border-sky-400/50 transition-all"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
                <span className="font-mono tabular-nums">
                  {formatTime(entry.timestamp)} · {entry.angleUnit}
                </span>
                <button
                  type="button"
                  onClick={(e) => handleCopy(entry, e)}
                  aria-label={t.copyResult}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-slate-500 hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-300 cursor-pointer"
                >
                  {copiedId === entry.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {/* Expression (click to load expression) */}
              <button
                type="button"
                onClick={() => onReuseExpression(entry)}
                title={t.insertExpr}
                dir="ltr"
                className="w-full text-right text-xs sm:text-sm text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-300 overflow-x-auto no-scrollbar py-0.5 cursor-pointer"
              >
                <ExpressionRenderer tokens={entry.tokens} size="sm" />
                <span className="ml-1 opacity-60">=</span>
              </button>

              {/* Result (click to insert result value) */}
              <button
                type="button"
                onClick={() => onReuseResult(entry)}
                title={t.insertResult}
                dir="ltr"
                className="w-full mt-1 flex items-center justify-end gap-2 text-right font-mono tabular-nums text-base sm:text-lg font-bold text-slate-900 dark:text-white hover:text-sky-600 dark:hover:text-sky-300 cursor-pointer"
              >
                {entry.fractionParts && (
                  <span className="text-xs font-normal text-sky-600 dark:text-sky-300/90">
                    <StackedFraction
                      negative={entry.fractionParts.negative}
                      hasWhole={entry.fractionParts.whole !== null}
                      whole={entry.fractionParts.whole}
                      num={entry.fractionParts.num}
                      den={entry.fractionParts.den}
                      size="sm"
                    />
                  </span>
                )}
                <span className="break-all">{entry.decimalResult}</span>
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export const HistoryDrawer: React.FC<
  HistoryPanelProps & { open: boolean }
> = ({ open, onClose, ...rest }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 lg:hidden flex justify-end bg-black/55 backdrop-blur-xs">
      <div
        className="absolute inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        aria-label={rest.t.history}
        className="relative z-10 w-full max-w-sm h-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-s border-slate-200 dark:border-sky-400/20 shadow-2xl"
      >
        <HistoryPanelContent {...rest} onClose={onClose} isDrawer={true} />
      </aside>
    </div>
  );
};
