/** Wraps plain text into lines up to maxChars, preserving explicit newlines. */
export function wrapText(text: string, maxChars: number): string {
  const limit = Math.max(1, Math.floor(maxChars));
  const result: string[] = [];
  for (const rawLine of text.split('\n')) {
    const words = rawLine.split(/\s+/).filter((word) => word.length > 0);
    if (words.length === 0) {
      result.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      if (line.length === 0) {
        if (word.length <= limit) {
          line = word;
        } else {
          let rest = word;
          while (rest.length > limit) {
            result.push(rest.slice(0, limit));
            rest = rest.slice(limit);
          }
          line = rest;
        }
      } else if (line.length + 1 + word.length <= limit) {
        line = `${line} ${word}`;
      } else {
        result.push(line);
        if (word.length <= limit) {
          line = word;
        } else {
          let rest = word;
          while (rest.length > limit) {
            result.push(rest.slice(0, limit));
            rest = rest.slice(limit);
          }
          line = rest;
        }
      }
    }
    result.push(line);
  }
  return result.join('\n');
}

export function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  if (maxChars <= 3) return text.slice(0, Math.max(0, maxChars));
  return `${text.slice(0, maxChars - 3)}...`;
}

export function wrapTextLimited(
  text: string,
  maxChars: number,
  maxLines: number,
): string {
  const lines = wrapText(text, maxChars).split('\n');
  if (lines.length <= maxLines) return lines.join('\n');
  const kept = lines.slice(0, maxLines);
  const lastIndex = kept.length - 1;
  kept[lastIndex] = truncateText(`${kept[lastIndex]} ...`, maxChars);
  return kept.join('\n');
}
