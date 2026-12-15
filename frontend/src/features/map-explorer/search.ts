/**
 * Village search (SR-01): case-insensitive, accent-insensitive and forgiving of small typos.
 * Score: exact > prefix > word prefix > substring > subsequence > within 2 edits of a word.
 */
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isSubsequence(q: string, s: string): boolean {
  let i = 0;
  for (const ch of s) if (ch === q[i]) i++;
  return i === q.length;
}

/** Levenshtein distance, stopped early past `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

export function score(query: string, name: string): number {
  const q = normalize(query), s = normalize(name);
  if (!q) return 0;
  if (s === q) return 100;
  if (s.startsWith(q)) return 90;
  const words = s.split(" ");
  if (words.some((w) => w.startsWith(q))) return 80;
  if (s.includes(q)) return 70;
  if (q.length >= 3 && isSubsequence(q.replace(/ /g, ""), s.replace(/ /g, ""))) return 50;
  if (q.length >= 4) {
    const d = Math.min(...words.map((w) => editDistance(q, w.slice(0, Math.max(q.length, w.length)))), editDistance(q, s));
    if (d <= (q.length >= 7 ? 2 : 1)) return 40 - d * 10;
  }
  return 0;
}

export interface SearchItem {
  id: string;
  name: string;
  kecamatan: string;
}

export function searchItems<T extends SearchItem>(query: string, items: T[], limit = 8): T[] {
  return items
    .map((it) => ({ it, s: score(query, it.name) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.it.name.localeCompare(b.it.name, "id"))
    .slice(0, limit)
    .map((x) => x.it);
}
