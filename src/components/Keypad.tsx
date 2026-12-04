import React, { useEffect } from 'react';
import { Delete } from 'lucide-react';
import { AngleUnit, FuncName, OperatorSymbol } from '../utils/mathEngine';

export interface KeypadActions {
  onDigit: (d: string) => void;
  onDecimal: () => void;
  onOperator: (op: OperatorSymbol) => void;
  onFunc: (fn: FuncName) => void;
  onConstant: (c: 'pi' | 'e') => void;
  onParen: (dir: '(' | ')') => void;
  onFraction: (mixed: boolean) => void;
  onNextFractionSlot: () => void;
  onSquare: () => void;
  onReciprocal: () => void;
  onFactorial: () => void;
  onToggleSign: () => void;
  onBackspace: () => void;
  onClear: () => void;
  onEquals: () => void;
  onToggleSD: () => void;
  onToggleAngle: () => void;
  onMemory: (op: 'MC' | 'MR' | 'M+' | 'M-' | 'MS') => void;
}

interface KeypadProps {
  scientificMode: boolean;
  angleUnit: AngleUnit;
  hasMemory: boolean;
  inFractionSlot: boolean;
  canToggleSD: boolean;
  hasTokens: boolean;
  keyboardEnabled?: boolean;
  actions: KeypadActions;
}

type KeyVariant = 'digit' | 'op' | 'fn' | 'accent' | 'danger' | 'mem';

const CalcButton: React.FC<{
  label: React.ReactNode;
  onClick: () => void;
  variant?: KeyVariant;
  colSpan?: number;
  disabled?: boolean;
  active?: boolean;
  ariaLabel?: string;
}> = ({
  label,
  onClick,
  variant = 'digit',
  colSpan = 1,
  disabled = false,
  active = false,
  ariaLabel,
}) => {
  const base =
    'touch-manipulation select-none min-h-[46px] sm:min-h-[50px] rounded-xl border font-medium transition-all duration-150 flex items-center justify-center text-center break-words leading-tight px-1.5 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-40 disabled:pointer-events-none cursor-pointer';

  const variantStyles: Record<KeyVariant, string> = {
    digit:
      'text-base sm:text-lg font-semibold font-mono tabular-nums bg-white/85 hover:bg-white text-slate-900 border-slate-200/90 hover:border-sky-400/70 dark:bg-slate-800/65 dark:hover:bg-slate-700/75 dark:text-slate-50 dark:border-white/10 dark:hover:border-sky-400/60 shadow-sm',
    op:
      'text-base sm:text-lg font-semibold font-mono bg-sky-50/90 hover:bg-sky-100 text-sky-700 border-sky-200 hover:border-sky-400 dark:bg-sky-500/15 dark:hover:bg-sky-500/25 dark:text-sky-300 dark:border-sky-400/25 dark:hover:border-sky-400/70',
    fn:
      'text-[13px] sm:text-sm font-mono bg-slate-100/85 hover:bg-slate-200/80 text-slate-700 border-slate-200/90 hover:border-sky-400/60 dark:bg-slate-900/65 dark:hover:bg-slate-800/85 dark:text-slate-200 dark:border-white/10 dark:hover:border-sky-400/50',
    mem:
      'text-xs sm:text-[13px] font-mono font-semibold min-h-[44px] bg-slate-100/60 hover:bg-slate-200/75 text-slate-600 border-slate-200/70 hover:border-sky-400/50 dark:bg-slate-900/50 dark:hover:bg-slate-800/75 dark:text-slate-300 dark:border-white/8 dark:hover:border-sky-400/45',
    danger:
      'text-sm sm:text-base font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200 hover:border-rose-400 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 dark:text-rose-300 dark:border-rose-400/25 dark:hover:border-rose-400/60',
    accent:
      'text-xl font-bold font-mono bg-gradient-to-br from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white border-sky-400/60 shadow-md shadow-sky-600/25',
  };

  const activeStyle = active
    ? 'ring-2 ring-sky-400 bg-sky-500/20 dark:bg-sky-500/30 border-sky-400 text-sky-700 dark:text-sky-200'
    : '';

  const spanClass = colSpan === 2 ? 'col-span-2' : '';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`${base} ${variantStyles[variant]} ${activeStyle} ${spanClass}`}
    >
      {label}
    </button>
  );
};

