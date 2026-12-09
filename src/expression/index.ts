import { useMemo, useState } from 'preact/hooks'

/** A small arithmetic parser, so a `Math` block's curve is written rather than
 * assembled.
 *
 * It is hand-written rather than handed to `eval` or `Function`: an expression typed
 * into a field is input, and input that becomes code is not something to ship even in a
 * toy. The grammar below is the whole of what it can say.
 *
 * **Case is the whole of what tells a variable from a function.** Names in capitals are
 * variables — `IN` for what the block is reading, and whatever a `Math` block has
 * declared above — and lowercase names are the functions and constants below. */

const FUNCTIONS_OF_ONE: Record<string, (value: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  abs: Math.abs,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  sqrt: Math.sqrt,
  exp: Math.exp,
  sign: Math.sign,
  log: Math.log,
  log2: Math.log2,
  log10: Math.log10
}

const FUNCTIONS_OF_TWO: Record<string, (first: number, second: number) => number> = {
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
  atan2: Math.atan2
}

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E
}

export const INPUT_VARIABLE_NAME = 'IN'

export const EXPRESSION_HELP = [
  Object.keys(FUNCTIONS_OF_ONE).join(' '),
  Object.keys(FUNCTIONS_OF_TWO).join(' '),
  Object.keys(CONSTANTS).join(' ')
].join('  |  ')

/** Capitals and digits, opening on a capital — spelled apart from the functions so the
 * two can never be mistaken for one another. */
const VARIABLE_NAME_PATTERN = /^[A-Z][A-Z0-9_]*$/

export function isVariableName (text: string): boolean {
  return VARIABLE_NAME_PATTERN.test(text)
}

export type ExpressionScope = Record<string, number>

export type CompiledExpression = {
  evaluate: (scope: ExpressionScope) => number
  /** Every variable the expression reads, so a block can say which of them it has not
   * been given rather than quietly reading a typo as zero. */
  variables: string[]
}

type Token =
  | { kind: 'number', value: number }
  | { kind: 'name', value: string }
  | { kind: 'symbol', value: string }

function tokenize (text: string): Token[] | null {
  const tokens: Token[] = []
  let index = 0
  while (index < text.length) {
    const character = text[index] ?? ''
    if (character === ' ' || character === '\t') { index += 1; continue }
    if (/[0-9.]/.test(character)) {
      let end = index
      while (end < text.length && /[0-9.]/.test(text[end] ?? '')) end += 1
      const value = Number(text.slice(index, end))
      if (!Number.isFinite(value)) return null
      tokens.push({ kind: 'number', value })
      index = end
      continue
    }
    if (/[a-zA-Z_]/.test(character)) {
      let end = index
      while (end < text.length && /[a-zA-Z_0-9]/.test(text[end] ?? '')) end += 1
      tokens.push({ kind: 'name', value: text.slice(index, end) })
      index = end
      continue
    }
    if ('+-*/%^(),'.includes(character)) {
      tokens.push({ kind: 'symbol', value: character })
      index += 1
      continue
    }
    return null
  }
  return tokens
}

type Node = (scope: ExpressionScope) => number

class Parser {
  private readonly tokens: Token[]
  private position = 0
  readonly variables = new Set<string>()

  constructor (tokens: Token[]) {
    this.tokens = tokens
  }

  private peek (): Token | undefined {
    return this.tokens[this.position]
  }

  private takeSymbol (value: string): boolean {
    const token = this.peek()
    if (token?.kind !== 'symbol' || token.value !== value) return false
    this.position += 1
    return true
  }

  parse (): Node | null {
    const node = this.parseSum()
    if (node === null || this.position !== this.tokens.length) return null
    return node
  }

