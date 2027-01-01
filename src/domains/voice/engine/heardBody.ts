// Where on the body is this conversation? Finds complaints and places in spoken
// Indonesian or English, one recognized phrase per line, and keeps the exact
// words as evidence. Fixed word rules on this device: no model, no network, and
// no diagnosis, only what was said and whether it was denied or just asked.

export type HeardState = 'said' | 'denied' | 'asked'
export type Side = 'right' | 'left'
/** Percent of the reference render (front view). `side` is the patient's own, so their right is on the viewer's left. */
export interface Spot { x: number; y: number; r: number; side?: Side }
export interface BodyRegion { id: string; name: { id: string; en: string }; spots: Spot[] }
export interface Heard { region: string; side?: Side; state: HeardState; quote: string; line: number }

const pair = (x: number, y: number, r: number): Spot[] => [{ x: 50 - x, y, r, side: 'right' }, { x: 50 + x, y, r, side: 'left' }]
const mid = (y: number, r: number, x = 50): Spot[] => [{ x, y, r }]

export const BODY_REGIONS: readonly BodyRegion[] = [
  { id: 'head', name: { id: 'Kepala', en: 'Head' }, spots: mid(5, 8) },
  { id: 'eye', name: { id: 'Mata', en: 'Eyes' }, spots: pair(3, 7.6, 3) },
  { id: 'ear', name: { id: 'Telinga', en: 'Ears' }, spots: pair(8, 8.5, 3) },
  { id: 'nose', name: { id: 'Hidung', en: 'Nose' }, spots: mid(8.8, 3) },
  { id: 'mouth', name: { id: 'Mulut dan gigi', en: 'Mouth and teeth' }, spots: mid(10.9, 4) },
  { id: 'throat', name: { id: 'Tenggorokan dan leher', en: 'Throat and neck' }, spots: mid(15, 6) },
  { id: 'chest', name: { id: 'Dada', en: 'Chest' }, spots: pair(7, 23, 10) },
  { id: 'airway', name: { id: 'Saluran napas', en: 'Airways' }, spots: pair(7, 24, 11) },
  { id: 'heart', name: { id: 'Jantung', en: 'Heart' }, spots: mid(24, 7, 53) },
  { id: 'epigastrium', name: { id: 'Ulu hati', en: 'Upper middle abdomen' }, spots: mid(29.5, 6) },
  { id: 'upper-abdomen', name: { id: 'Perut atas', en: 'Upper abdomen' }, spots: pair(8, 31, 8) },
  { id: 'lower-abdomen', name: { id: 'Perut bawah', en: 'Lower abdomen' }, spots: pair(7.5, 41, 8) },
  { id: 'abdomen', name: { id: 'Perut', en: 'Abdomen' }, spots: mid(36.5, 15) },
  { id: 'flank', name: { id: 'Pinggang', en: 'Lower back and flanks' }, spots: pair(12, 37, 6) },
  { id: 'back', name: { id: 'Punggung', en: 'Back' }, spots: mid(27, 15) },
  { id: 'urinary', name: { id: 'Saluran kemih', en: 'Urinary tract' }, spots: mid(45.5, 6) },
  { id: 'shoulder', name: { id: 'Bahu', en: 'Shoulder' }, spots: pair(20, 19.5, 6) },
  { id: 'arm', name: { id: 'Lengan', en: 'Arm' }, spots: pair(24, 31, 8) },
  { id: 'hand', name: { id: 'Tangan', en: 'Hand' }, spots: pair(29, 50, 7) },
  { id: 'hip', name: { id: 'Panggul', en: 'Hip' }, spots: pair(12, 46, 7) },
  { id: 'thigh', name: { id: 'Paha', en: 'Thigh' }, spots: pair(9, 57, 9) },
  { id: 'knee', name: { id: 'Lutut', en: 'Knee' }, spots: pair(8.5, 69.5, 6) },
  { id: 'leg', name: { id: 'Tungkai', en: 'Lower leg' }, spots: pair(8.5, 78, 9) },
  { id: 'foot', name: { id: 'Kaki', en: 'Foot' }, spots: pair(8.5, 90, 7) },
  { id: 'whole', name: { id: 'Seluruh tubuh', en: 'Whole body' }, spots: [] },
]

