import { useMemo, useState } from 'react'
import { Field, inputClass, Badge, SearchableSelect } from '../../components/ui'
import { IconActivity, IconRun, IconHeart, IconChartUp, IconTimer } from '../../components/icons'
import { getDemo, setDemo, hasHealth, pushBiometrics } from '../../lib/profile'
import { PrefillBadge } from '../../components/HealthSnapshot'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'

// ─────────────────────────────────────────────────────────────────────────────
// AI Training Planner — rule-based sports-science generator (runs offline).
// Produces a clear WEEKLY schedule (sets × reps, rest, pace, technique cues),
// a MONTHLY mesocycle (progressive 3 weeks + deload) and a YEARLY macrocycle,
// individualized by level & days/week. Longevity metrics are first-class:
// VO₂max (Zone 2 + Norwegian 4x4), strength (grip → mortality, legs →
// mobility/falls), muscle mass (protein), glucose control, balance tests.
// ─────────────────────────────────────────────────────────────────────────────

type Level = 'pemula' | 'menengah' | 'lanjut'

interface Exercise {
  name: string
  sets?: string      // "4×8-10"
  rest?: string      // "90 dtk"
  pace?: string      // running pace/HR zone
  dur?: string       // duration
  dist?: string      // distance
  cue: string        // technique cue
}
interface DayPlan { title: string; emoji: string; focus: string; items: Exercise[] }

