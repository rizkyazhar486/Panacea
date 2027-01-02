import type { NextFunction, Request, Response } from 'express'
import { inspectExternalAiEgress } from './clinicalAiEgressGuard.js'

/** PubMed, trial, drug, gene, ICD and anatomy look-ups are answered by outside services, so they take a term, not a story. */
export const MAX_REFERENCE_TERM = 200
export const REFERENCE_PATHS = ['/api/anatomy', '/api/icd', '/api/drug', '/api/drugs', '/api/evidence', '/api/trials', '/api/genes']

export function isReferenceTerm(value: unknown): boolean {
  return typeof value === 'string' && value.length <= MAX_REFERENCE_TERM && !/[\r\n]/.test(value) && inspectExternalAiEgress('', [], value).ok
}

/** Refuses pasted notes, transcripts and identifiers before any look-up leaves the server. The text itself is never logged. */
export function referenceQueryGuard(req: Request, res: Response, next: NextFunction): void {
  if (Object.values(req.query).flat().every(isReferenceTerm)) return next()
  res.status(400).json({ error: 'search_term_only' })
}
