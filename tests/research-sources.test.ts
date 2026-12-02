import assert from "node:assert/strict";
import test from "node:test";
import { researchTopicRelevanceScore } from "../src/lib/research-sources";

const packagingTopic =
  "recycled plastic versus virgin plastic packaging in India across the entire life cycle";

test("relevance screening keeps records about the requested material and comparison", () => {
  const score = researchTopicRelevanceScore(
    {
      title:
        "Life cycle assessment of recycled PET and virgin plastic packaging in India",
      source: "Journal of Sustainable Materials",
      snippet: "Compares production and end-of-life impacts per kilogram of packaging.",
    },
    packagingTopic
  );

  assert.ok(score > 0);
});

test("relevance screening excludes unrelated full-text records", () => {
  const score = researchTopicRelevanceScore(
    {
      title: "ZoomForward 2022: European Congress on Obesity",
      source: "European Journal of Public Health",
      snippet:
        "Conference abstracts discuss obesity, nutrition, and medical interventions.",
    },
    packagingTopic
  );

  assert.equal(score, 0);
});
