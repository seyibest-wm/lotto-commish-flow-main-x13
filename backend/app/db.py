import os, psycopg
from contextlib import contextmanager
from dotenv import load_dotenv
load_dotenv()

DB_URL = os.getenv("DATABASE_URL")

@contextmanager
def get_conn():
    with psycopg.connect(DB_URL) as conn:
        yield conn
