import { pipeline } from "@huggingface/transformers";

let extractorPromise;

async function getExtractor() {
  if (!extractorPromise) {
    extractorPromise = pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", { device: "webgpu" }).catch(() =>
      pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", { device: "wasm" })
    );
  }
  return extractorPromise;
}

async function vectorize(text) {
  const extractor = await getExtractor();
  const output = await extractor(text, { pooling: "mean", normalize: true });
  return Array.from(output.data);
}

export async function embedTexts(texts) {
  const vectors = [];
  for (const text of texts) vectors.push(await vectorize(text));
  return vectors;
}

export async function rankPassages(query, passages, vectors) {
  const queryVector = await vectorize(query);
  return passages.map((passage, index) => ({
    passage,
    score: queryVector.reduce((sum, value, dimension) => sum + value * vectors[index][dimension], 0),
  })).sort((left, right) => right.score - left.score);
}