/** Words that name a complaint with a place of its own. */
const COMPLAINTS: [string, RegExp][] = [
  ['airway', /\b(?:batuk\w*|sesak(?:nya)?(?: na[fp]as)?|mengi|dahak\w*|cough\w*|short(?:ness)? of breath|breathless\w*|wheez\w*|phlegm)\b/g],
  ['heart', /\b(?:berdebar(?:-debar)?|jantung(?:nya)? berdebar|palpitations?|heart (?:is )?racing)\b/g],
  ['head', /\b(?:pusing\w*|migrain\w*|vertigo|headaches?|migraines?|dizz(?:y|iness))\b/g],
  ['nose', /\b(?:pilek\w*|mimisan|hidung (?:tersumbat|mampet)|bersin(?:-bersin)?|runny nose|stuffy nose|nosebleeds?|sneezing)\b/g],
  ['throat', /\b(?:sakit menelan|nyeri (?:me)?nelan|suara serak|sore throat|hoarse\w*)\b/g],
  ['epigastrium', /\b(?:mual\w*|muntah\w*|heartburn|nausea\w*|vomit\w*)\b/g],
  ['abdomen', /\b(?:diare\w*|mencret\w*|sembelit|susah bab|kembung\w*|diarrh?o?ea|constipat\w*|bloat\w*)\b/g],
  ['urinary', /\b(?:anyang-?anyangan|(?:nyeri|sakit|perih) (?:saat |waktu |kalau )?(?:buang air kecil|kencing|pipis)|burning (?:when|while) (?:i )?(?:pee|peeing|urinat\w*))\b/g],
  ['eye', /\b(?:penglihatan(?:nya)? (?:kabur|buram)|mata(?:nya)? (?:kabur|buram)|blurr(?:y|ed) vision)\b/g],
  ['ear', /\b(?:telinga(?:nya)? berdenging|tinnitus|ringing in (?:my|the) ears?)\b/g],
  ['whole', /\b(?:demam\w*|meriang|menggigil|lemas\w*|fevers?|feverish|chills|fatigued?)\b/g],
]

