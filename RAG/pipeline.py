import hashlib
import os
from pathlib import Path
from textwrap import dedent

import chromadb
import numpy as np
from dotenv import load_dotenv
from langchain_groq import ChatGroq
from sentence_transformers import CrossEncoder, SentenceTransformer

load_dotenv()

API_KEY = os.getenv("GROQ_API_KEY")
BASE_DIR = Path(__file__).resolve().parent.parent


def _l2_normalize(matrix: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(matrix, axis=-1, keepdims=True)
    norms = np.where(norms == 0, 1e-10, norms)
    return matrix / norms


class EmbeddingManager:
    def __init__(self, model_name: str = "all-MiniLM-L6-v2"):
        self.model_name = model_name
        print("Model Loading:", self.model_name)
        self.model = SentenceTransformer(self.model_name)
        print("Embedding Dimension:", self.model.get_embedding_dimension())

    def generate_embedding(self, documents, show_progress: bool = False):
        embeddings = self.model.encode(
            documents,
            show_progress_bar=show_progress,
            normalize_embeddings=True,
        )
        return np.asarray(embeddings, dtype=np.float32)


class VectorStoreManager:
    def __init__(
        self,
        persist_directory: str = None,
        collection_name: str = "PDF_documents",
    ):
        self.collection_name = collection_name
        self.persist_directory = str(
            Path(persist_directory) if persist_directory else BASE_DIR / "Data" / "vector_store"
        )

        os.makedirs(self.persist_directory, exist_ok=True)

        self.client = chromadb.PersistentClient(path=self.persist_directory)
        self.collection = self.client.get_or_create_collection(
            name=self.collection_name,
            metadata={
                "description": "Research PDF embeddings",
                "hnsw:space": "cosine",
            },
        )

        print("Vector Store Initialized:", self.persist_directory)
        print("Documents:", self.collection.count())

    def add_documents(self, documents, embeddings):
        if len(documents) != len(embeddings):
            raise ValueError("Documents and embeddings count mismatch")

        seen_ids = set()
        ids = []
        all_metadata = []
        documents_content = []
        embeddings_list = []

        for doc, embedding in zip(documents, embeddings):
            content = doc.page_content.strip()
            if not content:
                continue

            source = str(doc.metadata.get("source", "unknown"))
            page = doc.metadata.get("page", 0)

            raw_id = f"{source}_{page}_{content}"
            doc_id = hashlib.sha256(raw_id.encode("utf-8")).hexdigest()

            # Prevent ChromaDB DuplicateIDError within the same batch
            if doc_id in seen_ids:
                continue
            seen_ids.add(doc_id)

            # Sanitize metadata values to Chroma-supported scalar types
            metadata = {}
            for k, v in doc.metadata.items():
                if isinstance(v, (str, int, float, bool)):
                    metadata[k] = v
                elif v is not None:
                    metadata[k] = str(v)
            metadata["content_length"] = len(content)

            ids.append(doc_id)
            all_metadata.append(metadata)
            documents_content.append(content)
            embeddings_list.append(embedding.tolist())

        if not ids:
            print("No valid documents to add.")
            return

        self.collection.upsert(
            ids=ids,
            metadatas=all_metadata,
            documents=documents_content,
            embeddings=embeddings_list,
        )

        print("Total unique documents processed:", len(ids))
        print("Documents in collection:", self.collection.count())


# Backward-compatible alias for any existing scripts using the old typo
VectortoreManager = VectorStoreManager


class RAGRetriever:
    def __init__(self, embedding_manager: EmbeddingManager, vector_store: VectorStoreManager):
        self.embedding_manager = embedding_manager
        self.vector_store = vector_store

    def retrieve(self, query: str, top_k: int = 8, fetch_k: int = 20, lambda_mult: float = 0.7):
        total_docs = self.vector_store.collection.count()
        if total_docs == 0:
            return []

        n_results = min(fetch_k, total_docs)
        query_embedding = self.embedding_manager.generate_embedding([query])[0]

        results = self.vector_store.collection.query(
            query_embeddings=[query_embedding.tolist()],
            n_results=n_results,
            include=["documents", "metadatas", "embeddings", "distances"],
        )

        if not results.get("documents") or not results["documents"][0]:
            return []

        documents = results["documents"][0]
        metadatas = results["metadatas"][0]
        ids = results["ids"][0]
        embeddings = np.asarray(results["embeddings"][0], dtype=np.float32)

        # Vectorized cosine similarity (no sklearn loop overhead)
        doc_norms = _l2_normalize(embeddings)
        query_norm = _l2_normalize(query_embedding)
        relevance = doc_norms @ query_norm
        sim_matrix = doc_norms @ doc_norms.T

        # MMR selection
        selected = []
        remaining = list(range(len(documents)))

        while remaining and len(selected) < top_k:
            if not selected:
                best = max(remaining, key=lambda i: relevance[i])
            else:
                best = max(
                    remaining,
                    key=lambda i: (
                        lambda_mult * relevance[i]
                        - (1.0 - lambda_mult) * float(np.max(sim_matrix[i, selected]))
                    ),
                )
            selected.append(best)
            remaining.remove(best)

        retrieved_docs = [
            {
                "id": ids[idx],
                "document": documents[idx],
                "metadata": metadatas[idx] or {},
                "similarity_score": float(relevance[idx]),
                "rank": rank,
            }
            for rank, idx in enumerate(selected, start=1)
        ]

        return retrieved_docs


class RAGReranker:
    def __init__(self, model_name: str = "cross-encoder/ms-marco-MiniLM-L-6-v2"):
        print("Loading reranker:", model_name)
        self.model = CrossEncoder(model_name)

    def rerank(
        self,
        query: str,
        retrieved_docs: list,
        top_k: int = 5,
        min_score: float = -5.0,
    ):
        if not retrieved_docs:
            return []

        pairs = [(query, doc["document"]) for doc in retrieved_docs]
        scores = self.model.predict(pairs)

        scored_docs = []
        for doc, score in zip(retrieved_docs, scores):
            score_val = float(score)
            if score_val >= min_score:
                enriched = dict(doc)
                enriched["rerank_score"] = score_val
                scored_docs.append(enriched)

        scored_docs.sort(key=lambda x: x["rerank_score"], reverse=True)
        return scored_docs[:top_k]


def generate_output(query: str, retriever: RAGRetriever, reranker: RAGReranker, llm: ChatGroq):
    if not query or not query.strip():
        return {"response": "Please enter a valid question.", "sources": []}

    # Stage 1: Retrieve diverse candidates using MMR
    candidates = retriever.retrieve(query, top_k=8, fetch_k=20)

    # Stage 2: Rerank with Cross-Encoder
    final_docs = reranker.rerank(query, candidates, top_k=5)

    if not final_docs:
        return {
            "response": "I don't know based on the provided documents.",
            "sources": [],
        }

    # Stage 3: Build source-attributed context
    context_blocks = []
    source_map = {}

    for idx, doc in enumerate(final_docs, start=1):
        meta = doc.get("metadata", {})
        raw_source = meta.get("source", "Unknown Paper")
        paper_name = os.path.splitext(os.path.basename(str(raw_source)))[0]
        page = meta.get("page")
        page_label = f"Page {page + 1}" if isinstance(page, int) else "Page N/A"

        context_blocks.append(
            f"[Chunk {idx} | Paper: {paper_name} | {page_label}]\n{doc['document']}"
        )

        source_key = (paper_name, page_label)
        if source_key not in source_map:
            source_map[source_key] = {
                "paper": paper_name,
                "page": page_label,
                "snippet": doc["document"],
            }
        else:
            source_map[source_key]["snippet"] += f"\n\n---\n\n{doc['document']}"

    sources = list(source_map.values())
    context = "\n\n---\n\n".join(context_blocks)

    # Stage 4: Generate grounded response
    system_prompt = dedent(
        """
        You are a research-paper QA assistant using Retrieval-Augmented Generation (RAG).
        Answer the user's question using ONLY the provided context chunks from the indexed research papers.

        Rules:
        1. Do not use external knowledge or make assumptions beyond the context.
        2. Organize your explanation clearly using Markdown headings, bullet points, and LaTeX math ($...$ or $$...$$) where helpful.
        3. Do NOT include inline citations, chunk numbers, filenames, or page numbers (such as [paper.pdf, p.3] or (Page 4)) anywhere inside your answer—retrieved sources are shown separately at the bottom of the UI.
        4. If comparing both papers, refer to them naturally by title in prose without bracketed page citations.
        5. If the context does not contain the answer, respond exactly:
        I don't know based on the provided documents.
        """
    ).strip()

    user_prompt = dedent(
        f"""
        Context:
        {context}

        Question:
        {query}
        """
    ).strip()

    response = llm.invoke([("system", system_prompt), ("human", user_prompt)])

    return {
        "response": response.content,
        "sources": sources,
    }


class RAGPipeline:
    def __init__(
        self,
        persist_directory: str = None,
        collection_name: str = "PDF_documents",
    ):
        if not API_KEY:
            raise ValueError("GROQ_API_KEY is not set in the environment or .env file.")

        self.embedding_manager = EmbeddingManager()
        self.vector_store = VectorStoreManager(
            persist_directory=persist_directory,
            collection_name=collection_name,
        )
        self.retriever = RAGRetriever(
            embedding_manager=self.embedding_manager,
            vector_store=self.vector_store,
        )
        self.reranker = RAGReranker()
        self.llm = ChatGroq(
            groq_api_key=API_KEY,
            model="openai/gpt-oss-120b",
            temperature=0.1,
            max_tokens=2048,
        )

    def generate_output(self, query: str):
        return generate_output(
            query=query,
            retriever=self.retriever,
            reranker=self.reranker,
            llm=self.llm,
        )