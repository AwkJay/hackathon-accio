// REQ:M2
// REQ:M3
// REQ:M5
export type ErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'RESTAURANT_CLOSED'
  | 'CITY_MISMATCH'
  | 'ALLERGEN_BLOCKED'
  | 'DIET_BLOCKED'
  | 'DIFFERENT_RESTAURANT'
  | 'EMPTY_CART'
  | 'CONFIRMATION_REQUIRED'
  | 'CONFIRMATION_INVALID'
  | 'CONFIRMATION_EXPIRED'
  | 'CONFIRMATION_ALREADY_USED'
  | 'CART_MODIFIED_AFTER_PREVIEW'
  | 'HIGH_VALUE_CONFIRMATION_REQUIRED'
  | 'CANNOT_CANCEL'
  | 'VALIDATION_ERROR'
  | 'RATE_LIMITED'
  | 'CONFLICT'
  | 'INTERNAL_ERROR';

export interface SafeAlternative {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  city: string;
  price_inr: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  prep_minutes: number;
  rating: number;
  reason?: string;
}

export interface DomainErrorOptions {
  code: ErrorCode;
  httpStatus: number;
  message: string;
  details?: Record<string, unknown>;
  violatedConstraints?: string[];
  safeAlternatives?: SafeAlternative[];
}

export class DomainError extends Error {
  public readonly code: ErrorCode;
  public readonly httpStatus: number;
  public readonly details?: Record<string, unknown>;
  public readonly violatedConstraints: string[];
  public readonly safeAlternatives: SafeAlternative[];

  constructor(options: DomainErrorOptions) {
    super(options.message);
    this.name = 'DomainError';
    this.code = options.code;
    this.httpStatus = options.httpStatus;
    this.details = options.details;
    this.violatedConstraints = options.violatedConstraints ?? [];
    this.safeAlternatives = options.safeAlternatives ?? [];
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
        ...(this.violatedConstraints.length > 0
          ? { violated_constraints: this.violatedConstraints }
          : {}),
        ...(this.safeAlternatives.length > 0
          ? { safe_alternatives: this.safeAlternatives }
          : {}),
      },
    };
  }
}

export function isDomainError(err: unknown): err is DomainError {
  return err instanceof DomainError;
}
