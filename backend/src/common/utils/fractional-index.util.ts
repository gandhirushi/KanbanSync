export const FRACTIONAL_INDEX_SPACING = 1000.0;
export const MIN_POSITION_GAP = 1e-6;

export interface PositionCalculationResult {
  position: number;
  needsRebalance: boolean;
}

/**
 * Calculates a new floating-point position between two neighboring items.
 * If the gap between items is smaller than MIN_POSITION_GAP, flags that a column
 * rebalance should be executed.
 */
export function calculateNewPosition(
  prevPosition?: number | null,
  nextPosition?: number | null,
): PositionCalculationResult {
  const hasPrev = prevPosition !== undefined && prevPosition !== null;
  const hasNext = nextPosition !== undefined && nextPosition !== null;

  // Empty list or first item
  if (!hasPrev && !hasNext) {
    return {
      position: FRACTIONAL_INDEX_SPACING,
      needsRebalance: false,
    };
  }

  // Insert at top (before first item)
  if (!hasPrev && hasNext) {
    const next = nextPosition as number;
    if (next <= MIN_POSITION_GAP) {
      return {
        position: next / 2,
        needsRebalance: true,
      };
    }
    return {
      position: next / 2,
      needsRebalance: false,
    };
  }

  // Insert at bottom (after last item)
  if (hasPrev && !hasNext) {
    const prev = prevPosition as number;
    return {
      position: prev + FRACTIONAL_INDEX_SPACING,
      needsRebalance: false,
    };
  }

  // Insert between two items
  const prev = prevPosition as number;
  const next = nextPosition as number;
  const gap = next - prev;

  if (gap <= 0 || gap < MIN_POSITION_GAP) {
    // Gap collapsed or invalid order -> compute midpoint anyway but trigger rebalance
    return {
      position: prev + (gap > 0 ? gap / 2 : FRACTIONAL_INDEX_SPACING / 2),
      needsRebalance: true,
    };
  }

  return {
    position: prev + gap / 2,
    needsRebalance: false,
  };
}

/**
 * Rebalances a list of items to clean, well-spaced positions (1000.0, 2000.0, 3000.0, ...).
 */
export function rebalancePositions<T extends { id: string }>(
  items: T[],
): Array<{ id: string; position: number }> {
  return items.map((item, index) => ({
    id: item.id,
    position: (index + 1) * FRACTIONAL_INDEX_SPACING,
  }));
}
