"""言葉をベクトルにする小さなサーバー。

OpenAI の /v1/embeddings と同じ形で答える。後で Infinity や TEI に替えても、
バックエンドを直さずに済むようにするため。

起動: uv run uvicorn main:app --host 127.0.0.1 --port 7997
（--reload は使わない。コードを直すたびにモデルを読み込み直さないため）
"""

import base64
import os
from contextlib import asynccontextmanager
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

load_dotenv()

DEFAULT_MODEL = "cl-nagoya/ruri-v3-310m"


class Engine:
    """モデルの読み込みと、ベクトル作りをまとめた部品。

    ONNX Runtime など別の仕組みに替えるときは、同じ形（model_name・device・encode）の
    部品を load_engine() が返すようにすればよい。
    """

    def __init__(self, model_name: str, device: str) -> None:
        from sentence_transformers import SentenceTransformer

        self.model_name = model_name
        self.device = device
        self._model = SentenceTransformer(model_name, device=device)

    def encode(self, texts: list[str]) -> list[list[float]]:
        # 前置き（prefix）は付けない（空文字）。長さは 1 にそろえる。
        vectors = self._model.encode(
            texts,
            normalize_embeddings=True,
            convert_to_numpy=True,
            show_progress_bar=False,
        )
        return vectors.tolist()


def pick_device() -> str:
    requested = os.environ.get("EMBED_DEVICE", "").strip()
    if requested:
        return requested
    import torch

    return "mps" if torch.backends.mps.is_available() else "cpu"


def load_engine() -> Engine:
    model_name = os.environ.get("EMBED_MODEL", "").strip() or DEFAULT_MODEL
    return Engine(model_name, pick_device())


@asynccontextmanager
async def lifespan(app: FastAPI):
    # 起動時にモデルを1回だけ読み込む（初回は Hugging Face から取ってくる）
    app.state.engine = load_engine()
    yield


app = FastAPI(title="idea embedder", lifespan=lifespan)


class EmbeddingsRequest(BaseModel):
    input: Any = None
    model: str | None = None  # 付いていても無視する


@app.get("/health")
def health() -> dict[str, Any]:
    engine: Engine = app.state.engine
    return {"ok": True, "model": engine.model_name, "device": engine.device}


@app.post("/v1/embeddings")
def embeddings(req: EmbeddingsRequest) -> dict[str, Any]:
    engine: Engine = app.state.engine
    raw = req.input
    if isinstance(raw, str):
        texts = [raw]
    elif isinstance(raw, list) and all(isinstance(t, str) for t in raw):
        texts = raw
    else:
        raise HTTPException(status_code=400, detail="input は文字列か、文字列の配列にしてください")
    if not texts or any(not t.strip() for t in texts):
        raise HTTPException(status_code=400, detail="input が空です")

    vectors = engine.encode(texts)
    return {
        "object": "list",
        "model": engine.model_name,
        "data": [
            {"object": "embedding", "index": i, "embedding": v}
            for i, v in enumerate(vectors)
        ],
    }


class UmapRequest(BaseModel):
    vectors: str  # float32 のバイト列を base64 で包んだもの（n × dim）
    n: int
    dim: int
    seed: int = 42


@app.post("/v1/umap")
def umap_positions(req: UmapRequest) -> dict[str, Any]:
    """ベクトルを2次元の座標にする（言葉の地図）。同じ seed なら同じ地図になる。"""
    import numpy as np
    import umap

    raw = base64.b64decode(req.vectors)
    if req.n < 3 or req.dim < 1 or len(raw) != req.n * req.dim * 4:
        raise HTTPException(status_code=400, detail="vectors の大きさが n × dim と合いません")
    matrix = np.frombuffer(raw, dtype=np.float32).reshape(req.n, req.dim)
    positions = umap.UMAP(
        n_components=2,
        n_neighbors=15,
        min_dist=0.1,
        metric="cosine",
        random_state=req.seed,
    ).fit_transform(matrix)
    return {"positions": positions.astype(float).tolist()}
