/** A finite decimal or scientific-notation answer, including a typeset minus sign. */
export function predictionNumber(answer: string): number | undefined {
  const text = answer.trim().replace(/−/g, '-');
  if (!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(text)) return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}
