import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  Calculator,
  Camera,
  FlaskConical,
  History as HistoryIcon,
  Languages,
  Moon,
  Sun,
  WifiOff,
} from 'lucide-react';
import {
  AngleUnit,
  DisplayFormat,
  EvalResult,
  ExprToken,
  FuncName,
  OperatorSymbol,
  decimalResultToToken,
  evaluateTokens,
  formatDecimalOutput,
  nextTokenId,
  tokensToPlainText,
} from './utils/mathEngine';
import { Language, TRANSLATIONS } from './utils/i18n';
import { ActiveFractionSlot, Display } from './components/Display';
import { Keypad, KeypadActions } from './components/Keypad';
import { HistoryDrawer, HistoryEntry, HistoryPanelContent } from './components/HistoryDrawer';
import { PWAInstallButton } from './components/PWAInstallButton';
import { CameraMathScanner } from './components/CameraMathScanner';
import { useOnlineStatus } from './hooks/usePWAInstall';

const STORAGE_KEYS = {
  history: 'procalc_history_v1',
  memory: 'procalc_memory_v1',
  theme: 'procalc_theme_v1',
  lang: 'procalc_lang_v1',
  angle: 'procalc_angle_v1',
  mode: 'procalc_sci_v1',
};

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const isOnline = useOnlineStatus();

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    return saved === 'light' ? 'light' : 'dark';
  });

  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.lang);
    return saved === 'en' ? 'en' : 'ar';
  });

  const [scientificMode, setScientificMode] = useState<boolean>(() =>
    loadJSON<boolean>(STORAGE_KEYS.mode, false),
  );

  const [angleUnit, setAngleUnit] = useState<AngleUnit>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.angle);
    return saved === 'RAD' ? 'RAD' : 'DEG';
  });

  const [tokens, setTokens] = useState<ExprToken[]>([]);
  const [activeSlot, setActiveSlot] = useState<ActiveFractionSlot | null>(null);
  const [isEvaluated, setIsEvaluated] = useState(false);
  const [finalResult, setFinalResult] = useState<EvalResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [displayFormat, setDisplayFormat] = useState<DisplayFormat>('decimal');

  const [memoryValue, setMemoryValue] = useState<string | null>(() =>
    localStorage.getItem(STORAGE_KEYS.memory),
  );

  const [history, setHistory] = useState<HistoryEntry[]>(() =>
    loadJSON<HistoryEntry[]>(STORAGE_KEYS.history, []),
  );

  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [copiedResult, setCopiedResult] = useState(false);

  const t = TRANSLATIONS[lang];

  // Sync theme class on <html> and <meta name="theme-color">
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem(STORAGE_KEYS.theme, theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#060d1f' : '#f1f5f9');
    }
  }, [theme]);

  // Sync RTL/LTR and lang on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem(STORAGE_KEYS.lang, lang);
  }, [lang]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.angle, angleUnit);
  }, [angleUnit]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.mode, JSON.stringify(scientificMode));
  }, [scientificMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history.slice(0, 150)));
    } catch {
      // Ignore storage quota issues
    }
  }, [history]);

  useEffect(() => {
    if (memoryValue === null) {
      localStorage.removeItem(STORAGE_KEYS.memory);
    } else {
      localStorage.setItem(STORAGE_KEYS.memory, memoryValue);
    }
  }, [memoryValue]);

  // Live preview evaluation whenever tokens or angleUnit change
  const liveOutcome = useMemo(() => {
    if (tokens.length === 0) return null;
    return evaluateTokens(tokens, angleUnit);
  }, [tokens, angleUnit]);

  const liveResult = liveOutcome && liveOutcome.ok ? liveOutcome : null;

  const translateError = useCallback(
    (errType: 'syntax' | 'domain' | 'divzero' | 'overflow' | 'incomplete') => {
      switch (errType) {
        case 'divzero':
          return t.errDivZero;
        case 'domain':
          return t.errDomain;
        case 'overflow':
          return t.errOverflow;
        default:
          return t.errSyntax;
      }
    },
    [t],
  );

  const activeFractionToken = useMemo(() => {
    if (!activeSlot) return null;
    const found = tokens.find((tok) => tok.id === activeSlot.tokenId);
    return found && found.kind === 'fraction' ? found : null;
  }, [tokens, activeSlot]);

  // Ensure activeSlot stays valid if token is removed
  useEffect(() => {
    if (activeSlot && !activeFractionToken) {
      setActiveSlot(null);
    }
  }, [activeSlot, activeFractionToken]);

  const startFreshIfEvaluated = useCallback(() => {
    if (isEvaluated) {
      setIsEvaluated(false);
      setFinalResult(null);
      setErrorMsg(null);
      setDisplayFormat('decimal');
      return true;
    }
    return false;
  }, [isEvaluated]);

  const continueFromEvaluatedResult = useCallback((): ExprToken[] | null => {
    if (!isEvaluated || !finalResult) return null;
    setIsEvaluated(false);
    setErrorMsg(null);
    let seedTokens: ExprToken[];
    if (
      (displayFormat === 'fraction' || displayFormat === 'mixed') &&
      finalResult.fractionParts &&
      finalResult.value.fraction
    ) {
      const f = finalResult.value.fraction;
      const neg = f.num < 0n;
      const absNum = neg ? -f.num : f.num;
      seedTokens = [
        {
          id: nextTokenId(),
          kind: 'fraction',
          hasWhole: false,
          whole: '',
          num: `${neg ? '-' : ''}${absNum.toString()}`,
          den: f.den.toString(),
        },
      ];
    } else {
      seedTokens = [decimalResultToToken(finalResult.formattedDecimal)];
    }
    setFinalResult(null);
    return seedTokens;
  }, [isEvaluated, finalResult, displayFormat]);

  const onDigit = useCallback(
    (d: string) => {
      setErrorMsg(null);
      if (isEvaluated) {
        startFreshIfEvaluated();
        setTokens([{ id: nextTokenId(), kind: 'number', value: d }]);
        return;
      }

      if (activeSlot) {
        setTokens((prev) =>
          prev.map((tok) => {
            if (tok.id !== activeSlot.tokenId || tok.kind !== 'fraction') return tok;
            const cur = tok[activeSlot.field];
            let next = cur;
            if (cur === '0') next = d;
            else if (cur === '-0') next = `-${d}`;
            else next = cur + d;
            return { ...tok, [activeSlot.field]: next };
          }),
        );
        return;
      }

      setTokens((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.kind === 'number') {
          let nextVal = last.value;
          if (last.value === '0') nextVal = d;
          else if (last.value === '-0') nextVal = `-${d}`;
          else nextVal = last.value + d;
          return [...prev.slice(0, -1), { ...last, value: nextVal }];
        }
        return [...prev, { id: nextTokenId(), kind: 'number', value: d }];
      });
    },
    [isEvaluated, startFreshIfEvaluated, activeSlot],
  );

  const onDecimal = useCallback(() => {
    setErrorMsg(null);
    if (isEvaluated) {
      startFreshIfEvaluated();
      setTokens([{ id: nextTokenId(), kind: 'number', value: '0.' }]);
      return;
    }

    // Decimals aren't inserted inside integer fraction numerator/denominator; exit slot first if complete
    if (activeSlot) {
      setActiveSlot(null);
    }

    setTokens((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.kind === 'number') {
        if (last.value.includes('.')) return prev;
        const prefix = last.value === '-' ? '-0' : last.value;
        return [...prev.slice(0, -1), { ...last, value: `${prefix}.` }];
      }
      return [...prev, { id: nextTokenId(), kind: 'number', value: '0.' }];
    });
  }, [isEvaluated, startFreshIfEvaluated, activeSlot]);

  const onOperator = useCallback(
    (op: OperatorSymbol) => {
      setErrorMsg(null);
      const continued = continueFromEvaluatedResult();
      if (continued) {
        setTokens([...continued, { id: nextTokenId(), kind: 'operator', op }]);
        return;
      }

      if (activeSlot) {
        // Exit fraction slot when user hits an operator
        setActiveSlot(null);
      }

      setTokens((prev) => {
        if (prev.length === 0) {
          if (op === '-') {
            return [{ id: nextTokenId(), kind: 'operator', op: '-' }];
          }
          return prev;
        }
        const last = prev[prev.length - 1];
        // Allow unary minus after '(' or func or another operator (except '%')
        if (op === '-' && (last.kind === 'paren' && last.dir === '(' || last.kind === 'func')) {
          return [...prev, { id: nextTokenId(), kind: 'operator', op: '-' }];
        }
        if (last.kind === 'operator') {
          // If last operator was '%' (unary postfix percent), allow chaining another binary operator like 20% + 5
          if (last.op === '%' && op !== '%') {
            return [...prev, { id: nextTokenId(), kind: 'operator', op }];
          }
          // Replace operator
          return [...prev.slice(0, -1), { id: nextTokenId(), kind: 'operator', op }];
        }
        return [...prev, { id: nextTokenId(), kind: 'operator', op }];
      });
    },
    [continueFromEvaluatedResult, activeSlot],
  );

  const onFunc = useCallback(
    (fn: FuncName) => {
      setErrorMsg(null);
      if (isEvaluated) {
        startFreshIfEvaluated();
        setTokens([{ id: nextTokenId(), kind: 'func', name: fn }]);
        return;
      }
      if (activeSlot) setActiveSlot(null);
      setTokens((prev) => [...prev, { id: nextTokenId(), kind: 'func', name: fn }]);
    },
    [isEvaluated, startFreshIfEvaluated, activeSlot],
  );

  const onConstant = useCallback(
    (c: 'pi' | 'e') => {
      setErrorMsg(null);
      if (isEvaluated) {
        startFreshIfEvaluated();
        setTokens([{ id: nextTokenId(), kind: 'constant', name: c }]);
        return;
      }
      if (activeSlot) setActiveSlot(null);
      setTokens((prev) => [...prev, { id: nextTokenId(), kind: 'constant', name: c }]);
    },
    [isEvaluated, startFreshIfEvaluated, activeSlot],
  );

  const onParen = useCallback(
    (dir: '(' | ')') => {
      setErrorMsg(null);
      if (isEvaluated) {
        startFreshIfEvaluated();
        if (dir === '(') {
          setTokens([{ id: nextTokenId(), kind: 'paren', dir: '(' }]);
        } else {
          setTokens([]);
        }
        return;
      }
      if (activeSlot) setActiveSlot(null);
      setTokens((prev) => [...prev, { id: nextTokenId(), kind: 'paren', dir }]);
    },
    [isEvaluated, startFreshIfEvaluated, activeSlot],
  );

  const onNextFractionSlot = useCallback(() => {
    if (!activeSlot || !activeFractionToken) return;
    if (activeSlot.field === 'whole') {
      setActiveSlot({ tokenId: activeSlot.tokenId, field: 'num' });
    } else if (activeSlot.field === 'num') {
      setActiveSlot({ tokenId: activeSlot.tokenId, field: 'den' });
    } else {
      setActiveSlot(null);
    }
  }, [activeSlot, activeFractionToken]);

  const onFraction = useCallback(
    (mixed: boolean) => {
      setErrorMsg(null);
      if (isEvaluated) {
        startFreshIfEvaluated();
        const id = nextTokenId();
        setTokens([
          {
            id,
            kind: 'fraction',
            hasWhole: mixed,
            whole: '',
            num: '',
            den: '',
          },
        ]);
        setActiveSlot({ tokenId: id, field: mixed ? 'whole' : 'num' });
        return;
      }

      // If already editing a fraction slot, advance to next slot
      if (activeSlot && activeFractionToken) {
        onNextFractionSlot();
        return;
      }

      setTokens((prev) => {
        const last = prev[prev.length - 1];
        const id = nextTokenId();
        // If user typed an integer right before pressing a/b or A b/c, promote it automatically!
        if (last && last.kind === 'number' && /^-?\d+$/.test(last.value)) {
          if (mixed) {
            setActiveSlot({ tokenId: id, field: 'num' });
            return [
              ...prev.slice(0, -1),
              {
                id,
                kind: 'fraction',
                hasWhole: true,
                whole: last.value,
                num: '',
                den: '',
              },
            ];
          }
          setActiveSlot({ tokenId: id, field: 'den' });
          return [
            ...prev.slice(0, -1),
            {
              id,
              kind: 'fraction',
              hasWhole: false,
              whole: '',
              num: last.value,
              den: '',
            },
          ];
        }

        setActiveSlot({ tokenId: id, field: mixed ? 'whole' : 'num' });
        return [
          ...prev,
          {
            id,
            kind: 'fraction',
            hasWhole: mixed,
            whole: '',
            num: '',
            den: '',
          },
        ];
      });
    },
    [isEvaluated, startFreshIfEvaluated, activeSlot, activeFractionToken, onNextFractionSlot],
  );

  const onSquare = useCallback(() => {
    setErrorMsg(null);
    const continued = continueFromEvaluatedResult();
    if (continued) {
      setTokens([...continued, { id: nextTokenId(), kind: 'postfix', op: 'sq' }]);
      return;
    }
    if (activeSlot) setActiveSlot(null);
    setTokens((prev) => {
      if (prev.length === 0) return prev;
      return [...prev, { id: nextTokenId(), kind: 'postfix', op: 'sq' }];
    });
  }, [continueFromEvaluatedResult, activeSlot]);

  const onFactorial = useCallback(() => {
    setErrorMsg(null);
    const continued = continueFromEvaluatedResult();
    if (continued) {
      setTokens([...continued, { id: nextTokenId(), kind: 'postfix', op: '!' }]);
      return;
    }
    if (activeSlot) setActiveSlot(null);
    setTokens((prev) => {
      if (prev.length === 0) return prev;
      return [...prev, { id: nextTokenId(), kind: 'postfix', op: '!' }];
    });
  }, [continueFromEvaluatedResult, activeSlot]);

  const onReciprocal = useCallback(() => {
    setErrorMsg(null);
    const continued = continueFromEvaluatedResult();
    if (continued) {
      setTokens([
        { id: nextTokenId(), kind: 'number', value: '1' },
        { id: nextTokenId(), kind: 'operator', op: '/' },
        { id: nextTokenId(), kind: 'paren', dir: '(' },
        ...continued,
        { id: nextTokenId(), kind: 'paren', dir: ')' },
      ]);
      return;
    }
    if (activeSlot) setActiveSlot(null);
    setTokens((prev) => {
      if (prev.length === 0) {
        return [
          { id: nextTokenId(), kind: 'number', value: '1' },
          { id: nextTokenId(), kind: 'operator', op: '/' },
          { id: nextTokenId(), kind: 'paren', dir: '(' },
        ];
      }
      const last = prev[prev.length - 1];
      if (last.kind === 'number' || last.kind === 'fraction' || last.kind === 'constant') {
        return [
          ...prev.slice(0, -1),
          { id: nextTokenId(), kind: 'number', value: '1' },
          { id: nextTokenId(), kind: 'operator', op: '/' },
          last,
        ];
      }
      return [
        ...prev,
        { id: nextTokenId(), kind: 'number', value: '1' },
        { id: nextTokenId(), kind: 'operator', op: '/' },
        { id: nextTokenId(), kind: 'paren', dir: '(' },
      ];
    });
  }, [continueFromEvaluatedResult, activeSlot]);

  const onToggleSign = useCallback(() => {
    setErrorMsg(null);
    if (isEvaluated && finalResult) {
      const negDec = finalResult.value.decimal.neg();
      const negStr = formatDecimalOutput(negDec);
      setIsEvaluated(false);
      setFinalResult(null);
      setTokens([decimalResultToToken(negStr)]);
      return;
    }

    if (activeSlot) {
      setTokens((prev) =>
        prev.map((tok) => {
          if (tok.id !== activeSlot.tokenId || tok.kind !== 'fraction') return tok;
          const field = tok.hasWhole ? 'whole' : 'num';
          const cur = tok[field];
          const toggled = cur.startsWith('-') ? cur.slice(1) : `-${cur}`;
          return { ...tok, [field]: toggled };
        }),
      );
      return;
    }

    setTokens((prev) => {
      if (prev.length === 0) {
        return [{ id: nextTokenId(), kind: 'number', value: '-' }];
      }
      const last = prev[prev.length - 1];
      if (last.kind === 'number') {
        const nextVal = last.value.startsWith('-') ? last.value.slice(1) : `-${last.value}`;
        if (nextVal === '') return prev.slice(0, -1);
        return [...prev.slice(0, -1), { ...last, value: nextVal }];
      }
      if (last.kind === 'fraction') {
        const field = last.hasWhole ? 'whole' : 'num';
        const cur = last[field];
        const toggled = cur.startsWith('-') ? cur.slice(1) : `-${cur}`;
        return [...prev.slice(0, -1), { ...last, [field]: toggled }];
      }
      return [...prev, { id: nextTokenId(), kind: 'number', value: '-' }];
    });
  }, [isEvaluated, finalResult, activeSlot]);

  const onBackspace = useCallback(() => {
    setErrorMsg(null);
    if (isEvaluated) {
      setIsEvaluated(false);
      setFinalResult(null);
      return;
    }

    if (activeSlot && activeFractionToken) {
      const curFieldVal = activeFractionToken[activeSlot.field];
      if (curFieldVal.length > 0) {
        setTokens((prev) =>
          prev.map((tok) =>
            tok.id === activeSlot.tokenId && tok.kind === 'fraction'
              ? { ...tok, [activeSlot.field]: curFieldVal.slice(0, -1) }
              : tok,
          ),
        );
        return;
      }
      // Step backwards across fraction fields
      if (activeSlot.field === 'den') {
        setActiveSlot({ tokenId: activeSlot.tokenId, field: 'num' });
        return;
      }
      if (activeSlot.field === 'num' && activeFractionToken.hasWhole) {
        setActiveSlot({ tokenId: activeSlot.tokenId, field: 'whole' });
        return;
      }
      // Remove empty fraction token
      setTokens((prev) => prev.filter((tok) => tok.id !== activeSlot.tokenId));
      setActiveSlot(null);
      return;
    }

    setTokens((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      if (last.kind === 'number') {
        if (last.value.length > 1) {
          return [...prev.slice(0, -1), { ...last, value: last.value.slice(0, -1) }];
        }
        return prev.slice(0, -1);
      }
      if (last.kind === 'fraction') {
        // Re-enter denominator on backspace if it wasn't active
        setActiveSlot({ tokenId: last.id, field: 'den' });
        return prev;
      }
      return prev.slice(0, -1);
    });
  }, [isEvaluated, activeSlot, activeFractionToken]);

  const onClear = useCallback(() => {
    setTokens([]);
    setActiveSlot(null);
    setIsEvaluated(false);
    setFinalResult(null);
    setErrorMsg(null);
    setDisplayFormat('decimal');
  }, []);

  const onEquals = useCallback(() => {
    if (tokens.length === 0) return;
    setActiveSlot(null);

    const outcome = evaluateTokens(tokens, angleUnit);
    if (!outcome.ok) {
      setErrorMsg(translateError(outcome.errorType));
      return;
    }

    setErrorMsg(null);
    setFinalResult(outcome);
    setIsEvaluated(true);

    // Automatically default to fraction/mixed view if the input contained a fraction token
    const hasFractionInput = tokens.some((tok) => tok.kind === 'fraction');
    if (hasFractionInput && outcome.fractionParts) {
      setDisplayFormat(outcome.fractionParts.whole ? 'mixed' : 'fraction');
    } else {
      setDisplayFormat('decimal');
    }

    const entry: HistoryEntry = {
      id: `hist_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      tokens: tokens.map((tok) => ({ ...tok })),
      plainExpr: tokensToPlainText(tokens),
      decimalResult: outcome.formattedDecimal,
      fractionResult: outcome.formattedFraction,
      mixedResult: outcome.formattedMixed,
      fractionParts: outcome.fractionParts,
      angleUnit,
      timestamp: Date.now(),
    };
    setHistory((prev) => [entry, ...prev].slice(0, 150));
  }, [tokens, angleUnit, translateError]);

  const onToggleSD = useCallback(() => {
    const target = isEvaluated ? finalResult : liveResult;
    if (!target || !target.fractionParts) return;

    setDisplayFormat((prev) => {
      const hasWhole = target.fractionParts?.whole !== null;
      if (prev === 'decimal') {
        return hasWhole ? 'mixed' : 'fraction';
      }
      if (prev === 'mixed') {
        return 'fraction';
      }
      return 'decimal';
    });
  }, [isEvaluated, finalResult, liveResult]);

  const onToggleAngle = useCallback(() => {
    setAngleUnit((prev) => (prev === 'DEG' ? 'RAD' : 'DEG'));
  }, []);

  const onMemory = useCallback(
    (op: 'MC' | 'MR' | 'M+' | 'M-' | 'MS') => {
      if (op === 'MC') {
        setMemoryValue(null);
        return;
      }

      if (op === 'MR') {
        if (memoryValue === null) return;
        setErrorMsg(null);
        const memTok = decimalResultToToken(memoryValue);
        if (isEvaluated) {
          setIsEvaluated(false);
          setFinalResult(null);
          setTokens([memTok]);
        } else {
          if (activeSlot) setActiveSlot(null);
          setTokens((prev) => [...prev, memTok]);
        }
        return;
      }

      const activeVal = isEvaluated ? finalResult : liveResult;
      const valDec = activeVal ? activeVal.value.decimal : new Decimal(0);

      if (op === 'MS') {
        setMemoryValue(formatDecimalOutput(valDec));
        return;
      }

      const curMem = memoryValue ? new Decimal(memoryValue) : new Decimal(0);
      const nextMem = op === 'M+' ? curMem.plus(valDec) : curMem.minus(valDec);
      setMemoryValue(formatDecimalOutput(nextMem));
    },
    [memoryValue, isEvaluated, finalResult, liveResult, activeSlot],
  );

  const handleAdoptPercentValue = useCallback((valStr: string) => {
    setTokens([decimalResultToToken(valStr)]);
    setIsEvaluated(false);
    setFinalResult(null);
    setErrorMsg(null);
    setDisplayFormat('decimal');
  }, []);

  const handleCopyResult = useCallback(async () => {
    const active = isEvaluated ? finalResult : liveResult;
    if (!active) return;
    let text = active.formattedDecimal;
    if (displayFormat === 'mixed' && active.formattedMixed) {
      text = active.formattedMixed;
    } else if (displayFormat === 'fraction' && active.formattedFraction) {
      text = active.formattedFraction;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedResult(true);
      setTimeout(() => setCopiedResult(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  }, [isEvaluated, finalResult, liveResult, displayFormat]);

  const handleReuseExpression = useCallback((entry: HistoryEntry) => {
    setTokens(entry.tokens.map((tok) => ({ ...tok, id: nextTokenId() })));
    setActiveSlot(null);
    setIsEvaluated(false);
    setFinalResult(null);
    setErrorMsg(null);
    setAngleUnit(entry.angleUnit);
    setHistoryDrawerOpen(false);
  }, []);

  const handleReuseResult = useCallback(
    (entry: HistoryEntry) => {
      const tok = decimalResultToToken(entry.decimalResult);
      if (isEvaluated || tokens.length === 0) {
        setIsEvaluated(false);
        setFinalResult(null);
        setTokens([tok]);
      } else {
        setTokens((prev) => [...prev, tok]);
      }
      setErrorMsg(null);
      setHistoryDrawerOpen(false);
    },
    [isEvaluated, tokens.length],
  );

  const actions: KeypadActions = useMemo(
    () => ({
      onDigit,
      onDecimal,
      onOperator,
      onFunc,
      onConstant,
      onParen,
      onFraction,
      onNextFractionSlot,
      onSquare,
      onReciprocal,
      onFactorial,
      onToggleSign,
      onBackspace,
      onClear,
      onEquals,
      onToggleSD,
      onToggleAngle,
      onMemory,
    }),
    [
      onDigit,
      onDecimal,
      onOperator,
      onFunc,
      onConstant,
      onParen,
      onFraction,
      onNextFractionSlot,
      onSquare,
      onReciprocal,
      onFactorial,
      onToggleSign,
      onBackspace,
      onClear,
      onEquals,
      onToggleSD,
      onToggleAngle,
      onMemory,
    ],
  );

  const activeOutcome = isEvaluated ? finalResult : liveResult;

  return (
    <div className="min-h-screen w-full overflow-x-hidden flex flex-col bg-slate-100 text-slate-900 dark:bg-gradient-to-br dark:from-[#060d1f] dark:via-[#0b1936] dark:to-[#0f172a] dark:text-slate-100 transition-colors duration-200">
      {/* Subtle Windows Fluent atmospheric glow in Dark Mode */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden hidden dark:block"
      >
        <div className="absolute -top-40 -left-32 w-96 h-96 rounded-full bg-sky-500/12 blur-3xl" />
        <div className="absolute bottom-0 right-0 w-[28rem] h-[28rem] rounded-full bg-blue-600/10 blur-3xl" />
      </div>

      {/* Compact Top Bar */}
      <header className="sticky top-0 z-30 w-full backdrop-blur-xl bg-white/75 dark:bg-[#060d1f]/80 border-b border-slate-200/80 dark:border-sky-400/15">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          {/* Brand */}
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icon.svg"
              alt=""
              className="w-7 h-7 rounded-lg shrink-0 shadow-sm"
            />
            <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
              {t.appName}
            </span>
          </div>

          {/* Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton t={t} />

            <button
              type="button"
              onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
              className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-200 border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              aria-label="Switch Language"
            >
              <Languages className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>{t.langSwitch}</span>
            </button>

            <button
              type="button"
              onClick={() => setTheme((th) => (th === 'dark' ? 'light' : 'dark'))}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-200 border border-slate-200 dark:border-white/10 transition-colors cursor-pointer"
              aria-label={theme === 'dark' ? t.themeLight : t.themeDark}
              title={theme === 'dark' ? t.themeLight : t.themeDark}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-300" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setHistoryDrawerOpen(true)}
              className="lg:hidden min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-200 border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              aria-label={t.history}
            >
              <HistoryIcon className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              {history.length > 0 && (
                <span className="font-mono tabular-nums">{history.length}</span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Workspace */}
      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-3 sm:py-5 flex flex-col">
        {/* Offline Connectivity Notice */}
        {!isOnline && (
          <div className="mb-3 rounded-xl px-3.5 py-2 bg-amber-500/15 border border-amber-500/35 text-amber-800 dark:text-amber-200 text-xs font-medium flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>{t.offlineMode}</span>
          </div>
        )}

        {/* Mode Switcher Toolbar */}
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="inline-flex items-center p-1 rounded-xl bg-white/80 dark:bg-slate-900/75 border border-slate-200/80 dark:border-white/10 shadow-xs">
            <button
              type="button"
              onClick={() => setScientificMode(false)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                !scientificMode
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <Calculator className="w-4 h-4" />
              <span>{t.standard}</span>
            </button>
            <button
              type="button"
              onClick={() => setScientificMode(true)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                scientificMode
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <FlaskConical className="w-4 h-4" />
              <span>{t.scientific}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 border border-sky-400/35 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>{t.photoMath}</span>
            </button>
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">
              {t.offlineReady}
            </span>
          </div>
        </div>

        {/* Desktop 2-Column Split (Calculator + Docked History Tape) */}
        <div
          className={`flex-1 grid gap-4 items-start ${
            scientificMode
              ? 'grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px]'
              : 'grid-cols-1 lg:grid-cols-[minmax(0,520px)_minmax(0,1fr)]'
          }`}
        >
          {/* Calculator Column */}
          <div className="flex flex-col gap-3 min-w-0">
            <Display
              tokens={tokens}
              activeSlot={activeSlot}
              onSelectSlot={(slot) => {
                if (!isEvaluated) setActiveSlot(slot);
              }}
              liveResult={liveResult}
              finalResult={finalResult}
              errorMsg={errorMsg}
              isEvaluated={isEvaluated}
              displayFormat={displayFormat}
              onToggleSD={onToggleSD}
              angleUnit={angleUnit}
              onToggleAngleUnit={onToggleAngle}
              memoryValue={memoryValue}
              onAdoptPercentValue={handleAdoptPercentValue}
              onCopyResult={handleCopyResult}
              copied={copiedResult}
              t={t}
            />

            <Keypad
              scientificMode={scientificMode}
              angleUnit={angleUnit}
              hasMemory={memoryValue !== null}
              inFractionSlot={activeSlot !== null}
              canToggleSD={Boolean(activeOutcome?.fractionParts)}
              hasTokens={tokens.length > 0}
              keyboardEnabled={!scannerOpen}
              actions={actions}
            />
          </div>

          {/* Desktop Docked History Tape */}
          <aside
            aria-label={t.history}
            className="hidden lg:flex flex-col h-[600px] rounded-2xl bg-white/75 dark:bg-slate-900/70 backdrop-blur-xl border border-slate-200/80 dark:border-sky-400/20 shadow-lg shadow-slate-900/5 dark:shadow-black/30 overflow-hidden"
          >
            <HistoryPanelContent
              entries={history}
              onReuseExpression={handleReuseExpression}
              onReuseResult={handleReuseResult}
              onClearHistory={() => setHistory([])}
              lang={lang}
              t={t}
            />
          </aside>
        </div>
      </main>

      {/* Mobile Slide-Over History Tape */}
      <HistoryDrawer
        open={historyDrawerOpen}
        onClose={() => setHistoryDrawerOpen(false)}
        entries={history}
        onReuseExpression={handleReuseExpression}
        onReuseResult={handleReuseResult}
        onClearHistory={() => setHistory([])}
        lang={lang}
        t={t}
      />

      <CameraMathScanner
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onSendToCalculator={handleAdoptPercentValue}
        lang={lang}
        t={t}
      />

      {/* Quiet Footer */}
      <footer className="relative z-10 py-3 px-4 text-center text-xs text-slate-500 dark:text-slate-400 border-t border-slate-200/60 dark:border-white/5">
        {t.developedBy}
      </footer>
    </div>
  );
}
