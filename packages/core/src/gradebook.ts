import type { GradeCategory, GradeItem } from './types.ts';

export interface GradeGroup {
  name: string;
  /** Brightspace's own row for the category, with its subtotal. */
  category: GradeItem | null;
  items: GradeItem[];
}

export interface GradeBook {
  groups: GradeGroup[];
  /** True when items were matched to categories by name because Brightspace didn't say. */
  guessed: boolean;
}

/**
 * Puts each grade under its category. Grade rows don't name their category, so this uses
 * the instructor's setup when Brightspace shares it and compares names otherwise.
 */
export function groupGrades(grades: GradeItem[], categories: GradeCategory[] | null): GradeBook {
  const items = grades.filter((grade) => grade.kind !== 'category');
  const groups: GradeGroup[] = grades
    .filter((grade) => grade.kind === 'category')
    .map((category) => ({ name: category.name, category, items: [] }));

  const official = officialGroups(groups, categories ?? []);
  const useOfficial = items.some((item) => item.id !== null && official.has(item.id));
  const rest: GradeItem[] = [];
  let guessed = false;

  for (const item of items) {
    const group = useOfficial ? official.get(item.id ?? '') : closestByName(item, groups);
    if (group) {
      group.items.push(item);
      guessed ||= !useOfficial;
    } else {
      rest.push(item);
    }
  }

  // Categories without a row of their own were added by officialGroups; drop unused ones.
  const shown = groups.filter((group) => group.category !== null || group.items.length > 0);
  if (rest.length > 0) shown.push({ name: shown.length > 0 ? 'Other items' : 'All items', category: null, items: rest });
  return { groups: shown, guessed };
}

/** Item id -> group. Adds a group for any category that has no row among the grades. */
function officialGroups(groups: GradeGroup[], categories: GradeCategory[]): Map<string, GradeGroup> {
  const byItem = new Map<string, GradeGroup>();
  for (const category of categories) {
    let group =
      groups.find((candidate) => category.id !== null && candidate.category?.id === category.id) ??
      groups.find((candidate) => candidate.name === category.name);
    if (!group) {
      group = { name: category.name, category: null, items: [] };
      groups.push(group);
    }
    for (const id of category.itemIds) byItem.set(id, group);
  }
  return byItem;
}

/** The category sharing the most words with the item, or null if none or several fit. */
function closestByName(item: GradeItem, groups: GradeGroup[]): GradeGroup | null {
  const words = new Set(stems(item.name));
  let best: GradeGroup | null = null;
  let bestScore = 0;
  for (const group of groups) {
    const wanted = stems(group.name);
    const shared = wanted.filter((word) => words.has(word)).length;
    // Shared words decide; between equals, the category with fewer unmatched words wins.
    const score = shared === 0 ? 0 : shared + shared / wanted.length / 2;
    if (score > bestScore) [best, bestScore] = [group, score];
    else if (score === bestScore) best = null;
  }
  return best;
}

const IGNORED = new Set(['a', 'an', 'and', 'the', 'of', 'for', 'in', 'to', 'grade', 'grades', 'score', 'scores']);

/** "Quizzes" and "Quiz 1" both become ["quiz"]. */
function stems(name: string): string[] {
  const words = name.toLowerCase().match(/[a-z]+/g) ?? [];
  return [...new Set(words.filter((word) => !IGNORED.has(word)).map(stem))];
}

function stem(word: string): string {
  if (word === 'hw') return 'homework';
  if (word.endsWith('zzes')) return word.slice(0, -3);
  if (/(ch|sh|ss|x)es$/.test(word)) return word.slice(0, -2);
  if (/[^aeiou]ies$/.test(word)) return `${word.slice(0, -3)}y`;
  return /[^s]s$/.test(word) ? word.slice(0, -1) : word;
}
