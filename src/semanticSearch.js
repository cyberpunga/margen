import { pipeline } from "@huggingface/transformers";

let extractorPromise;
let writerPromise;

async function getExtractor() {
  if (!extractorPromise) {
    extractorPromise = pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", { device: "webgpu" }).catch(() =>
      pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", { device: "wasm" })
    );
  }
  return extractorPromise;
}

async function getWriter(onProgress) {
  if (!writerPromise) {
    const { pipeline } = await import("@huggingface/transformers");
    writerPromise = pipeline("text-generation", "onnx-community/Qwen2.5-0.5B-Instruct", {
      device: "webgpu",
      dtype: "q4",
      progress_callback: onProgress,
    }).catch(() => pipeline("text-generation", "onnx-community/Qwen2.5-0.5B-Instruct", {
      device: "wasm",
      dtype: "q4",
      progress_callback: onProgress,
    }));
  }
  return writerPromise;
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

export async function embedPassages(pages) {
  const passages = pages.flatMap((page) => page.chunks.map((text, index) => ({
    documentId: page.documentId,
    title: page.title,
    page: page.page,
    chunk: index + 1,
    text,
  })));
  const vectors = await embedTexts(passages.map((passage) => passage.text));
  return { passages, vectors };
}

export async function rankPassages(query, passages, vectors) {
  const queryVector = await vectorize(query);
  return passages.map((passage, index) => ({
    passage,
    score: queryVector.reduce((sum, value, dimension) => sum + value * vectors[index][dimension], 0),
  })).sort((left, right) => right.score - left.score);
}

export async function composeWithCorpus({ topic, passages, memories, onProgress }) {
  const writer = await getWriter(onProgress);
  const vocabulary = passages.map((item) => item.text).join("\n");
  const echoes = memories.slice(0, 2).map((item) => item.poem).join("\n---\n");
  const prompt = `<|im_start|>system
Eres un poeta experimental que escribe exclusivamente en español. Deja que el vocabulario del corpus determine tu imaginación. Crea metáforas nuevas y gramaticales a partir de los conceptos proporcionados. Usa sustantivos y verbos concretos. Evita clichés, listas y explicaciones. No copies frases de documentos.
<|im_end|>
<|im_start|>user
Escribe exactamente cuatro versos breves en español sobre: ${topic}.
Transforma la imagen del tema usando conceptos presentes en los pasajes seleccionados. Estos pasajes son el único material de referencia:
${vocabulary}
No describas el tema de manera convencional. Haz una metáfora nueva desde el mundo que sugieren esos pasajes. No añadas un campo de imágenes externo al corpus. No escribas prosa.

Memoria (puedes transformar una imagen, sin repetirla):
${echoes || "Aún sin memoria."}
<|im_end|>
<|im_start|>assistant
Poema:
`;
  const output = await writer(prompt, { max_new_tokens: 90, do_sample: true, temperature: 0.7, top_p: 0.9, repetition_penalty: 1.18, return_full_text: false });
  const generated = output?.[0]?.generated_text || "";
  const poem = generated.replace(/^\s*(Poema:)?\s*/i, "").trim();
  const spanishMarkers = /[áéíóúñ¿¡]/i.test(poem) || /\b(el|la|los|las|una|un|y|que|con|en|de|del|para|por)\b/i.test(poem);
  if (!spanishMarkers) throw new Error("El modelo respondió en otro idioma. Vuelve a intentar; la generación aún es experimental.");
  return poem.split("\n").filter(Boolean).slice(0, 4).join("\n");
}
