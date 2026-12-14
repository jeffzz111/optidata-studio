"""Exports the seeded library tables to CSV for the deliverable zip."""
from library_db import LibraryStore

store = LibraryStore()
for table in ("books", "members", "loans"):
    store.connection.execute(
        f"COPY (SELECT * FROM {table} ORDER BY 1) TO 'data/{table}.csv' (HEADER)"
    )
store.close()
print("CSV export done")