// Technique illustrations (Higgsfield-generated, minimalist instructional
// style) — matched by keyword against the exercise name so every block that
// reuses a movement (e.g. Push-up appears in Full Body & Upper Body) gets its
// thumbnail automatically, no per-entry wiring needed.
const TECHNIQUE_IMAGES: { match: RegExp; url: string }[] = [
  { match: /squat/i, url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_012752_fc31ed96-35bf-40ce-aad2-27310e0d6ee8.png' },
  { match: /push-up|bench/i, url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_012802_01eb1d11-a6ab-4b55-8eb8-b086cb5d1220.png' },
  { match: /deadlift/i, url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_012812_09d7e171-15bd-4bb1-83fe-7086d40f324d.png' },
  { match: /pull-up/i, url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_012821_16047742-2bfc-42cb-a111-f80e13026240.png' },
  { match: /hip thrust/i, url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_012828_c764c942-79a0-4a12-b77f-7993ba7389a4.png' },
  { match: /overhead press/i, url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_012843_1ad9fcbb-a3d8-4b52-a0b4-5e81be2626d0.png' },
  { match: /easy run|tempo|long run|interval|4×4|8×300|ladder/i, url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_012852_10ed0602-40b4-40b1-8155-585b5fae2cb1.png' },
  { match: /plank/i, url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_023548_f3908098-532a-4057-a74c-0c1ff0c6ecec.png' },
]
function techniqueImage(name: string): string | null {
  return TECHNIQUE_IMAGES.find((t) => t.match.test(name))?.url ?? null
}

// Looping demonstration videos (Higgsfield kling3_0_turbo) — how to actually
// perform the key movements with correct form.
const TECHNIQUE_VIDEOS: { label: string; cue: string; url: string }[] = [
  { label: 'Squat', cue: 'Chest up · knees track toes · thighs parallel to floor', url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_023249_bb1e8e4f-d292-4726-a8b3-f62731dcb892.mp4' },
  { label: 'Push-up', cue: 'Straight line head-to-heel · elbows 45° · controlled descent', url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_023318_072af872-419c-4a8e-ad89-cc8668ffdfae.mp4' },
  { label: 'Running Form', cue: 'Midfoot strike · slight forward lean · relaxed arms at 90°', url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_023308_424ad8f6-42e7-497a-9976-7182c1b0d367.mp4' },
  { label: 'Deadlift', cue: 'Neutral spine · bar close to shins · drive through the floor', url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_030244_5bb8852a-7225-47bc-800a-8565d1c145ea.mp4' },
  { label: 'Pull-up', cue: 'Full hang at the bottom · chin over the bar · no swinging', url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_030300_85444d19-b286-40e6-8f47-203d6957134a.mp4' },
  { label: 'Hip Thrust', cue: 'Upper back on bench · drive through heels · squeeze 1 sec at the top', url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_030311_c9fa30bd-3f0f-4581-a9a5-a32b7f1de3dc.mp4' },
  { label: 'Swimming (Freestyle)', cue: 'High elbow catch · body rotation · head still, breathe to the side', url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_030336_6140502e-4fbf-4895-8e40-9f9cff3abca3.mp4' },
  { label: 'Cycling', cue: 'Flat back · relaxed elbows · smooth pedal stroke at ~90 rpm cadence', url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_030348_8f39a332-9b8b-4bb3-82b0-2f47a811b0ae.mp4' },
]

const GOALS = [
  'Longevity (VO₂max + Strength)', 'Hybrid Training', 'Cardio', 'Muscle Gain', 'Full Body Workout',
  'Fat Loss / Burn Fat', 'Strength Boost', 'Glutes', 'Back', 'Bicep', 'Tricep', 'Upper Body',
  'Lower Body', 'Waist & Hip Reducer', 'Weight Loss', '3-Day Split', 'Stamina Maintenance',
  'Endurance', 'Runner — Easy Run', 'Runner — Tempo Run', 'Runner — Intervals', 'Runner — Long Run',
  'Runner — Norwegian 4x4', 'Runner — 8×300m', 'Runner — VO₂max Ladder', 'Cycling (GPS)',
  'Swimming (GPS)', 'Mental Strength',
] as const
type Goal = typeof GOALS[number]

// Scale sets/reps by level.
function vol(level: Level, base: string, mid: string, adv: string) {
  return level === 'pemula' ? base : level === 'menengah' ? mid : adv
}

// ── Strength building blocks ─────────────────────────────────────────────────
function strengthDay(level: Level, focus: 'full' | 'upper' | 'lower' | 'glutes' | 'back' | 'arms' | 'core'): DayPlan {
  const s = (b: string, m: string, a: string) => vol(level, b, m, a)
  const lib: Record<typeof focus, DayPlan> = {
    full: { title: 'Full Body Strength', emoji: '🏋️', focus: 'Full-body strength + grip', items: [
      { name: 'Squat / Goblet Squat', sets: s('3×8', '4×6-8', '5×5'), rest: '120 sec', cue: 'Chest up, knees track toes, thighs parallel to floor.' },
      { name: 'Push-up / Bench Press', sets: s('3×8-10', '4×8', '5×5'), rest: '90 sec', cue: 'Scapula retracted, lower for 2 sec, elbows at 45°.' },
      { name: 'Deadlift / Hip Hinge', sets: s('3×6', '4×5', '5×3-5'), rest: '150 sec', cue: 'Neutral spine, drive the floor, bar close to shins.' },
      { name: 'Dead Hang (grip!)', dur: s('3×20 sec', '3×40 sec', '3×60 sec'), rest: '60 sec', cue: 'Passive hang — strong grip predicts longevity.' },
      { name: 'Farmer Carry', dist: s('3×20 m', '3×30 m', '4×40 m'), rest: '90 sec', cue: 'Shoulders down, core braced, short stable steps.' },
    ]},
    upper: { title: 'Upper Body', emoji: '💪', focus: 'Chest, shoulders, back, arms', items: [
      { name: 'Bench / Push-up', sets: s('3×8', '4×8', '5×5'), rest: '120 sec', cue: 'Feet planted firmly, drive explosively.' },
      { name: 'Pull-up / Lat Pulldown', sets: s('3×5-8', '4×6-8', '5×5'), rest: '120 sec', cue: 'Pull elbows to hips, chest to bar.' },
      { name: 'Overhead Press', sets: s('3×8', '4×6', '5×5'), rest: '120 sec', cue: 'Glutes braced, head forward once the bar passes.' },
      { name: 'Row', sets: s('3×10', '4×8', '4×6'), rest: '90 sec', cue: 'Pull with the back, not the arms.' },
    ]},
    lower: { title: 'Lower Body', emoji: '🦵', focus: 'Legs — predictor of mobility & fall prevention', items: [
      { name: 'Back Squat / Leg Press', sets: s('3×8', '4×6-8', '5×5'), rest: '150 sec', cue: 'Controlled 2-3 sec descent, drive up with full force.' },
      { name: 'Romanian Deadlift', sets: s('3×8', '4×8', '4×6'), rest: '120 sec', cue: 'Feel the hamstring lengthen, keep the back straight.' },
      { name: 'Bulgarian Split Squat', sets: s('3×8/leg', '3×10/leg', '4×8/leg'), rest: '90 sec', cue: 'Torso slightly leaning, knee stable.' },
      { name: 'Calf Raise + Fast Sit-to-Stand', sets: s('3×12', '4×12', '4×15'), rest: '60 sec', cue: 'Explosive sit-to-stand trains leg power for healthy aging.' },
    ]},
    glutes: { title: 'Glutes Focus', emoji: '🍑', focus: 'Gluteus max/med for posture & power', items: [
      { name: 'Hip Thrust', sets: s('3×10', '4×8-10', '5×8'), rest: '120 sec', cue: 'Chin tucked, drive through the heels, hold 1 sec at the top.' },
      { name: 'Sumo Deadlift', sets: s('3×8', '4×6', '4×5'), rest: '150 sec', cue: 'Knees out, chest up.' },
      { name: 'Cable Kickback / Glute Bridge', sets: s('3×12', '3×15', '4×12'), rest: '60 sec', cue: 'Full squeeze at the top of the movement.' },
      { name: 'Side-Lying Abduction', sets: s('3×15', '3×20', '4×15'), rest: '45 sec', cue: 'Small controlled movement — gluteus medius.' },
    ]},
    back: { title: 'Back Focus', emoji: '🔙', focus: 'Thick back & healthy posture', items: [
      { name: 'Pull-up / Assisted', sets: s('3×5', '4×6-8', '5×5+'), rest: '120 sec', cue: 'Full hang at the bottom, chest to bar.' },
      { name: 'Barbell / DB Row', sets: s('3×10', '4×8', '4×6'), rest: '120 sec', cue: 'Pull to the navel, pause 1 sec.' },
      { name: 'Lat Pulldown', sets: s('3×10', '3×12', '4×10'), rest: '90 sec', cue: 'Lower to the upper chest, elbows down and back.' },
      { name: 'Face Pull', sets: s('3×15', '3×15', '4×12'), rest: '60 sec', cue: 'Pull to the forehead, external rotation — healthy for the shoulders.' },
    ]},
    arms: { title: 'Arms (Bicep + Tricep)', emoji: '💪', focus: 'Arms', items: [
      { name: 'Barbell / DB Curl', sets: s('3×10', '4×8-10', '4×8'), rest: '75 sec', cue: 'Elbows pinned to the sides, lower for 3 sec.' },
      { name: 'Hammer Curl', sets: s('3×10', '3×12', '4×10'), rest: '60 sec', cue: 'Neutral grip — brachialis & grip strength.' },
      { name: 'Close-Grip Bench / Dips', sets: s('3×8', '4×8', '4×6-8'), rest: '90 sec', cue: 'Elbows close to the body.' },
      { name: 'Overhead Tricep Ext.', sets: s('3×12', '3×12', '4×10'), rest: '60 sec', cue: 'Elbows pointing forward, full stretch.' },
    ]},
    core: { title: 'Core & Waist', emoji: '🎯', focus: 'Waist, abs & stability', items: [
      { name: 'Plank', dur: s('3×30 sec', '3×45 sec', '3×75 sec'), rest: '45 sec', cue: 'Straight line head-to-heel, glutes engaged.' },
      { name: 'Side Plank', dur: s('3×20 sec/side', '3×30 sec/side', '3×45 sec/side'), rest: '45 sec', cue: 'Hips high — obliques for waist definition.' },
      { name: 'Dead Bug', sets: s('3×8/side', '3×10/side', '3×12/side'), rest: '45 sec', cue: 'Lower back pressed to the floor.' },
      { name: 'Pallof Press', sets: s('3×10/side', '3×12/side', '3×12/side'), rest: '45 sec', cue: 'Anti-rotation, steady breathing.' },
    ]},
  }
  return lib[focus]
}

// ── Cardio / runner building blocks ──────────────────────────────────────────
function cardioDay(kind: string, level: Level): DayPlan {
  const s = (b: string, m: string, a: string) => vol(level, b, m, a)
  switch (kind) {
    case 'easy': return { title: 'Easy Run (Zone 2)', emoji: '🏃', focus: 'Aerobic base — the longevity engine', items: [
      { name: 'Conversational easy run', dur: s('25-30 min', '40-50 min', '60-75 min'), pace: 'Zone 2 (60-70% HRmax) — still able to speak in full sentences', cue: 'If you\'re out of breath, SLOW DOWN. 80% of weekly volume should be here.' },
    ]}
    case 'tempo': return { title: 'Tempo Run', emoji: '⏱️', focus: 'Raising the lactate threshold', items: [
      { name: 'Warm-up', dur: '10 min', pace: 'Zone 1-2', cue: 'Progressive, finish with 4×20 sec strides.' },
      { name: 'Tempo', dur: s('2×8 min (3 min rest)', '20 min continuous', '2×15 min (3 min rest)'), pace: '"Comfortably hard" — Zone 3-4, able to speak 3-4 words', cue: 'Keep a steady rhythm, don\'t start too fast.' },
      { name: 'Cool-down', dur: '10 min', pace: 'Zone 1', cue: 'Easy walk/jog.' },
    ]}
    case 'interval': return { title: 'Interval', emoji: '⚡', focus: 'VO₂max & speed', items: [
      { name: 'Warm-up', dur: '12 min + 4 strides', pace: 'Zone 1-2', cue: 'Mandatory — prevents injury.' },
      { name: 'Interval', sets: s('5×2 min hard (2 min jog recovery)', '6×3 min (2 min rest)', '5×4 min (3 min rest)'), pace: 'Zone 4-5 (90-95% HRmax)', cue: 'The last rep should be as fast as the first.' },
      { name: 'Cool-down', dur: '10 min', pace: 'Zone 1', cue: 'Easy jog.' },
    ]}
    case 'long': return { title: 'Long Run', emoji: '🛣️', focus: 'Endurance & fat efficiency', items: [
      { name: 'Long run', dur: s('50-60 min', '75-90 min', '100-150 min'), dist: s('7-9 km', '12-16 km', '18-28 km'), pace: 'Zone 2, 60-75 sec/km slower than 10K pace', cue: 'Bring water; gel/carbs every 40 min if >75 min.' },
    ]}
    case '4x4': return { title: 'Norwegian 4×4', emoji: '🇳🇴', focus: 'Proven VO₂max protocol (~+0.5/month)', items: [
      { name: 'Warm-up', dur: '10 min', pace: 'Zone 2', cue: 'Gradually raise HR.' },
      { name: '4× (4 min hard + 3 min recovery)', sets: '4 reps', pace: 'Interval: 85-95% HRmax · Recovery: jog 60-70%', cue: 'Aim for heavy but controlled breathing; don\'t sprint yourself out in minute 1.' },
      { name: 'Cool-down', dur: '5-10 min', pace: 'Zone 1', cue: 'Total session ±40 min. 1-2×/week is enough.' },
    ]}
    case '8x300': return { title: '8×300m', emoji: '🎯', focus: 'Speed & running economy', items: [
      { name: 'Warm-up', dur: '15 min + drills (A-skip, high knees)', pace: 'Zone 1-2', cue: 'Drills improve technique.' },
      { name: '8×300m', sets: '8 reps', rest: s('walk 3 min', 'jog 200m (90 sec)', 'jog 100m (60 sec)'), pace: '3K-5K pace (fast but even)', cue: 'Relaxed arms, feet landing under the hips.' },
      { name: 'Cool-down', dur: '10 min', pace: 'Zone 1', cue: 'Stretch calves & hamstrings.' },
    ]}
    case 'ladder': return { title: 'VO₂max Ladder', emoji: '🪜', focus: 'Pyramid interval variation', items: [
      { name: 'Warm-up', dur: '12 min', pace: 'Zone 2', cue: '4 strides at the end.' },
      { name: 'Ladder: 1-2-3-4-3-2-1 min', sets: '1 set', rest: 'jog half the rep duration', pace: 'Zone 4-5, shorter reps get faster', cue: 'Manage your effort — stay strong at the top of the ladder.' },
      { name: 'Cool-down', dur: '10 min', pace: 'Zone 1', cue: 'Easy jog.' },
    ]}
    case 'cycle': return { title: 'Cycling (GPS)', emoji: '🚴', focus: 'Speed & pace via GPS tracker', items: [
      { name: 'Endurance ride', dur: s('45 min', '75 min', '2-3 hours'), pace: 'Zone 2 — steady speed (monitor on GPS Tracker)', cue: 'Cadence 85-95 rpm, relaxed position.' },
      { name: 'Interval (optional)', sets: s('4×2 min', '5×3 min', '6×4 min'), rest: 'easy spin 3 min', pace: 'Zone 4', cue: 'Use GPS speed/pace for consistency across reps.' },
    ]}
    case 'swim': return { title: 'Swimming (GPS)', emoji: '🏊', focus: 'Technique + speed/pace (open water via GPS)', items: [
      { name: 'Warm-up', dist: '200-400 m', pace: 'Easy', cue: 'Mixed strokes, focus on breathing.' },
      { name: 'Technique drill', sets: s('4×50 m', '6×50 m', '8×50 m'), rest: '20 sec', cue: 'Catch-up drill, hip rotation, head still.' },
      { name: 'Main set', sets: s('6×100 m', '8×100 m', '10×150 m'), rest: '20-30 sec', pace: 'Controlled pace per 100m (GPS: speed/pace; depth & pressure from dive watch only)', cue: 'Even pace — last rep matches the first.' },
      { name: 'Cool-down', dist: '200 m', pace: 'Easy', cue: 'Relaxed backstroke.' },
    ]}
    case 'hiit': return { title: 'HIIT Full Body', emoji: '🔥', focus: 'Fat burn & anaerobic capacity', items: [
      { name: 'Circuit: burpee, mountain climber, squat jump, push-up', sets: s('4 rounds × 30 sec work/30 sec rest', '5 rounds × 40/20', '6 rounds × 45/15'), rest: '2 min between rounds', cue: 'Movement quality > speed; maintain form when tired.' },
      { name: 'Finisher plank', dur: '2×45 sec', rest: '30 sec', cue: 'Steady breathing.' },
    ]}
    default: return cardioDay('easy', level)
  }
}

function recoveryDay(): DayPlan {
  return { title: 'Active Recovery', emoji: '🧘', focus: 'Adaptation happens during recovery', items: [
    { name: 'Easy walk / light cycling', dur: '20-30 min', pace: 'Zone 1', cue: 'Light movement promotes recovery.' },
    { name: 'Mobility & stretching', dur: '10-15 min', cue: 'Hip flexor, hamstring, thoracic spine.' },
    { name: 'One-leg stand (balance test)', dur: '3×30 sec/leg', cue: 'Eyes open then try closed — a longevity predictor.' },
    { name: 'Breathwork / meditation', dur: '10 min', cue: '4-7-8 breathing lowers stress & improves HRV.' },
  ]}
}

function mentalDay(): DayPlan {
  return { title: 'Mental Strength', emoji: '🧠', focus: 'Champion mentality (Seahawks-style mindfulness)', items: [
    { name: 'Guided meditation', dur: '10-15 min', cue: 'Focus on breath; when the mind wanders, bring it back without judgment.' },
    { name: 'Performance visualization', dur: '5 min', cue: 'Imagine a successful session/race with sensory detail.' },
    { name: 'Journal: 3 gratitudes + 1 challenge', dur: '5 min', cue: 'Write by hand — emotional regulation & motivation.' },
    { name: 'Training in discomfort', dur: 'end of cardio session', cue: 'Hold 2 extra minutes when you want to stop — the mental muscle.' },
  ]}
}

// ── Weekly plan generator ────────────────────────────────────────────────────
function buildWeek(goal: Goal, level: Level, days: number): (DayPlan | null)[] {
  const week: (DayPlan | null)[] = [null, null, null, null, null, null, null] // Mon..Sun
  const put = (idx: number[], plans: DayPlan[]) => idx.forEach((d, i) => { week[d] = plans[i % plans.length] })
  const slots = days === 3 ? [0, 2, 4] : days === 4 ? [0, 1, 3, 5] : days === 5 ? [0, 1, 2, 4, 5] : days >= 6 ? [0, 1, 2, 3, 4, 5] : [0, 3]

  const runnerMap: Record<string, string> = {
    'Runner — Easy Run': 'easy', 'Runner — Tempo Run': 'tempo', 'Runner — Intervals': 'interval',
    'Runner — Long Run': 'long', 'Runner — Norwegian 4x4': '4x4', 'Runner — 8×300m': '8x300',
    'Runner — VO₂max Ladder': 'ladder',
  }

  if (goal in runnerMap) {
    // Key session + easy volume around it (polarized 80/20).
    const key = cardioDay(runnerMap[goal], level)
    const plans = [key, cardioDay('easy', level), cardioDay('easy', level), cardioDay('long', level), recoveryDay(), strengthDay(level, 'lower')]
    put(slots, plans)
  } else if (goal === 'Longevity (VO₂max + Strength)') {
    put(slots, [cardioDay('4x4', level), strengthDay(level, 'full'), cardioDay('easy', level), strengthDay(level, 'lower'), cardioDay('long', level), recoveryDay()])
  } else if (goal === 'Hybrid Training') {
    put(slots, [strengthDay(level, 'full'), cardioDay('interval', level), strengthDay(level, 'upper'), cardioDay('easy', level), strengthDay(level, 'lower'), cardioDay('long', level)])
  } else if (goal === 'Cardio' || goal === 'Endurance' || goal === 'Stamina Maintenance') {
    put(slots, [cardioDay('easy', level), cardioDay('tempo', level), cardioDay('easy', level), cardioDay('long', level), recoveryDay(), cardioDay('interval', level)])
  } else if (goal === 'Muscle Gain') {
    put(slots, [strengthDay(level, 'upper'), strengthDay(level, 'lower'), recoveryDay(), strengthDay(level, 'full'), strengthDay(level, 'arms'), cardioDay('easy', level)])
  } else if (goal === 'Full Body Workout') {
    put(slots, [strengthDay(level, 'full'), cardioDay('easy', level), strengthDay(level, 'full'), recoveryDay(), strengthDay(level, 'full'), cardioDay('hiit', level)])
  } else if (goal === 'Fat Loss / Burn Fat' || goal === 'Weight Loss') {
    put(slots, [cardioDay('hiit', level), strengthDay(level, 'full'), cardioDay('easy', level), strengthDay(level, 'lower'), cardioDay('long', level), recoveryDay()])
  } else if (goal === 'Strength Boost') {
    put(slots, [strengthDay(level, 'lower'), strengthDay(level, 'upper'), recoveryDay(), strengthDay(level, 'full'), strengthDay(level, 'back'), cardioDay('easy', level)])
  } else if (goal === 'Glutes') {
    put(slots, [strengthDay(level, 'glutes'), strengthDay(level, 'lower'), recoveryDay(), strengthDay(level, 'glutes'), strengthDay(level, 'core'), cardioDay('easy', level)])
  } else if (goal === 'Back') {
    put(slots, [strengthDay(level, 'back'), strengthDay(level, 'full'), recoveryDay(), strengthDay(level, 'back'), strengthDay(level, 'core'), cardioDay('easy', level)])
  } else if (goal === 'Bicep' || goal === 'Tricep') {
    put(slots, [strengthDay(level, 'arms'), strengthDay(level, 'upper'), recoveryDay(), strengthDay(level, 'arms'), strengthDay(level, 'back'), cardioDay('easy', level)])
  } else if (goal === 'Upper Body') {
    put(slots, [strengthDay(level, 'upper'), strengthDay(level, 'arms'), recoveryDay(), strengthDay(level, 'upper'), strengthDay(level, 'back'), cardioDay('easy', level)])
  } else if (goal === 'Lower Body') {
    put(slots, [strengthDay(level, 'lower'), strengthDay(level, 'glutes'), recoveryDay(), strengthDay(level, 'lower'), strengthDay(level, 'core'), cardioDay('easy', level)])
  } else if (goal === 'Waist & Hip Reducer') {
    put(slots, [strengthDay(level, 'core'), cardioDay('hiit', level), cardioDay('easy', level), strengthDay(level, 'core'), cardioDay('long', level), recoveryDay()])
  } else if (goal === '3-Day Split') {
    put(days >= 3 ? [0, 2, 4] : slots, [strengthDay(level, 'upper'), strengthDay(level, 'lower'), strengthDay(level, 'full')])
  } else if (goal === 'Cycling (GPS)') {
    put(slots, [cardioDay('cycle', level), recoveryDay(), cardioDay('cycle', level), strengthDay(level, 'lower'), cardioDay('cycle', level), strengthDay(level, 'core')])
  } else if (goal === 'Swimming (GPS)') {
    put(slots, [cardioDay('swim', level), recoveryDay(), cardioDay('swim', level), strengthDay(level, 'upper'), cardioDay('swim', level), strengthDay(level, 'core')])
  } else if (goal === 'Mental Strength') {
    put(slots, [mentalDay(), cardioDay('easy', level), mentalDay(), strengthDay(level, 'full'), mentalDay(), recoveryDay()])
  } else {
    put(slots, [strengthDay(level, 'full'), cardioDay('easy', level), recoveryDay()])
  }
  return week
}

const DOW = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

// Cooper test → VO₂max (Cooper 1968): (jarak_m − 504.9) / 44.73
function cooperVo2(m: number) { return (m - 504.9) / 44.73 }

// ── Personalized Runner Coach ────────────────────────────────────────────────
// Fixes the core mistake: a Cooper test is an ALL-OUT 12-minute effort, NOT an
// easy run. We estimate VO₂max fairly from a submaximal run using the ACSM
// running equation, adjusted for perceived effort — so an easy 4km/35min no
// longer produces a demoralizing (and wrong) number. Then it builds personal
// pace zones (Daniels-style) and a realistic progressive plan.
function fmtPace(secPerKm: number): string {
  if (!isFinite(secPerKm) || secPerKm <= 0) return '—'
  const m = Math.floor(secPerKm / 60), s = Math.round(secPerKm % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}
// ACSM: VO₂ (ml/kg/min) at running speed = speed(m/min)×0.2 + 3.5.
function vo2AtPace(speedMperMin: number) { return speedMperMin * 0.2 + 3.5 }
// Effort fraction of VO₂max for the entered run.
const EFFORT_FRAC: Record<string, number> = { easy: 0.68, moderate: 0.78, hard: 0.9 }
function vo2Category(v: number, age: number, g: 'M' | 'F'): { label: string; tone: 'brand' | 'low' | 'critical' | 'neutral' } {
  // Cooper/ACSM norms, age & sex adjusted (approx).
  const base = g === 'M' ? [32, 38, 44, 51] : [27, 33, 39, 45]
  // Penurunan 0,3 ml/kg/menit per tahun sesudah usia 30 adalah besaran kasar
  // yang lazim dikutip; laju sebenarnya berbeda-beda menurut latihan.
  const adj = base.map((b) => b - Math.max(0, age - 30) * 0.3)
  if (v >= adj[3]) return { label: 'Superior', tone: 'brand' }
  if (v >= adj[2]) return { label: 'Very Good', tone: 'brand' }
  if (v >= adj[1]) return { label: 'Good', tone: 'low' }
  if (v >= adj[0]) return { label: 'Fair', tone: 'low' }
  return { label: 'Building Foundation', tone: 'neutral' }
}

const RED_FLAGS = [
  { id: 'faint', label: '😵 Dizziness / near-fainting during exercise' },
  { id: 'chest', label: '💢 Chest pain/pressure during activity' },
  { id: 'palpitation', label: '💓 Abnormal heart palpitations' },
  { id: 'breathless_rest', label: '🫁 Shortness of breath at rest' },
  { id: 'heart_history', label: '🩺 History of heart disease / high blood pressure' },
]

const pillCls = (active: boolean, tone: 'emerald' | 'rose' = 'emerald') =>
  `cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
    active
      ? tone === 'rose'
        ? 'border-rose-600 bg-rose-600 text-white shadow-2xs'
        : 'border-emerald-700 bg-emerald-700 text-white shadow-2xs dark:border-emerald-500 dark:bg-emerald-600'
      : 'border-black/10 bg-slate-100/80 text-slate-700 hover:bg-slate-200/70 dark:border-white/12 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/[0.12]'
  }`

type CoachTab = 'plan' | 'cooper' | 'troubleshoot'

function RunnerCoach() {
  const demo = getDemo()
  const [km, setKm] = useState(0)
  const [min, setMin] = useState(0)
  const [effort, setEffort] = useState<'easy' | 'moderate' | 'hard'>('easy')
  const [age, setAge] = useState(demo.age)
  const [g, setG] = useState<'M' | 'F'>(demo.sex)
  // Honest current ability drives the plan far better than one run's distance.
  const [cont, setCont] = useState<'u1' | 'm1_5' | 'm5_15' | 'm15_30' | 'm30p'>('m5_15')
  const [flags, setFlags] = useState<string[]>([])
  // Cooper goal countdown (generic default — the standard "good" adult mark).
  const [targetM, setTargetM] = useState(2400)
  const [months, setMonths] = useState(6)
  const [coachTab, setCoachTab] = useState<CoachTab>('plan')
  function updAge(v: number) { setAge(v); setDemo({ age: v }) }
  function updSex(v: 'M' | 'F') { setG(v); setDemo({ sex: v }) }

  const hasRunInput = km > 0 && min > 0
  const speedMperMin = hasRunInput ? (km * 1000) / min : 0
  const runPaceSec = hasRunInput ? (min * 60) / km : 0
  const vo2atRun = hasRunInput ? vo2AtPace(speedMperMin) : 0
  const vo2max = hasRunInput && effort ? vo2atRun / EFFORT_FRAC[effort] : 0
  const cat = vo2max > 0 ? vo2Category(vo2max, age, g) : null

  // Velocity at VO₂max → 5K-equivalent pace → Daniels-style zones.
  const vVo2 = vo2max > 3.5 ? (vo2max - 3.5) / 0.2 : 0 // m/min
  // Kecepatan 5 km kira-kira 4% lebih lambat dari vVO2max (Daniels, Daniels'
  // Running Formula) — perkiraan kasar, bukan hasil uji lapangan.
  const pace5kSec = hasRunInput && vVo2 > 0 ? (1000 / vVo2) * 60 * 1.04 : 0
  const zone = (deltaSec: number) => (hasRunInput && pace5kSec > 0 ? fmtPace(pace5kSec + deltaSec) : '—')

  // Level from honest continuous-run ability.
  const level: 0 | 1 | 2 = cont === 'u1' || cont === 'm1_5' ? 0 : cont === 'm5_15' ? 1 : 2
  const canRunCont = level >= 1

  // Cooper goal realism.
  const targetVo2 = cooperVo2(targetM)
  const gainNeeded = vo2max > 0 ? targetVo2 - vo2max : 0
  const monthsNeeded = gainNeeded > 0 ? gainNeeded / 1.2 : 0 // ~1.2 ml/kg/mo aggressive-beginner
  const verdict = vo2max <= 0
    ? { l: 'Run needed for estimate', tone: 'neutral' as const, d: `Target 12-min Cooper ${targetM}m ≈ VO₂max ${targetVo2.toFixed(0)}. Enter your last run above to compare current vs. target capacity.` }
    : gainNeeded <= 0
    ? { l: 'Already achieved', tone: 'brand' as const, d: 'Your estimate is already above the target — focus on maintaining it & sharpening your test pacing.' }
    : monthsNeeded <= months
    ? { l: 'Realistic', tone: 'brand' as const, d: `Needs ~${monthsNeeded.toFixed(1)} months; you have ${months}. Consistency = very doable.` }
    : monthsNeeded <= months * 1.4
    ? { l: 'Challenging (stretch)', tone: 'low' as const, d: `Needs ~${monthsNeeded.toFixed(1)} months vs ${months} available. Doable, but without compromising consistency & recovery.` }
    : { l: 'Very aggressive', tone: 'critical' as const, d: `Needs ~${monthsNeeded.toFixed(1)} months. Chasing ${targetM}m in ${months} months risks injury. A target of ~${Math.round((vo2max + months * 1.2) * 44.73 + 504.9)}m is safer.` }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      {/* Left: Inputs & Screening */}
      <section className="pmd-surface-card space-y-4 p-5 lg:col-span-5">
        <div className="flex items-center gap-2.5 border-b border-black/10 pb-3 dark:border-white/10">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            <IconRun size={17} />
          </span>
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Personal Running Coach</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">VO₂max estimate, pace zones &amp; safe run progression</p>
          </div>
        </div>

        {/* Honest continuous-run ability */}
        <div>
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Continuous easy-run ability</div>
          <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-5">
            {([['u1', '<1 min'], ['m1_5', '1–5m'], ['m5_15', '5–15m'], ['m15_30', '15–30m'], ['m30p', '30+m']] as const).map(([k, l]) => (
              <button
                key={k}
                type="button"
                data-pmd-native="true"
                aria-pressed={cont === k}
                onClick={() => setCont(k)}
                className={`${pillCls(cont === k)} min-h-[38px] text-center`}
              >
                {l}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            Comfortable pace, not a sprint — this sets your weekly volume.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Distance (km)">
            <input className={inputClass} type="number" min={0} step={0.1} value={km || ''} placeholder="e.g. 3" onChange={(e) => setKm(+e.target.value)} />
          </Field>
          <Field label="Time (minutes)">
            <input className={inputClass} type="number" min={0} value={min || ''} placeholder="e.g. 25" onChange={(e) => setMin(+e.target.value)} />
          </Field>
          <Field label="Perceived effort">
            <SearchableSelect className={inputClass} value={effort} onChange={(e) => setEffort(e.target.value as typeof effort)}>
              <option value="easy">Easy (conversational)</option>
              <option value="moderate">Moderate (steady)</option>
              <option value="hard">All-out (maximal)</option>
            </SearchableSelect>
          </Field>
          <Field label="Age / Sex">
            <div className="flex gap-1.5">
              <input className={`${inputClass} w-16`} type="number" min={10} max={100} value={age} onChange={(e) => updAge(+e.target.value)} />
              <SearchableSelect className={inputClass} value={g} onChange={(e) => updSex(e.target.value as 'M' | 'F')}><option value="M">M</option><option value="F">F</option></SearchableSelect>
            </div>
          </Field>
        </div>

        <details className="rounded-xl border border-rose-500/25 bg-rose-50/75 px-3.5 py-2.5 dark:border-rose-400/25 dark:bg-rose-950/25" open={flags.length > 0}>
          <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-bold text-rose-700 dark:text-rose-300">
            <span>Safety Screening ({flags.length} flagged)</span>
            <span aria-hidden className="text-[11px]">{flags.length ? 'Alert' : 'Optional ▾'}</span>
          </summary>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {RED_FLAGS.map((f) => (
              <button
                key={f.id}
                type="button"
                data-pmd-native="true"
                aria-pressed={flags.includes(f.id)}
                onClick={() => setFlags((x) => x.includes(f.id) ? x.filter((y) => y !== f.id) : [...x, f.id])}
                className={pillCls(flags.includes(f.id), 'rose')}
              >
                {f.label}
              </button>
            ))}
          </div>
          {flags.length > 0 && (
            <div className="mt-2.5 rounded-xl bg-white p-3 text-xs leading-relaxed text-rose-700 dark:bg-black/40 dark:text-rose-200">
              <b>Hold off — see a doctor before high-intensity training or the Cooper Test.</b>{' '}
              Dizziness, chest pain, or palpitations need cardiac evaluation first. Limit yourself to brisk walking meantime.
              <div className="mt-1.5"><a href="#/consult" className="font-bold underline">Consult a doctor</a> · <a href="#/hospitals" className="font-bold underline">Nearest facility</a></div>
            </div>
          )}
        </details>
      </section>

      {/* Right: Output Card & Focused Sub-tabs */}
      <div className="space-y-4 lg:col-span-7">
        <section className="rounded-2xl border border-black/10 bg-[#0b1016] p-5 text-white dark:border-white/12">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">Your Estimated VO₂max</div>
              <div className="mt-1 text-3xl font-extrabold tabular-nums text-emerald-400">
                {vo2max > 0 ? vo2max.toFixed(0) : '—'}
                <span className="ml-1.5 text-sm font-semibold text-slate-400">ml/kg/min</span>
              </div>
              <div className="mt-1 text-xs text-slate-400">
                {hasRunInput
                  ? `Run pace ${fmtPace(runPaceSec)}/km · O₂ at pace ${vo2atRun.toFixed(0)}`
                  : 'Enter distance & time from a recent run to calculate VO₂max and pace zones.'}
              </div>
            </div>
            {cat && <Badge tone={cat.tone}>{cat.label}</Badge>}
          </div>

          {hasRunInput && (
            <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
              {effort === 'easy'
                ? 'Because this was an EASY run, true maximal VO₂max is higher than converting pace directly to a Cooper Test. Easy runs are meant to feel relaxed.'
                : effort === 'moderate'
                ? 'Adjusted from moderate effort to an estimated VO₂max. An all-out 12-minute Cooper test gives a direct maximal reading.'
                : 'Calculated from maximal effort — closely reflects a true 12-minute Cooper Test.'}
            </p>
          )}

          {hasRunInput && pace5kSec > 0 && (
            <div className="mt-4 border-t border-white/10 pt-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Personal Pace Zones (min/km)</div>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[
                  ['Recovery', zone(105), 'very easy'],
                  ['Easy / Zone 2', zone(85), '80% of volume'],
                  ['Long run', zone(70), 'endurance'],
                  ['Tempo / Threshold', zone(22), 'comfortably hard'],
                  ['Interval / VO₂max', zone(0), 'raises ceiling'],
                  ['Fast / Strides', zone(-12), '15–20 sec fast'],
                ].map(([l, p, d]) => (
                  <div key={l} className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
                    <div className="text-[10px] font-bold text-slate-400">{l}</div>
                    <div className="mt-0.5 text-base font-extrabold tabular-nums text-emerald-300">{p}</div>
                    <div className="text-[10px] text-slate-400">{d}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="pmd-surface-card space-y-4 p-5">
          <div className="pmd-surface-grouped inline-flex flex-wrap gap-1 p-1" role="tablist" aria-label="Running coach guidance">
            {([
              ['plan', '8-Week Plan'],
              ['cooper', 'Cooper Target'],
              ['troubleshoot', 'Common Complaints'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={coachTab === id}
                data-pmd-native="true"
                onClick={() => setCoachTab(id)}
                className={`min-h-[36px] cursor-pointer rounded-xl px-3.5 text-xs font-bold transition ${
                  coachTab === id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white'
                    : 'bg-transparent text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {coachTab === 'plan' && (
            <div className="space-y-2.5">
              {(level === 0
                ? [
                    { w: 'Week 1–2', d: 'Run-walk: run 1 min / walk 2 min × 8 (3×/week). Focus on pain-free rhythm.' },
                    { w: 'Week 3–4', d: 'Run 2 min / walk 1 min × 8, plus 1 brisk 30-min walking session.' },
                    { w: 'Week 5–6', d: 'Run 5 min / walk 1 min × 5 toward 10–15 min continuous running.' },
                    { w: 'Week 7–8', d: 'Run continuously for 20–25 min at an easy conversational pace.' },
                  ]
                : level === 1
                ? [
                    { w: 'Week 1–2', d: `3× easy runs of 20–30 min at ${zone(85)} pace. Focus on consistency.` },
                    { w: 'Week 3–4', d: 'Extend 1 easy run to 35–40 min and add 4×20 sec strides once weekly.' },
                    { w: 'Week 5–6', d: `Add 1 short tempo session: 2×6 min at ${zone(22)} pace (2 min walk rest).` },
                    { w: 'Week 7–8', d: 'Retest with a paced 12-minute Cooper run to track improvement.' },
                  ]
                : [
                    { w: 'Week 1–2', d: `Base: 3× easy ${zone(85)} (30–40 min) + 1 long run ${zone(70)} (45 min).` },
                    { w: 'Week 3–4', d: `Add quality: 1× tempo 3×8 min @ ${zone(22)} while keeping easy days light.` },
                    { w: 'Week 5–6', d: `VO₂max block: 1× Norwegian 4×4 (@ ${zone(0)} + 3 min jog) + 1 tempo. Long run 60 min.` },
                    { w: 'Week 7–8', d: 'Deload Week 7 (−40%), then Week 8 all-out 12-minute Cooper test.' },
                  ])
                .map((p) => (
                  <div key={p.w} className="pmd-surface-grouped flex items-start gap-3 rounded-xl p-3">
                    <span className="shrink-0 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">{p.w}</span>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{p.d}</p>
                  </div>
                ))}
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {canRunCont
                  ? 'Golden VO₂max ratio: 80% easy running + 20% hard (Norwegian 4×4 & tempo), 2× strength, 7–9h sleep.'
                  : 'Start with run-walk 3×/week — consistency matters far more than speed.'}
              </div>
            </div>
          )}

          {coachTab === 'cooper' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Target distance (m)"><input className={inputClass} type="number" value={targetM} onChange={(e) => setTargetM(+e.target.value)} /></Field>
                <Field label="Time available (months)"><input className={inputClass} type="number" value={months} onChange={(e) => setMonths(+e.target.value)} /></Field>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={verdict.tone}>{verdict.l}</Badge>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Target ≈ VO₂max {targetVo2.toFixed(0)}{vo2max > 0 ? ` · Current ≈ ${vo2max.toFixed(0)}` : ''}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{verdict.d}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {[
                  { m: 'Month 1', d: canRunCont ? 'Build 30-min continuous easy base; strengthen calves & core.' : 'Run-walk 1–2 min intervals toward 10 min continuous.' },
                  { m: 'Month 2', d: '3–4× easy runs + progressive long run + 4×20s strides.' },
                  { m: 'Month 3', d: 'Add 1× weekly tempo + low-pressure 12-min trial #1.' },
                  { m: 'Month 4', d: '1× Norwegian 4×4 + 1× tempo + 2× easy + 1× long + 2× strength.' },
                  { m: 'Month 5', d: 'Cooper-pace intervals (e.g. 6×3 min) with even pacing.' },
                  { m: 'Month 6', d: 'Taper (−40% volume), then official 4-even-lap Cooper test.' },
                ].map((x) => (
                  <div key={x.m} className="pmd-surface-grouped rounded-xl p-2.5 text-xs">
                    <span className="font-bold text-emerald-700 dark:text-emerald-300">{x.m}: </span>
                    <span className="text-slate-600 dark:text-slate-300">{x.d}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {coachTab === 'troubleshoot' && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {[
                { s: 'Calves sore / tight early', d: 'Slow down, warm up 5 min, land midfoot under hips, add calf raises 3×15.' },
                { s: 'Out of breath quickly (300m)', d: 'Started too fast — use the conversational talk test and rhythmic breathing.' },
                { s: 'Dizzy / unsteady (500m)', d: 'Stop intense effort and get checked by a doctor first; limit to brisk walking meantime.' },
                { s: 'Fatigue at short distance', d: 'Aerobic base builds rapidly over 3–4 weeks of consistent 3×/week run-walk.' },
              ].map((x) => (
                <div key={x.s} className="pmd-surface-grouped rounded-xl p-3">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">{x.s}</div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{x.d}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

type PlanSectionTab = 'schedule' | 'coach' | 'technique' | 'longevity'

export function TrainingPlan() {
  const [section, setSection] = useState<PlanSectionTab>('schedule')
  const [goal, setGoal] = useState<Goal>('Longevity (VO₂max + Strength)')
  const [level, setLevel] = useState<Level>('pemula')
  const [days, setDays] = useState(4)
  const [view, setView] = useState<'minggu' | 'bulan' | 'tahun'>('minggu')
  const [selectedDay, setSelectedDay] = useState(0)
  const [vo2Now, setVo2Now] = useState(getDemo().vo2max ?? 0)
  const [cooper, setCooper] = useState(0)
  const [weightKg, setWeightKg] = useState(getDemo().weightKg)

  const week = useMemo(() => buildWeek(goal, level, days), [goal, level, days])
  const vo2FromCooper = cooperVo2(cooper)
  const vo2Target = Math.max(vo2Now + 5, 50)
  const monthsToTarget = Math.max(1, Math.ceil((vo2Target - vo2Now) / 0.5)) // Norwegian 4x4 ≈ +0.5/bln
  // 1,6 g/kg/hari: titik jenuh penambahan massa otot pada meta-analisis Morton
  // dkk. (2018), Br J Sports Med 52(6):376-84.
  const protein = Math.round(weightKg * 1.6)
  const activeDayPlan = week[selectedDay]

  return (
    <div data-pmd-unclamped="true" className="mx-auto w-full max-w-6xl space-y-4 pb-16 text-slate-900 dark:text-white">
      {/* Unified Header + Segmented Navigation (Apple Style) */}
      <header className="pmd-surface-card flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-black/10 bg-emerald-50 text-emerald-700 dark:border-white/12 dark:bg-emerald-500/15 dark:text-emerald-300">
            <IconActivity size={20} />
          </span>
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">AI Training Planner</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {goal} · {level === 'pemula' ? 'Beginner' : level === 'menengah' ? 'Intermediate' : 'Advanced'} · {days} days/wk
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <nav
            role="tablist"
            aria-label="Training planner sections"
            className="pmd-surface-grouped inline-flex max-w-full flex-wrap gap-1 p-1"
          >
            {([
              ['schedule', 'Schedule'],
              ['coach', 'Running Coach'],
              ['technique', 'Technique'],
              ['longevity', 'Longevity'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={section === id}
                data-pmd-native="true"
                onClick={() => setSection(id)}
                className={`min-h-[38px] cursor-pointer whitespace-nowrap rounded-xl px-3.5 text-xs font-bold transition ${
                  section === id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white'
                    : 'bg-transparent text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
          <BatasKlaimKesehatan permukaan="performance.training-plan" />
        </div>
      </header>

      {/* Tab 1: Schedule (Master-Detail 2 Columns) */}
      {section === 'schedule' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          <aside className="pmd-surface-card space-y-4 p-5 lg:col-span-4">
            <div className="space-y-3">
              <Field label="Goal">
                <SearchableSelect className={inputClass} value={goal} onChange={(e) => setGoal(e.target.value as Goal)}>
                  {GOALS.map((g) => <option key={g} value={g}>{g}</option>)}
                </SearchableSelect>
              </Field>
              <div className="grid grid-cols-2 gap-2.5">
                <Field label="Level">
                  <SearchableSelect className={inputClass} value={level} onChange={(e) => setLevel(e.target.value as Level)}>
                    <option value="pemula">Beginner</option>
                    <option value="menengah">Intermediate</option>
                    <option value="lanjut">Advanced</option>
                  </SearchableSelect>
                </Field>
                <Field label="Days / week">
                  <SearchableSelect className={inputClass} value={days} onChange={(e) => setDays(+e.target.value)}>
                    {[2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{d} days</option>)}
                  </SearchableSelect>
                </Field>
              </div>
            </div>

            <div className="pmd-surface-grouped grid grid-cols-3 gap-1 p-1">
              {(['minggu', 'bulan', 'tahun'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  data-pmd-native="true"
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                  className={`min-h-[36px] cursor-pointer rounded-xl text-xs font-bold transition ${
                    view === v
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white'
                      : 'bg-transparent text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {v === 'minggu' ? 'Week' : v === 'bulan' ? 'Month' : 'Year'}
                </button>
              ))}
            </div>

            {view === 'minggu' && (
              <div className="space-y-1.5 border-t border-black/10 pt-3 dark:border-white/10" role="listbox" aria-label="Days of week">
                {DOW.map((d, i) => {
                  const p = week[i]
                  const active = selectedDay === i
                  return (
                    <button
                      key={d}
                      type="button"
                      data-pmd-native="true"
                      role="option"
                      aria-selected={active}
                      onClick={() => setSelectedDay(i)}
                      className={`flex min-h-[42px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 text-left text-xs font-semibold transition ${
                        active
                          ? 'border-emerald-700 bg-emerald-700 text-white shadow-2xs dark:border-emerald-500 dark:bg-emerald-600'
                          : 'border-black/8 bg-slate-50/75 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      <span className="font-bold">{d.slice(0, 3)}</span>
                      <span className={`truncate text-[11px] ${active ? 'text-emerald-50' : 'text-slate-500 dark:text-slate-400'}`}>
                        {p ? p.title : 'Rest day'}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </aside>

          <section className="pmd-surface-card p-5 lg:col-span-8">
            {view === 'minggu' && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3 dark:border-white/10">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {DOW[selectedDay]}
                    </div>
                    <h3 className="mt-0.5 text-lg font-extrabold text-slate-900 dark:text-white">
                      {activeDayPlan ? `${activeDayPlan.emoji} ${activeDayPlan.title}` : 'Rest & Recovery'}
                    </h3>
                  </div>
                  {activeDayPlan ? (
                    <Badge tone="brand">{activeDayPlan.focus}</Badge>
                  ) : (
                    <Badge tone="neutral">Rest</Badge>
                  )}
                </div>

                {activeDayPlan ? (
                  <div className="mt-4 space-y-2.5">
                    {activeDayPlan.items.map((ex) => {
                      const img = techniqueImage(ex.name)
                      return (
                        <div key={ex.name} className="pmd-surface-grouped flex items-start gap-3 rounded-2xl p-3.5">
                          {img && (
                            <img
                              src={img}
                              alt={`Technique: ${ex.name}`}
                              loading="lazy"
                              className="h-14 w-14 shrink-0 rounded-xl border border-black/10 bg-white object-cover dark:border-white/15"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-bold text-slate-900 dark:text-white">{ex.name}</span>
                              <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                                {[ex.sets, ex.dur, ex.dist].filter(Boolean).join(' · ')}
                              </span>
                            </div>
                            {(ex.rest || ex.pace) && (
                              <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-slate-600 dark:text-slate-300">
                                {ex.rest && <span>Rest: {ex.rest}</span>}
                                {ex.pace && <span>{ex.pace}</span>}
                              </div>
                            )}
                            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{ex.cue}</p>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="pmd-surface-grouped mt-4 rounded-2xl p-8 text-center">
                    <div className="text-sm font-bold text-slate-900 dark:text-white">Scheduled Rest Day</div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Muscles and cardiovascular adaptations rebuild on rest days. Focus on 7–9 hours of sleep, hydration, and light walking.
                    </p>
                  </div>
                )}
              </div>
            )}

            {view === 'bulan' && (
              <div>
                <div className="flex items-center gap-2.5 border-b border-black/10 pb-3 dark:border-white/10">
                  <IconTimer size={18} className="text-emerald-700 dark:text-emerald-400" />
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">4-Week Mesocycle</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Progressive overload + deload — consistency beats intensity</p>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[
                    { w: 'Week 1', pct: '100%', desc: 'Base volume per the weekly schedule. Log all loads/pace (baseline).', tone: 'brand' as const },
                    { w: 'Week 2', pct: '+5–10%', desc: 'Progression: add ONE variable — load, reps, OR duration.', tone: 'brand' as const },
                    { w: 'Week 3', pct: '+10–15%', desc: 'Peak overload week. Prioritize 7–9 hours sleep and protein.', tone: 'low' as const },
                    { w: 'Week 4', pct: '−40%', desc: 'Deload: cut volume and keep intensity comfortable for recovery.', tone: 'neutral' as const },
                  ].map((m) => (
                    <div key={m.w} className="pmd-surface-grouped rounded-2xl p-4">
                      <div className="flex items-center justify-between gap-2">
                        <Badge tone={m.tone}>{m.w}</Badge>
                        <span className="text-sm font-extrabold text-slate-900 dark:text-white">{m.pct} volume</span>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{m.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {view === 'tahun' && (
              <div>
                <div className="flex items-center gap-2.5 border-b border-black/10 pb-3 dark:border-white/10">
                  <IconChartUp size={18} className="text-emerald-700 dark:text-emerald-400" />
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">12-Month Macrocycle</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Year-round periodization toward a sustainable peak</p>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[
                    { p: 'Month 1–3 · Base', desc: 'Aerobic foundation (Zone 2 dominant) + basic technique & strength. ACWR stable at 0.9–1.1.' },
                    { p: 'Month 4–6 · Build', desc: 'Add intensity: Norwegian 4×4, tempo, progressive gym overload. VO₂max rises.' },
                    { p: 'Month 7–9 · Peak', desc: 'Specific race/test sessions, then taper 2 weeks before testing.' },
                    { p: 'Month 10 · Test / Race', desc: 'Compare Cooper Test or key benchmark against Month 1 baseline.' },
                    { p: 'Month 11–12 · Transition', desc: 'Active recovery, cross-training sports, and next-year planning.' },
                  ].map((m) => (
                    <div key={m.p} className="pmd-surface-grouped rounded-2xl p-4">
                      <div className="text-sm font-extrabold text-emerald-700 dark:text-emerald-300">{m.p}</div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{m.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Tab 2: Personal Running Coach */}
      {section === 'coach' && <RunnerCoach />}

      {/* Tab 3: Movement Technique Videos (Compact 4-Column Gallery) */}
      {section === 'technique' && (
        <section className="pmd-surface-card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3 dark:border-white/10">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Movement Technique Videos</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Form cues before loading heavy sets or running sessions</p>
            </div>
            <div className="flex items-center gap-3 text-xs font-bold">
              <a href="#/fitness-test" className="text-emerald-700 hover:underline dark:text-emerald-300">Physical Test →</a>
              <a href="#/logs" className="text-emerald-700 hover:underline dark:text-emerald-300">Logs &amp; Stats →</a>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {TECHNIQUE_VIDEOS.map((v) => (
              <div key={v.label} className="pmd-surface-grouped overflow-hidden rounded-2xl">
                <video src={v.url} autoPlay muted loop playsInline preload="metadata" className="aspect-square w-full object-cover" />
                <div className="p-3">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white">{v.label}</div>
                  <div className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">{v.cue}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tab 4: Your Longevity Panel + Music */}
      {section === 'longevity' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          <section className="pmd-surface-card space-y-4 p-5 lg:col-span-5">
            <div className="flex items-center gap-2.5 border-b border-black/10 pb-3 dark:border-white/10">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                <IconHeart size={17} />
              </span>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Your Longevity Panel</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">VO₂max, strength &amp; metabolic reserve</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
              <Field label={<>VO₂max (watch/test)<PrefillBadge show={hasHealth('vo2max')} /></>}>
                <input className={inputClass} type="number" min={0} value={vo2Now || ''} placeholder="e.g. 40" onChange={(e) => setVo2Now(+e.target.value)} onBlur={() => pushBiometrics({ vo2max: vo2Now })} />
              </Field>
              <Field label="Cooper 12-min ALL-OUT (m)">
                <input className={inputClass} type="number" value={cooper || ''} placeholder="e.g. 2200" onChange={(e) => setCooper(+e.target.value)} />
              </Field>
              <Field label="Weight (kg)">
                <input className={inputClass} type="number" value={weightKg || ''} placeholder="e.g. 70" onChange={(e) => { setWeightKg(+e.target.value); setDemo({ weightKg: +e.target.value }) }} />
              </Field>
            </div>

            <div className="rounded-xl border border-amber-500/20 bg-amber-50/75 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-400/25 dark:bg-amber-950/30 dark:text-amber-200">
              Cooper Test = run <b>as hard as possible for 12 minutes</b>. For regular easy runs, use the <b>Running Coach</b> tab.
            </div>

            <div className="rounded-2xl bg-[#0b1016] p-4 text-white">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">VO₂max Cooper</div>
                  <div className="text-2xl font-extrabold tabular-nums text-emerald-400">{cooper > 600 ? vo2FromCooper.toFixed(1) : '—'}</div>
                  <div className="text-[11px] text-slate-400">
                    {cooper > 600 && cooper < 1600 && vo2Now - vo2FromCooper > 8 ? 'Far below watch VO₂max' : '(distance − 504.9) ÷ 44.73'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Realistic target</div>
                  <div className="text-2xl font-extrabold tabular-nums text-amber-300">{vo2Now > 0 ? vo2Target : '—'}</div>
                  <div className="text-[11px] text-slate-400">{vo2Now > 0 ? `±${monthsToTarget} mo w/ 4×4` : 'Fill in your VO₂max'}</div>
                </div>
              </div>
              <div className="relative mt-3 h-2 overflow-hidden rounded-full bg-white/15">
                <div className="absolute inset-y-0 left-0 rounded-full bg-emerald-400" style={{ width: `${vo2Target > 0 ? Math.min(100, (vo2Now / vo2Target) * 100) : 0}%` }} />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                2× Norwegian 4×4 + 3× Zone 2 + 2× strength weekly. Every +1 MET (~3.5 ml/kg/min) is linked with ~12–17% lower mortality risk.
              </p>
            </div>

            <div className="pmd-surface-grouped flex flex-wrap items-center justify-between gap-2 rounded-xl p-3.5">
              <span className="text-xs font-bold text-slate-900 dark:text-white">Workout Music</span>
              <div className="flex gap-2">
                <a data-pmd-native="true" href="https://open.spotify.com/genre/workout" target="_blank" rel="noreferrer" className="rounded-full bg-[#1DB954] px-3.5 py-1.5 text-xs font-bold text-white transition hover:opacity-90">Spotify</a>
                <a data-pmd-native="true" href="https://music.apple.com/us/room/6451822724" target="_blank" rel="noreferrer" className="rounded-full bg-neutral-900 px-3.5 py-1.5 text-xs font-bold text-white transition hover:opacity-90 dark:bg-white/15">Apple Music</a>
              </div>
            </div>
          </section>

          <section className="pmd-surface-card space-y-3 p-5 lg:col-span-7">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">6 Core Longevity Pillars</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                { t: 'Grip Strength', d: 'Dead hang 3×max + farmer carry 2×/wk (target 60s+ hang). Strong mortality predictor (PURE study).' },
                { t: 'Leg Strength', d: 'Squat/sit-to-stand 30s ≥ 25× — preserves mobility and prevents falls with age.' },
                { t: 'Muscle Mass', d: `Target ~${protein} g/day protein (1.6 g/kg) + progressive resistance 3×/week.` },
                { t: 'Glucose & Insulin', d: '10–15 min post-meal walks, regular Zone 2, and consistent 7–9h sleep.' },
                { t: 'Balance & Function', d: 'One-leg stand ≥ 30s, sitting-rising test score 8+, gait speed ≥ 1.0 m/s.' },
                { t: 'Mental & Stress', d: '10 min daily breathwork/meditation + journal to keep cortisol recovery balanced.' },
              ].map((x) => (
                <div key={x.t} className="pmd-surface-grouped rounded-2xl p-3.5">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">{x.t}</div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{x.d}</p>
                </div>
              ))}
            </div>
            <div className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              References: Mandsager 2018 (JAMA), Helgerud 2007 (4×4), PURE Study, Rikli &amp; Jones Functional Fitness.
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

export default TrainingPlan