/** Places that count only together with a complaint word in the same clause. Longer names come first. */
const PLACES: [string, RegExp][] = [
  ['epigastrium', /\b(?:ulu hati\w*|epigastri\w+)\b/g],
  ['upper-abdomen', /\b(?:perut(?:nya)? (?:(?:sebelah |bagian )?(?:kanan|kiri) )?(?:bagian |sebelah )?atas(?: (?:kanan|kiri))?|upper (?:right |left )?(?:abdomen|belly|stomach)|(?:right |left )upper (?:abdomen|belly))\b/g],
  ['lower-abdomen', /\b(?:perut(?:nya)? (?:(?:sebelah |bagian )?(?:kanan|kiri) )?(?:bagian |sebelah )?bawah(?: (?:kanan|kiri))?|lower (?:right |left )?(?:abdomen|belly|stomach)|(?:right |left )lower (?:abdomen|belly))\b/g],
  ['abdomen', /\b(?:perut(?:nya|ku)?|lambung(?:nya)?|abdomen|abdominal|belly|stomach|tummy)\b/g],
  ['chest', /\b(?:dada(?:nya|ku)?|chest)\b/g],
  ['head', /\b(?:kepala(?:nya|ku)?|head)\b/g],
  ['eye', /\b(?:mata(?:nya|ku)?|eyes?)\b/g],
  ['ear', /\b(?:telinga(?:nya|ku)?|kuping(?:nya|ku)?|ears?)\b/g],
  ['mouth', /\b(?:gigi(?:nya|ku)?|gusi(?:nya)?|mulut(?:nya)?|lidah(?:nya)?|tooth|teeth|gums?|mouth|tongue)\b/g],
  ['throat', /\b(?:tenggorokan(?:nya)?|leher(?:nya|ku)?|throat|neck)\b/g],
  ['flank', /\b(?:pinggang(?:nya|ku)?|lower back|flanks?)\b/g],
  ['back', /\b(?:punggung(?:nya|ku)?|(?:upper |my )back)\b/g],
  ['shoulder', /\b(?:bahu(?:nya|ku)?|pundak(?:nya|ku)?|shoulders?)\b/g],
  ['arm', /\b(?:lengan(?:nya|ku)?|siku(?:nya)?|arms?|elbows?)\b/g],
  ['hand', /\b(?:tangan(?:nya|ku)?|jari(?:nya)?|hands?|fingers?|wrists?)\b/g],
  ['hip', /\b(?:panggul(?:nya)?|pinggul(?:nya)?|hips?)\b/g],
  ['thigh', /\b(?:paha(?:nya)?|thighs?)\b/g],
  ['knee', /\b(?:lutut(?:nya|ku)?|dengkul(?:nya)?|knees?)\b/g],
  ['leg', /\b(?:betis(?:nya)?|tungkai(?:nya)?|cal(?:f|ves)|shins?|legs?)\b/g],
  ['foot', /\b(?:kaki(?:nya|ku)?|tumit(?:nya)?|telapak kaki|foot|feet|heels?|ankles?)\b/g],
]
const FEELING = /\b(?:nyeri\w*|sakit\w*|perih\w*|ngilu\w*|pegal\w*|linu|kram\w*|bengkak\w*|kesemutan|kebas|gatal\w*|panas|berat|kaku\w*|benjolan|luka\w*|terkilir|patah|mules|melilit|berdenyut|pain\w*|hurts?|hurting|aches?|aching|sore|swollen|swelling|numb\w*|tingling|itch\w*|stiff\w*|cramps?|cramping|lump|burning)\b/

const NO = '(?:tidak|nggak|enggak|ngga|gak|ga|tak|tanpa|belum|bukan|no|not|never|without|denies|don\'t|doesn\'t|didn\'t|haven\'t|hasn\'t)'
const FILLER = '(?:ada|pernah|merasa|merasakan|mengalami|terasa|sampai|keluhan|any|have|has|had|having|feel|feeling|got|a|an|the|my|is|are)'
const DENIED_BEFORE = new RegExp(`\\b${NO}(?:\\s+${FILLER}){0,3}\\s*$`)
/** "batuk tidak ada" is a denial, "batuk tidak berhenti" is not. */
const DENIED_AFTER = /^(?:nya)?\s+(?:juga\s+|sih\s+)?(?:tidak|nggak|enggak|gak|ga)(?:\s+ada\b|\s*$)/
const OR_ONLY = /^\s*(?:atau|maupun|ataupun|or|nor)\s+(?:(?:nyeri|sakit|pain|ada|any)\s+)?$/
const ASKING = /^\s*(?:(?:lalu|terus|kalau|oke|baik|and|so|ok|okay)\s+)?(?:apakah|apa\s+ada|ada(?:kah)?\b|do you|did you|are you|is there|have you|any\b|does it)/
const ASKING_END = /(?:\?|\b(?:tidak|nggak|gak|ya|kah))\s*$/
const YES = /^\s*(?:iya|ya|betul|benar|ada|yes|yeah|yep|right)\b/
const NEGATIVE_REPLY = /^\s*(?:tidak|nggak|enggak|gak|ga|belum|no|nope)\b/
const RELATIVE = /\b(?:(?:ayah|ibu|bapak|mama|papa|kakak|adik|nenek|kakek|suami|istri|anak|om|tante)\s+(?:saya|aku|pasien|beliau)|my\s+(?:mother|father|mom|dad|brother|sister|wife|husband|son|daughter|grandmother|grandfather|aunt|uncle))\b/
const CLAUSES = /[.,;!]+|\b(?:tapi|tetapi|namun|cuma|but|however)\b/

