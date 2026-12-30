# Research Paper Chatbot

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
- **Chat interface:** Ask questions about either paper, inspect the retrieved passages, and open both original PDFs. Each source link opens the page used for the answer.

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
│   ├── PDFs/                    # Two indexed research papers
│   └── vector_store/            # Pre-built ChromaDB index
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
├── README.md                    # Project documentation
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

4. **Use the pre-built vector index**

The repository includes a pre-built ChromaDB index in `Data/vector_store/` for the two included papers. Use this index for the included corpus; rebuilding it or indexing new PDFs requires an ingestion workflow, which is not provided in this repository.

5. **Run the application**

```bash
python app.py
```

Open `[http://127.0.0.1:5000](http://127.0.0.1:5000)` in your browser.
