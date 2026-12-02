import assert from "node:assert/strict";
import test from "node:test";
import { extractTrailingFollowUps } from "../src/lib/follow-ups";
import { parseNumberedListBlock } from "../src/lib/markdown-lists";

test("numbered-list renderer preserves indented calculation details", () => {
  const items = parseNumberedListBlock(
    "1. Calculate distance:\n   - 5 vehicles * 20,000 km = 100,000 km\n2. Calculate fuel:\n   - 100,000 km / 15 km/L = 6,666.67 L"
  );

  assert.equal(items.length, 2);
  assert.deepEqual(items[0].details, [
    "5 vehicles * 20,000 km = 100,000 km",
  ]);
  assert.deepEqual(items[1].details, [
    "100,000 km / 15 km/L = 6,666.67 L",
  ]);
});

test("trailing legacy follow_ups blocks are removed and parsed for chips", () => {
  const result = extractTrailingFollowUps(
    "Annual emissions are 17,866.67 kg CO2e.\n\n```follow_ups\n[\"Question one?\", \"Question two?\", \"Question three?\"]\n```"
  );

  assert.equal(result.content, "Annual emissions are 17,866.67 kg CO2e.");
  assert.deepEqual(result.followUps, [
    "Question one?",
    "Question two?",
    "Question three?",
  ]);
});

test("incomplete legacy follow_ups blocks never appear in streamed text", () => {
  const result = extractTrailingFollowUps(
    "Answer text.\n\n```follow_ups\n[\"Question one?"
  );

  assert.equal(result.content, "Answer text.");
  assert.deepEqual(result.followUps, []);
});