  private parseSum (): Node | null {
    let left: Node | null = this.parseProduct()
    if (left === null) return null
    for (;;) {
      const isPlus = this.takeSymbol('+')
      const isMinus = !isPlus && this.takeSymbol('-')
      if (!isPlus && !isMinus) return left
      const right = this.parseProduct()
      if (right === null) return null
      const previous: Node = left
      left = isPlus
        ? scope => previous(scope) + right(scope)
        : scope => previous(scope) - right(scope)
    }
  }

  private parseProduct (): Node | null {
    let left: Node | null = this.parsePower()
    if (left === null) return null
    for (;;) {
      const isTimes = this.takeSymbol('*')
      const isOver = !isTimes && this.takeSymbol('/')
      const isModulo = !isTimes && !isOver && this.takeSymbol('%')
      if (!isTimes && !isOver && !isModulo) return left
      const right = this.parsePower()
      if (right === null) return null
      const previous: Node = left
      if (isTimes) left = scope => previous(scope) * right(scope)
      else if (isOver) left = scope => previous(scope) / right(scope)
      else left = scope => previous(scope) % right(scope)
    }
  }

  // Right-associative, as a power is everywhere else.
  private parsePower (): Node | null {
    const base = this.parseUnary()
    if (base === null) return null
    if (!this.takeSymbol('^')) return base
    const exponent = this.parsePower()
    if (exponent === null) return null
    return scope => Math.pow(base(scope), exponent(scope))
  }

  private parseUnary (): Node | null {
    if (this.takeSymbol('-')) {
      const operand = this.parseUnary()
      return operand === null ? null : scope => -operand(scope)
    }
    if (this.takeSymbol('+')) return this.parseUnary()
    return this.parsePrimary()
  }

  private parsePrimary (): Node | null {
    const token = this.peek()
    if (token === undefined) return null
    if (token.kind === 'number') {
      this.position += 1
      return () => token.value
    }
    if (this.takeSymbol('(')) {
      const node = this.parseSum()
      if (node === null || !this.takeSymbol(')')) return null
      return node
    }
    if (token.kind !== 'name') return null
    this.position += 1
    const name = token.value
    if (!this.takeSymbol('(')) {
      if (isVariableName(name)) {
        this.variables.add(name)
        return scope => scope[name] ?? 0
      }
      const constant = CONSTANTS[name.toLowerCase()]
      return constant === undefined ? null : () => constant
    }
    const firstArgument = this.parseSum()
    if (firstArgument === null) return null
    if (this.takeSymbol(')')) {
      const functionOfOne = FUNCTIONS_OF_ONE[name.toLowerCase()]
      return functionOfOne === undefined ? null : scope => functionOfOne(firstArgument(scope))
    }
    if (!this.takeSymbol(',')) return null
    const secondArgument = this.parseSum()
    if (secondArgument === null || !this.takeSymbol(')')) return null
    const functionOfTwo = FUNCTIONS_OF_TWO[name.toLowerCase()]
    return functionOfTwo === undefined
      ? null
      : scope => functionOfTwo(firstArgument(scope), secondArgument(scope))
  }
}

/** The compiled expression, or `null` if it does not parse — which the field says, so
 * the typing is never silently ignored. */
export function compileExpression (text: string): CompiledExpression | null {
  const tokens = tokenize(text)
  if (tokens === null || tokens.length === 0) return null
  const parser = new Parser(tokens)
  const node = parser.parse()
  if (node === null) return null
  return { evaluate: node, variables: [...parser.variables] }
}

export type NamedStep = {
  name: string
  formula: string
}

/** A whole expression as a block holds it: a few named steps and the result that reads
 * them. One shape for every block that computes, so none of them can drift from the
 * others by growing a feature the rest did not. */
export type ExpressionProgram = {
  steps: NamedStep[]
  result: string
}

export const IDENTITY_EXPRESSION_PROGRAM: ExpressionProgram = {
  steps: [],
  result: INPUT_VARIABLE_NAME
}

function blankStep (): NamedStep {
  return { name: '', formula: '' }
}

export function isBlankStep (step: NamedStep): boolean {
  return step.name === '' && step.formula === ''
}

