/* Sanity tests for the calorie engine.
   Run: node test-calories.js
   ---
   Reference numbers (NET calories, matching Strava / Apple Fitness conventions).
   All from ACSM equations and published MET tables.
   Cross-check independently:
     - Strava formula: kcal ≈ MET_net · kg · hours
     - Run 10 km/h, 70 kg, 30 min: ACSM gives VO2 = 36.8 ml/kg/min,
       net = 33.3 → 350 kcal/30min  ✓
     - Walk 5 km/h, 70 kg, 30 min: VO2 = 11.8, net = 8.3 → 87 kcal  ✓
     - Cycle 22 km/h, 70 kg, 1 h:  MET=8.0, (8-1)·70·1 = 490 kcal     ✓
*/

// Mock browser globals so we can require() utils.js
global.window = global;
global.document = {};

// Read & eval utils.js (it's an IIFE that assigns to const Utils)
const fs = require('fs');
const vm = require('vm');
let utilsCode = fs.readFileSync(__dirname + '/js/utils.js', 'utf8');
// utils.js declares `const Utils = (() => { ... })();` which is block-scoped.
// Append an assignment to expose it on the VM context.
utilsCode += '\nthis.Utils = Utils;';
const ctx = { console };
vm.createContext(ctx);
vm.runInContext(utilsCode, ctx);
const Utils = ctx.Utils;

const tests = [
  // [label, args, expectedKcalRange (NET)]
  ['Walk 5km/h flat, 30min, 70kg',
    { activity: 'walk', distanceMeters: 2500, durationSec: 1800, weightKg: 70 },
    [80, 100]   // ACSM net ≈ 87
  ],
  ['Walk 6km/h flat, 60min, 70kg',
    { activity: 'walk', distanceMeters: 6000, durationSec: 3600, weightKg: 70 },
    [190, 230]  // ACSM net ≈ 210
  ],
  ['Run 10km/h flat, 30min, 70kg',
    { activity: 'run', distanceMeters: 5000, durationSec: 1800, weightKg: 70 },
    [320, 380]  // ACSM net ≈ 350 (matches Strava)
  ],
  ['Run 12km/h flat, 30min, 70kg',
    { activity: 'run', distanceMeters: 6000, durationSec: 1800, weightKg: 70 },
    [390, 450]  // ACSM net ≈ 420
  ],
  ['Run 8km/h with 100m climb in 5km, 70kg',
    { activity: 'run', distanceMeters: 5000, durationSec: 2250, weightKg: 70, elevGainM: 100 },
    [410, 480]  // base ~325 + 75 climb + grade boost
  ],
  ['Cycle 22km/h flat, 60min, 70kg',
    { activity: 'cycle', distanceMeters: 22000, durationSec: 3600, weightKg: 70 },
    [460, 520]  // (MET 8 - 1) × 70 = 490
  ],
  ['Cycle 30km/h flat, 60min, 80kg (heavier rider)',
    { activity: 'cycle', distanceMeters: 30000, durationSec: 3600, weightKg: 80 },
    [840, 920]  // (MET 12 - 1) × 80 = 880
  ],
  ['Walk 5km/h, 30min, 90kg (heavier walker)',
    { activity: 'walk', distanceMeters: 2500, durationSec: 1800, weightKg: 90 },
    [105, 125]  // scales linearly w/ weight: 87 × 90/70 ≈ 112
  ],
  ['Sprint 18km/h, 10min, 70kg',
    { activity: 'run', distanceMeters: 3000, durationSec: 600, weightKg: 70 },
    [200, 250]  // VO2 ≈ 60 ml/kg/min net 56.5 → 197 kcal/10min
  ],
  ['Stationary (no movement)',
    { activity: 'walk', distanceMeters: 0, durationSec: 600, weightKg: 70 },
    [0, 1]       // should be 0 — guard against negatives
  ],
];

let pass = 0, fail = 0;
for (const [label, args, [lo, hi]] of tests) {
  const kcal = Utils.calculateCalories(args);
  const ok = kcal >= lo && kcal <= hi;
  console.log(
    (ok ? '  PASS  ' : '  FAIL  ') +
    label.padEnd(56) +
    `→ ${kcal.toFixed(0)} kcal  (expected ${lo}–${hi})`
  );
  if (ok) pass++; else fail++;
}

console.log('\nBMR sanity:');
const bmr = Utils.calcBMR({ weightKg: 70, heightCm: 175, age: 25, gender: 'male' });
console.log(`  70kg/175cm/25y/M  → BMR ${bmr.toFixed(0)} kcal/day  (expected ~1650-1700)`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
