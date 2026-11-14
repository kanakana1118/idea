"""embedder（言葉をベクトルにするサーバー）の呼び出し。

止まっている・時間切れ・エラーのときは、例外を投げずに None を返す
（画面を止めないため。None は「使えない」の意味）。
"""

import httpx
import numpy as np

from . import config

TIMEOUT = 10.0  # 秒


def _normalize(vectors: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return vectors / norms


def embed_texts(texts: list[str]) -> np.ndarray | None:
    """言葉の一覧をベクトルにする。形は (言葉の数, 次元)。使えないときは None。"""
    if not texts:
        return np.zeros((0, 0), dtype=np.float32)
    try:
        response = httpx.post(
            f"{config.embed_url()}/v1/embeddings",
            json={"input": texts},
            timeout=TIMEOUT,
        )
        response.raise_for_status()
        data = sorted(response.json()["data"], key=lambda d: d["index"])
        vectors = np.array([d["embedding"] for d in data], dtype=np.float32)
        if vectors.ndim != 2 or vectors.shape[0] != len(texts):
            return None
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        return None
    # 念のため、長さを 1 にそろえ直す
    return _normalize(vectors)


def embed_health() -> bool:
    """embedder の /health が返ってくるか。"""
    try:
        response = httpx.get(f"{config.embed_url()}/health", timeout=TIMEOUT)
        return response.status_code == 200
    except httpx.HTTPError:
        return False
