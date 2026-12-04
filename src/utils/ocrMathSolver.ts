import { createWorker, PSM, Worker } from 'tesseract.js';
import nerdamer from 'nerdamer';
import { create, all, MathNode } from 'mathjs';
import Decimal from 'decimal.js';
import { Language } from './i18n';
import {
  decimalToCleanFraction,
  formatDecimalOutput,
  formatFractionStrings,
} from './mathEngine';

const math = create(all, {
  number: 'BigNumber',
  precision: 64,
});

export interface OcrProgress {
  status: string;
  progress: number; // 0..1
}

export interface SolveStep {
  title: string;
  latex: string;
}

export interface MathSolveResult {
  ok: true;
  sanitizedExpr: string;
  inputLatex: string;
  resultLatex: string;
  resultPlain: string;
  transferValue: string | null; // Numeric value suitable for sending to calculator
  steps: SolveStep[];
  kind: 'equation' | 'percentage' | 'fraction' | 'arithmetic' | 'symbolic';
}

export interface MathSolveError {
  ok: false;
  sanitizedExpr: string;
  inputLatex: string;
  errorMessage: string;
}

export type MathSolveOutcome = MathSolveResult | MathSolveError;

// ============================================================================
// Offline Tesseract.js Worker Management
// ============================================================================

let sharedWorkerPromise: Promise<Worker> | null = null;
let progressSubscriber: ((p: OcrProgress) => void) | null = null;

async function getOfflineOcrWorker(): Promise<Worker> {
  if (!sharedWorkerPromise) {
    sharedWorkerPromise = (async () => {
      const worker = await createWorker('eng', 1, {
        workerPath: '/tesseract/worker.min.js',
        corePath: '/tesseract',
        langPath: '/tesseract',
        workerBlobURL: false,
        gzip: true,
        logger: (m) => {
          if (progressSubscriber && typeof m.progress === 'number') {
            progressSubscriber({
              status: m.status || 'recognizing',
              progress: m.progress,
            });
          }
        },
      });

      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
        tessedit_char_whitelist:
          '0123456789+-*/=()[]^.%√xyzabcπe ÷×−—²³',
        preserve_interword_spaces: '1',
        user_defined_dpi: '300',
      });

      return worker;
    })().catch((err) => {
      sharedWorkerPromise = null;
      throw err;
    });
  }
  return sharedWorkerPromise;
}

export async function recognizeMathFromCanvas(
  canvas: HTMLCanvasElement,
  onProgress?: (p: OcrProgress) => void,
): Promise<{ rawText: string; sanitized: string; confidence: number }> {
  progressSubscriber = onProgress ?? null;
  try {
    onProgress?.({ status: 'initializing', progress: 0.1 });
    const worker = await getOfflineOcrWorker();
    onProgress?.({ status: 'recognizing', progress: 0.35 });
    const result = await worker.recognize(canvas);
    onProgress?.({ status: 'done', progress: 1 });
    const rawText = result.data.text || '';
    const sanitized = normalizeOcrMath(rawText);
    return {
      rawText,
      sanitized,
      confidence: result.data.confidence ?? 0,
    };
  } finally {
    progressSubscriber = null;
  }
}

// ============================================================================
// OCR Sanitization & Regex Normalization
// ============================================================================

