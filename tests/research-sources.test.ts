import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyResearchIntent,
  isBroadTopicRequest,
  researchTopicRelevanceScore,
} from "../src/lib/research-sources";

const packagingTopic =
  "recycled plastic versus virgin plastic packaging in India across the entire life cycle";

test("general sustainability prompts do not require scholarly retrieval", () => {
  assert.equal(classifyResearchIntent("Water management"), "general-knowledge");
  assert.equal(classifyResearchIntent("Explain water footprint"), "general-knowledge");
  assert.equal(
    classifyResearchIntent(
      "How can a textile factory reduce water consumption?"
    ),
    "general-knowledge"
  );
  assert.equal(isBroadTopicRequest("Water management"), true);
  assert.equal(isBroadTopicRequest("Plastic pollution"), true);
});

test("numerical and comparative requests trigger research", () => {
  assert.equal(
    classifyResearchIntent(
      "Calculate the water footprint of producing 1 kg of cotton."
    ),
    "research"
  );
  assert.equal(
    classifyResearchIntent(
      "Compare water management practices in India and Singapore."
    ),
    "research"
  );
});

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

test("relevance screening supports non-plastic sustainability topics", () => {
  const score = researchTopicRelevanceScore(
    {
      title: "Water use and wastewater reuse in textile manufacturing",
      source: "Environmental Research Journal",
      snippet: "Water consumption reductions and industrial reuse practices.",
    },
    "How can a textile factory reduce water consumption?"
  );

  assert.ok(score > 0);
});

test("relevance screening excludes water-footprint sources about other products", () => {
  const score = researchTopicRelevanceScore(
    {
      title: "Water footprint assessment of bioenergy production",
      source: "Environmental Science",
      snippet: "Water footprint results for biofuel crops.",
    },
    "Calculate the water footprint of producing 1 kg of cotton."
  );

  assert.equal(score, 0);
});

test("relevance screening does not mistake regional waste management for water management", () => {
  const score = researchTopicRelevanceScore(
    {
      title: "Plastic waste management in India and Singapore",
      source: "Urban Sustainability Review",
      snippet:
        "The report discusses landfills and pollution of groundwater and waterways.",
    },
    "Compare water management practices in India and Singapore."
  );

  assert.equal(score, 0);
});
