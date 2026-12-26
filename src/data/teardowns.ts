export interface CoreLoopTeardown {
  id: string; // matches WatchlistGame.slug
  name: string;
  subgenre: string;
  coreLoop: string[];
  retentionHook: string;
  monetizationMix: string;
  adAngle: string;
  marketTakeaway: string;
}

export const CORE_LOOP_TEARDOWNS: CoreLoopTeardown[] = [
  {
    id: 'hashi-bridges',
    name: 'Hashi: Bridges',
    subgenre: 'Hashiwo Kakero · Pure Logic',
    coreLoop: [
      'Pick a numbered island grid by difficulty tier',
      'Draw 1–2 bridges between islands without crossings',
      'Validate every island count & single connected network',
      'Complete puzzle volume & unlock next pack',
    ],
    retentionHook:
      'Pure deductive satisfaction with weekly free bonus puzzles and zero-guess logic integrity.',
    monetizationMix:
      'Premium level-pack IAP ($0.99–$3.99) with almost no aggressive ad spam; small free starter pool limits casual funnel.',
    adAngle:
      'Minimal paid UA; relies mostly on organic ASO ("Hashi", "Bridges puzzle") and Conceptis brand loyalty.',
    marketTakeaway:
      'Direct validation that players love Hashi logic (4.85★) but hate running out of free puzzles after 30 minutes — massive gap for a modern free-to-play Hashi with generous onboarding, crisp visual polish, and daily streak progression.',
  },
  {
    id: 'picture-cross',
    name: 'Picture Cross',
    subgenre: 'Nonogram · Reveal Logic Grid',
    coreLoop: [
      'Read row/column number clues on a themed grid',
      'Fill tiles & mark X spaces using logic deduction',
      'Reveal hidden pixel-art illustration on completion',
      'Collect pack trophies & advance through themed worlds',
    ],
    retentionHook:
      'Curiosity-driven picture reveal + collectible themed puzzle packs (50+ packs) and seasonal challenge boards.',
    monetizationMix:
      'Hybrid IAA + IAP ($0.99–$19.99): rewarded hints, remove-ads bundle, and coin packs for extra puzzle unlocks.',
    adAngle:
      'Satisfying time-lapse pixel art reveals ("Can you solve the hidden picture?") and relaxing brain-training hooks.',
    marketTakeaway:
      'Giving pure logic puzzles a visual reveal or themed chapter reward dramatically boosts D7 retention compared to abstract bare grids.',
  },
  {
    id: 'nonogram-com',
    name: 'Nonogram.com',
    subgenre: 'Nonogram · Minimalist Logic Grid',
    coreLoop: [
      'Pick a grid difficulty (Easy 5×5 to Expert 15×15) or Daily Challenge',
      'Toggle Fill vs. X-mark mode with 3-heart mistake protection',
      'Auto-cross completed rows/columns for fast logical flow',
      'Reveal minimalist icon & collect monthly event postcards',
    ],
    retentionHook:
      'Clean distraction-free UX, Daily Challenge calendar trophies, and recurring seasonal postcard events that reward short daily habits.',
    monetizationMix:
      'Ad-supported (interstitials + rewarded revives/hints) with clean Remove Ads IAP ($3.99–$14.99).',
    adAngle:
      'Crisp, uncluttered grid-solving demos targeting brain-health & "relaxing logic puzzle" audiences on Meta and Google.',
    marketTakeaway:
      'Auto-assist ergonomics (auto-crossing finished lines, instant mistake feedback, clear visual hierarchy) make classic logic puzzles approachable to mass-market mobile players.',
  },
  {
    id: 'flow-free',
    name: 'Flow Free',
    subgenre: 'Path / Line Connection',
    coreLoop: [
      'Select board size (5×5 up to 14×14) inside a pack',
      'Drag colored pipes to connect matching dots',
      'Fill 100% of grid cells without overlapping paths',
      'Earn Perfect star & chase unbroken Daily Puzzle streak',
    ],
    retentionHook:
      'Ultra-fast 15–45s session cadence, 2,500+ free levels, and a legendary Daily Streak counter that drives years-long habit.',
    monetizationMix:
      'Light banners/interstitials + fair Remove Ads & hint/pack IAP ($0.99–$19.99); high goodwill keeps rating near 4.78★.',
    adAngle:
      'Instant-readability gameplay clips showing clean path-drawing satisfaction and near-miss grid traps.',
    marketTakeaway:
      'Tactile drag-to-connect feel + zero-friction first 10 seconds + visible Daily Streak calendar is the gold standard blueprint for connection puzzle retention.',
  },
  {
    id: 'block-blast',
    name: 'Block Blast!',
    subgenre: '8×8 Block Placement · Arcade Logic',
    coreLoop: [
      'Place 3 polyomino block shapes onto an 8×8 grid',
      'Clear full rows/columns to trigger combo multipliers',
      'Manage board space to survive & beat high score',
      'Chain Adventure Mode chapters or retry Classic instantly',
    ],
    retentionHook:
      'Juicy combo feedback (haptics + escalating audio), offline playability, and "one more try" near-miss score chasing.',
    monetizationMix:
      'IAA-dominant (interstitials between runs + rewarded revives) supplemented by light IAP ($4.99–$49.99).',
    adAngle:
      'High-contrast "IQ test / Fail on obvious last piece" clips and hyper-satisfying multi-line combo clears on Meta & TikTok.',
    marketTakeaway:
      'Micro-juice (snappy drag magnetism, combo streaks, crisp sound effects) turns a simple grid mechanic into a 1B+ install habit — never under-invest in core move feel.',
  },
  {
    id: 'royal-match',
    name: 'Royal Match',
    subgenre: 'Match-3 · LiveOps Benchmark',
    coreLoop: [
      'Spend a life to enter a handcrafted obstacle level',
      'Create power-up combos to clear targets within move limit',
      'Win coins + stars to renovate King Robert’s castle rooms',
      'Chain win-streak boosters (Super Light Ball) into LiveOps events',
    ],
    retentionHook:
      'Loss-aversion win-streak buffs, non-stop overlapping LiveOps events (Lava Quest, Team Battle), and zero forced ads.',
    monetizationMix:
      '100% IAP-driven ($0.49–$99.99): extra-moves conversion when 1 move short, Royal Pass, and tiered event bundles.',
    adAngle:
      'Dramatic "Save the King!" rescue mini-game hooks running persistently for 30+ days across Meta, TikTok, and AppLovin.',
    marketTakeaway:
      'Even for an indie logic puzzle, win-streak momentum rewards and zero-forced-ad early sessions teach players to value boosters before ever seeing a paywall.',
  },
];