export function normalizeOcrMath(raw: string): string {
  let s = raw
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Unicode operators & symbols
  s = s
    .replace(/[−–—]/g, '-')
    .replace(/[×·•]/g, '*')
    .replace(/÷/g, '/')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/\[/g, '(')
    .replace(/\]/g, ')')
    .replace(/π/g, 'pi');

  // Convert √number or √(...) to sqrt(...)
  s = s.replace(/√\s*\(([^)]+)\)/g, 'sqrt($1)');
  s = s.replace(/√\s*([a-zA-Z0-9.]+)/g, 'sqrt($1)');

  // Convert 'x' or 'X' between digits (e.g. "5 x 3" or "5x3") into multiplication '*'
  // while leaving algebraic variables like "2x + 5" or "x^2" intact
  s = s.replace(/(\d)\s*[xX]\s*(\d)/g, '$1 * $2');

  // Clean stray trailing punctuation often produced by paper specks
  s = s.replace(/[.,;:'"`~_]+$/g, '').trim();

  // Collapse redundant spaces around operators for clean editable display
  s = s.replace(/\s*([=+\-*/^()])\s*/g, (match, op) => {
    if (op === '(' || op === ')' || op === '^') return op;
    return ` ${op} `;
  });

  // Restore tight unary minus at start or right after '(' or '='
  s = s.replace(/^\s*-\s+/, '-');
  s = s.replace(/([(=+\-*/^])\s+-\s+/g, '$1 -');
  s = s.replace(/\s+/g, ' ').trim();

  return s;
}

/**
 * Prepares expression for mathjs / nerdamer by inserting explicit '*' for implicit multiplication
 * (e.g. "2x" -> "2*x", "2(x+1)" -> "2*(x+1)", "(a)(b)" -> "(a)*(b)").
 */
function toExplicitMul(expr: string): string {
  let out = expr.trim();
  // Protect known function names before inserting '*'
  out = out.replace(/(\d)\s*([a-zA-Z(])/g, '$1*$2');
  out = out.replace(/(\))\s*(\()/g, '$1*$2');
  out = out.replace(/(\))\s*([a-zA-Z0-9])/g, '$1*$2');
  // Variable followed by '(' (but not function names like sqrt(, sin(, cos(, tan(, log(, ln(, abs()
  out = out.replace(/\b([xyzabc])\s*\(/g, '$1*(');
  // Variable followed by variable like xy -> x*y (avoid touching pi/sqrt/sin/cos/tan/log/abs)
  out = out.replace(/\b([xyzabc])([xyzabc])\b/g, '$1*$2');
  return out;
}

export function expressionToLatex(expr: string): string {
  if (!expr.trim()) return '';
  try {
    if (expr.includes('=')) {
      const [lhs, rhs] = expr.split('=');
      const lTex = nerdamer.convertToLaTeX(toExplicitMul(lhs || '0'));
      const rTex = nerdamer.convertToLaTeX(toExplicitMul(rhs || '0'));
      return `${lTex} = ${rTex}`;
    }
    if (expr.includes('%')) {
      return expr.replace(/\*/g, '\\times ').replace(/\//g, '\\div ').replace(/%/g, '\\%');
    }
    return nerdamer.convertToLaTeX(toExplicitMul(expr));
  } catch {
    try {
      return math.parse(toExplicitMul(expr)).toTex();
    } catch {
      return expr.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
  }
}

// ============================================================================
// Step-by-Step Solvers (Equation, Percentage, Fraction, PEMDAS Arithmetic)
// ============================================================================

function detectVariables(expr: string): string[] {
  const cleaned = expr
    .replace(/\b(sqrt|sin|cos|tan|asin|acos|atan|log|ln|abs|pi|mod)\b/gi, ' ')
    .replace(/\be\b/g, ' ');
  const matches = cleaned.match(/[a-zA-Z]/g);
  if (!matches) return [];
  return Array.from(new Set(matches));
}

function solveEquationSteps(
  rawExpr: string,
  lang: Language,
): MathSolveResult | null {
  const parts = rawExpr.split('=');
  if (parts.length !== 2) return null;
  const lhsRaw = parts[0].trim();
  const rhsRaw = parts[1].trim();
  if (!lhsRaw || !rhsRaw) return null;

  const vars = detectVariables(rawExpr);
  if (vars.length === 0) {
    // Numeric equality check / evaluation of LHS
    const lhsVal = math.evaluate(toExplicitMul(lhsRaw));
    const rhsVal = math.evaluate(toExplicitMul(rhsRaw));
    const lhsDec = new Decimal(lhsVal.toString());
    const rhsDec = new Decimal(rhsVal.toString());
    const isEqual = lhsDec.sub(rhsDec).abs().lt('1e-12');
    const lhsFmt = formatDecimalOutput(lhsDec);
    const rhsFmt = formatDecimalOutput(rhsDec);

    return {
      ok: true,
      sanitizedExpr: rawExpr,
      inputLatex: `${expressionToLatex(lhsRaw)} = ${expressionToLatex(rhsRaw)}`,
      resultLatex: `${lhsFmt} ${isEqual ? '=' : '\\neq'} ${rhsFmt}`,
      resultPlain: `${lhsFmt} ${isEqual ? '=' : '≠'} ${rhsFmt}`,
      transferValue: lhsFmt,
      kind: 'equation',
      steps: [
        {
          title: lang === 'ar' ? 'تقييم الطرفين' : 'Evaluate both sides',
          latex: `${lhsFmt} = ${rhsFmt}`,
        },
        {
          title:
            lang === 'ar'
              ? isEqual
                ? 'المعادلة صحيحة'
                : 'الطرفان غير متساويين'
              : isEqual
              ? 'Equation holds true'
              : 'Sides are not equal',
          latex: isEqual ? '\\text{True}' : '\\text{False}',
        },
      ],
    };
  }

  const targetVar = vars.includes('x') ? 'x' : vars[0];
  const lhsExp = toExplicitMul(lhsRaw);
  const rhsExp = toExplicitMul(rhsRaw);

  const steps: SolveStep[] = [];
  steps.push({
    title: lang === 'ar' ? 'المعادلة الأصلية' : 'Original Equation',
    latex: `${nerdamer.convertToLaTeX(lhsExp)} = ${nerdamer.convertToLaTeX(rhsExp)}`,
  });

  // Residual form: LHS - RHS = 0
  const residualExpr = nerdamer.expand(`(${lhsExp}) - (${rhsExp})`);
  const residualText = residualExpr.text();
  const residualLatex = residualExpr.toTeX();
  steps.push({
    title:
      lang === 'ar'
        ? 'نقل جميع الحدود إلى طرف واحد (المعادلة الصفرية)'
        : 'Move all terms to one side (Standard Form)',
    latex: `${residualLatex} = 0`,
  });

  // Check polynomial degree for helpful intermediate step
  let degreeNum = 0;
  try {
    degreeNum = Number(nerdamer.deg(residualText, targetVar).text());
  } catch {
    degreeNum = 0;
  }

  if (degreeNum === 1) {
    try {
      const coeffsVec = nerdamer.coeffs(residualText, targetVar).text();
      // coeffs returns [c0, c1] for c0 + c1*x
      const cleanedVec = coeffsVec.replace(/^\[|\]$/g, '').split(',');
      if (cleanedVec.length === 2) {
        const c0 = cleanedVec[0].trim();
        const c1 = cleanedVec[1].trim();
        const negC0 = nerdamer(`-(${c0})`).simplify();
        const isolatedLeft = nerdamer(`${c1}*${targetVar}`).simplify();
        steps.push({
          title:
            lang === 'ar'
              ? `عزل الحد المحتوي على ${targetVar}`
              : `Isolate the ${targetVar} term`,
          latex: `${nerdamer.convertToLaTeX(isolatedLeft)} = ${nerdamer.convertToLaTeX(negC0)}`,
        });
        if (c1 !== '1') {
          steps.push({
            title:
              lang === 'ar'
                ? `القسمة على معامل ${targetVar} (${c1})`
                : `Divide both sides by ${c1}`,
            latex: `${targetVar} = \\frac{${nerdamer.convertToLaTeX(negC0)}}{${nerdamer.convertToLaTeX(c1)}}`,
          });
        }
      }
    } catch {
      // Fallback directly to solve
    }
  } else if (degreeNum >= 2) {
    try {
      const factored = nerdamer.factor(residualText);
      const factoredTex = factored.toTeX();
      if (factoredTex && factoredTex !== residualLatex) {
        steps.push({
          title: lang === 'ar' ? 'تحليل المعادلة إلى عوامل' : 'Factor the polynomial',
          latex: `${factoredTex} = 0`,
        });
      }
    } catch {
      // Non-factorable over rationals; proceed to roots
    }
  }

  // Solve symbolically with nerdamer
  const solSet = nerdamer.solve(`${lhsExp}=${rhsExp}`, targetVar);
  const solText = solSet.toString().replace(/^\{|\}$/g, '').replace(/^\[|\]$/g, '');
  const rootStrings = solText
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);

  if (rootStrings.length === 0) {
    return null;
  }

  const rootLatexList: string[] = [];
  const rootPlainList: string[] = [];
  let firstNumeric: string | null = null;

  for (const r of rootStrings) {
    const rTex = nerdamer.convertToLaTeX(r);
    let approxSuffix = '';
    try {
      const numVal = nerdamer(r).numeric().text();
      const dec = new Decimal(numVal);
      if (dec.isFinite()) {
        const fmt = formatDecimalOutput(dec);
        if (firstNumeric === null) firstNumeric = fmt;
        if (fmt !== r) {
          approxSuffix = ` \\approx ${fmt}`;
        }
        rootPlainList.push(`${targetVar} = ${r}${fmt !== r ? ` (${fmt})` : ''}`);
      } else {
        rootPlainList.push(`${targetVar} = ${r}`);
      }
    } catch {
      rootPlainList.push(`${targetVar} = ${r}`);
    }
    rootLatexList.push(`${targetVar} = ${rTex}${approxSuffix}`);
  }

  const finalLatex = rootLatexList.join(', \\quad ');
  steps.push({
    title:
      lang === 'ar'
        ? `حل المعادلة لإيجاد قيمة ${targetVar}`
        : `Solve for ${targetVar}`,
    latex: finalLatex,
  });

  return {
    ok: true,
    sanitizedExpr: rawExpr,
    inputLatex: `${nerdamer.convertToLaTeX(lhsExp)} = ${nerdamer.convertToLaTeX(rhsExp)}`,
    resultLatex: finalLatex,
    resultPlain: rootPlainList.join(', '),
    transferValue: firstNumeric,
    kind: 'equation',
    steps,
  };
}

function solvePercentageSteps(
  rawExpr: string,
  lang: Language,
): MathSolveResult | null {
  if (!rawExpr.includes('%')) return null;
  if (detectVariables(rawExpr).length > 0) return null;

  // Case 1: Direct A % B
  const directMatch = rawExpr.match(/^\s*(-?\d+(?:\.\d+)?)\s*%\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (directMatch) {
    const base = new Decimal(directMatch[1]);
    const pct = new Decimal(directMatch[2]);
    const val = base.times(pct).div(100);
    const total = base.plus(val);
    const discount = base.minus(val);

    const baseS = formatDecimalOutput(base);
    const pctS = formatDecimalOutput(pct);
    const valS = formatDecimalOutput(val);
    const totalS = formatDecimalOutput(total);
    const discS = formatDecimalOutput(discount);

    return {
      ok: true,
      sanitizedExpr: rawExpr,
      inputLatex: `${baseS}\\% \\text{ of } ${pctS} \\; (${pctS}\\% \\times ${baseS})`,
      resultLatex: valS,
      resultPlain: valS,
      transferValue: valS,
      kind: 'percentage',
      steps: [
        {
          title:
            lang === 'ar'
              ? `تحويل النسبة ${pctS}% إلى كسر عشري`
              : `Convert ${pctS}% to fraction`,
          latex: `\\frac{${pctS}}{100} = ${formatDecimalOutput(pct.div(100))}`,
        },
        {
          title:
            lang === 'ar'
              ? `ضرب القيمة الأساسية ${baseS} في النسبة`
              : `Multiply base ${baseS} by percentage`,
          latex: `${baseS} \\times \\frac{${pctS}}{100} = ${valS}`,
        },
        {
          title:
            lang === 'ar'
              ? 'ملخص الزيادة والخصم'
              : 'Addition & Discount summary',
          latex: `+${pctS}\\% = ${totalS}, \\quad -${pctS}\\% = ${discS}`,
        },
      ],
    };
  }

  // Case 2: A + P% or A - P%
  const chainMatch = rawExpr.match(
    /^\s*(-?\d+(?:\.\d+)?)\s*([+-])\s*(-?\d+(?:\.\d+)?)\s*%\s*$/,
  );
  if (chainMatch) {
    const base = new Decimal(chainMatch[1]);
    const op = chainMatch[2];
    const pct = new Decimal(chainMatch[3]);
    const delta = base.times(pct).div(100);
    const res = op === '+' ? base.plus(delta) : base.minus(delta);

    const baseS = formatDecimalOutput(base);
    const pctS = formatDecimalOutput(pct);
    const deltaS = formatDecimalOutput(delta);
    const resS = formatDecimalOutput(res);

    return {
      ok: true,
      sanitizedExpr: rawExpr,
      inputLatex: `${baseS} ${op} ${pctS}\\%`,
      resultLatex: resS,
      resultPlain: resS,
      transferValue: resS,
      kind: 'percentage',
      steps: [
        {
          title:
            lang === 'ar'
              ? `حساب قيمة ${pctS}% من ${baseS}`
              : `Calculate ${pctS}% of ${baseS}`,
          latex: `${baseS} \\times \\frac{${pctS}}{100} = ${deltaS}`,
        },
        {
          title:
            lang === 'ar'
              ? op === '+'
                ? 'إضافة النسبة إلى القيمة الأساسية'
                : 'طرح النسبة من القيمة الأساسية'
              : op === '+'
              ? 'Add percentage to base'
              : 'Subtract percentage from base',
          latex: `${baseS} ${op} ${deltaS} = ${resS}`,
        },
      ],
    };
  }

  // Case 3: Standalone P%
  const singleMatch = rawExpr.match(/^\s*(-?\d+(?:\.\d+)?)\s*%\s*$/);
  if (singleMatch) {
    const pct = new Decimal(singleMatch[1]);
    const val = pct.div(100);
    const pctS = formatDecimalOutput(pct);
    const valS = formatDecimalOutput(val);
    return {
      ok: true,
      sanitizedExpr: rawExpr,
      inputLatex: `${pctS}\\%`,
      resultLatex: valS,
      resultPlain: valS,
      transferValue: valS,
      kind: 'percentage',
      steps: [
        {
          title: lang === 'ar' ? 'القسمة على 100' : 'Divide by 100',
          latex: `\\frac{${pctS}}{100} = ${valS}`,
        },
      ],
    };
  }

  return null;
}

/**
 * Generates real bottom-up PEMDAS intermediate steps using mathjs AST evaluation.
 */
function buildPemdasSteps(root: MathNode, lang: Language): SolveStep[] {
  const steps: SolveStep[] = [];
  let current = root.cloneDeep();

  const evalBig = (node: MathNode): string => {
    const res = node.evaluate();
    const dec = new Decimal(res.toString());
    return formatDecimalOutput(dec);
  };

  // Iteratively collapse deepest inner sub-expressions in PEMDAS order
  for (let pass = 0; pass < 10; pass++) {
    let changed = false;

    const collapseNext = (node: MathNode): MathNode => {
      if (changed) return node;

      if (node.type === 'ParenthesisNode') {
        const inner = (node as unknown as { content: MathNode }).content;
        const collapsedInner = collapseNext(inner);
        if (changed) {
          (node as unknown as { content: MathNode }).content = collapsedInner;
          return node;
        }
        // Inner is now a single atomic value or ready to evaluate
        if (inner.type !== 'ConstantNode') {
          const val = evalBig(inner);
          changed = true;
          steps.push({
            title: lang === 'ar' ? 'تبسيط ما داخل الأقواس' : 'Evaluate parentheses',
            latex: '', // filled below from whole tree
          });
          return math.parse(val);
        }
        return inner;
      }

      if (node.type === 'FunctionNode') {
        const fnNode = node as unknown as { args: MathNode[]; fn: { name: string } };
        fnNode.args = fnNode.args.map((a) => collapseNext(a));
        if (changed) return node;
        const val = evalBig(node);
        changed = true;
        steps.push({
          title:
            lang === 'ar'
              ? `حساب الدالة ${fnNode.fn.name}`
              : `Evaluate ${fnNode.fn.name}`,
          latex: '',
        });
        return math.parse(val);
      }

      if (node.type === 'OperatorNode') {
        const opNode = node as unknown as {
          op: string;
          fn: string;
          args: MathNode[];
        };
        opNode.args = opNode.args.map((a) => collapseNext(a));
        if (changed) return node;

        if (opNode.args.every((a) => a.type === 'ConstantNode')) {
          const val = evalBig(node);
          changed = true;
          const label =
            opNode.op === '^'
              ? lang === 'ar'
                ? 'حساب الأسس'
                : 'Evaluate exponent'
              : opNode.op === '*' || opNode.op === '/'
              ? lang === 'ar'
                ? opNode.op === '*'
                  ? 'إجراء عملية الضرب'
                  : 'إجراء عملية القسمة'
                : opNode.op === '*'
                ? 'Multiply'
                : 'Divide'
              : lang === 'ar'
              ? opNode.op === '+'
                ? 'إجراء عملية الجمع'
                : 'إجراء عملية الطرح'
              : opNode.op === '+'
              ? 'Add'
              : 'Subtract';
          steps.push({ title: label, latex: '' });
          return math.parse(val);
        }
      }

      return node;
    };

    const nextTree = collapseNext(current);
    if (!changed) break;
    current = nextTree;
    steps[steps.length - 1].latex = current.toTex();
  }

  return steps;
}

export function solveMathExpression(
  inputExpr: string,
  lang: Language,
): MathSolveOutcome {
  const sanitized = normalizeOcrMath(inputExpr);
  const inputLatex = expressionToLatex(sanitized);

  if (!sanitized) {
    return {
      ok: false,
      sanitizedExpr: '',
      inputLatex: '',
      errorMessage:
        lang === 'ar'
          ? 'أدخل أو صوّر تعبيراً رياضياً للحل'
          : 'Capture or enter a mathematical expression',
    };
  }

  try {
    // 1. Algebraic / Numerical Equation (contains '=')
    if (sanitized.includes('=')) {
      const eqRes = solveEquationSteps(sanitized, lang);
      if (eqRes) return eqRes;
    }

    // 2. Smart Percentage Engine
    if (sanitized.includes('%')) {
      const pctRes = solvePercentageSteps(sanitized, lang);
      if (pctRes) return pctRes;
    }

    const vars = detectVariables(sanitized);
    const explicit = toExplicitMul(sanitized);

    // 3. Symbolic simplification (contains variables like x, y without '=')
    if (vars.length > 0) {
      const expanded = nerdamer.expand(explicit);
      const simplified = nerdamer.simplify(expanded.text());
      const steps: SolveStep[] = [
        {
          title: lang === 'ar' ? 'التعبير الجبري الأصلي' : 'Original Expression',
          latex: inputLatex,
        },
      ];
      if (expanded.toTeX() !== inputLatex) {
        steps.push({
          title: lang === 'ar' ? 'فك الأقواس والحدود' : 'Expand terms',
          latex: expanded.toTeX(),
        });
      }
      steps.push({
        title: lang === 'ar' ? 'التبسيط النهائي' : 'Simplified form',
        latex: simplified.toTeX(),
      });

      return {
        ok: true,
        sanitizedExpr: sanitized,
        inputLatex,
        resultLatex: simplified.toTeX(),
        resultPlain: simplified.text(),
        transferValue: null,
        kind: 'symbolic',
        steps,
      };
    }

    // 4. Pure Arithmetic / Fractions / Roots (PEMDAS + exact Fraction)
    const parsed = math.parse(explicit);
    const evaluated = parsed.evaluate();
    const dec = new Decimal(evaluated.toString());
    if (!dec.isFinite()) {
      throw new Error('Non-finite result');
    }

    const formattedDec = formatDecimalOutput(dec);
    const cleanFrac = decimalToCleanFraction(dec);
    const hasFractionForm =
      sanitized.includes('/') && cleanFrac !== null && cleanFrac.den > 1n;

    const steps: SolveStep[] = [
      {
        title: lang === 'ar' ? 'التعبير الأصلي' : 'Original Expression',
        latex: parsed.toTex(),
      },
      ...buildPemdasSteps(parsed, lang),
    ];

    let resultLatex = formattedDec;
    if (hasFractionForm && cleanFrac) {
      const fStr = formatFractionStrings(cleanFrac);
      const fracLatex = cleanFrac.num < 0n
        ? `-\\frac{${(-cleanFrac.num).toString()}}{${cleanFrac.den.toString()}}`
        : `\\frac{${cleanFrac.num.toString()}}{${cleanFrac.den.toString()}}`;
      resultLatex = `${fracLatex} = ${formattedDec}`;
      if (fStr.mixed) {
        steps.push({
          title: lang === 'ar' ? 'الصورة الكسرية والعشرية' : 'Fraction & Decimal form',
          latex: `${fracLatex} \\; (${fStr.mixed}) = ${formattedDec}`,
        });
      }
    }

    return {
      ok: true,
      sanitizedExpr: sanitized,
      inputLatex: parsed.toTex(),
      resultLatex,
      resultPlain: formattedDec,
      transferValue: formattedDec,
      kind: hasFractionForm ? 'fraction' : 'arithmetic',
      steps,
    };
  } catch {
    return {
      ok: false,
      sanitizedExpr: sanitized,
      inputLatex,
      errorMessage:
        lang === 'ar'
          ? 'تعذّر تحليل المعادلة — يمكنك تعديل النص أعلاه لتصحيح أي رمز غير واضح.'
          : 'Could not parse expression — edit the formula above to fix any unclear symbol.',
    };
  }
}
