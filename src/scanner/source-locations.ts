export interface SourceLocation {
  line: number;
  column: number;
}

/**
 * Converts Windows backslashes to POSIX forward slashes.
 */
export function toPosixPath(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}

/**
 * Builds an array of character offsets corresponding to the start of each line.
 */
export function buildLineIndex(content: string): number[] {
  const lineStarts: number[] = [0];
  for (let i = 0; i < content.length; i += 1) {
    if (content.charCodeAt(i) === 10 /* \n */) {
      lineStarts.push(i + 1);
    }
  }
  return lineStarts;
}

/**
 * Converts a 0-based character offset to a 1-based line/column position.
 */
export function offsetToLocation(lineStarts: number[], offset: number): SourceLocation {
  const clamped = Math.max(0, offset);
  let low = 0;
  let high = lineStarts.length - 1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    const midOffset = lineStarts[mid] ?? 0;
    if (midOffset <= clamped) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  const lineIndex = Math.max(0, high);
  const lineStart = lineStarts[lineIndex] ?? 0;
  return {
    line: lineIndex + 1,
    column: clamped - lineStart + 1,
  };
}
