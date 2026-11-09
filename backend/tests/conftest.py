import zlib
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import config, db, embed, vectors
from app.main import app

DIM = 64

# 決まった言葉には決まったベクトルを返す（夜・月・星・宵は近い）。
# それ以外の言葉は、言葉ごとに決まった、ばらばらのベクトル（夜とは直角）。
FIXED = {
    "夜": {0: 1.0},
    "月": {0: 0.95, 1: 0.3},
    "星": {0: 0.9, 2: 0.4},
    "宵": {0: 0.97, 3: 0.2},
}


def fake_vector(text: str) -> np.ndarray:
    v = np.zeros(DIM, dtype=np.float32)
    if text in FIXED:
        for i, x in FIXED[text].items():
            v[i] = x
    else:
        rng = np.random.default_rng(zlib.crc32(text.encode("utf-8")))
        v[8:] = rng.normal(size=DIM - 8)
    return v / np.linalg.norm(v)


class FakeEmbedder:
    def __init__(self) -> None:
        self.up = True
        self.calls: list[list[str]] = []

    def embed_texts(self, texts: list[str]):
        if not self.up:
            return None
        self.calls.append(list(texts))
        return np.vstack([fake_vector(t) for t in texts])

    def embed_health(self) -> bool:
        return self.up


@pytest.fixture
def fake(monkeypatch):
    f = FakeEmbedder()
    monkeypatch.setattr(embed, "embed_texts", f.embed_texts)
    monkeypatch.setattr(embed, "embed_health", f.embed_health)
    return f


TEST_DATA_DIR = Path(__file__).resolve().parent / "data"


@pytest.fixture(autouse=True)
def tmp_db(tmp_path, monkeypatch):
    # テストは、決まった語彙表（tests/data/ の200語と80組）で動かす
    monkeypatch.setattr(config, "DATA_DIR", TEST_DATA_DIR)
    monkeypatch.setenv("DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.setenv("EMBED_MODEL", "test-model")
    vectors.invalidate()
    yield tmp_path / "test.db"
    vectors.invalidate()


@pytest.fixture
def client(fake):
    with TestClient(app) as c:
        yield c


@pytest.fixture
def seeded(client):
    """語彙表を読み込み、ベクトルも作った状態。"""
    from app import seed

    seed.run()
    return client
