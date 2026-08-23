/** ASCII slug generator with a small transliteration table for Cyrillic. */
const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i',
  й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
  у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '',
  э: 'e', ю: 'yu', я: 'ya',
}

export function slugify(input: string): string {
  const lowered = input.toLowerCase().trim()
  let transliterated = ''
  for (const char of lowered) {
    transliterated += CYRILLIC[char] ?? char
  }
  return transliterated
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
}

/** Appends `-2`, `-3`, … until `exists` reports the slug as free. */
export async function uniqueSlug(
  base: string,
  exists: (candidate: string) => Promise<boolean>,
): Promise<string> {
  const root = slugify(base) || 'item'
  if (!(await exists(root))) return root
  for (let index = 2; index < 500; index++) {
    const candidate = `${root}-${index}`
    if (!(await exists(candidate))) return candidate
  }
  return `${root}-${Date.now()}`
}
