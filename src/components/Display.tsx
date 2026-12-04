import React, { useEffect, useRef } from 'react';
import { Copy, Check } from 'lucide-react';
import {
  AngleUnit,
  DisplayFormat,
  EvalResult,
  ExprToken,
} from '../utils/mathEngine';
import { Translations } from '../utils/i18n';

export interface ActiveFractionSlot {
  tokenId: string;
  field: 'whole' | 'num' | 'den';
}

interface DisplayProps {
  tokens: ExprToken[];
  activeSlot: ActiveFractionSlot | null;
  onSelectSlot: (slot: ActiveFractionSlot) => void;
  liveResult: EvalResult | null;
  finalResult: EvalResult | null;
  errorMsg: string | null;
  isEvaluated: boolean;
  displayFormat: DisplayFormat;
  onToggleSD: () => void;
  angleUnit: AngleUnit;
  onToggleAngleUnit: () => void;
  memoryValue: string | null;
  onAdoptPercentValue: (valStr: string) => void;
  onCopyResult: () => void;
  copied: boolean;
  t: Translations;
}

export const StackedFraction: React.FC<{
  negative?: boolean;
  whole?: string | null;
  num: string;
  den: string;
  hasWhole?: boolean;
  interactive?: boolean;
  tokenId?: string;
  activeSlot?: ActiveFractionSlot | null;
  onSelectSlot?: (slot: ActiveFractionSlot) => void;
  size?: 'sm' | 'md' | 'lg';
}> = ({
  negative = false,
  whole = '',
  num,
  den,
  hasWhole = false,
  interactive = false,
  tokenId,
  activeSlot,
  onSelectSlot,
  size = 'md',
}) => {
  const isWholeActive =
    interactive && activeSlot?.tokenId === tokenId && activeSlot?.field === 'whole';
  const isNumActive =
    interactive && activeSlot?.tokenId === tokenId && activeSlot?.field === 'num';
  const isDenActive =
    interactive && activeSlot?.tokenId === tokenId && activeSlot?.field === 'den';

  const slotBase =
    'inline-flex items-center justify-center rounded px-1 transition-colors font-mono tabular-nums';
  const activeClass =
    'bg-sky-500/25 text-sky-300 dark:text-sky-200 ring-1 ring-sky-400';
  const emptyClass =
    'min-w-[1.25rem] bg-slate-200/60 dark:bg-slate-700/60 text-slate-400 dark:text-slate-400';

  const numTextSize =
    size === 'lg'
      ? 'text-lg sm:text-xl leading-tight'
      : size === 'sm'
      ? 'text-xs leading-tight'
      : 'text-sm leading-tight';

  const wholeTextSize =
    size === 'lg'
      ? 'text-3xl sm:text-4xl'
      : size === 'sm'
      ? 'text-sm'
      : 'text-xl sm:text-2xl';

  return (
    <span className="inline-flex items-center gap-1 align-middle mx-0.5" dir="ltr">
      {negative && <span className={wholeTextSize}>−</span>}
      {(hasWhole || (whole && whole.length > 0)) && (
        <span
          role={interactive ? 'button' : undefined}
          tabIndex={interactive ? 0 : undefined}
          onClick={(e) => {
            if (interactive && tokenId && onSelectSlot) {
              e.stopPropagation();
              onSelectSlot({ tokenId, field: 'whole' });
            }
          }}
          className={`${slotBase} ${wholeTextSize} ${
            interactive ? 'cursor-pointer hover:bg-sky-500/15' : ''
          } ${isWholeActive ? activeClass : ''} ${
            !whole ? emptyClass : ''
          }`}
        >
          {whole || '□'}
        </span>
      )}
      <span className="inline-flex flex-col items-center justify-center leading-none">
        <span
          role={interactive ? 'button' : undefined}
          tabIndex={interactive ? 0 : undefined}
          onClick={(e) => {
            if (interactive && tokenId && onSelectSlot) {
              e.stopPropagation();
              onSelectSlot({ tokenId, field: 'num' });
            }
          }}
          className={`${slotBase} ${numTextSize} pb-0.5 ${
            interactive ? 'cursor-pointer hover:bg-sky-500/15' : ''
          } ${isNumActive ? activeClass : ''} ${!num ? emptyClass : ''}`}
        >
          {num || '□'}
        </span>
        <span className="w-full min-w-[1.35rem] h-[1.5px] bg-current opacity-85 my-0.5 rounded-full" />
        <span
          role={interactive ? 'button' : undefined}
          tabIndex={interactive ? 0 : undefined}
          onClick={(e) => {
            if (interactive && tokenId && onSelectSlot) {
              e.stopPropagation();
              onSelectSlot({ tokenId, field: 'den' });
            }
          }}
          className={`${slotBase} ${numTextSize} pt-0.5 ${
            interactive ? 'cursor-pointer hover:bg-sky-500/15' : ''
          } ${isDenActive ? activeClass : ''} ${!den ? emptyClass : ''}`}
        >
          {den || '□'}
        </span>
      </span>
    </span>
  );
};