function isFilledStep (step: NamedStep): boolean {
  return isVariableName(step.name) && step.formula !== ''
}

/** One blank line past the last one in use, as a merger's inputs are. */
function withTrailingBlankStep (steps: NamedStep[]): NamedStep[] {
  const kept = [...steps]
  while (kept.length > 0 && isBlankStep(kept[kept.length - 1] ?? blankStep())) kept.pop()
  return [...kept, blankStep()]
}

export type StepIssue = {
  isNameInvalid: boolean
  isFormulaInvalid: boolean
  /** Names the formula reads that nothing above it has declared. Said out loud rather
   * than read as zero, since a mistyped name is otherwise invisible. */
  unknownVariables: string[]
}

export type ExpressionProgramState = {
  program: ExpressionProgram
  setStep: (stepIndex: number, step: NamedStep) => void
  setResult: (result: string) => void
  transform: (value: number) => number
  isResultValid: boolean
  declaredNames: string[]
  stepIssueOf: (stepIndex: number) => StepIssue
}

/** The one place a block's arithmetic lives, whatever the block. A result that does not
 * parse passes its input straight out rather than swallowing it — the field says so in
 * red, and a chain half-typed keeps working until it is finished. A value that is not
 * finite comes out as zero, since nothing downstream can use an infinity. */
export function useExpressionProgram (initialProgram: ExpressionProgram): ExpressionProgramState {
  const [steps, setSteps] = useState(() => withTrailingBlankStep(initialProgram.steps))
  const [result, setResult] = useState(initialProgram.result)

  const stepsKey = steps.map(step => `${step.name}=${step.formula}`).join('\n')
  const compiledSteps = useMemo(
    () => steps.map(step => isFilledStep(step)
      ? { name: step.name, compiled: compileExpression(step.formula) }
      : null),
    [stepsKey]
  )
  const compiledResult = useMemo(() => compileExpression(result), [result])

  const declaredNames = compiledSteps
    .filter((step): step is { name: string, compiled: CompiledExpression | null } => step !== null)
    .map(step => step.name)

  const transform = useMemo(() => (value: number): number => {
    if (compiledResult === null) return value
    // Built top down, so a step reads what the steps above it named and nothing below.
    const scope: ExpressionScope = { [INPUT_VARIABLE_NAME]: value }
    compiledSteps.forEach(step => {
      if (step === null || step.compiled === null) return
      const stepValue = step.compiled.evaluate(scope)
      scope[step.name] = Number.isFinite(stepValue) ? stepValue : 0
    })
    const computed = compiledResult.evaluate(scope)
    return Number.isFinite(computed) ? computed : 0
  }, [compiledSteps, compiledResult])

  function availableNamesAt (stepIndex: number): string[] {
    return [INPUT_VARIABLE_NAME, ...declaredNames.slice(0, stepIndex)]
  }

  function unknownVariablesIn (formula: string, availableNames: string[]): string[] {
    const compiled = compileExpression(formula)
    if (compiled === null) return []
    return compiled.variables.filter(variable => !availableNames.includes(variable))
  }

  return {
    program: { steps, result },
    setStep: (stepIndex, step) => setSteps(current => withTrailingBlankStep(
      current.map((candidate, candidateIndex) => candidateIndex === stepIndex ? step : candidate)
    )),
    setResult,
    transform,
    isResultValid: compiledResult !== null,
    declaredNames,
    stepIssueOf: stepIndex => {
      const step = steps[stepIndex] ?? blankStep()
      const unknownVariables = step.formula === ''
        ? []
        : unknownVariablesIn(step.formula, availableNamesAt(stepIndex))
      return {
        isNameInvalid: step.name !== '' && !isVariableName(step.name),
        isFormulaInvalid: step.formula !== ''
          && (compileExpression(step.formula) === null || unknownVariables.length > 0),
        unknownVariables
      }
    }
  }
}
