import { useMemo, useState } from 'preact/hooks'

/** A small arithmetic parser, so a numeric block is written rather than assembled. `i`
 * is what arrives at the input; everything else is ordinary arithmetic.
 *
 * It is hand-written rather than handed to `eval` or `Function`: an expression typed
 * into a field is input, and input that becomes code is not something to ship even in a
 * toy. The grammar below is the whole of what it can say. */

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

export const INPUT_VARIABLE_NAME = 'i'

export const EXPRESSION_HELP = [
  Object.keys(FUNCTIONS_OF_ONE).join(' '),
  Object.keys(FUNCTIONS_OF_TWO).join(' '),
  Object.keys(CONSTANTS).join(' ')
].join('  |  ')

type Token = { kind: 'number', value: number } | { kind: 'name', value: string } | { kind: 'symbol', value: string }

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
      tokens.push({ kind: 'name', value: text.slice(index, end).toLowerCase() })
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

type Node = (input: number) => number

class Parser {
  private readonly tokens: Token[]
  private position = 0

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
        ? input => previous(input) + right(input)
        : input => previous(input) - right(input)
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
      if (isTimes) left = input => previous(input) * right(input)
      else if (isOver) left = input => previous(input) / right(input)
      else left = input => previous(input) % right(input)
    }
  }

  // Right-associative, as a power is everywhere else.
  private parsePower (): Node | null {
    const base = this.parseUnary()
    if (base === null) return null
    if (!this.takeSymbol('^')) return base
    const exponent = this.parsePower()
    if (exponent === null) return null
    return input => Math.pow(base(input), exponent(input))
  }

  private parseUnary (): Node | null {
    if (this.takeSymbol('-')) {
      const operand = this.parseUnary()
      return operand === null ? null : input => -operand(input)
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
      if (name === INPUT_VARIABLE_NAME) return input => input
      const constant = CONSTANTS[name]
      return constant === undefined ? null : () => constant
    }
    const firstArgument = this.parseSum()
    if (firstArgument === null) return null
    if (this.takeSymbol(')')) {
      const functionOfOne = FUNCTIONS_OF_ONE[name]
      return functionOfOne === undefined ? null : input => functionOfOne(firstArgument(input))
    }
    if (!this.takeSymbol(',')) return null
    const secondArgument = this.parseSum()
    if (secondArgument === null || !this.takeSymbol(')')) return null
    const functionOfTwo = FUNCTIONS_OF_TWO[name]
    return functionOfTwo === undefined
      ? null
      : input => functionOfTwo(firstArgument(input), secondArgument(input))
  }
}

/** The compiled expression, or `null` if it does not parse — which the field says so the
 * typing is never silently ignored. */
export function parseExpression (text: string): Node | null {
  const tokens = tokenize(text)
  if (tokens === null || tokens.length === 0) return null
  return new Parser(tokens).parse()
}

/** The expression as a module holds it: the text, whether it parses, and the transform
 * to put a number through. An expression that does not parse passes its input straight
 * out rather than swallowing it — the field says so in red, and a chain half-typed keeps
 * working until it is finished. A result that is not finite comes out as zero, since
 * nothing downstream can use an infinity. */
export function useExpression (initialExpression: string): {
  expression: string
  setExpression: (expression: string) => void
  isValid: boolean
  transform: (value: number) => number
} {
  const [expression, setExpression] = useState(initialExpression)
  const compiled = useMemo(() => parseExpression(expression), [expression])
  const transform = useMemo(() => (value: number): number => {
    if (compiled === null) return value
    const result = compiled(value)
    return Number.isFinite(result) ? result : 0
  }, [compiled])
  return { expression, setExpression, isValid: compiled !== null, transform }
}