export const ExpressionRenderer: React.FC<{
  tokens: ExprToken[];
  activeSlot?: ActiveFractionSlot | null;
  onSelectSlot?: (slot: ActiveFractionSlot) => void;
  interactive?: boolean;
  size?: 'sm' | 'md';
}> = ({ tokens, activeSlot, onSelectSlot, interactive = false, size = 'md' }) => {
  if (tokens.length === 0) {
    return <span className="opacity-40 font-mono">0</span>;
  }

  return (
    <span className="inline-flex items-center flex-wrap gap-x-0.5 gap-y-1 font-mono tabular-nums" dir="ltr">
      {tokens.map((tok) => {
        switch (tok.kind) {
          case 'number':
            return <span key={tok.id}>{tok.value}</span>;
          case 'fraction':
            return (
              <StackedFraction
                key={tok.id}
                hasWhole={tok.hasWhole}
                whole={tok.whole}
                num={tok.num}
                den={tok.den}
                interactive={interactive}
                tokenId={tok.id}
                activeSlot={activeSlot}
                onSelectSlot={onSelectSlot}
                size={size}
              />
            );
          case 'constant':
            return (
              <span key={tok.id} className="text-sky-600 dark:text-sky-300">
                {tok.name === 'pi' ? 'π' : 'e'}
              </span>
            );
          case 'operator': {
            const label =
              tok.op === '*'
                ? '×'
                : tok.op === '/'
                ? '÷'
                : tok.op === '-'
                ? '−'
                : tok.op === 'mod'
                ? 'mod'
                : tok.op;
            return (
              <span
                key={tok.id}
                className={`mx-0.5 ${
                  tok.op === '%'
                    ? 'text-amber-600 dark:text-amber-300 font-semibold'
                    : 'text-sky-600 dark:text-sky-400'
                }`}
              >
                {label}
              </span>
            );
          }
          case 'func':
            return (
              <span key={tok.id} className="text-indigo-600 dark:text-sky-300">
                {tok.name === 'sqrt'
                  ? '√('
                  : tok.name === 'asin'
                  ? 'sin⁻¹('
                  : tok.name === 'acos'
                  ? 'cos⁻¹('
                  : tok.name === 'atan'
                  ? 'tan⁻¹('
                  : `${tok.name}(`}
              </span>
            );
          case 'paren':
            return (
              <span key={tok.id} className="text-slate-500 dark:text-slate-400">
                {tok.dir}
              </span>
            );
          case 'postfix':
            return (
              <span key={tok.id} className="text-sky-600 dark:text-sky-300">
                {tok.op === 'sq' ? '²' : '!'}
              </span>
            );
        }
      })}
    </span>
  );
};

