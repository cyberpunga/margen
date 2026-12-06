# Cumatron Reloaded

A browser application for experimenting with local document corpora, semantic associations, and poetic memory.

## Run

```sh
npm install
npm run dev
```

Open the local address printed by Vite and add PDF files. Text extraction and embeddings run in the browser. The first semantic search downloads the embedding model and caches it through the browser runtime. Poems and their source references are stored in local storage on that device.

PDFs containing only scanned images need OCR; this prototype reports when no selectable text is present.
