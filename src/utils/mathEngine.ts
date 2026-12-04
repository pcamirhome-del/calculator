import Decimal from 'decimal.js';

// Configure Decimal.js for 50 significant digits of precision
Decimal.set({
  precision: 50,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -12,
  toExpPos: 16,
});

export type AngleUnit = 'DEG' | 'RAD';
export type DisplayFormat = 'decimal' | 'fraction' | 'mixed';
export type OperatorSymbol = '+' | '-' | '*' | '/' | '^' | '%' | 'mod';
export type FuncName =
  | 'sin'
  | 'cos'
  | 'tan'
  | 'asin'
  | 'acos'
  | 'atan'
  | 'log'
  | 'ln'
  | 'sqrt'
  | 'abs';

export type ExprToken =
  | { id: string; kind: 'number'; value: string }
  | {
      id: string;
      kind: 'fraction';
      hasWhole: boolean;
      whole: string;
      num: string;
      den: string;
    }
  | { id: string; kind: 'constant'; name: 'pi' | 'e' }
  | { id: string; kind: 'operator'; op: OperatorSymbol }
  | { id: string; kind: 'func'; name: FuncName }
  | { id: string; kind: 'paren'; dir: '(' | ')' }
  | { id: string; kind: 'postfix'; op: '!' | 'sq' };

export interface ExactFraction {
  num: bigint;
  den: bigint; // always > 0n, reduced
}

export interface MathValue {
  decimal: Decimal;
  fraction: ExactFraction | null;
}

export interface PercentMeta {
  base: string;
  pct: string;
  value: string;
  total: string;
  discount: string;
}

export interface EvalResult {
  ok: true;
  value: MathValue;
  formattedDecimal: string;
  formattedFraction: string | null;
  formattedMixed: string | null;
  fractionParts: {
    negative: boolean;
    whole: string | null;
    num: string;
    den: string;
  } | null;
  percentMeta: PercentMeta | null;
}

export interface EvalError {
  ok: false;
  errorType: 'syntax' | 'domain' | 'divzero' | 'overflow' | 'incomplete';
}

export type EvaluationOutcome = EvalResult | EvalError;

const PI_DEC = Decimal.acos(-1);
const E_DEC = Decimal.exp(1);
const DEG_TO_RAD = PI_DEC.div(180);
const RAD_TO_DEG = new Decimal(180).div(PI_DEC);

let tokenCounter = 0;
export function nextTokenId(): string {
  tokenCounter += 1;
  return `tok_${Date.now().toString(36)}_${tokenCounter}`;
}

// ============================================================================
// Exact BigInt Rational Helpers
// ============================================================================

export function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

export function normalizeFraction(num: bigint, den: bigint): ExactFraction | null {
  if (den === 0n) return null;
  if (num === 0n) return { num: 0n, den: 1n };
  let n = num;
  let d = den;
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const g = gcdBigInt(n, d);
  return { num: n / g, den: d / g };
}

export function decimalStrToFraction(str: string): ExactFraction | null {
  const trimmed = str.trim();
  if (!trimmed || trimmed === '-' || trimmed === '.') return null;
  // Handle scientific notation if small enough
  try {
    const dec = new Decimal(trimmed);
    if (!dec.isFinite()) return null;
    const fixed = dec.toFixed();
    const neg = fixed.startsWith('-');
    const absStr = neg ? fixed.slice(1) : fixed;
    const parts = absStr.split('.');
    const intPart = parts[0] || '0';
    const fracPart = parts[1] || '';
    if (fracPart.length > 18) return null; // avoid colossal denominators
    const scale = 10n ** BigInt(fracPart.length);
    const num = BigInt(intPart + fracPart) * (neg ? -1n : 1n);
    return normalizeFraction(num, scale);
  } catch {
    return null;
  }
}

export function fractionToDecimal(f: ExactFraction): Decimal {
  return new Decimal(f.num.toString()).div(new Decimal(f.den.toString()));
}

