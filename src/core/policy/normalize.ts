// REQ:M1
// REQ:M5
export const CITIES = [
  'Bengaluru',
  'Chennai',
  'Delhi',
  'Hyderabad',
  'Mumbai',
  'Pune',
] as const;

export type City = (typeof CITIES)[number];

export const DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type Diet = (typeof DIETS)[number];

export const VEG_TYPES = ['veg', 'egg', 'nonveg'] as const;
export type VegType = (typeof VEG_TYPES)[number];

export const CANONICAL_ALLERGENS = [
  'dairy',
  'egg',
  'gluten',
  'peanut',
  'shellfish',
  'soy',
  'tree_nut',
] as const;
export type CanonicalAllergen = (typeof CANONICAL_ALLERGENS)[number];

const CITY_ALIASES: Record<string, City> = {
  bengaluru: 'Bengaluru',
  bangalore: 'Bengaluru',
  blr: 'Bengaluru',
  chennai: 'Chennai',
  madras: 'Chennai',
  delhi: 'Delhi',
  'new delhi': 'Delhi',
  ncr: 'Delhi',
  hyderabad: 'Hyderabad',
  hyd: 'Hyderabad',
  mumbai: 'Mumbai',
  bombay: 'Mumbai',
  pune: 'Pune',
  poona: 'Pune',
};

const DIET_ALIASES: Record<string, Diet> = {
  veg: 'veg',
  vegetarian: 'veg',
  'pure veg': 'veg',
  pure_veg: 'veg',
  jain: 'jain',
  'jain-friendly': 'jain',
  'jain friendly': 'jain',
  eggetarian: 'eggetarian',
  eggitarian: 'eggetarian',
  egg: 'eggetarian',
  'ovo-vegetarian': 'eggetarian',
  ovo_vegetarian: 'eggetarian',
  nonveg: 'nonveg',
  'non-veg': 'nonveg',
  non_veg: 'nonveg',
  'non veg': 'nonveg',
  'non-vegetarian': 'nonveg',
  nonvegetarian: 'nonveg',
};

const ALLERGEN_ALIASES: Record<string, string[]> = {
  peanut: ['peanut'],
  peanuts: ['peanut'],
  groundnut: ['peanut'],
  groundnuts: ['peanut'],
  moongfali: ['peanut'],
  moongphali: ['peanut'],
  mungfali: ['peanut'],
  singdana: ['peanut'],
  tree_nut: ['tree_nut'],
  'tree nut': ['tree_nut'],
  'tree nuts': ['tree_nut'],
  'tree-nut': ['tree_nut'],
  'tree-nuts': ['tree_nut'],
  treenut: ['tree_nut'],
  treenuts: ['tree_nut'],
  cashew: ['tree_nut'],
  cashews: ['tree_nut'],
  kaju: ['tree_nut'],
  almond: ['tree_nut'],
  almonds: ['tree_nut'],
  badam: ['tree_nut'],
  pista: ['tree_nut'],
  pistachio: ['tree_nut'],
  pistachios: ['tree_nut'],
  walnut: ['tree_nut'],
  walnuts: ['tree_nut'],
  akhrot: ['tree_nut'],
  // Generic "nuts" fails safe by expanding to both peanut and tree_nut
  nut: ['peanut', 'tree_nut'],
  nuts: ['peanut', 'tree_nut'],
  dairy: ['dairy'],
  milk: ['dairy'],
  doodh: ['dairy'],
  dudh: ['dairy'],
  lactose: ['dairy'],
  paneer: ['dairy'],
  cheese: ['dairy'],
  butter: ['dairy'],
  ghee: ['dairy'],
  malai: ['dairy'],
  curd: ['dairy'],
  dahi: ['dairy'],
  gluten: ['gluten'],
  wheat: ['gluten'],
  gehu: ['gluten'],
  maida: ['gluten'],
  atta: ['gluten'],
  egg: ['egg'],
  eggs: ['egg'],
  anda: ['egg'],
  ande: ['egg'],
  soy: ['soy'],
  soya: ['soy'],
  'soya sauce': ['soy'],
  'soy sauce': ['soy'],
  tofu: ['soy'],
  soybean: ['soy'],
  soybeans: ['soy'],
  shellfish: ['shellfish'],
  'shell fish': ['shellfish'],
  'shell-fish': ['shellfish'],
  prawn: ['shellfish'],
  prawns: ['shellfish'],
  jhinga: ['shellfish'],
  jheenga: ['shellfish'],
  shrimp: ['shellfish'],
  crab: ['shellfish'],
  kekda: ['shellfish'],
  lobster: ['shellfish'],
};

export function normalizeCity(input: string): City | null {
  const key = input.trim().toLowerCase().replace(/\s+/g, ' ');
  return CITY_ALIASES[key] ?? null;
}

export function normalizeDiet(input: string): Diet | null {
  const key = input.trim().toLowerCase().replace(/\s+/g, ' ');
  return DIET_ALIASES[key] ?? null;
}

export function normalizeAllergen(input: string): string[] {
  const key = input.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!key) return [];
  const mapped = ALLERGEN_ALIASES[key];
  if (mapped) return [...mapped];
  // Preserve unknown allergens lowercase so checks fail safe instead of dropping them
  return [key];
}

export function normalizeAllergens(inputs: readonly string[]): string[] {
  const set = new Set<string>();
  for (const raw of inputs) {
    for (const norm of normalizeAllergen(raw)) {
      set.add(norm);
    }
  }
  return Array.from(set).sort();
}

export function normalizeBudget(input: unknown, fallback = 500): number {
  if (input === undefined || input === null || input === '') return fallback;
  const num = typeof input === 'string' ? Number(input.trim()) : Number(input);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.min(100000, Math.round(num));
}
