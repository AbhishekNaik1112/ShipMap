# Normalized Minor-Unit Schema & Integrity Constraints

Create a SQLite connection helper and normalized relational DDL for `accounts`, `categories`, and `entries`.

## Expected Behavior

- `open_connection(db_path)` opens a `sqlite3.Connection`, executes `PRAGMA foreign_keys = ON;`, and sets `row_factory = sqlite3.Row`.
- `init_schema(conn)` creates:
  - `accounts(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, currency TEXT NOT NULL CHECK(length(currency) = 3))`
  - `categories(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE)`
  - `entries(id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), category_id INTEGER NOT NULL REFERENCES categories(id), entry_type TEXT NOT NULL CHECK(entry_type IN ('debit', 'credit')), amount_cents INTEGER NOT NULL CHECK(amount_cents > 0), occurred_at TEXT NOT NULL, note TEXT NOT NULL DEFAULT '')`
- `record_entry(...)` inserts a validated entry using parameterized SQL (`?` placeholders) and returns the new row ID.