export const Display: React.FC<DisplayProps> = ({
  tokens,
  activeSlot,
  onSelectSlot,
  liveResult,
  finalResult,
  errorMsg,
  isEvaluated,
  displayFormat,
  onToggleSD,
  angleUnit,
  onToggleAngleUnit,
  memoryValue,
  onAdoptPercentValue,
  onCopyResult,
  copied,
  t,
}) => {
  const exprScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (exprScrollRef.current) {
      exprScrollRef.current.scrollLeft = exprScrollRef.current.scrollWidth;
    }
  }, [tokens]);

  const activeOutcome = isEvaluated ? finalResult : liveResult;
  const hasFraction = Boolean(activeOutcome?.fractionParts);

  const renderFormattedResult = (res: EvalResult, isPrimary: boolean) => {
    const showFraction =
      (displayFormat === 'fraction' || displayFormat === 'mixed') &&
      res.fractionParts !== null;

    if (showFraction && res.fractionParts) {
      const useMixed =
        displayFormat === 'mixed' && res.fractionParts.whole !== null;
      if (useMixed) {
        return (
          <StackedFraction
            negative={res.fractionParts.negative}
            hasWhole={true}
            whole={res.fractionParts.whole}
            num={res.fractionParts.num}
            den={res.fractionParts.den}
            size={isPrimary ? 'lg' : 'md'}
          />
        );
      }
      // Improper / simplified fraction
      const improperNum = res.value.fraction
        ? (res.value.fraction.num < 0n
            ? -res.value.fraction.num
            : res.value.fraction.num
          ).toString()
        : res.fractionParts.num;
      return (
        <StackedFraction
          negative={res.fractionParts.negative}
          hasWhole={false}
          num={improperNum}
          den={res.fractionParts.den}
          size={isPrimary ? 'lg' : 'md'}
        />
      );
    }

    return (
      <span className="font-mono tabular-nums tracking-tight break-all">
        {res.formattedDecimal}
      </span>
    );
  };

  return (
    <section
      aria-label="Calculator Display"
      className="relative rounded-2xl p-4 sm:p-5 bg-white/80 dark:bg-slate-900/75 backdrop-blur-xl border border-slate-200/80 dark:border-sky-400/20 shadow-lg shadow-slate-900/5 dark:shadow-black/30 transition-colors"
    >
      {/* Top Status & Indicator Row (Zero-pill clean text + interactive toggles) */}
      <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200/70 dark:border-slate-700/60 text-xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleAngleUnit}
            className="min-h-[32px] px-2.5 py-1 rounded-lg font-mono font-semibold text-xs bg-slate-100 hover:bg-sky-50 text-slate-700 hover:text-sky-700 dark:bg-slate-800/90 dark:hover:bg-sky-500/20 dark:text-sky-300 border border-slate-200 dark:border-sky-400/25 transition-colors cursor-pointer"
            title="DEG / RAD"
          >
            {angleUnit}
          </button>

          <button
            type="button"
            onClick={onToggleSD}
            disabled={!hasFraction}
            title={t.sdToggleHint}
            className={`min-h-[32px] px-2.5 py-1 rounded-lg font-mono font-semibold text-xs border transition-colors ${
              hasFraction
                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-400/40 hover:bg-sky-500/25 cursor-pointer'
                : 'bg-transparent text-slate-400 dark:text-slate-600 border-transparent cursor-default'
            }`}
          >
            {displayFormat === 'decimal'
              ? 'DEC'
              : displayFormat === 'fraction'
              ? 'a/b'
              : 'A b/c'}
          </button>

          {memoryValue !== null && (
            <span className="font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
              {t.memoryLabel}: <strong className="text-sky-600 dark:text-sky-300">{memoryValue}</strong>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onCopyResult}
          disabled={!activeOutcome}
          aria-label={t.copyResult}
          className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 hover:text-sky-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-sky-300 dark:hover:bg-slate-800/80 disabled:opacity-35 transition-colors cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-500" />
              <span className="text-emerald-600 dark:text-emerald-400">{t.copied}</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.copyResult}</span>
            </>
          )}
        </button>
      </div>

      {/* Expression Line (Strictly LTR) */}
      <div
        ref={exprScrollRef}
        dir="ltr"
        className={`w-full overflow-x-auto no-scrollbar text-right transition-all ${
          isEvaluated
            ? 'text-base sm:text-lg text-slate-500 dark:text-slate-400 min-h-[2.25rem]'
            : 'text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-slate-100 min-h-[3.25rem]'
        } flex items-center justify-end`}
      >
        <ExpressionRenderer
          tokens={tokens}
          activeSlot={activeSlot}
          onSelectSlot={onSelectSlot}
          interactive={!isEvaluated}
          size="md"
        />
      </div>

      {/* Fraction Slot Guidance */}
      {activeSlot && !isEvaluated && (
        <p className="mt-1.5 text-[11px] text-sky-600 dark:text-sky-300/90 text-end">
          {t.fractionModeHint}
        </p>
      )}

      {/* Primary Result / Live Preview Line (Strictly LTR) */}
      <div
        dir="ltr"
        className="mt-2 min-h-[3.25rem] flex items-center justify-end text-right"
      >
        {errorMsg ? (
          <span className="text-base sm:text-lg font-medium text-rose-600 dark:text-rose-400">
            {errorMsg}
          </span>
        ) : isEvaluated && finalResult ? (
          <div className="text-3xl sm:text-4xl font-bold text-slate-950 dark:text-white">
            {renderFormattedResult(finalResult, true)}
          </div>
        ) : liveResult && tokens.length > 0 ? (
          <div className="text-xl sm:text-2xl font-medium text-sky-700/80 dark:text-sky-300/85 flex items-center gap-2">
            <span className="opacity-60 font-mono">=</span>
            {renderFormattedResult(liveResult, false)}
          </div>
        ) : (
          <span className="text-xl sm:text-2xl font-mono text-slate-400 dark:text-slate-600 select-none">
            0
          </span>
        )}
      </div>

      {/* Smart Direct Percentage Summary (A % B -> value, +total, -discount) */}
      {activeOutcome?.percentMeta && !errorMsg && (
        <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-600 dark:text-slate-300 font-medium">
            {t.percentOf(activeOutcome.percentMeta.pct, activeOutcome.percentMeta.base)}
            {' · '}
            <span dir="ltr" className="font-mono font-semibold text-sky-600 dark:text-sky-300">
              {activeOutcome.percentMeta.value}
            </span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onAdoptPercentValue(activeOutcome.percentMeta!.total)}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-medium transition-colors cursor-pointer"
              title={t.tapToUse}
            >
              {t.withPlusPercent}:{' '}
              <span dir="ltr" className="font-mono tabular-nums font-bold">
                {activeOutcome.percentMeta.total}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onAdoptPercentValue(activeOutcome.percentMeta!.discount)}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-medium transition-colors cursor-pointer"
              title={t.tapToUse}
            >
              {t.withMinusPercent}:{' '}
              <span dir="ltr" className="font-mono tabular-nums font-bold">
                {activeOutcome.percentMeta.discount}
              </span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
