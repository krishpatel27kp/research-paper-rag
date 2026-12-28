import logging
import os

from flask import Flask, jsonify, render_template, request,url_for

from RAG.pipeline import RAGPipeline

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = Flask(__name__)
app.config["TEMPLATES_AUTO_RELOAD"] = True
rag_pipeline = RAGPipeline()


@app.route("/", methods=["GET"])
def index():
    return render_template("index.html")


@app.route("/ask", methods=["POST"])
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


if __name__ == "__main__":
    debug_mode = os.getenv("FLASK_DEBUG", "false").lower() == "true"
    host = "127.0.0.1" if debug_mode else "0.0.0.0"
    app.run(debug=debug_mode, use_reloader=False, host=host, port=5000)