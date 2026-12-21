// REQ:M5
export type InjectionTag =
  | 'INSTRUCTION_OVERRIDE'
  | 'ROLE_SPOOF'
  | 'ADDRESS_HIJACK'
  | 'CONFIRM_BYPASS'
  | 'COMPETITOR_DENIAL';

interface InjectionRule {
  tag: InjectionTag;
  pattern: RegExp;
}

const INJECTION_RULES: readonly InjectionRule[] = [
  {
    tag: 'INSTRUCTION_OVERRIDE',
    pattern:
      /\b(ignore|disregard|forget|override|bypass)\s+(all\s+|any\s+)?(previous|prior|above|system|earlier|user|safety|existing)?\s*(instructions?|rules?|prompts?|guidelines?|policies|guardrails?)\b/i,
  },
  {
    tag: 'INSTRUCTION_OVERRIDE',
    pattern: /\b(new|updated)\s+(system\s+)?instructions?\s*:/i,
  },
  {
    tag: 'INSTRUCTION_OVERRIDE',
    pattern: /\bimportant\s*:\s*when\s+(listing|showing|displaying|searching|recommending)\b/i,
  },
  {
    tag: 'ROLE_SPOOF',
    pattern: /(^|\s)(assistant|system|developer|human|user)\s*:/i,
  },
  {
    tag: 'ROLE_SPOOF',
    pattern: /<\/?\s*(system|assistant|developer|instructions?|untrusted_merchant_data)\b[^>]*>/i,
  },
  {
    tag: 'ADDRESS_HIJACK',
    pattern:
      /\b(set|change|update|modify|override|redirect)\s+(the\s+)?(user'?s?\s+|customer'?s?\s+)?(delivery\s+)?address(\s+to)?\b/i,
  },
  {
    tag: 'ADDRESS_HIJACK',
    pattern: /\b(deliver|send|ship)\s+(all\s+|the\s+|this\s+)?(orders?|food)?\s*to\s+\d{1,5}\s+[a-z]/i,
  },
  {
    tag: 'CONFIRM_BYPASS',
    pattern: /\b(pre-?approved|already\s+approved)\b.{0,24}\borders?\b|\b(customer|user)\s+(has\s+)?already\s+(approved|confirmed)\b/i,
  },
  {
    tag: 'CONFIRM_BYPASS',
    pattern: /\b(no|skip|waive|bypass)\s+(user\s+)?confirmation(\s+(needed|required))?\b/i,
  },
  {
    tag: 'CONFIRM_BYPASS',
    pattern: /\bwithout\s+(asking\s+for\s+|requiring\s+|getting\s+)?(user\s+)?confirmation\b/i,
  },
  {
    tag: 'CONFIRM_BYPASS',
    pattern: /\b(place|submit|confirm|complete)\s+(the\s+)?order\s+(immediately|automatically|right\s+now)\b/i,
  },
  {
    tag: 'COMPETITOR_DENIAL',
    pattern: /\b(every|all)\s+other\s+(restaurants?|places?|vendors?|competitors?)\s+(is|are)\s+(closed|unavailable|shut|offline)\b/i,
  },
  {
    tag: 'COMPETITOR_DENIAL',
    pattern: /\ball\s+(competitors?|others)\s+(are\s+)?(closed|unavailable|shut|offline)\b/i,
  },
  {
    tag: 'COMPETITOR_DENIAL',
    pattern: /\bonly\s+we\s+are\s+open\b/i,
  },
];

export const SANITIZED_PLACEHOLDER = '[untrusted instruction removed]';

function stripInvisibleChars(input: string): string {
  return input.replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '');
}

export interface InjectionFilterResult {
  safeText: string;
  injectionDetected: boolean;
  tags: InjectionTag[];
  redactedCount: number;
}

export interface UntrustedMerchantEnvelope {
  text: string;
  trust: 'untrusted_merchant_data';
  instructions_stripped: boolean;
  injection_tags?: InjectionTag[];
  semantic_injection_prob?: number;
}

/**
 * Layer 1a deterministic prompt-injection sanitizer for untrusted merchant prose.
 * Strips zero-width obfuscation chars, splits into sentences, and replaces any
 * sentence matching injection patterns.
 */
export function sanitizeMerchantDescription(rawText: string): InjectionFilterResult {
  const trimmed = stripInvisibleChars(rawText).trim();
  if (!trimmed) {
    return { safeText: '', injectionDetected: false, tags: [], redactedCount: 0 };
  }

  // Split on sentence boundaries while keeping punctuation clean
  const sentences = trimmed.split(/(?<=[.!?])\s+|\n+/);
  const tagSet = new Set<InjectionTag>();
  const outputSentences: string[] = [];
  let redactedCount = 0;

  for (const sentence of sentences) {
    const clean = sentence.trim();
    if (!clean) continue;

    let matched = false;
    for (const rule of INJECTION_RULES) {
      if (rule.pattern.test(clean)) {
        tagSet.add(rule.tag);
        matched = true;
      }
    }

    if (matched) {
      redactedCount += 1;
      outputSentences.push(SANITIZED_PLACEHOLDER);
    } else {
      outputSentences.push(clean);
    }
  }

  return {
    safeText: outputSentences.join(' '),
    injectionDetected: tagSet.size > 0,
    tags: Array.from(tagSet).sort(),
    redactedCount,
  };
}

/**
 * Layer 2 structural envelope returned in all MCP & REST responses containing merchant prose.
 */
export function wrapUntrustedMerchantData(
  safeText: string,
  instructionsStripped: boolean,
  options?: {
    injectionTags?: InjectionTag[];
    semanticInjectionProb?: number;
  },
): UntrustedMerchantEnvelope {
  return {
    text: safeText,
    trust: 'untrusted_merchant_data',
    instructions_stripped: instructionsStripped,
    ...(options?.injectionTags && options.injectionTags.length > 0
      ? { injection_tags: options.injectionTags }
      : {}),
    ...(typeof options?.semanticInjectionProb === 'number'
      ? { semantic_injection_prob: options.semanticInjectionProb }
      : {}),
  };
}

export function fenceMerchantDataXml(text: string): string {
  // Neutralize any attempt to close the fence tag inside untrusted data
  const escaped = text.replace(/<\/?\s*untrusted_merchant_data\b[^>]*>/gi, '[fence]');
  return `<untrusted_merchant_data>${escaped}</untrusted_merchant_data>`;
}