export const Keypad: React.FC<KeypadProps> = ({
  scientificMode,
  angleUnit,
  hasMemory,
  inFractionSlot,
  canToggleSD,
  hasTokens,
  keyboardEnabled = true,
  actions,
}) => {
  // Full physical keyboard bindings
  useEffect(() => {
    if (!keyboardEnabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      // Avoid intercepting when modifier keys (Ctrl/Cmd/Alt) are held
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      const k = e.key;
      if (/^[0-9]$/.test(k)) {
        e.preventDefault();
        actions.onDigit(k);
        return;
      }
      if (k === '.') {
        e.preventDefault();
        actions.onDecimal();
        return;
      }
      if (k === '+') {
        e.preventDefault();
        actions.onOperator('+');
        return;
      }
      if (k === '-') {
        e.preventDefault();
        actions.onOperator('-');
        return;
      }
      if (k === '*') {
        e.preventDefault();
        actions.onOperator('*');
        return;
      }
      if (k === '/') {
        e.preventDefault();
        actions.onOperator('/');
        return;
      }
      if (k === '%') {
        e.preventDefault();
        actions.onOperator('%');
        return;
      }
      if (k === '^') {
        e.preventDefault();
        actions.onOperator('^');
        return;
      }
      if (k === '(' || k === ')') {
        e.preventDefault();
        actions.onParen(k);
        return;
      }
      if (k === '!') {
        e.preventDefault();
        actions.onFactorial();
        return;
      }
      if (k === 'Enter' || k === '=') {
        e.preventDefault();
        actions.onEquals();
        return;
      }
      if (k === 'Backspace') {
        e.preventDefault();
        actions.onBackspace();
        return;
      }
      if (k === 'Escape' || k === 'Delete') {
        e.preventDefault();
        actions.onClear();
        return;
      }
      if (k === 'Tab' && inFractionSlot) {
        e.preventDefault();
        actions.onNextFractionSlot();
        return;
      }
      if (k === 'ArrowRight' && inFractionSlot) {
        e.preventDefault();
        actions.onNextFractionSlot();
        return;
      }
      if (k.toLowerCase() === 'f') {
        e.preventDefault();
        actions.onFraction(false);
        return;
      }
      if (k.toLowerCase() === 'm') {
        e.preventDefault();
        actions.onFraction(true);
        return;
      }
      if (k.toLowerCase() === 's') {
        e.preventDefault();
        actions.onToggleSD();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [actions, inFractionSlot, keyboardEnabled]);

  return (
    <div
      dir="ltr"
      className={`grid gap-2.5 ${
        scientificMode ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
      }`}
    >
      {/* Scientific Keypad Panel (strictly 4 columns per row) */}
      {scientificMode && (
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2 p-2.5 rounded-2xl bg-white/60 dark:bg-slate-900/60 backdrop-blur-xl border border-slate-200/80 dark:border-sky-400/15">
          <CalcButton
            label={angleUnit}
            onClick={actions.onToggleAngle}
            variant="op"
            ariaLabel="Toggle DEG or RAD"
          />
          <CalcButton label="sin" onClick={() => actions.onFunc('sin')} variant="fn" />
          <CalcButton label="cos" onClick={() => actions.onFunc('cos')} variant="fn" />
          <CalcButton label="tan" onClick={() => actions.onFunc('tan')} variant="fn" />

          <CalcButton label="sin⁻¹" onClick={() => actions.onFunc('asin')} variant="fn" />
          <CalcButton label="cos⁻¹" onClick={() => actions.onFunc('acos')} variant="fn" />
          <CalcButton label="tan⁻¹" onClick={() => actions.onFunc('atan')} variant="fn" />
          <CalcButton label="mod" onClick={() => actions.onOperator('mod')} variant="op" />

          <CalcButton label="log" onClick={() => actions.onFunc('log')} variant="fn" />
          <CalcButton label="ln" onClick={() => actions.onFunc('ln')} variant="fn" />
          <CalcButton label="n!" onClick={actions.onFactorial} variant="fn" />
          <CalcButton label="|x|" onClick={() => actions.onFunc('abs')} variant="fn" />

          <CalcButton label="π" onClick={() => actions.onConstant('pi')} variant="fn" />
          <CalcButton label="e" onClick={() => actions.onConstant('e')} variant="fn" />
          <CalcButton label="xʸ" onClick={() => actions.onOperator('^')} variant="fn" />
          <CalcButton
            label="▶"
            onClick={actions.onNextFractionSlot}
            variant={inFractionSlot ? 'op' : 'fn'}
            active={inFractionSlot}
            disabled={!inFractionSlot}
            ariaLabel="Next fraction slot"
          />
        </div>
      )}

      {/* Standard + Fraction + Memory Keypad Panel (strictly 4 columns per row) */}
      <div className="grid grid-cols-4 gap-1.5 sm:gap-2 p-2.5 rounded-2xl bg-white/75 dark:bg-slate-900/70 backdrop-blur-xl border border-slate-200/80 dark:border-sky-400/20 shadow-lg shadow-slate-900/5 dark:shadow-black/30">
        {/* Row 1: Memory Registers */}
        <CalcButton
          label="MC"
          onClick={() => actions.onMemory('MC')}
          variant="mem"
          disabled={!hasMemory}
        />
        <CalcButton
          label="MR"
          onClick={() => actions.onMemory('MR')}
          variant="mem"
          disabled={!hasMemory}
        />
        <CalcButton label="M+" onClick={() => actions.onMemory('M+')} variant="mem" />
        <CalcButton label="M-" onClick={() => actions.onMemory('M-')} variant="mem" />

        {/* Row 2: Fractions, S<=>D & Memory Store */}
        <CalcButton
          label="a/b"
          onClick={() => actions.onFraction(false)}
          variant="fn"
          active={inFractionSlot}
          ariaLabel="Insert fraction"
        />
        <CalcButton
          label="A b/c"
          onClick={() => actions.onFraction(true)}
          variant="fn"
          ariaLabel="Insert mixed number"
        />
        <CalcButton
          label="S⇔D"
          onClick={actions.onToggleSD}
          variant="op"
          disabled={!canToggleSD}
          ariaLabel="Convert Standard to Decimal"
        />
        <CalcButton label="MS" onClick={() => actions.onMemory('MS')} variant="mem" />

        {/* Row 3: Percent, Parens, Backspace */}
        <CalcButton
          label="%"
          onClick={() => actions.onOperator('%')}
          variant="op"
          ariaLabel="Percentage"
        />
        <CalcButton label="(" onClick={() => actions.onParen('(')} variant="fn" />
        <CalcButton label=")" onClick={() => actions.onParen(')')} variant="fn" />
        <CalcButton
          label={<Delete className="w-4 h-4 sm:w-5 sm:h-5" />}
          onClick={actions.onBackspace}
          variant="danger"
          ariaLabel="Backspace"
        />

        {/* Row 4: 1/x, x^2, sqrt, C/AC */}
        <CalcButton label="1/x" onClick={actions.onReciprocal} variant="fn" />
        <CalcButton label="x²" onClick={actions.onSquare} variant="fn" />
        <CalcButton label="√x" onClick={() => actions.onFunc('sqrt')} variant="fn" />
        <CalcButton
          label={hasTokens ? 'C' : 'AC'}
          onClick={actions.onClear}
          variant="danger"
          ariaLabel="Clear"
        />

        {/* Row 5: 7 8 9 ÷ */}
        <CalcButton label="7" onClick={() => actions.onDigit('7')} />
        <CalcButton label="8" onClick={() => actions.onDigit('8')} />
        <CalcButton label="9" onClick={() => actions.onDigit('9')} />
        <CalcButton label="÷" onClick={() => actions.onOperator('/')} variant="op" />

        {/* Row 6: 4 5 6 × */}
        <CalcButton label="4" onClick={() => actions.onDigit('4')} />
        <CalcButton label="5" onClick={() => actions.onDigit('5')} />
        <CalcButton label="6" onClick={() => actions.onDigit('6')} />
        <CalcButton label="×" onClick={() => actions.onOperator('*')} variant="op" />

        {/* Row 7: 1 2 3 − */}
        <CalcButton label="1" onClick={() => actions.onDigit('1')} />
        <CalcButton label="2" onClick={() => actions.onDigit('2')} />
        <CalcButton label="3" onClick={() => actions.onDigit('3')} />
        <CalcButton label="−" onClick={() => actions.onOperator('-')} variant="op" />

        {/* Row 8: +/- 0 . + */}
        <CalcButton label="+/−" onClick={actions.onToggleSign} variant="fn" />
        <CalcButton label="0" onClick={() => actions.onDigit('0')} />
        <CalcButton label="." onClick={actions.onDecimal} />
        <CalcButton label="+" onClick={() => actions.onOperator('+')} variant="op" />

        {/* Row 9: Next/Power & Equals (col-span-2) */}
        <CalcButton
          label={inFractionSlot ? '▶' : 'xʸ'}
          onClick={
            inFractionSlot
              ? actions.onNextFractionSlot
              : () => actions.onOperator('^')
          }
          variant={inFractionSlot ? 'op' : 'fn'}
          active={inFractionSlot}
        />
        <CalcButton
          label="π"
          onClick={() => actions.onConstant('pi')}
          variant="fn"
        />
        <CalcButton
          label="="
          onClick={actions.onEquals}
          variant="accent"
          colSpan={2}
          ariaLabel="Equals"
        />
      </div>
    </div>
  );
};
