"""Custom column types.

`Embedding` stores a fixed-size float vector. The database column is a pgvector `vector(N)` when the extension is
installed (Docker image, managed Postgres) and a plain `real[]` otherwise (portable Windows dev setup). The
migration chooses the column type. Values are always bound as a float array; pgvector defines an assignment cast
from float8[] to vector, so the same INSERT works for both. `app.ai.vector_store` handles search for each backend.
"""

from typing import Any

from sqlalchemy.types import UserDefinedType

EMBEDDING_DIM = 384  # sentence-transformers/all-MiniLM-L6-v2


class Embedding(UserDefinedType):
    cache_ok = True

    def __init__(self, dim: int = EMBEDDING_DIM):
        self.dim = dim

    def get_col_spec(self, **kw: Any) -> str:
        return "real[]"

    def bind_processor(self, dialect):
        dim = self.dim

        def process(value):
            if value is None:
                return None
            values = [float(v) for v in value]
            if len(values) != dim:
                raise ValueError(f"Embedding must have {dim} dimensions, got {len(values)}")
            return values

        return process

    def result_processor(self, dialect, coltype):
        def process(value):
            if value is None:
                return None
            if isinstance(value, str):  # pgvector text output: "[0.1,0.2,...]"
                inner = value.strip().strip("[]{}")
                return [float(v) for v in inner.split(",")] if inner else []
            return [float(v) for v in value]

        return process
