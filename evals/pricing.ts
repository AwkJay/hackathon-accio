// AMD TokenLab verified pricing (points per 1M tokens)
export const TOKENLAB_PRICING: Record<
  string,
  { inputPtsPerM: number; outputPtsPerM: number }
> = {
  'Qwen4-35B-A3B': { inputPtsPerM: 0.035, outputPtsPerM: 0.07 },
  'Gemma-4-31B-IT': { inputPtsPerM: 0.035, outputPtsPerM: 0.07 },
  'Qwen3.8-27B': { inputPtsPerM: 0.035, outputPtsPerM: 0.07 },
  'd3-flash': { inputPtsPerM: 0.035, outputPtsPerM: 0.035 },
  Clef: { inputPtsPerM: 0.035, outputPtsPerM: 0.035 },
};

export function estimateCostPts(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const rate = TOKENLAB_PRICING[model] ?? {
    inputPtsPerM: 0.035,
    outputPtsPerM: 0.07,
  };
  return (
    (inputTokens / 1_000_000) * rate.inputPtsPerM +
    (outputTokens / 1_000_000) * rate.outputPtsPerM
  );
}
