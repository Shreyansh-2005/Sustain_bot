export interface FollowUpExtraction {
  content: string;
  followUps: string[];
}

export function extractTrailingFollowUps(text: string): FollowUpExtraction {
  const marker = /(?:^|\r?\n)[ \t]*```follow_ups[ \t]*\r?\n/i.exec(text);
  if (!marker || marker.index === undefined) {
    return { content: text, followUps: [] };
  }

  const prefix = text.slice(0, marker.index).trimEnd();
  const blockTail = text.slice(marker.index + marker[0].length);
  const closingFence = /\r?\n```[ \t]*(?:\r?\n[ \t]*)*$/.exec(blockTail);
  if (!closingFence || closingFence.index === undefined) {
    return { content: prefix, followUps: [] };
  }

  try {
    const parsed: unknown = JSON.parse(blockTail.slice(0, closingFence.index));
    if (
      Array.isArray(parsed) &&
      parsed.length === 3 &&
      parsed.every((question) => typeof question === "string" && question.trim())
    ) {
      return {
        content: prefix,
        followUps: parsed.map((question: string) => question.trim()),
      };
    }
  } catch {
    return { content: prefix, followUps: [] };
  }

  return { content: prefix, followUps: [] };
}
