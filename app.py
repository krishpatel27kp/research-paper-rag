import logging
import os
from pathlib import Path

from flask import Flask, abort, jsonify, render_template, request, send_from_directory
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

from RAG.pipeline import RAGPipeline

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = Flask(__name__)
limiter = Limiter(
    get_remote_address,
    app=app,
    storage_uri="memory://"
)
app.config["TEMPLATES_AUTO_RELOAD"] = True
rag_pipeline = RAGPipeline()

PAPERS = {
    "transformer": {
        "title": "Attention Is All You Need",
        "citation": "Vaswani et al., 2017",
        "filename": "Attention Is All You Need.pdf",
    },
    "rag-survey": {
        "title": "Retrieval-Augmented Generation for Large Language Models",
        "citation": "Gao et al., 2023",
        "filename": "Retrieval-Augmented Generation for Large Language Models.pdf",
    },
}


@app.route("/", methods=["GET"])
def index():
    return render_template("index.html", papers=PAPERS)


@app.get("/papers/<paper_id>")
def open_paper(paper_id):
    paper = PAPERS.get(paper_id)
    if paper is None:
        abort(404)
    return send_from_directory(Path(app.root_path) / "Data" / "PDFs", paper["filename"])


@app.route("/ask", methods=["POST"])
@limiter.limit("3 per minute; 10 per hour")
@limiter.limit(
    "5 per minute; 60 per day",
    key_func=lambda: "all-users"
)
def ask():
    question = request.form.get("question")
    if question is None:
        payload = request.get_json(silent=True) or {}
        question = payload.get("question")

    if not isinstance(question, str) or not question.strip():
        return jsonify({"error": "Please provide a non-empty question."}), 400

    try:
        result = rag_pipeline.generate_output(question.strip())
        return jsonify(result), 200
    except Exception:
        logger.exception("Error while processing /ask request")
        return jsonify(
            {"error": "An internal error occurred while generating the answer."}
        ), 500

@app.errorhandler(429)
def rate_limit_exceeded(error):
    return jsonify({
        "error": "Request limit reached. Please try again after some time."
    }), 429

if __name__ == "__main__":
    debug_mode = os.getenv("FLASK_DEBUG", "false").lower() == "true"
    host = "127.0.0.1" if debug_mode else "0.0.0.0"
    app.run(debug=debug_mode, use_reloader=False, host=host, port=5000)