export function addFractions(a: ExactFraction, b: ExactFraction): ExactFraction {
  return normalizeFraction(a.num * b.den + b.num * a.den, a.den * b.den)!;
}

export function subFractions(a: ExactFraction, b: ExactFraction): ExactFraction {
  return normalizeFraction(a.num * b.den - b.num * a.den, a.den * b.den)!;
}

export function mulFractions(a: ExactFraction, b: ExactFraction): ExactFraction {
  return normalizeFraction(a.num * b.num, a.den * b.den)!;
}

export function divFractions(a: ExactFraction, b: ExactFraction): ExactFraction | null {
  if (b.num === 0n) return null;
  return normalizeFraction(a.num * b.den, a.den * b.num);
}

/**
 * Continued fraction approximation for converting terminating or repeating decimals
 * into exact/clean fractions when S<=>D is requested.
 */
export function decimalToCleanFraction(dec: Decimal): ExactFraction | null {
  if (!dec.isFinite()) return null;
  if (dec.isInteger()) {
    try {
      return { num: BigInt(dec.toFixed(0)), den: 1n };
    } catch {
      return null;
    }
  }
  const exact = decimalStrToFraction(dec.toString());
  if (exact && exact.den <= 1000000n) {
    return exact;
  }
  // Continued fraction convergence within tolerance
  const sign = dec.isNegative() ? -1n : 1n;
  let x = dec.abs();
  const maxDen = 100000n;
  let h1 = 1n;
  let h2 = 0n;
  let k1 = 0n;
  let k2 = 1n;

  for (let i = 0; i < 32; i++) {
    const a = BigInt(x.floor().toFixed(0));
    const h = a * h1 + h2;
    const k = a * k1 + k2;
    if (k > maxDen) break;
    h2 = h1;
    h1 = h;
    k2 = k1;
    k1 = k;
    const approx = new Decimal(h1.toString()).div(new Decimal(k1.toString()));
    if (approx.sub(dec.abs()).abs().lt('1e-12')) {
      return normalizeFraction(sign * h1, k1);
    }
    const frac = x.sub(x.floor());
    if (frac.lt('1e-15')) break;
    x = new Decimal(1).div(frac);
  }
  return null;
}

// ============================================================================
// Formatting Helpers
// ============================================================================

export function formatDecimalOutput(dec: Decimal): string {
  if (!dec.isFinite()) return 'Error';
  // Clean tiny floating residuals around zero
  const cleaned = dec.abs().lt('1e-35') ? new Decimal(0) : dec;
  // Round to 15 significant digits for clean human display while keeping 50 internal digits
  const rounded = cleaned.toSignificantDigits(15);
  const str = rounded.toString();
  if (str.includes('e') || str.includes('E')) {
    return str;
  }
  return str;
}

export function formatFractionStrings(f: ExactFraction): {
  improper: string;
  mixed: string | null;
  parts: { negative: boolean; whole: string | null; num: string; den: string };
} {
  const negative = f.num < 0n;
  const absNum = negative ? -f.num : f.num;
  const den = f.den;

  if (den === 1n) {
    const valStr = `${negative ? '-' : ''}${absNum.toString()}`;
    return {
      improper: valStr,
      mixed: null,
      parts: {
        negative,
        whole: null,
        num: absNum.toString(),
        den: '1',
      },
    };
  }

  const improper = `${negative ? '-' : ''}${absNum.toString()}/${den.toString()}`;
  if (absNum > den) {
    const whole = absNum / den;
    const rem = absNum % den;
    const mixed = `${negative ? '-' : ''}${whole.toString()} ${rem.toString()}/${den.toString()}`;
    return {
      improper,
      mixed,
      parts: {
        negative,
        whole: whole.toString(),
        num: rem.toString(),
        den: den.toString(),
      },
    };
  }

  return {
    improper,
    mixed: null,
    parts: {
      negative,
      whole: null,
      num: absNum.toString(),
      den: den.toString(),
    },
  };
}

