import sqlite3
import sys
import os

filename = sys.argv[1]

conn = sqlite3.connect(f"file:{os.path.abspath(filename)}?mode=ro", uri=True)

for table, count in conn.execute("""
    SELECT table_name, NULL
    FROM gpkg_contents
    WHERE data_type = 'features'
"""):
    n = conn.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0]
    print(f"Table: {table}")
    print(f"Polygons: {n:,}")

print(f"File size: {os.path.getsize(filename) / 1024**3:.2f} GB")