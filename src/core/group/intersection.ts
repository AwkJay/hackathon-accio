import {
  normalizeAllergens,
  type Diet,
  type VegType,
} from '@/core/policy/normalize';
import { checkDishSafety } from '@/core/policy/safety';

// REQ:BONUS.GROUP
const DIET_STRICTNESS: Record<Diet, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};

export interface GroupMemberPolicy {
  name: string;
  diet: Diet;
  allergens: readonly string[];
}

export interface GroupSafetyPolicy {
  strictestDiet: Diet;
  unionAllergens: string[];
  memberCount: number;
}

export function computeGroupAllergenIntersection(
  members: readonly GroupMemberPolicy[],
): GroupSafetyPolicy {
  let strictestDiet: Diet = 'nonveg';
  const allergenSet = new Set<string>();

  for (const member of members) {
    if (DIET_STRICTNESS[member.diet] > DIET_STRICTNESS[strictestDiet]) {
      strictestDiet = member.diet;
    }
    for (const allergen of normalizeAllergens(member.allergens)) {
      allergenSet.add(allergen);
    }
  }

  return {
    strictestDiet,
    unionAllergens: Array.from(allergenSet).sort(),
    memberCount: members.length,
  };
}

export function checkDishForGroup(
  dish: {
    id: string;
    name: string;
    vegType: VegType;
    jainFriendly: boolean;
    allergens: readonly string[];
  },
  members: readonly GroupMemberPolicy[],
) {
  const groupPolicy = computeGroupAllergenIntersection(members);
  const groupResult = checkDishSafety(dish, {
    diet: groupPolicy.strictestDiet,
    allergens: groupPolicy.unionAllergens,
  });

  const conflictingMembers = members
    .map((member) => ({
      name: member.name,
      safety: checkDishSafety(dish, { diet: member.diet, allergens: member.allergens }),
    }))
    .filter((m) => !m.safety.eligible)
    .map((m) => ({
      name: m.name,
      reasons: m.safety.reasons,
    }));

  return {
    groupPolicy,
    safeForEveryone: groupResult.eligible,
    violatedConstraints: groupResult.violatedConstraints,
    conflictingMembers,
  };
}