interface Mention { region: string; side?: Side; from: number; to: number }

function sideNear(text: string, from: number, to: number): Side | undefined {
  const near = `${text.slice(Math.max(0, from - 7), from)}|${text.slice(from, to)}|${text.slice(to, to + 16)}`
  const right = /\b(?:kanan|right)\b/.test(near), left = /\b(?:kiri|left)\b/.test(near)
  return right === left ? undefined : right ? 'right' : 'left'
}

function mentions(clause: string): Mention[] {
  const found: Mention[] = []
  const add = (region: string, pattern: RegExp) => {
    for (const m of clause.matchAll(pattern)) {
      const from = m.index, to = from + m[0].length
      if (found.some((f) => from < f.to && f.from < to)) continue
      const sided = BODY_REGIONS.find((r) => r.id === region)!.spots.length > 1
      found.push({ region, from, to, side: sided ? sideNear(clause, from, to) : undefined })
    }
  }
  for (const [region, pattern] of COMPLAINTS) add(region, pattern)
  if (FEELING.test(clause)) for (const [region, pattern] of PLACES) add(region, pattern)
  return found.sort((a, b) => a.from - b.from)
}

/** Where the phrase of a mention starts: "nyeri dada" starts at "nyeri". */
function phraseStart(clause: string, from: number): number {
  const lead = clause.slice(0, from).match(/(?:\b(?:nyeri|sakit|perih|ngilu|pegal|kram|bengkak|gatal|pain|ache|swelling)(?:\s+(?:di|pada|bagian|in|on|of|the|my))*\s*)$/)
  return lead ? from - lead[0].length : from
}

export function hearBody(transcript: string): Heard[] {
  const heard: Heard[] = []
  let pending: Heard[] = []
  transcript.split('\n').forEach((raw, line) => {
    const quote = raw.trim()
    if (!quote) return
    const text = quote.toLowerCase().replace(/[’]/g, "'")
    // The answer to the question just asked settles it.
    if (pending.length) {
      const reply: HeardState | null = NEGATIVE_REPLY.test(text) ? 'denied' : YES.test(text) && !ASKING_END.test(text.replace(YES, '')) ? 'said' : null
      if (reply) for (const asked of pending) { asked.state = reply; asked.quote = `${asked.quote} — ${quote}`; asked.line = line }
      pending = []
    }
    const asking = /\?\s*$/.test(text) || ASKING.test(text)
    for (const clause of text.split(CLAUSES)) {
      if (RELATIVE.test(clause)) continue
      let previousEnd = 0, previousDenied = false
      for (const m of mentions(clause)) {
        const start = phraseStart(clause, m.from)
        const denied: boolean = DENIED_BEFORE.test(clause.slice(0, start)) || DENIED_AFTER.test(clause.slice(m.to))
          || (previousDenied && OR_ONLY.test(clause.slice(previousEnd, m.from)))
        const entry: Heard = { region: m.region, side: m.side, quote, line, state: asking ? 'asked' : denied ? 'denied' : 'said' }
        heard.push(entry)
        if (asking) pending.push(entry)
        previousEnd = m.to
        previousDenied = denied
      }
    }
  })
  return heard
}

/** One entry per place: the latest statement decides, and an unanswered question never overrides a statement. */
export function bodyNow(heard: readonly Heard[]): Heard[] {
  const latest = new Map<string, Heard>()
  for (const h of heard) {
    const key = `${h.region}:${h.side ?? ''}`
    if (h.state === 'asked' && latest.has(key)) continue
    latest.delete(key)
    latest.set(key, h)
  }
  return [...latest.values()]
}