export function tokensToPlainText(tokens: ExprToken[]): string {
  return tokens
    .map((t) => {
      switch (t.kind) {
        case 'number':
          return t.value;
        case 'fraction': {
          const n = t.num || '?';
          const d = t.den || '?';
          if (t.hasWhole) {
            return `${t.whole || '?'} ${n}/${d}`;
          }
          return `${n}/${d}`;
        }
        case 'constant':
          return t.name === 'pi' ? 'π' : 'e';
        case 'operator':
          if (t.op === '*') return ' × ';
          if (t.op === '/') return ' ÷ ';
          if (t.op === 'mod') return ' mod ';
          return ` ${t.op} `;
        case 'func':
          return `${t.name}(`;
        case 'paren':
          return t.dir;
        case 'postfix':
          return t.op === 'sq' ? '²' : '!';
      }
    })
    .join('');
}

// ============================================================================
// AST & Recursive-Descent Parser
// ============================================================================

type ASTNode =
  | { kind: 'lit'; value: MathValue }
  | { kind: 'neg'; inner: ASTNode }
  | { kind: 'unary_pct'; inner: ASTNode }
  | { kind: 'binary_pct'; base: ASTNode; pct: ASTNode }
  | { kind: 'bin'; op: '+' | '-' | '*' | '/' | '^' | 'mod'; left: ASTNode; right: ASTNode }
  | { kind: 'func'; name: FuncName; arg: ASTNode }
  | { kind: 'postfix'; op: '!' | 'sq'; inner: ASTNode };

class ParseFailure extends Error {
  errorType: EvalError['errorType'];
  constructor(errorType: EvalError['errorType']) {
    super(errorType);
    this.errorType = errorType;
  }
}

function isPrimaryStart(tok: ExprToken | undefined): boolean {
  if (!tok) return false;
  if (
    tok.kind === 'number' ||
    tok.kind === 'fraction' ||
    tok.kind === 'constant' ||
    tok.kind === 'func'
  ) {
    return true;
  }
  if (tok.kind === 'paren' && tok.dir === '(') return true;
  return false;
}

function canImplicitMultiply(prev: ExprToken, next: ExprToken): boolean {
  const prevEndsValue =
    prev.kind === 'number' ||
    prev.kind === 'fraction' ||
    prev.kind === 'constant' ||
    prev.kind === 'postfix' ||
    (prev.kind === 'paren' && prev.dir === ')') ||
    (prev.kind === 'operator' && prev.op === '%');

  if (!prevEndsValue) return false;

  // Never treat "%" followed by a primary as implicit multiplication — "%" consumes it as binary A % B
  if (prev.kind === 'operator' && prev.op === '%') return false;

  const nextStartsValue =
    next.kind === 'constant' ||
    next.kind === 'func' ||
    next.kind === 'fraction' ||
    (next.kind === 'paren' && next.dir === '(');

  // Also e.g. "(2+3)4" or "π4"
  const nextIsNumberAfterParenOrConst =
    next.kind === 'number' &&
    (prev.kind === 'constant' ||
      prev.kind === 'fraction' ||
      prev.kind === 'postfix' ||
      (prev.kind === 'paren' && prev.dir === ')'));

  return nextStartsValue || nextIsNumberAfterParenOrConst;
}

function expandTokensWithImplicitMul(tokens: ExprToken[]): ExprToken[] {
  const out: ExprToken[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i];
    if (i > 0 && canImplicitMultiply(tokens[i - 1], cur)) {
      out.push({ id: `imp_${i}`, kind: 'operator', op: '*' });
    }
    out.push(cur);
  }
  return out;
}

class Parser {
  private tokens: ExprToken[];
  private pos = 0;

  constructor(tokens: ExprToken[]) {
    this.tokens = expandTokensWithImplicitMul(tokens);
  }

  private peek(): ExprToken | undefined {
    return this.tokens[this.pos];
  }

