# Folio — Research Paper QA

A document-grounded Retrieval-Augmented Generation (RAG) web application that answers technical questions strictly from two foundational AI research papers, backed by page-level source citations and expandable passage excerpts.

![App Interface](preview.png)

## Indexed Research Papers

1. **Attention Is All You Need** (Vaswani et al., 2017) — Transformer architecture, scaled dot-product attention, multi-head self-attention, and positional encoding.
2. **Retrieval-Augmented Generation for Large Language Models** (Gao et al., 2023) — Naive, Advanced, and Modular RAG paradigms, retrieval optimization, and evaluation.

## Pipeline Architecture

1. **Dense Embedding:** Encodes the user query using `all-MiniLM-L6-v2` (384-dim, L2-normalized).
2. **Vector Search + MMR:** Queries a persistent ChromaDB cosine index (`fetch_k=20`) and selects diverse candidates (`top_k=8`) via Maximal Marginal Relevance.
3. **Semantic Reranking:** Scores query-chunk pairs with `cross-encoder/ms-marco-MiniLM-L-6-v2`, filters low-relevance chunks, and keeps the top 5 passages.
4. **Grounded Generation:** Prompts Groq LLM (`langchain-groq`) with a strict context-only system prompt so answers rely exclusively on retrieved text.
5. **Citation Rendering:** Displays Markdown and LaTeX math (`marked.js`, `DOMPurify`, `KaTeX`) with clickable paper and page excerpts below each response.

## Key Features

- **Two-Stage Retrieval:** Combines MMR diversity filtering with Cross-Encoder reranking for balanced recall across both papers.
- **Verifiable Citations:** Every answer attaches clickable paper and page references at the bottom that expand to reveal the exact retrieved PDF chunks.
- **Technical Rendering:** Cleanly renders Markdown tables, code blocks, and LaTeX equations.
- **Hallucination Guardrail:** Enforces strict context-only generation and returns a clear fallback when the answer is not in the indexed papers.
- **Research workspace:** Ask a question, expand a retrieved passage, and open the corresponding PDF page. The responsive interface includes light and dark themes and inline retry handling.

## Tech Stack

- **Backend:** Python, Flask
- **Embeddings & Reranking:** Sentence-Transformers, PyTorch
- **Vector Store:** ChromaDB (persistent local store)
- **LLM Integration:** LangChain + Groq API
- **Frontend:** HTML, CSS, Vanilla JavaScript, Marked.js, DOMPurify, KaTeX

## Project Structure

```text
Research_Paper_RAG/
├── Data/
│   └── PDFs/                       # Two indexed research papers
├── RAG/
│   ├── __init__.py
│   └── pipeline.py                 # Embeddings, ChromaDB, MMR, Cross-Encoder, Groq LLM
├── preview.png                     # UI screenshot for README
├── static/
│   ├── style.css
│   └── script.js
├── templates/
│   └── index.html
├── app.py                          # Flask server (/ and /ask endpoints)
├── enhanced_RAG_pipeLine.ipynb     # PDF ingestion, chunking & indexing notebook
├── requirements.txt
├── .env.example
└── .gitignore
```

## Local Setup

1. **Clone the repository**

```bash
git clone https://github.com/krishpatel27kp/research-paper-rag
cd research-paper-rag
```

2. **Install dependencies**

```bash
pip install -r requirements.txt
```

3. **Configure environment variables**

Copy `.env.example` to `.env` and add your Groq API key:

```env
GROQ_API_KEY=your_groq_api_key_here
```

4. **Build the vector index**

Run `enhanced_RAG_pipeLine.ipynb` once to chunk, embed, and store the PDFs inside `Data/vector_store/`.

5. **Run the application**

```bash
python app.py
```

Open `[http://127.0.0.1:5000](http://127.0.0.1:5000)` in your browser.
