import React, { useMemo, useState } from "react";
import { extractPdfPages } from "./pdfCorpus";
import { embedTexts, rankPassages } from "./semanticSearch";
import "./engine.css";

const MEMORY_KEY = "cumatron-engine-poems-v1";

function readMemory() {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(window.localStorage.getItem(MEMORY_KEY) || "[]");
  } catch (_) {
    return [];
  }
}

export default function EnginePage() {
  const [passages, setPassages] = useState([]);
  const [vectors, setVectors] = useState([]);
  const [memory, setMemory] = useState(readMemory);
  const [query, setQuery] = useState("flores");
  const [results, setResults] = useState([]);
  const [poem, setPoem] = useState("");
  const [status, setStatus] = useState("Carga PDFs para empezar a formar el corpus.");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");

  const documentCount = useMemo(() => new Set(passages.map((item) => item.documentId)).size, [passages]);

  async function handleFiles(event) {
    const files = Array.from(event.target.files || []).filter((file) => file.type === "application/pdf");
    if (!files.length) return;
    setBusy(true);
    setStatus(`Leyendo ${files.length} PDF${files.length === 1 ? "" : "s"} en este navegador…`);
    setProgress("");
    try {
      const extracted = [];
      for (let index = 0; index < files.length; index += 1) {
        setProgress(`${index + 1}/${files.length}: ${files[index].name}`);
        const pages = await extractPdfPages(files[index]);
        extracted.push(...pages);
      }
      setPassages(extracted);
      setVectors([]);
      setResults([]);
      setPoem("");
      const readablePages = extracted.filter((item) => item.text.trim()).length;
      setStatus(
        readablePages
          ? `${readablePages} páginas extraídas de ${files.length} documentos. Los archivos se procesaron localmente.`
          : "No encontré texto seleccionable. Estos PDFs podrían necesitar OCR."
      );
    } catch (error) {
      setStatus(`No pude leer los PDFs: ${error.message}`);
    } finally {
      setBusy(false);
      setProgress("");
      event.target.value = "";
    }
  }

  async function searchCorpus(event) {
    event.preventDefault();
    const usable = passages.filter((item) => item.text.trim());
    if (!usable.length || !query.trim()) return;
    setBusy(true);
    setPoem("");
    setStatus("Cargando el modelo semántico y buscando relaciones…");
    try {
      const indexedVectors = vectors.length === usable.length ? vectors : await embedTexts(usable.map((item) => item.text));
      if (indexedVectors !== vectors) setVectors(indexedVectors);
      const ranked = await rankPassages(query.trim(), usable, indexedVectors);
      setResults(ranked.slice(0, 8));
      setStatus(`Encontré ${Math.min(ranked.length, 8)} pasajes relacionados. Revisa las conexiones antes de componer.`);
    } catch (error) {
      setStatus(`Falló la búsqueda semántica: ${error.message}`);
    } finally {
      setBusy(false);
    }
  }

  function composePoem() {
    if (!results.length) return;
    const selected = results.slice(0, 4);
    const lines = selected.map((item) => {
      const sentence = item.passage.text.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/)[0];
      return sentence.length > 180 ? `${sentence.slice(0, 177).trim()}…` : sentence;
    });
    const previous = memory.slice(0, 3).map((item) => item.query.toLowerCase());
    const echo = previous.includes(query.trim().toLowerCase()) ? "\n\n(una pregunta que ya vuelve)" : "";
    const nextPoem = lines.filter(Boolean).join("\n") + echo;
    const entry = {
      id: `${Date.now()}`,
      query: query.trim(),
      poem: nextPoem,
      sources: selected.map(({ passage }) => ({ title: passage.title, page: passage.page, text: passage.text.slice(0, 240) })),
      createdAt: new Date().toISOString(),
    };
    const nextMemory = [entry, ...memory].slice(0, 50);
    setPoem(nextPoem);
    setMemory(nextMemory);
    window.localStorage.setItem(MEMORY_KEY, JSON.stringify(nextMemory));
    setStatus("Poema guardado en la memoria local de este navegador.");
  }

  return (
    <main className="engine-page">
      <div className="engine-shell">
        <header className="engine-header">
          <a className="engine-home" href="/">cumatron</a>
          <span>EXPERIMENTO DE COMPOSICIÓN</span>
        </header>
        <section className="engine-intro">
          <p className="eyebrow">MÁQUINA DE ASOCIACIONES · 001</p>
          <h1>Que una flor aparezca<br />en un manual de refrigeradores.</h1>
          <p className="engine-description">
            Carga documentos, busca relaciones semánticas y compón con pasajes trazables. Los PDFs y los poemas permanecen en este navegador.
          </p>
        </section>
        <section className="engine-panel corpus-panel">
          <div className="panel-heading"><span>01 / CORPUS</span><span>{documentCount} DOC · {passages.length} PÁG</span></div>
          <label className="upload-control">
            <input type="file" accept="application/pdf,.pdf" multiple onChange={handleFiles} disabled={busy} />
            <span className="upload-mark">＋</span>
            <span><strong>Agregar PDFs</strong><small>Se extrae texto por página; ningún archivo se sube.</small></span>
          </label>
          {passages.length > 0 && <div className="document-list">{Array.from(new Map(passages.map((p) => [p.documentId, p.title])).entries()).map(([id, title]) => <div key={id}><span className="status-dot" />{title}</div>)}</div>}
        </section>
        <section className="engine-panel prompt-panel">
          <div className="panel-heading"><span>02 / DESEO</span><span>¿QUÉ BUSCAMOS?</span></div>
          <form className="prompt-form" onSubmit={searchCorpus}>
            <label htmlFor="engine-query">Dame un poema sobre…</label>
            <div className="prompt-row"><input id="engine-query" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="pingüinos chilenos, flores…" /><button type="submit" disabled={busy || passages.length === 0}>{busy ? "BUSCANDO…" : "BUSCAR ↗"}</button></div>
          </form>
        </section>
        <p className="engine-status" role="status">{status}{progress ? ` ${progress}` : ""}</p>
        {results.length > 0 && <section className="results-section">
          <div className="panel-heading"><span>03 / RELACIONES ENCONTRADAS</span><span>ORDENADAS POR CERCANÍA</span></div>
          <div className="passage-grid">{results.map(({ passage, score }, index) => <article className="passage-card" key={`${passage.documentId}-${passage.page}-${index}`}><div className="passage-meta"><span>0{index + 1}</span><span>{passage.title} · P. {passage.page}</span><span>{Math.round(score * 100)}%</span></div><p>{passage.text}</p></article>)}</div>
          <button className="compose-button" onClick={composePoem}>COMBINAR PASAJES ↗</button>
        </section>}
        {poem && <section className="poem-section"><p className="eyebrow">POEMA / {query.toUpperCase()}</p><pre>{poem}</pre><details><summary>Ver procedencia</summary><ol>{memory[0]?.sources.map((source, index) => <li key={index}><strong>{source.title}, página {source.page}</strong><p>{source.text}</p></li>)}</ol></details></section>}
        <section className="memory-section"><div className="panel-heading"><span>04 / MEMORIA</span><span>{memory.length} POEMAS</span></div>{memory.length ? <div className="memory-list">{memory.slice(0, 5).map((item) => <article key={item.id}><span>{new Date(item.createdAt).toLocaleDateString("es-CL")}</span><strong>{item.query}</strong><p>{item.poem.split("\n")[0]}</p></article>)}</div> : <p className="memory-empty">Todavía no hay poemas. La memoria empieza con la primera composición.</p>}</section>
        <footer className="engine-footer">UN EXPERIMENTO DE CUMATRON <span>TODO OCURRE EN TU NAVEGADOR</span></footer>
      </div>
    </main>
  );
}