  private consume(): ExprToken {
    return this.tokens[this.pos++];
  }

  parse(): ASTNode {
    if (this.tokens.length === 0) {
      throw new ParseFailure('incomplete');
    }
    const node = this.parseAddSub();
    if (this.pos < this.tokens.length) {
      throw new ParseFailure('syntax');
    }
    return node;
  }

  private parseAddSub(): ASTNode {
    let left = this.parseMulDivPct();
    while (true) {
      const tok = this.peek();
      if (tok && tok.kind === 'operator' && (tok.op === '+' || tok.op === '-')) {
        this.consume();
        const right = this.parseMulDivPct();
        left = { kind: 'bin', op: tok.op, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  private parseMulDivPct(): ASTNode {
    let left = this.parseUnary();
    while (true) {
      const tok = this.peek();
      if (!tok) break;

      if (tok.kind === 'operator' && (tok.op === '*' || tok.op === '/' || tok.op === 'mod')) {
        this.consume();
        const right = this.parseUnary();
        left = { kind: 'bin', op: tok.op, left, right };
      } else if (tok.kind === 'operator' && tok.op === '%') {
        this.consume();
        const after = this.peek();
        // Binary A % B if followed by a primary expression (e.g. 100 % 20 or 100 % (10+10))
        // or unary +/- followed by a primary
        const nextAfterUnary =
          after && after.kind === 'operator' && (after.op === '+' || after.op === '-')
            ? this.tokens[this.pos + 1]
            : undefined;
        if (isPrimaryStart(after) || isPrimaryStart(nextAfterUnary)) {
          const pctRight = this.parseUnary();
          left = { kind: 'binary_pct', base: left, pct: pctRight };
        } else {
          left = { kind: 'unary_pct', inner: left };
        }
      } else {
        break;
      }
    }
    return left;
  }

  private parseUnary(): ASTNode {
    const tok = this.peek();
    if (tok && tok.kind === 'operator' && (tok.op === '-' || tok.op === '+')) {
      this.consume();
      const inner = this.parseUnary();
      return tok.op === '-' ? { kind: 'neg', inner } : inner;
    }
    return this.parsePower();
  }

  private parsePower(): ASTNode {
    let left = this.parsePostfix();
    const tok = this.peek();
    if (tok && tok.kind === 'operator' && tok.op === '^') {
      this.consume();
      const right = this.parseUnary();
      return { kind: 'bin', op: '^', left, right };
    }
    return left;
  }

  private parsePostfix(): ASTNode {
    let node = this.parsePrimary();
    while (true) {
      const tok = this.peek();
      if (tok && tok.kind === 'postfix') {
        this.consume();
        node = { kind: 'postfix', op: tok.op, inner: node };
      } else {
        break;
      }
    }
    return node;
  }

  private parsePrimary(): ASTNode {
    const tok = this.peek();
    if (!tok) {
      throw new ParseFailure('incomplete');
    }

    if (tok.kind === 'number') {
      this.consume();
      const raw = tok.value;
      if (raw === '' || raw === '.' || raw === '-' || raw === '-.') {
        throw new ParseFailure('incomplete');
      }
      try {
        const dec = new Decimal(raw);
        if (!dec.isFinite()) throw new ParseFailure('overflow');
        const frac = decimalStrToFraction(raw);
        return { kind: 'lit', value: { decimal: dec, fraction: frac } };
      } catch (e) {
        if (e instanceof ParseFailure) throw e;
        throw new ParseFailure('syntax');
      }
    }

    if (tok.kind === 'fraction') {
      this.consume();
      if (tok.num === '' || tok.den === '') {
        throw new ParseFailure('incomplete');
      }
      if (tok.hasWhole && tok.whole === '') {
        throw new ParseFailure('incomplete');
      }
      try {
        const num = BigInt(tok.num);
        const den = BigInt(tok.den);
        if (den === 0n) {
          throw new ParseFailure('divzero');
        }
        let totalNum = num;
        if (tok.hasWhole) {
          const w = BigInt(tok.whole);
          const sign = w < 0n ? -1n : 1n;
          const absW = w < 0n ? -w : w;
          totalNum = sign * (absW * den + num);
        }
        const frac = normalizeFraction(totalNum, den);
        if (!frac) throw new ParseFailure('divzero');
        return {
          kind: 'lit',
          value: { decimal: fractionToDecimal(frac), fraction: frac },
        };
      } catch (e) {
        if (e instanceof ParseFailure) throw e;
        throw new ParseFailure('syntax');
      }
    }

    if (tok.kind === 'constant') {
      this.consume();
      return {
        kind: 'lit',
        value: {
          decimal: tok.name === 'pi' ? PI_DEC : E_DEC,
          fraction: null,
        },
      };
    }

    if (tok.kind === 'func') {
      this.consume();
      const arg = this.parseAddSub();
      const close = this.peek();
      if (close && close.kind === 'paren' && close.dir === ')') {
        this.consume();
      }
      // Note: allow auto-closing open parentheses during live preview / convenient evaluation
      return { kind: 'func', name: tok.name, arg };
    }

    if (tok.kind === 'paren' && tok.dir === '(') {
      this.consume();
      const inner = this.parseAddSub();
      const close = this.peek();
      if (close && close.kind === 'paren' && close.dir === ')') {
        this.consume();
      }
      return inner;
    }

    throw new ParseFailure('syntax');
  }
}

// ============================================================================
// AST Evaluator
// ============================================================================

function evalMathValue(
  a: MathValue,
  b: MathValue,
  op: '+' | '-' | '*' | '/' | 'mod' | '^',
): MathValue {
  switch (op) {
    case '+': {
      const decimal = a.decimal.plus(b.decimal);
      const fraction =
        a.fraction && b.fraction ? addFractions(a.fraction, b.fraction) : null;
      return { decimal, fraction };
    }
    case '-': {
      const decimal = a.decimal.minus(b.decimal);
      const fraction =
        a.fraction && b.fraction ? subFractions(a.fraction, b.fraction) : null;
      return { decimal, fraction };
    }
    case '*': {
      const decimal = a.decimal.times(b.decimal);
      const fraction =
        a.fraction && b.fraction ? mulFractions(a.fraction, b.fraction) : null;
      return { decimal, fraction };
    }
    case '/': {
      if (b.decimal.isZero()) {
        throw new ParseFailure('divzero');
      }
      const decimal = a.decimal.div(b.decimal);
      const fraction =
        a.fraction && b.fraction ? divFractions(a.fraction, b.fraction) : null;
      return { decimal, fraction };
    }
    case 'mod': {
      if (b.decimal.isZero()) {
        throw new ParseFailure('divzero');
      }
      const decimal = a.decimal.mod(b.decimal);
      const fraction = decimalStrToFraction(decimal.toString());
      return { decimal, fraction };
    }
    case '^': {
      if (a.decimal.isZero() && b.decimal.isNegative()) {
        throw new ParseFailure('divzero');
      }
      if (a.decimal.isNegative() && !b.decimal.isInteger()) {
        throw new ParseFailure('domain');
      }
      const decimal = a.decimal.pow(b.decimal);
      if (!decimal.isFinite()) throw new ParseFailure('overflow');
      let fraction: ExactFraction | null = null;
      if (a.fraction && b.decimal.isInteger()) {
        const expNum = b.decimal.toNumber();
        if (Number.isSafeInteger(expNum) && Math.abs(expNum) <= 50) {
          const absExp = BigInt(Math.abs(expNum));
          if (expNum >= 0) {
            fraction = normalizeFraction(a.fraction.num ** absExp, a.fraction.den ** absExp);
          } else if (a.fraction.num !== 0n) {
            fraction = normalizeFraction(a.fraction.den ** absExp, a.fraction.num ** absExp);
          }
        }
      }
      return { decimal, fraction };
    }
  }
}

function factorialValue(v: MathValue): MathValue {
  if (!v.decimal.isInteger() || v.decimal.isNegative()) {
    throw new ParseFailure('domain');
  }
  const n = v.decimal.toNumber();
  if (!Number.isFinite(n) || n > 170) {
    throw new ParseFailure('overflow');
  }
  let resDec = new Decimal(1);
  let resBig = 1n;
  for (let i = 2; i <= n; i++) {
    resDec = resDec.times(i);
    resBig *= BigInt(i);
  }
  return {
    decimal: resDec,
    fraction: n <= 50 ? { num: resBig, den: 1n } : null,
  };
}

function evalNode(node: ASTNode, angleUnit: AngleUnit): MathValue {
  switch (node.kind) {
    case 'lit':
      return node.value;

    case 'neg': {
      const v = evalNode(node.inner, angleUnit);
      return {
        decimal: v.decimal.neg(),
        fraction: v.fraction ? { num: -v.fraction.num, den: v.fraction.den } : null,
      };
    }

    case 'unary_pct': {
      const v = evalNode(node.inner, angleUnit);
      return evalMathValue(
        v,
        { decimal: new Decimal(100), fraction: { num: 100n, den: 1n } },
        '/',
      );
    }

    case 'binary_pct': {
      const base = evalNode(node.base, angleUnit);
      const pct = evalNode(node.pct, angleUnit);
      const prod = evalMathValue(base, pct, '*');
      return evalMathValue(
        prod,
        { decimal: new Decimal(100), fraction: { num: 100n, den: 1n } },
        '/',
      );
    }

    case 'bin': {
      const left = evalNode(node.left, angleUnit);
      // Smart percentage chaining for A + P% and A - P% (when left is not itself a standalone unary_pct)
      if (
        (node.op === '+' || node.op === '-') &&
        node.right.kind === 'unary_pct' &&
        node.left.kind !== 'unary_pct'
      ) {
        const pctRaw = evalNode(node.right.inner, angleUnit);
        const pctOfBase = evalMathValue(
          evalMathValue(left, pctRaw, '*'),
          { decimal: new Decimal(100), fraction: { num: 100n, den: 1n } },
          '/',
        );
        return evalMathValue(left, pctOfBase, node.op);
      }
      const right = evalNode(node.right, angleUnit);
      return evalMathValue(left, right, node.op);
    }

    case 'postfix': {
      const inner = evalNode(node.inner, angleUnit);
      if (node.op === 'sq') {
        return evalMathValue(
          inner,
          { decimal: new Decimal(2), fraction: { num: 2n, den: 1n } },
          '^',
        );
      }
      return factorialValue(inner);
    }

    case 'func': {
      const arg = evalNode(node.arg, angleUnit);
      const x = arg.decimal;
      switch (node.name) {
        case 'abs':
          return {
            decimal: x.abs(),
            fraction: arg.fraction
              ? {
                  num: arg.fraction.num < 0n ? -arg.fraction.num : arg.fraction.num,
                  den: arg.fraction.den,
                }
              : null,
          };

        case 'sqrt': {
          if (x.isNegative()) throw new ParseFailure('domain');
          const res = x.sqrt();
          let frac: ExactFraction | null = null;
          if (res.isInteger()) {
            frac = decimalStrToFraction(res.toFixed(0));
          } else if (arg.fraction) {
            // Check exact integer square roots on numerator and denominator
            const nDec = new Decimal(arg.fraction.num.toString()).sqrt();
            const dDec = new Decimal(arg.fraction.den.toString()).sqrt();
            if (nDec.isInteger() && dDec.isInteger()) {
              frac = normalizeFraction(BigInt(nDec.toFixed(0)), BigInt(dDec.toFixed(0)));
            }
          }
          return { decimal: res, fraction: frac };
        }

        case 'log': {
          if (x.lte(0)) throw new ParseFailure('domain');
          const res = Decimal.log10(x);
          const frac = res.isInteger() ? decimalStrToFraction(res.toFixed(0)) : null;
          return { decimal: res, fraction: frac };
        }

        case 'ln': {
          if (x.lte(0)) throw new ParseFailure('domain');
          const res = Decimal.ln(x);
          const frac = res.isInteger() ? decimalStrToFraction(res.toFixed(0)) : null;
          return { decimal: res, fraction: frac };
        }

        case 'sin': {
          if (angleUnit === 'DEG') {
            const mod360 = x.mod(360);
            const norm = mod360.isNegative() ? mod360.plus(360) : mod360;
            if (norm.eq(0) || norm.eq(180)) {
              return { decimal: new Decimal(0), fraction: { num: 0n, den: 1n } };
            }
            if (norm.eq(30) || norm.eq(150)) {
              return { decimal: new Decimal('0.5'), fraction: { num: 1n, den: 2n } };
            }
            if (norm.eq(210) || norm.eq(330)) {
              return { decimal: new Decimal('-0.5'), fraction: { num: -1n, den: 2n } };
            }
            if (norm.eq(90)) {
              return { decimal: new Decimal(1), fraction: { num: 1n, den: 1n } };
            }
            if (norm.eq(270)) {
              return { decimal: new Decimal(-1), fraction: { num: -1n, den: 1n } };
            }
          }
          const rad = angleUnit === 'DEG' ? x.times(DEG_TO_RAD) : x;
          const res = Decimal.sin(rad);
          const cleaned = res.abs().lt('1e-35') ? new Decimal(0) : res;
          return { decimal: cleaned, fraction: null };
        }

        case 'cos': {
          if (angleUnit === 'DEG') {
            const mod360 = x.mod(360);
            const norm = mod360.isNegative() ? mod360.plus(360) : mod360;
            if (norm.eq(90) || norm.eq(270)) {
              return { decimal: new Decimal(0), fraction: { num: 0n, den: 1n } };
            }
            if (norm.eq(60) || norm.eq(300)) {
              return { decimal: new Decimal('0.5'), fraction: { num: 1n, den: 2n } };
            }
            if (norm.eq(120) || norm.eq(240)) {
              return { decimal: new Decimal('-0.5'), fraction: { num: -1n, den: 2n } };
            }
            if (norm.eq(0)) {
              return { decimal: new Decimal(1), fraction: { num: 1n, den: 1n } };
            }
            if (norm.eq(180)) {
              return { decimal: new Decimal(-1), fraction: { num: -1n, den: 1n } };
            }
          }
          const rad = angleUnit === 'DEG' ? x.times(DEG_TO_RAD) : x;
          const res = Decimal.cos(rad);
          const cleaned = res.abs().lt('1e-35') ? new Decimal(0) : res;
          return { decimal: cleaned, fraction: null };
        }

        case 'tan': {
          if (angleUnit === 'DEG') {
            const mod180 = x.mod(180);
            const norm = mod180.isNegative() ? mod180.plus(180) : mod180;
            if (norm.eq(90)) {
              throw new ParseFailure('domain');
            }
            if (norm.eq(0)) {
              return { decimal: new Decimal(0), fraction: { num: 0n, den: 1n } };
            }
            if (norm.eq(45)) {
              return { decimal: new Decimal(1), fraction: { num: 1n, den: 1n } };
            }
            if (norm.eq(135)) {
              return { decimal: new Decimal(-1), fraction: { num: -1n, den: 1n } };
            }
          }
          const rad = angleUnit === 'DEG' ? x.times(DEG_TO_RAD) : x;
          const cosVal = Decimal.cos(rad);
          if (cosVal.abs().lt('1e-35')) {
            throw new ParseFailure('domain');
          }
          const res = Decimal.tan(rad);
          const cleaned = res.abs().lt('1e-35') ? new Decimal(0) : res;
          return { decimal: cleaned, fraction: null };
        }

        case 'asin': {
          if (x.lt(-1) || x.gt(1)) throw new ParseFailure('domain');
          const rad = Decimal.asin(x);
          const res = angleUnit === 'DEG' ? rad.times(RAD_TO_DEG) : rad;
          const cleaned = res.abs().lt('1e-35') ? new Decimal(0) : res;
          const frac = cleaned.isInteger() ? decimalStrToFraction(cleaned.toFixed(0)) : null;
          return { decimal: cleaned, fraction: frac };
        }

        case 'acos': {
          if (x.lt(-1) || x.gt(1)) throw new ParseFailure('domain');
          const rad = Decimal.acos(x);
          const res = angleUnit === 'DEG' ? rad.times(RAD_TO_DEG) : rad;
          const cleaned = res.abs().lt('1e-35') ? new Decimal(0) : res;
          const frac = cleaned.isInteger() ? decimalStrToFraction(cleaned.toFixed(0)) : null;
          return { decimal: cleaned, fraction: frac };
        }

        case 'atan': {
          const rad = Decimal.atan(x);
          const res = angleUnit === 'DEG' ? rad.times(RAD_TO_DEG) : rad;
          const cleaned = res.abs().lt('1e-35') ? new Decimal(0) : res;
          const frac = cleaned.isInteger() ? decimalStrToFraction(cleaned.toFixed(0)) : null;
          return { decimal: cleaned, fraction: frac };
        }
      }
    }
  }
}

export function evaluateTokens(
  tokens: ExprToken[],
  angleUnit: AngleUnit,
): EvaluationOutcome {
  if (tokens.length === 0) {
    return { ok: false, errorType: 'incomplete' };
  }

  try {
    const parser = new Parser(tokens);
    const ast = parser.parse();
    const val = evalNode(ast, angleUnit);

    if (!val.decimal.isFinite()) {
      return { ok: false, errorType: 'overflow' };
    }

    const formattedDecimal = formatDecimalOutput(val.decimal);

    // Derive exact or clean fraction for S<=>D toggle
    const resolvedFraction = val.fraction ?? decimalToCleanFraction(val.decimal);
    let formattedFraction: string | null = null;
    let formattedMixed: string | null = null;
    let fractionParts: EvalResult['fractionParts'] = null;

    if (resolvedFraction && resolvedFraction.den > 1n) {
      const fStr = formatFractionStrings(resolvedFraction);
      formattedFraction = fStr.improper;
      formattedMixed = fStr.mixed;
      fractionParts = fStr.parts;
    }

    // Check if top-level AST is direct binary percentage A % B (e.g., 100 % 20 -> 20, total 120, discount 80)
    let percentMeta: PercentMeta | null = null;
    if (ast.kind === 'binary_pct') {
      const baseVal = evalNode(ast.base, angleUnit);
      const pctVal = evalNode(ast.pct, angleUnit);
      const totalDec = baseVal.decimal.plus(val.decimal);
      const discountDec = baseVal.decimal.minus(val.decimal);
      percentMeta = {
        base: formatDecimalOutput(baseVal.decimal),
        pct: formatDecimalOutput(pctVal.decimal),
        value: formattedDecimal,
        total: formatDecimalOutput(totalDec),
        discount: formatDecimalOutput(discountDec),
      };
    }

    return {
      ok: true,
      value: {
        decimal: val.decimal,
        fraction: resolvedFraction,
      },
      formattedDecimal,
      formattedFraction,
      formattedMixed,
      fractionParts,
      percentMeta,
    };
  } catch (err) {
    if (err instanceof ParseFailure) {
      return { ok: false, errorType: err.errorType };
    }
    return { ok: false, errorType: 'syntax' };
  }
}

/**
 * Converts a Decimal string into ExprToken[] so a saved result or value can be reused in an expression.
 */
export function decimalResultToToken(formatted: string): ExprToken {
  return {
    id: nextTokenId(),
    kind: 'number',
    value: formatted,
  };
}
