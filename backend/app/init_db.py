
from app.db import Base, engine
import app.models  # noqa: F401 - registers the tables


if __name__ == "__main__":
    Base.metadata.create_all(engine)
    print("tables created")
