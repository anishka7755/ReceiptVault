/**
 * Match a model category suggestion against the user's categories (case-insensitive).
 * Never creates a category. Returns { categoryId, categoryName, categorySource } or nulls.
 */
export function matchCategory(suggestion, userCategories = []) {
  if (!suggestion || typeof suggestion !== 'string') {
    return { categoryId: null, categoryName: null, categorySource: null };
  }
  const target = suggestion.trim().toLowerCase();
  if (!target) {
    return { categoryId: null, categoryName: null, categorySource: null };
  }

  const found = userCategories.find(
    (c) => typeof c?.name === 'string' && c.name.trim().toLowerCase() === target,
  );
  if (!found) {
    return { categoryId: null, categoryName: null, categorySource: null };
  }

  return {
    categoryId: found.id ?? null,
    categoryName: found.name,
    categorySource: 'model',
  };
}
