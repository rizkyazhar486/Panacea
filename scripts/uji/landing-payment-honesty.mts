import { readFileSync } from 'node:fs'
import { chk } from './check.mjs'
// The landing page must describe payment as it actually works: manual bank
// transfer, checked by the owner (server/src/index.ts /api/wallet/topups/decide).
// No QRIS, e-wallet or card gateway is wired (src/lib/payment.ts).
const src = readFileSync('src/components/landing/PricingSection.tsx', 'utf8')
const server = readFileSync('server/src/index.ts', 'utf8')
const payment = readFileSync('src/lib/payment.ts', 'utf8')

chk('server top-up is owner-decided (precondition)', server.includes("app.post('/api/wallet/topups/decide'") && /isOwner\(u\)/.test(server))
chk('no gateway exists (precondition)', payment.includes('No QRIS/VA/card gateway'))
chk('no automatic-verification claim', !/verifikasi otomatis/i.test(src) && !/aktif otomatis/i.test(src))
chk('no payment-method chips for methods we do not accept', !/'QRIS', 'BCA'/.test(src) && !src.includes("'GoPay'") && !src.includes("'Kartu Kredit'"))
chk('says the transfer is checked manually', src.includes('diperiksa manual'))
chk('says QRIS, e-wallet and cards are not available yet', src.includes('QRIS, e-wallet dan kartu kredit belum tersedia'))
chk('still shows the official account', src.includes('MANUAL_BANK.bank') && src.includes('MANUAL_BANK.number'))
