import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const pricing = readFileSync('src/pages/finance/Pricing.tsx', 'utf8')

test('Pricing hides bank-transfer payment instructions while purchasesPaused is true', () => {
  assert.match(pricing, /const purchasesPaused = true/)
  assert.match(pricing, /\{purchasesPaused \? \(\s*<Card[^>]*>[\s\S]*?How to Pay — Paused/)
  assert.match(pricing, /New plan purchases and bank-transfer top-ups are paused while durable server settlement is finalized\./)
  assert.match(pricing, /\{purchasesPaused \? 'Paused' : 'Rp500,000'\}/)
})
