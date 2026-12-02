export interface NumberedListItem {
  number: string;
  text: string;
  details: string[];
}

export function parseNumberedListBlock(block: string): NumberedListItem[] {
  const items: NumberedListItem[] = [];
  let current: NumberedListItem | undefined;

  for (const line of block.split(/\r?\n/)) {
    const numbered = line.match(/^\s*(\d+)\.\s+(.*)$/);
    if (numbered) {
      current = {
        number: numbered[1],
        text: numbered[2].trim(),
        details: [],
      };
      items.push(current);
      continue;
    }

    if (!current || !line.trim()) continue;
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    current.details.push((bullet?.[1] ?? line).trim());
  }

  return items;
}
