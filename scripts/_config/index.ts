import path from 'node:path'
import process from 'node:process'

export const CWD = process.cwd()
export const DIST = path.join(CWD, 'dist')
