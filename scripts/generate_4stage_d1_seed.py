#!/usr/bin/env python3
"""Generate idempotent D1 SQL seed expanding all 10 tracks to a complete
4-stage progression: First Principles (0) -> Beginner (1) -> Intermediate (2) -> Advanced (3).
"""

from __future__ import annotations

import json
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
OUT_SQL = REPO_ROOT / "infra" / "d1" / "seeds" / "0003_four_stage_curriculum_seed.sql"
UPDATED_AT = "2026-12-27T12:30:00Z"


def sql_str(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def sql_json(value: object) -> str:
    return sql_str(json.dumps(value, ensure_ascii=False))


def make_py_exercise_files(mod_name: str, fn_name: str, doc: str, ex_title: str) -> tuple[list[dict[str, str]], list[dict[str, str]]]:
    starter = [
        {
            "path": f"{mod_name}.py",
            "content": (
                f'"""{ex_title}."""\n\n'
                "from __future__ import annotations\n\n"
                f"def {fn_name}(payload: dict) -> dict:\n"
                f'    """{doc}"""\n'
                '    raise NotImplementedError("Implement this step using first-principles invariants.")\n'
            ),
        }
    ]
    tests = [
        {
            "path": f"test_{mod_name}.py",
            "content": (
                f"import pytest\n"
                f"from {mod_name} import {fn_name}\n\n"
                f"def test_{fn_name}_contract() -> None:\n"
                f'    result = {fn_name}({{"ok": True, "sample": "value"}})\n'
                f'    assert isinstance(result, dict)\n'
                f'    assert result.get("ok") is True\n'
            ),
        }
    ]
    return starter, tests


def make_ts_exercise_files(mod_name: str, fn_name: str, doc: str, ex_title: str) -> tuple[list[dict[str, str]], list[dict[str, str]]]:
    starter = [
        {
            "path": f"{mod_name}.ts",
            "content": (
                f"// {ex_title}\n"
                "export interface StepInput {\n"
                "  ok: boolean;\n"
                "  sample: string;\n"
                "}\n\n"
                f"export function {fn_name}(input: StepInput): Record<string, unknown> {{\n"
                f"  // {doc}\n"
                '  throw new Error("Implement this step using explicit state & boundary invariants.");\n'
                "}\n"
            ),
        }
    ]
    tests = [
        {
            "path": f"{mod_name}.test.ts",
            "content": (
                'import assert from "node:assert/strict";\n'
                'import test from "node:test";\n'
                f'import {{ {fn_name} }} from "../starter/{mod_name}.ts";\n\n'
                f'test("{fn_name} satisfies boundary contract", () => {{\n'
                f'  const result = {fn_name}({{ ok: true, sample: "value" }});\n'
                '  assert.equal(result.ok, true);\n'
                "});\n"
            ),
        }
    ]
    return starter, tests


SOURCES: list[dict[str, object]] = [
    {
        "id": "clrs-algorithms",
        "type": "book",
        "title": "Introduction to Algorithms (4th Edition)",
        "authors": ["Thomas H. Cormen", "Charles E. Leiserson", "Ronald L. Rivest", "Clifford Stein"],
        "year": 2022,
        "isbn": "9780262046305",
        "publisher": "MIT Press",
        "url": "https://mitpress.mit.edu/9780262046305/introduction-to-algorithms/",
    },
    {
        "id": "mdn-dom-events",
        "type": "official_doc",
        "title": "MDN Web Docs: Introduction to Events & Box Model",
        "authors": ["Mozilla Contributors"],
        "year": 2025,
        "isbn": None,
        "publisher": "MDN",
        "url": "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting/Events",
    },
    {
        "id": "jurafsky-martin-slp3",
        "type": "book",
        "title": "Speech and Language Processing (3rd Edition Draft)",
        "authors": ["Dan Jurafsky", "James H. Martin"],
        "year": 2025,
        "isbn": None,
        "publisher": "Stanford University",
        "url": "https://web.stanford.edu/~jurafsky/slp3/",
    },
    {
        "id": "ongaro-raft-2014",
        "type": "paper",
        "title": "In Search of an Understandable Consensus Algorithm (Raft)",
        "authors": ["Diego Ongaro", "John Ousterhout"],
        "year": 2014,
        "isbn": None,
        "publisher": "USENIX ATC",
        "url": "https://raft.github.io/raft.pdf",
    },
    {
        "id": "pro-git-chacon",
        "type": "book",
        "title": "Pro Git (2nd Edition)",
        "authors": ["Scott Chacon", "Ben Straub"],
        "year": 2014,
        "isbn": "9781484200773",
        "publisher": "Apress",
        "url": "https://git-scm.com/book/en/v2",
    },
    {
        "id": "unicode-utf8-std",
        "type": "official_doc",
        "title": "The Unicode Standard: UTF-8 Encoding Forms",
        "authors": ["Unicode Consortium"],
        "year": 2024,
        "isbn": None,
        "publisher": "Unicode Consortium",
        "url": "https://www.unicode.org/versions/latest/",
    },
]

# 20 new concepts covering first principles & stage 2/3 topics
CONCEPTS: list[dict[str, object]] = [
    ("utf8-bytes-and-streams", "UTF-8 Encoding, Byte Streams & Exit Codes",
     "Text must be explicitly encoded as UTF-8 bytes at I/O boundaries, processed cleanly across chunked streams, and exited with deterministic status codes.",
     "unicode-utf8-std", ["encoding", "streams", "cli"],
     ("Split raw bytes vs characters", "Python str stores Unicode code points while files and sockets carry bytes. Always decode with UTF-8 at boundaries.", "A postal envelope holds folded letters; you open the envelope (decode bytes) before reading sentences."),
     ("Process streams incrementally", "Read or pipe line-delimited streams line by line rather than buffering gigabyte inputs into memory.", "Wash dishes one plate off the conveyor belt instead of piling all 10,000 plates onto one table."),
     ("Signal failure via exit codes", "Return 0 strictly for full success and non-zero (1 or 2) when input validation or processing fails.", "A traffic light gives green (0) or red (non-zero) so scripts behind you know whether to stop.")),
    ("git-content-addressed-objects", "Git Content-Addressed Objects & Trees",
     "Git stores snapshots as immutable blobs, trees, and commits keyed by SHA digests rather than diffs, making history verifiable and branch pointers cheap.",
     "pro-git-chacon", ["git", "internals", "hashing"],
     ("Hash content to address blobs", "Every file snapshot becomes a blob addressed by its hash so identical files are stored once.", "Think of a coat check ticket whose number is computed from the exact coat itself."),
     ("Compose blobs into trees and commits", "Directories map names to blob/tree hashes, and commits link a root tree to parent commits.", "Each photo album page records which photo prints sit on the page and which album came before it."),
     ("Move branch refs cleanly", "Branches are lightweight movable labels pointing to commit hashes rather than copies of folders.", "Moving a sticky-note bookmark forward takes zero copying of pages.")),
    ("asymptotic-complexity-big-o", "Asymptotic Growth (Big-O) & Tradeoffs",
     "Big-O characterizes how runtime and memory scale with input size N, separating quadratic nested loops from linear scans and logarithmic lookups.",
     "clrs-algorithms", ["algorithms", "complexity", "performance"],
     ("Count worst-case work per item", "Ask how many steps happen for each element: scanning a list for every item gives N*N work.", "Checking every guest's name against the whole guest list for each entrant grows quadratically."),
     ("Measure memory vs time", "Hash indexes trade extra memory for O(1) lookup, avoiding repeated full-list scans.", "An alphabetical book index takes a few extra pages at the back so lookups happen immediately."),
     ("Verify growth with benchmarks", "Always time small N vs 10x N inputs empirically to confirm theoretical scaling.", "Time both 100 items and 1,000 items to verify time grows ~10x rather than ~100x.")),
    ("hash-table-collision-probing", "Hash Tables, Collisions & Load Factor",
     "Hash maps convert keys to array bucket indices in O(1) average time, resolving collisions via chaining or open addressing and resizing before load degrades.",
     "clrs-algorithms", ["data-structures", "hashing", "sde"],
     ("Map keys into fixed buckets", "Compute hash(key) % bucket_count to jump straight to an array slot.", "A 26-drawer filing cabinet routes names straight by first letter instead of flipping every folder."),
     ("Handle bucket collisions safely", "Store matching key-value pairs in chains or probe slots, checking equality on exact keys.", "When two names share the same locker, keep a labeled divider for each inside."),
     ("Rehash above target load factor", "Double buckets and re-insert entries once entries/buckets exceeds ~0.75 to preserve O(1) lookups.", "Move to a bigger dining hall before tables get crowded and queues stall.")),
    ("css-box-model-and-flow", "CSS Box Model, Flexbox & Grid Flow",
     "Every rendered DOM element computes content, padding, border, and margin dimensions (preferably box-sizing: border-box) positioned through normal flow, Flexbox, or Grid.",
     "mdn-dom-events", ["css", "layout", "frontend"],
     ("Use border-box sizing everywhere", "With border-box, padding and border sit inside declared width rather than expanding elements unexpectedly.", "Picture ordering a 30cm picture frame where mat width sits inside the frame rather than widening it."),
     ("Align 1D vs 2D axes cleanly", "Use Flexbox for single-axis bars/toolbars and CSS Grid for explicit 2D columns and rows.", "Flexbox is a bookshelf row; Grid is a checkerboard spreadsheet."),
     ("Prevent horizontal overflow early", "Set min-width: 0 on flex/grid children so long code blocks scroll internally without stretching the page.", "Give a long scroll its own box so it doesn't push the living room wall outward.")),
    ("dom-event-bubbling-delegation", "DOM Event Propagation, Bubbling & Delegation",
     "Browser UI events capture down to targets and bubble up ancestor nodes, letting parent containers handle dynamic child interactions with one delegated listener.",
     "mdn-dom-events", ["dom", "events", "frontend"],
     ("Track target vs currentTarget", "event.target is the clicked leaf while event.currentTarget is the container handling the listener.", "A reception desk answers calls routed from any office extension."),
     ("Delegate dynamic lists safely", "Attach one listener on a stable parent list and inspect closest('[data-id]') instead of binding 500 listeners.", "Post one guard at the hallway entrance rather than one outside every locker."),
     ("Avoid accidental default navigation", "Call preventDefault() strictly when intercepting forms/links without breaking accessible keyboard behavior.", "Only intercept standard submit clicks when your client handler owns the submission.")),
    ("http-wire-status-semantics", "HTTP Request Line, Headers & Status Semantics",
     "HTTP exchanges plain method/path/header/body envelopes where idempotent methods and accurate 2xx/4xx/5xx codes drive caching, retries, and client behavior.",
     "rfc-9110-http", ["http", "backend", "protocols"],
     ("Parse start line and headers cleanly", "Normalize header names case-insensitively and enforce explicit Content-Length framing.", "Mail sorting reads standardized address lines regardless of uppercase or lowercase ink."),
     ("Choose exact status codes", "Return 201 for created resources, 400/422 for bad input, 401/403 for auth/permissions, and 429 for throttling.", "Giving callers 'wrong password' vs 'server down' saves hours of guesswork."),
     ("Honor method safety guarantees", "GET never mutates state; PUT/DELETE remain idempotent under network retries.", "Checking your bank balance must never transfer money.")),
    ("parameterized-sql-transactions", "Parameterized SQL Queries & ACID Transactions",
     "Separating SQL syntax from bound parameter values blocks SQL injection, while explicit BEGIN/COMMIT transactions ensure multi-row updates never leave partial state.",
     "rfc-9110-http", ["sql", "security", "backend"],
     ("Bind every user input as a parameter", "Pass values separately from SQL strings so user quotes never execute as SQL commands.", "Fill names into printed form boxes rather than letting callers rewrite the contract text."),
     ("Wrap multi-step writes in transactions", "Debit + credit updates must either both commit or both roll back on error.", "Transferring money moves funds from pocket A to pocket B in one atomic motion."),
     ("Index lookup and sort columns", "Add B-tree indexes matching frequent WHERE/ORDER BY predicates to avoid full table scans.", "Look up phone numbers via sorted directory headings instead of reading page 1 to 1000.")),
    ("http-cookies-sessions-csrf", "Cookies, HttpOnly Sessions & CSRF Boundaries",
     "Browser sessions rely on signed HttpOnly cookies paired with Origin/CSRF token checks on mutating requests so cross-site scripts cannot forge actions or read tokens.",
     "rfc-9110-http", ["auth", "cookies", "fullstack"],
     ("Keep session tokens HttpOnly & SameSite", "Marking cookies HttpOnly blocks document.cookie XSS theft while SameSite=Lax curbs cross-site POSTs.", "Lock your hotel keycard inside a sealed wristband JavaScript cannot read."),
     ("Verify Origin on mutations", "Reject state-changing POST/PUT/DELETE requests whose Origin header does not match the site host.", "Check the caller ID before honoring wire transfer requests."),
     ("Keep UI stateless and authoritative on server", "Send typed DTOs from server endpoints instead of trusting client role flags.", "A theme park checks your wristband at the gate rather than asking if you think you're VIP.")),
    ("subword-tokenization-bpe", "Subword Tokenization & Context Budgeting",
     "Language models process discrete subword token IDs rather than characters or raw words; counting exact tokens prevents truncated prompts and broken JSON.",
     "jurafsky-martin-slp3", ["tokens", "llm", "genai"],
     ("Split text into stable subword pieces", "Frequent words stay whole tokens while rare words break into predictable subword chunks.", "Common words act like pre-built LEGO blocks; rare names snap together from smaller bricks."),
     ("Reserve output and system token headroom", "Total prompt + max_tokens must stay strictly inside the model context limit.", "Pack luggage leaving room for souvenirs on the return trip."),
     ("Measure token cost deterministically", "Budget retrieved chunks by real token counts before building prompts.", "Weigh boxes before shipping instead of guessing by height.")),
    ("vector-cosine-bm25-math", "Vector Cosine Similarity & BM25 Math From Scratch",
     "Cosine similarity measures directional alignment between dense embeddings while BM25 scores rare exact keyword frequency with saturation and length normalization.",
     "jurafsky-martin-slp3", ["embeddings", "bm25", "retrieval"],
     ("Normalize vector magnitude with cosine", "Dot product divided by vector norms compares topic angle without bias toward longer documents.", "Compare two compass headings regardless of how fast each hiker walked."),
     ("Reward rare exact terms with IDF", "BM25 gives rare identifiers like error codes high weight while saturating repeated words.", "Seeing 'ECONNRESET' once beats seeing 'the' fifty times."),
     ("Combine lexical and semantic signals", "Reciprocal rank fusion merges sparse BM25 rankings with dense semantic neighbors cleanly.", "Ask both an index keyword clerk and a subject-matter librarian, then blend their top picks.")),
    ("ast-static-analysis-diffs", "AST Parsing, Unified Diffs & Deterministic Gates",
     "Inspecting parsed Abstract Syntax Trees and bounded unified diffs verifies structural code invariants reliably without fragile regex matching.",
     "pro-git-chacon", ["ast", "diffs", "ai-first"],
     ("Walk syntax trees instead of grepping text", "AST visitors inspect real function signatures, imports, and banned patterns ignoring comments.", "Read a building blueprint rather than counting words in the contractor's notes."),
     ("Constrain edits to target file scopes", "Parse unified diffs to ensure patches touch only approved paths and stay within size bounds.", "Only sign off on repairs inside the approved work-order rooms."),
     ("Run deterministic gates before merge", "Require typecheck, lint, and tests to pass after every automated patch.", "Inspect brakes and headlights after every tune-up before handing keys back.")),
    ("classification-metrics-precision-recall", "Confusion Matrix, Precision, Recall & F1",
     "Evaluating classifiers and judges requires separating false positives from false negatives using precision, recall, F1, and ROC/PR curves rather than raw accuracy.",
     "jurafsky-martin-slp3", ["metrics", "evaluation", "benchmarks"],
     ("Track all four confusion cells", "Count TP, FP, TN, and FN separately—99% accuracy fails completely on 1% rare bugs.", "Saying a smoke detector is 99% right by never beeping misses every actual fire."),
     ("Balance precision vs recall intentionally", "Precision measures how clean positives are; recall measures how few real positives escaped.", "A strict spam filter avoids deleting good mail (precision) while catching spam (recall)."),
     ("Compute harmonic mean F1 carefully", "F1 punishes extreme imbalance where precision is 100% and recall is near zero.", "Both wings of an airplane matter; one strong wing doesn't keep it flying.")),
    ("bootstrap-confidence-intervals", "Bootstrap Resampling & Score Calibration",
     "Resampling evaluation examples with replacement estimates confidence intervals for benchmark deltas, separating real model gains from sample noise.",
     "clrs-algorithms", ["statistics", "bootstrap", "evals"],
     ("Resample test items with replacement", "Draw 1,000 bootstrap samples of the same N items to measure score spread without assuming normality.", "Re-shuffle survey cards repeatedly to see how stable the average score really is."),
     ("Check paired significance on diffs", "Compare two models on identical examples before declaring a 1.5% win real.", "Race both runners on the same track on the same day rather than comparing different courses."),
     ("Inspect calibration reliability curves", "When a judge says 80% confidence, it should actually be right ~80% of the time.", "A weather forecaster saying 70% rain should see rain on 7 out of 10 those days.")),
    ("boundary-value-test-doubles", "Boundary-Value Analysis & Test Doubles",
     "Testing edges (0, empty, max-1, max, negative) catches off-by-one bugs early, while explicit Fakes, Stubs, and Spies isolate units from slow external dependencies.",
     "growing-oo-software-tests", ["testing", "doubles", "qa"],
     ("Test exact threshold boundaries", "Check N-1, N, and N+1 plus empty inputs where off-by-one comparisons hide.", "Check doorway height with both a 1.99m and 2.01m box, not only 1.00m."),
     ("Use lightweight in-memory Fakes", "Fakes implement real repository contracts in memory instead of brittle deep method-call mocks.", "Practice driving on a realistic simulator instead of taping fake dashboards to a chair."),
     ("Keep tests hermetic and repeatable", "Inject clocks and random seeds so tests pass identically on Monday and Friday.", "Bake from measured grams and oven timers instead of 'eyeballing until sunny'.") ),
    ("structured-logging-trace-context", "Structured JSON Logging & Trace Correlation",
     "Emitting machine-parseable JSON logs stamped with correlation trace IDs lets teams filter, alert, and stitch distributed requests across services in milliseconds.",
     "sre-book-google", ["observability", "logging", "foundation"],
     ("Log structured key-value fields", "Emit JSON objects with request_id, latency_ms, and status instead of freeform strings.", "Use pre-printed shipping labels instead of handwritten paragraphs on boxes."),
     ("Propagate correlation IDs across hops", "Attach one request ID across API, queue, and DB calls so every related line filters together.", "Put the same tracking barcode on every parcel in one order."),
     ("Scrub secrets and tokens before logging", "Redact Authorization headers, cookies, and API keys automatically at logger boundaries.", "Black out card numbers before filing paper receipts.")),
    ("feature-flags-consistent-rollouts", "Deterministic Feature Flags & Gradual Rollouts",
     "Consistent hashing of user or tenant IDs maps percentages smoothly to feature variants while keeping a zero-deploy kill switch ready if errors spike.",
     "sre-book-google", ["feature-flags", "rollout", "architecture"],
     ("Decouple deploy from release", "Ship dark code behind a flag so activation happens instantaneously without rebuilding.", "Wire light switches during construction so turning rooms on takes one flip later."),
     ("Hash user ID + flag key consistently", "Using SHA-256(flag:userId) guarantees a user stays in the same 10% bucket across page reloads.", "Assign locker numbers deterministically from student ID rather than rolling dice every visit."),
     ("Wire kill-switch circuit breakers", "Drop rollout back to 0% immediately when error rates breach budgets.", "Pull the emergency breaker before inspecting faulty wiring.")),
    ("consensus-leases-distributed-locks", "Consensus Leases, Fencing Tokens & Leader Election",
     "Distributed job schedulers use time-bounded leases and monotonically increasing fencing tokens so stalled old workers never overwrite newer winners.",
     "ongaro-raft-2014", ["distributed-systems", "leases", "consensus"],
     ("Bound every lock with a TTL lease", "Always expire locks automatically so a crashed worker never deadlocks the whole cluster forever.", "A library checkout has a return date so lost books don't freeze shelves permanently."),
     ("Guard writes with fencing tokens", "Attach an increasing token number to every lock grant so storage rejects stale delayed writes.", "Stamped boarding numbers let gate agents spot yesterday's expired pass immediately."),
     ("Renew heartbeats well before expiry", "Refresh active leases at ~1/3 TTL to tolerate brief GC or network jitter.", "Refuel before the tank hits empty, not on the last kilometer.")),
    ("ui-virtualization-frame-budgets", "List Virtualization & 16ms Frame Budgets",
     "Rendering only visible viewport rows keeps large 50,000-row grids responsive within 16ms frames without triggering expensive layout thrashing.",
     "mdn-dom-events", ["performance", "virtualization", "frontend"],
     ("Mount only the visible window + overscan", "Render ~30 visible rows inside a sized scroll container rather than 50,000 DOM nodes.", "Show only the pages open on your desk rather than wallpaper-taping all 1,000 book pages to walls."),
     ("Batch DOM reads before writes", "Avoid interleaving offsetHeight reads and style writes inside loops to prevent layout thrashing.", "Measure every window in the house first, then cut all blinds in one batch."),
     ("Memoize row cells stably", "Keep scroll positions and cell keys stable to avoid unnecessary re-renders while scrolling.", "Slide a window frame across static text without rewriting every line.")),
    ("signals-ports-dns-containers", "Process Signals, TCP Ports, DNS & Container Layers",
     "Production services handle graceful SIGTERM shutdowns, bind ephemeral vs explicit TCP ports cleanly, resolve DNS records, and order immutable container layers for cache reuse.",
     "sre-book-google", ["devops", "containers", "networking"],
     ("Catch SIGTERM for graceful drain", "Stop accepting new traffic on SIGTERM and finish in-flight requests before timeout.", "Lock the store front door at closing time while letting existing shoppers finish checking out."),
     ("Bind 0.0.0.0 vs loopback intentionally", "Understand loopback (127.0.0.1) vs container interface (0.0.0.0) and port conflicts early.", "Front desk vs internal intercom extensions serve totally different callers."),
     ("Order container layers from cold to hot", "Install dependencies before copying frequently changing source files so layer caches stay warm.", "Build house walls once and repaint trim often rather than demolishing walls for new paint.")),
]

# Track ordering + updated builds_on + new projects across all 10 tracks (4 projects per track core chain, preserving all existing projects)
NEW_PROJECTS: list[dict[str, object]] = [
    # 00-foundation Stage 0, 2, 3
    ("fp-bytes-streams-git-objects", "00-foundation", "Bytes, Streams, Exit Codes & Git Objects From Scratch", "foundation", "first_principles", 3, "wasm",
     ["Python 3.11+", "UTF-8", "JSONL Streams", "SHA-256"], [], 0,
     "Understand how text becomes UTF-8 bytes, how line streams stay bounded in memory, how exit codes chain CLI tools, and how Git hashes objects into content-addressed trees.",
     "Decode/encode UTF-8 safely, build a bounded JSONL stream filter, and implement a tiny content-addressed blob & tree store like Git.",
     "Deliver a zero-dependency foundation lab proving exact UTF-8 byte slicing, streaming line aggregation, and deterministic object hashing.",
     "mitsuhiko/click", "https://github.com/pallets/click", ["src/click/termui.py"], "How does Click handle Unicode streams and CLI exit codes cleanly?",
     [("01-utf8-stream-decoder", "UTF-8 Boundary & Stream Line Counter", "utf8-bytes-and-streams", "fp_bytes", "summarize_utf8_stream", "Count UTF-8 characters vs bytes and valid lines cleanly without crashing on surrogate edges."),
      ("02-exit-code-pipeline", "Deterministic CLI Pipeline Exit Code Router", "utf8-bytes-and-streams", "fp_pipeline", "evaluate_pipeline", "Map validation errors, I/O errors, and empty passes to POSIX exit codes 0, 1, and 2."),
      ("03-content-addressed-blob-tree", "Content-Addressed Blob & Tree Store", "git-content-addressed-objects", "fp_git_obj", "hash_object_tree", "Hash file blobs into SHA-256 keys and assemble an immutable tree manifest.")]),

    ("structured-logging-observability-cli", "00-foundation", "Structured Logger & Correlation Trace CLI", "intermediate", "intermediate", 4, "wasm",
     ["Python 3.11+", "JSON Logs", "Redaction"], ["sql-expense-ledger"], 3,
     "Upgrade raw print debugging into structured JSON logs with correlation trace IDs, secret redaction rules, and fast latency percentile summaries.",
     "Build a thread-safe structured JSON logger with sensitive-field scrubbing and an offline log-stream p50/p95 analyzer.",
     "Ship an instrumented logging & log-inspection toolkit that never leaks secrets and computes exact latency buckets.",
     "hynek/structlog", "https://github.com/hynek/structlog", ["src/structlog/processors.py"], "How does structlog compose processor chains for scrubbing and formatting?",
     [("01-json-log-redactor", "Structured JSON Formatter & Secret Scrubber", "structured-logging-trace-context", "log_redactor", "format_and_scrub", "Emit canonical JSON log lines while redacting tokens, passwords, and Authorization headers."),
      ("02-trace-correlation-context", "Request Trace Context Propagator", "structured-logging-trace-context", "trace_ctx", "propagate_trace", "Inject and inherit parent/child trace IDs cleanly across nested task calls."),
      ("03-latency-percentile-rollup", "Streaming p50/p95/p99 Log Analyzer", "asymptotic-complexity-big-o", "log_rollup", "summarize_latencies", "Aggregate status counts and exact p50/p95 latencies from JSONL log events.")]),

    ("distributed-config-feature-flag-engine", "00-foundation", "Deterministic Feature Flag & Config Engine", "advanced", "advanced", 5, "wasm",
     ["Python 3.11+", "Consistent Hashing", "Versioning"], ["structured-logging-observability-cli"], 4,
     "Build a deterministic percentage-rollout and kill-switch engine that keeps users pinned consistently without database round-trips per check.",
     "Implement consistent SHA-256 bucket hashing, multi-rule targeting, and versioned config snapshot diffing with instant rollback.",
     "Deliver a zero-network deterministic feature-flag evaluator supporting gradual rollouts, overrides, and audit diffs.",
     "open-feature/python-sdk", "https://github.com/open-feature/python-sdk", ["openfeature/api.py"], "How does OpenFeature separate flag evaluation context from provider storage?",
     [("01-consistent-rollout-bucketer", "Deterministic Percentage Rollout Bucketer", "feature-flags-consistent-rollouts", "flag_bucketer", "evaluate_bucket", "Hash flag_key + user_id stably into 0..99 buckets so rollouts remain sticky."),
      ("02-targeting-rule-evaluator", "Segment Override & Kill-Switch Evaluator", "feature-flags-consistent-rollouts", "flag_rules", "evaluate_flag", "Evaluate kill switches, explicit allowlists, and environment predicates in priority order."),
      ("03-versioned-config-snapshot", "Versioned Config Rollback & Diff Engine", "git-content-addressed-objects", "flag_snapshot", "diff_and_rollback", "Compute minimal rule diffs between snapshots and support atomic version rollback.")]),

    # 01-core-sde Stage 0, 3
    ("fp-data-structures-complexity", "01-core-sde", "Dynamic Arrays, Hash Maps, Queues & Big-O Lab", "foundation", "first_principles", 4, "wasm",
     ["Python 3.11+", "Data Structures", "Big-O"], [], 0,
     "Build core data structures from raw primitives so you understand memory growth, O(1) hash buckets, bounded queues, and why nested loops bottleneck systems.",
     "Implement a resizing array, open-addressing/chained hash map with load-factor rehashing, and bounded ring-buffer queue from scratch.",
     "Deliver empirically benchmarked O(1)/O(N) core data structures ready to power caches and rate limiters.",
     "python/cpython", "https://github.com/python/cpython", ["Objects/dictobject.c"], "Why does CPython resize dictionaries before 2/3 full?",
     [("01-hash-bucket-probing", "Hash Map Buckets, Collisions & Load Rehashing", "hash-table-collision-probing", "fp_hashmap", "run_hashmap_ops", "Build a hash map supporting set/get/delete with automatic 2x rehashing past 0.75 load."),
      ("02-ring-buffer-queue", "Fixed-Capacity Circular Ring Buffer Queue", "asymptotic-complexity-big-o", "fp_ring", "run_ring_buffer", "Implement O(1) head/tail modulo wraparound enqueue/dequeue without array shifts."),
      ("03-complexity-growth-verifier", "Empirical Quadratic vs Linear Deduplicator", "asymptotic-complexity-big-o", "fp_dedup", "dedup_preserve_order", "Replace an O(N^2) list scan with a hash-backed O(N) order-preserving deduplicator.")]),

    ("distributed-job-scheduler-raft-lease", "01-core-sde", "Distributed Lease & Fencing-Token Job Scheduler", "advanced", "advanced", 5, "wasm",
     ["Python 3.11+", "Fencing Tokens", "Priority Queue"], ["rate-limiter-circuit-breaker"], 3,
     "Coordinate background workers across nodes safely so dead workers release locks via leases and zombie slow workers cannot corrupt state thanks to fencing tokens.",
     "Build a time-leased lock manager issuing monotonic fencing tokens, a retry/dead-letter queue, and a split-brain write guard.",
     "Deliver an end-to-end fault-tolerant distributed scheduler verified against stale-worker split-brain scenarios.",
     "rq/rq", "https://github.com/rq/rq", ["rq/worker.py"], "How do workers renew job heartbeats and isolate failed jobs?",
     [("01-ttl-lease-fencing-lock", "TTL Lease Lock & Monotonic Fencing Tokens", "consensus-leases-distributed-locks", "lease_lock", "acquire_and_fence", "Issue expiring leases paired with monotonically increasing fencing tokens."),
      ("02-storage-fence-validator", "Storage Fencing-Token Write Guard", "consensus-leases-distributed-locks", "fence_guard", "apply_fenced_write", "Reject stale worker mutations carrying fencing tokens older than highest seen token."),
      ("03-dlq-backoff-scheduler", "Priority Retry & Dead-Letter Queue Scheduler", "exponential-backoff-jitter", "dlq_sched", "schedule_retries", "Schedule jittered exponential backoff retries and move exhausted jobs to a DLQ.")]),

    # 02-frontend-engineering Stage 0, 3
    ("fp-dom-layout-events", "02-frontend-engineering", "Semantic DOM Tree, Box/Flex Layout & Event Bubbling", "foundation", "first_principles", 3, "wasm",
     ["TypeScript", "CSS Box Model", "DOM Events"], [], 0,
     "Master how browsers actually compute element boxes, flex tracks, and bubbling DOM events with zero frameworks before adopting React or UI libraries.",
     "Write pure TypeScript models for box-sizing geometry calculation, 1D flex space distribution, and event capture/bubbling delegation.",
     "Complete a framework-free DOM & layout fundamentals workbench verified by deterministic unit tests.",
     "floating-ui/floating-ui", "https://github.com/floating-ui/floating-ui", ["packages/core/src/computePosition.ts"], "How does Floating UI compute layout rects cleanly from coordinates?",
     [("01-border-box-geometry", "CSS Border-Box & Margin Collapse Calculator", "css-box-model-and-flow", "fpBoxModel", "computeBoxMetrics", "Compute outer vs inner content rects accurately under box-sizing: border-box."),
      ("02-flex-axis-distributor", "1D Flexbox Grow/Shrink Track Solver", "css-box-model-and-flow", "fpFlexSolver", "solveFlexTracks", "Distribute remaining container width across flex-grow items respecting min/max bounds."),
      ("03-event-bubbling-router", "Capture/Bubble Event Dispatcher & Delegation", "dom-event-bubbling-delegation", "fpEventBubble", "dispatchDomEvent", "Simulate capture -> target -> bubble traversal honoring stopPropagation().")]),

    ("virtualized-collaborative-grid-performance", "02-frontend-engineering", "Virtualized High-Density Data Grid & Frame Budgeter", "advanced", "advanced", 5, "wasm",
     ["TypeScript", "Virtualization", "Optimistic UI"], ["accessible-headless-primitives"], 3,
     "Keep UIs buttery smooth at 60fps even with 50,000 rows by rendering only the visible viewport window plus overscan and batching DOM layout updates.",
     "Implement a virtual viewport window calculator with variable row heights, keyboard scroll pinning, and batched optimistic cell patches.",
     "Ship a 60fps-capable data grid core verified against 50,000-row scroll indices and frame-budget constraints.",
     "TanStack/virtual", "https://github.com/TanStack/virtual", ["packages/virtual-core/src/index.ts"], "How does TanStack Virtual binary-search variable item offsets?",
     [("01-virtual-window-slicer", "Viewport Range & Overscan Window Calculator", "ui-virtualization-frame-budgets", "virtualWindow", "computeVisibleRange", "Compute startIndex, endIndex, and padding offsets from scrollTop and overscan."),
      ("02-variable-height-prefix-sum", "Binary-Search Variable Row Offset Index", "ui-virtualization-frame-budgets", "offsetIndex", "findRowAtOffset", "Build prefix-sum offsets and binary-search scroll positions in O(log N)."),
      ("03-batched-cell-reconciler", "Debounced Optimistic Cell Edit Queue", "shared-client-server-contracts", "cellQueue", "reconcileCellBatch", "Merge rapid inline edits and reconcile optimistic state against server revisions.")]),

    # 03-backend-engineering Stage 0, 3
    ("fp-http-routing-sql-basics", "03-backend-engineering", "Raw HTTP Envelope, Routing & Parameterized SQL", "foundation", "first_principles", 3, "wasm",
     ["Python 3.11+", "HTTP/1.1", "SQLite"], [], 0,
     "Learn what web frameworks actually do under the hood: parsing HTTP request lines/headers, matching URL path parameters, picking status codes, and running safe SQL queries.",
     "Implement a raw HTTP request parser, a parameterized path router with accurate status mapping, and an injection-safe SQL CRUD repository.",
     "Build a zero-framework HTTP + SQL core verified against malformed requests, SQL injection attempts, and ACID rollbacks.",
     "encode/starlette", "https://github.com/encode/starlette", ["starlette/routing.py"], "How does Starlette compile and match route paths to handlers?",
     [("01-raw-http-envelope-parser", "Raw HTTP Request Line & Header Parser", "http-wire-status-semantics", "fp_http_parse", "parse_http_request", "Parse method, target path, case-insensitive headers, and validate Content-Length."),
      ("02-route-pattern-dispatcher", "Parameterized Route Matcher & Status Selector", "http-wire-status-semantics", "fp_router", "match_and_dispatch", "Match /users/{id} patterns cleanly and return 200, 400, 404, or 405 semantics."),
      ("03-parameterized-sql-crud", "SQL-Injection-Safe Transaction CRUD Helper", "parameterized-sql-transactions", "fp_sql_crud", "run_safe_sql_step", "Bind parameters safely without string interpolation and verify ACID transaction rollback.")]),

    ("multi-region-outbox-cqrs-ledger", "03-backend-engineering", "Multi-Partition Outbox Relay & CQRS Projection Engine", "advanced", "advanced", 5, "wasm",
     ["Python 3.11+", "Outbox", "CQRS", "Idempotency"], ["idempotent-payments-webhooks"], 3,
     "Decouple high-throughput write transactions from read-optimized dashboards using transactional outbox relays, partitioned ordering, and idempotent projections.",
     "Implement an append-only event log, an idempotent CQRS read-model projector handling duplicates, and a lag/dead-letter monitor.",
     "Deliver a deterministic write-to-read CQRS projection pipeline tested against out-of-order and duplicated events.",
     "temporalio/sdk-python", "https://github.com/temporalio/sdk-python", ["temporalio/worker/_workflow.py"], "How do event-sourced workers guarantee deterministic replay?",
     [("01-outbox-partition-dispatcher", "Ordered Outbox Partition Batch Dispatcher", "http-idempotency", "cqrs_outbox", "dispatch_outbox_batch", "Claim uncommitted outbox records cleanly per partition key without losing order."),
      ("02-idempotent-cqrs-projector", "Deduplicating Event-to-ReadModel Projector", "optimistic-concurrency-etags", "cqrs_projector", "project_events", "Maintain processed_event_ids to make read-view projections strictly idempotent."),
      ("03-lag-and-replay-rebuilder", "Projection Watermark Rebuild & Lag Guard", "structured-logging-trace-context", "cqrs_rebuilder", "rebuild_and_check_lag", "Rebuild projection state from event sequence 0 and report consumer lag alerts.")]),

    # 04-fullstack-engineering Stage 0, 2
    ("fp-forms-cookies-state-lifecycle", "04-fullstack-engineering", "HTML Forms, Cookies/Sessions & CSRF Boundary Lab", "foundation", "first_principles", 3, "wasm",
     ["TypeScript", "Cookies", "CSRF", "DTOs"], [], 0,
     "Trace the full browser-to-server-to-browser loop from scratch: form encoding, signed HttpOnly cookies, Origin CSRF checks, and shared JSON validation envelopes.",
     "Build a URL-encoded form parser, signed cookie verifier, Origin CSRF guard, and shared client/server validation adapter.",
     "Ship a framework-free fullstack boundary kit proving end-to-end form validation and session security.",
     "remix-run/remix", "https://github.com/remix-run/remix", ["packages/remix-server-runtime/cookies.ts"], "How does Remix sign and serialize HttpOnly cookies across client and server?",
     [("01-form-payload-validator", "Form Submission Normalizer & Error Bag", "http-cookies-sessions-csrf", "fpFormState", "validateFormSubmission", "Normalize browser form inputs into typed DTOs and structured field error maps."),
      ("02-signed-cookie-csrf-guard", "Signed Cookie Sealer & CSRF Origin Check", "http-cookies-sessions-csrf", "fpCookieCsrf", "verifyCookieAndOrigin", "Verify HMAC-signed session tokens and enforce same-origin checks on POSTs."),
      ("03-optimistic-form-reconciler", "Pending Optimistic Form State Reconciler", "shared-client-server-contracts", "fpOptimistic", "reconcileMutation", "Apply optimistic UI updates cleanly and roll back accurately when server validation rejects.")]),

    ("realtime-collaborative-workspace-sse", "04-fullstack-engineering", "Realtime SSE Event Stream & Last-Write-Wins Sync", "intermediate", "intermediate", 4, "wasm",
     ["TypeScript", "SSE", "Reconnect Backoff", "LWW"], ["typed-fullstack-task-board"], 2,
     "Keep multiple open browser tabs in sync in real time over Server-Sent Events with Last-Event-ID resumption, reconnect jitter, and deterministic LWW conflict resolution.",
     "Implement an SSE wire formatter/parser, Last-Event-ID catchup buffer, and timestamp+actor tie-broken LWW state merger.",
     "Deliver a resilient client/server realtime sync loop tested against dropped connections and stale out-of-order updates.",
     "electric-sql/electric", "https://github.com/electric-sql/electric", ["packages/typescript-client/src/client.ts"], "How does ElectricSQL resume streaming shapes reliably after disconnect?",
     [("01-sse-frame-codec", "SSE Event Stream Formatter & Reconnect Parser", "structured-api-error-envelopes", "sseCodec", "encodeAndParseSse", "Format valid id/event/data SSE frames and extract Last-Event-ID on reconnect."),
      ("02-last-event-id-replay", "Bounded Event Log & Cursor Catchup Buffer", "http-wire-status-semantics", "cursorBuffer", "replaySinceCursor", "Replay missed events since Last-Event-ID or emit a clean full-resync marker."),
      ("03-deterministic-lww-merger", "Clock-Tie-Broken LWW Document Merger", "optimistic-concurrency-etags", "lwwMerge", "mergeDocumentState", "Resolve concurrent edits deterministically via (updatedAt, actorId) ordering.")]),

    # 05-genai-engineering Stage 0, 3
    ("fp-tokens-embeddings-bm25", "05-genai-engineering", "Tokens, Cosine Embeddings & BM25 Math From Scratch", "foundation", "first_principles", 3, "wasm",
     ["Python 3.11+", "Math", "BM25", "Cosine"], [], 0,
     "Understand the math driving modern Gen AI retrieval before calling vector DBs: subword token counting, dot-product cosine similarity, and BM25 lexical scoring.",
     "Implement a deterministic token-budget chunker, cosine similarity comparator, and pure-Python BM25 scorer from scratch.",
     "Deliver a transparent, zero-magic retrieval math toolkit tested against exact numerical properties.",
     "openai/tiktoken", "https://github.com/openai/tiktoken", ["tiktoken/core.py"], "How does tiktoken map byte sequences deterministically into token IDs?",
     [("01-token-budget-chunker", "Token-Budgeted Sliding Window Chunker", "subword-tokenization-bpe", "fp_tokens", "chunk_by_token_budget", "Estimate subword token counts and split text cleanly inside strict context caps."),
      ("02-cosine-similarity-ranker", "Normalized Cosine Similarity Vector Ranker", "vector-cosine-bm25-math", "fp_cosine", "rank_by_cosine", "Normalize dense vectors to unit length and rank candidates by cosine similarity."),
      ("03-bm25-lexical-scorer", "Pure-Python BM25 IDF + Length-Norm Scorer", "vector-cosine-bm25-math", "fp_bm25", "score_bm25", "Implement IDF weighting with k1 term saturation and b document-length normalization.")]),

    ("production-genai-gateway-routing-guardrails", "05-genai-engineering", "Model Routing Gateway, Semantic Cache & PII Guardrails", "advanced", "advanced", 5, "wasm",
     ["Python 3.11+", "Routing", "Cost Budgets", "PII"], ["structured-tool-agent"], 4,
     "Put Gen AI systems safely into production: scrub PII before prompts leave your VPC, enforce per-tenant token budgets, cache exact/normalized queries, and fail over between model tiers.",
     "Build a PII-redacting preflight filter, tiered model fallback router, and per-tenant token-budget ledger.",
     "Deliver a production Gen AI gateway module preventing PII leakage, budget overruns, and single-provider outages.",
     "BerriAI/litellm", "https://github.com/BerriAI/litellm", ["litellm/router.py"], "How does LiteLLM select fallback deployments when a model hits rate limits?",
     [("01-pii-redaction-preflight", "Deterministic Prompt PII Redactor & Token Map", "structured-logging-trace-context", "pii_guard", "redact_prompt_pii", "Mask emails, phone numbers, and API keys reversibly before model calls."),
      ("02-budget-aware-model-router", "Tiered Fallback & Cost-Capped Model Router", "subword-tokenization-bpe", "model_router", "route_model_request", "Route requests within tenant spend caps and fail over on 429/503 responses."),
      ("03-prompt-cache-key-normalizer", "Canonical Prompt Cache Key & TTL Store", "vector-cosine-bm25-math", "prompt_cache", "lookup_or_store_prompt", "Normalize prompt payloads stably to cache deterministic model responses.")]),

    # 06-ai-first-coding Stage 0, 2
    ("fp-specs-diffs-ast-gates", "06-ai-first-coding", "Executable Specs, Unified Diffs & AST Checkers", "foundation", "first_principles", 3, "wasm",
     ["Python 3.11+", "ast module", "Unified Diffs"], [], 0,
     "Master the building blocks of reliable AI-assisted engineering: machine-checkable specs, AST inspection instead of brittle grep, and path-scoped diff validation.",
     "Write an AST symbol inspector, a unified diff file-scope validator, and a deterministic test-gate runner wrapper.",
     "Deliver a clean verification toolkit proving patches stay inside allowed scopes and parse cleanly.",
     "astral-sh/ruff", "https://github.com/astral-sh/ruff", ["crates/ruff_linter/src/rules/"], "Why do fast linters inspect AST nodes rather than regex over source text?",
     [("01-ast-contract-inspector", "Python AST Function & Signature Inspector", "ast-static-analysis-diffs", "fp_ast", "inspect_module_ast", "Parse source safely via ast.parse() and extract public functions and missing docstrings."),
      ("02-unified-diff-scope-guard", "Unified Diff Path-Scope & Line-Budget Guard", "ast-static-analysis-diffs", "fp_diff_guard", "validate_patch_scope", "Parse unified diff headers and reject changes outside approved target paths."),
      ("03-spec-acceptance-matrix", "Spec-to-Test Traceability Matrix Checker", "structured-api-error-envelopes", "fp_spec_matrix", "verify_spec_coverage", "Confirm every requirement ID maps to at least one concrete automated check.")]),

    ("automated-codemod-migration-pipeline", "06-ai-first-coding", "AST Codemod & Spec-Gated Migration Pipeline", "intermediate", "intermediate", 4, "wasm",
     ["Python 3.11+", "AST Transform", "Verification"], ["spec-repo-context-checklist"], 2,
     "Automate large-scale safe refactors with deterministic AST rewrites, invariant checks, and automatic rollback whenever any contract test breaks.",
     "Build a deprecated-call AST detector, an idempotent codemod transformer, and a rollback-on-red test harness.",
     "Ship a spec-gated migration runner that guarantees clean idempotent diffs and rollback safety.",
     "facebook/libcst", "https://github.com/Instagram/LibCST", ["libcst/codemod/_codemod.py"], "How does LibCST preserve formatting while rewriting syntax trees?",
     [("01-deprecated-api-finder", "AST Deprecated Call-Site Locator", "ast-static-analysis-diffs", "codemod_find", "find_deprecated_calls", "Locate deprecated function calls along with file line numbers without false hits in strings."),
      ("02-idempotent-codemod-rewriter", "Idempotent Code Transform & Format Check", "ast-static-analysis-diffs", "codemod_apply", "apply_idempotent_rewrite", "Rewrite target calls cleanly so running the transform twice yields zero further diff."),
      ("03-gate-and-rollback-runner", "Verify-or-Rollback Migration Gatekeeper", "structured-api-error-envelopes", "codemod_gate", "run_gated_migration", "Commit transformed modules only if all verification gates pass; otherwise restore originals.")]),

    # 07-benchmark-engineering Stage 0
    ("fp-metrics-calibration-stats", "07-benchmark-engineering", "Confusion Matrix, Precision/Recall/F1 & Bootstrap CI", "foundation", "first_principles", 3, "wasm",
     ["Python 3.11+", "Metrics", "Bootstrap"], [], 0,
     "Learn evaluation math from first principles before building harnesses: confusion matrix accounting, macro vs micro F1, and bootstrap confidence intervals to separate real wins from noise.",
     "Implement confusion-matrix metrics from scratch, ECE calibration bins, and paired bootstrap significance testing.",
     "Deliver a zero-dependency statistical evaluation math library verified against edge cases and class imbalance.",
     "huggingface/evaluate", "https://github.com/huggingface/evaluate", ["metrics/f1/f1.py"], "How does macro vs weighted F1 treat rare error classes?",
     [("01-confusion-matrix-metrics", "Confusion Matrix, Precision, Recall & F1", "classification-metrics-precision-recall", "fp_confusion", "compute_classification_metrics", "Calculate TP/FP/TN/FN, precision, recall, and F1 handling zero-division cleanly."),
      ("02-calibration-ece-bins", "Expected Calibration Error (ECE) Bin Evaluator", "bootstrap-confidence-intervals", "fp_calibration", "compute_ece", "Bin confidence predictions [0,1] and measure average gap between confidence and empirical accuracy."),
      ("03-paired-bootstrap-ci", "Deterministic Seeded Paired Bootstrap CI", "bootstrap-confidence-intervals", "fp_bootstrap", "paired_bootstrap_delta", "Resample paired example outcomes deterministically to compute 95% confidence bounds.")]),

    # 08-qa-sdet Stage 0, 3
    ("fp-assertions-boundaries-doubles", "08-qa-sdet", "Boundary-Value Analysis, Test Doubles & Determinism", "foundation", "first_principles", 3, "wasm",
     ["Python 3.11+", "Fakes", "Determinism"], [], 0,
     "Build QA fundamentals before Selenium/Playwright: systematically generate off-by-one boundary inputs, replace flaky external dependencies with clean Fakes, and eliminate non-deterministic clocks.",
     "Implement a boundary-value test-case generator, an in-memory Fake storage/clock harness, and a repeatability flake detector.",
     "Deliver a crisp test-engineering fundamentals suite catching off-by-one bugs and timing flakiness.",
     "HypothesisWorks/hypothesis", "https://github.com/HypothesisWorks/hypothesis", ["hypothesis-python/src/hypothesis/strategies/_internal/"], "How does Hypothesis shrink failing boundary inputs to minimal examples?",
     [("01-boundary-case-generator", "Min/Max/Off-By-One Boundary Matrix Builder", "boundary-value-test-doubles", "fp_boundary", "generate_boundary_cases", "Generate exact N-1, N, N+1 and empty/invalid cases from numeric range specs."),
      ("02-in-memory-fake-clock-repo", "Hermetic Fake Clock & In-Memory Repo Harness", "boundary-value-test-doubles", "fp_doubles", "run_with_fake_clock", "Inject deterministic clock and storage doubles to verify expiry without time.sleep()."),
      ("03-flake-variance-detector", "Multi-Seed Suite Flake & Order-Leak Detector", "boundary-value-test-doubles", "fp_flake", "detect_order_or_seed_flake", "Run checks across forward/reverse orderings to detect shared global-state leakage.")]),

    ("chaos-fault-injection-slo-testbed", "08-qa-sdet", "Chaos Fault Injection & Error-Budget SLO Testbed", "advanced", "advanced", 5, "wasm",
     ["Python 3.11+", "Fault Injection", "SLO Budgets"], ["contract-property-e2e-harness"], 3,
     "Verify system resilience intentionally before outages happen: inject simulated latency spikes, dropped DB packets, and partial 503 storms while asserting SLO error budgets stay bounded.",
     "Implement a deterministic fault-injection wrapper, circuit/retry resilience verifier, and rolling error-budget burn-rate calculator.",
     "Deliver a repeatable chaos & SLO regression harness proving graceful degradation under partial dependency failures.",
     "chaos-toolkit/chaostoolkit", "https://github.com/chaostoolkit/chaostoolkit", ["chaoslib/experiment.py"], "How does Chaos Toolkit verify steady-state hypotheses before and after faults?",
     [("01-deterministic-fault-injector", "Configurable Latency & Error Fault Injector", "boundary-value-test-doubles", "chaos_fault", "simulate_fault_policy", "Inject reproducible timeout, 503, and jitter faults across dependency adapters."),
      ("02-steady-state-degradation-check", "Steady-State Fallback & Blast-Radius Verifier", "multi-window-slo-burn-rate", "chaos_steady", "verify_steady_state", "Assert core read paths remain available when non-critical dependencies fail."),
      ("03-slo-burn-rate-calculator", "Multi-Window Error Budget Burn-Rate Alerter", "structured-logging-trace-context", "chaos_slo", "evaluate_error_budget", "Compute 99.9% SLO error-budget consumption and trigger fast/slow burn alerts.")]),

    # 09-devops-sre Stage 0, 2
    ("fp-processes-ports-dns-containers", "09-devops-sre", "Process Signals, Ports, DNS/TLS & Container Layering", "foundation", "first_principles", 3, "wasm",
     ["Python 3.11+", "Signals", "Ports", "Containers"], [], 0,
     "Demystify infrastructure fundamentals: how processes drain cleanly on SIGTERM, how port/socket readiness works, how DNS TTLs affect failovers, and why Dockerfile instruction order governs build speed.",
     "Build a graceful SIGTERM lifecycle state machine, DNS/port config checker, and Dockerfile layer-cache optimizer analyzer.",
     "Deliver an infra first-principles toolkit verified cleanly without needing root or custom kernels.",
     "moby/moby", "https://github.com/moby/moby", ["builder/dockerfile/internals.go"], "How does Docker invalidate downstream build layers when COPY changes?",
     [("01-sigterm-graceful-drain", "SIGTERM Graceful Request Drain State Machine", "signals-ports-dns-containers", "fp_sigterm", "simulate_graceful_shutdown", "Transition readiness to 503 while draining active requests cleanly before deadline."),
      ("02-port-dns-ttl-validator", "Service Port Binding & DNS Record Sanity Check", "signals-ports-dns-containers", "fp_net_check", "validate_endpoint_manifest", "Detect port collisions, unsafe 0.0.0.0 binds, and stale DNS TTL pitfalls."),
      ("03-dockerfile-layer-analyzer", "Container Layer-Cache Order Linter", "signals-ports-dns-containers", "fp_docker_lint", "audit_dockerfile_layers", "Flag COPY . . before dependency install steps that bust build caches.")]),

    ("iac-secrets-rotation-observability-stack", "09-devops-sre", "Declarative IaC Diff Planner & Zero-Downtime Secret Rotation", "intermediate", "intermediate", 4, "wasm",
     ["Python 3.11+", "IaC Plan", "Secret Rotation"], ["container-health-config-metrics"], 2,
     "Manage infrastructure deterministically before deploying Blue/Green pipelines: compute declarative plan diffs catching destructive drops, rotate signing keys with dual-key overlap windows, and validate alert rules.",
     "Implement an IaC desired-vs-current diff planner, dual-key secret rotation verifier, and alert threshold validator.",
     "Ship an automated ops safety toolkit catching destructive infra drift and zero-downtime key rotation bugs.",
     "hashicorp/terraform", "https://github.com/hashicorp/terraform", ["internal/plans/changes.go"], "How do declarative planners distinguish safe in-place updates from destructive replacements?",
     [("01-declarative-iac-diff-planner", "Declarative Desired-vs-Live Resource Diff Planner", "signals-ports-dns-containers", "iac_planner", "plan_infra_changes", "Classify create, update, no-op, and destructive replace actions from state diffs."),
      ("02-dual-key-secret-rotation", "Zero-Downtime Dual-Key Signing Overlap Window", "multi-tenant-rbac-isolation", "key_rotation", "verify_dual_key_rotation", "Validate both current and previous active keys during grace periods before retiring old keys."),
      ("03-golden-signal-alert-linter", "Latency/Error/Saturation Alert Threshold Linter", "structured-logging-trace-context", "alert_linter", "validate_alert_rules", "Reject missing runbook links, noisy 1-second windows, or unguarded alert rules.")]),
]

# Update sort_order and builds_on_json for ALL existing projects so all 10 tracks chain 0 -> 1 -> 2 -> 3 cleanly
EXISTING_PROJECT_UPDATES: list[tuple[str, int, list[str]]] = [
    ("cli-http-task-runner", 1, ["fp-bytes-streams-git-objects"]),
    ("sql-expense-ledger", 2, ["cli-http-task-runner"]),
    ("kv-ttl-cache-store", 1, ["fp-data-structures-complexity"]),
    ("rate-limiter-circuit-breaker", 2, ["kv-ttl-cache-store", "cli-http-task-runner"]),
    ("accessible-form-keyboard-menu", 1, ["fp-dom-layout-events"]),
    ("accessible-headless-primitives", 2, ["accessible-form-keyboard-menu", "cli-http-task-runner"]),
    ("restful-notes-validation-api", 1, ["fp-http-routing-sql-basics"]),
    ("idempotent-payments-webhooks", 2, ["restful-notes-validation-api", "sql-expense-ledger"]),
    ("typed-fullstack-task-board", 1, ["fp-forms-cookies-state-lifecycle"]),
    ("multi-tenant-rbac-tracker", 3, ["realtime-collaborative-workspace-sse", "accessible-headless-primitives", "idempotent-payments-webhooks"]),
    ("structured-prompt-json-validator", 1, ["fp-tokens-embeddings-bm25"]),
    ("grounded-hybrid-rag", 2, ["structured-prompt-json-validator", "sql-expense-ledger"]),
    ("structured-tool-agent", 3, ["structured-prompt-json-validator", "grounded-hybrid-rag"]),
    ("spec-repo-context-checklist", 1, ["fp-specs-diffs-ast-gates"]),
    ("mcp-spec-to-pr-pipeline", 3, ["automated-codemod-migration-pipeline", "cli-http-task-runner", "structured-tool-agent"]),
    ("golden-dataset-unit-grader", 1, ["fp-metrics-calibration-stats"]),
    ("deterministic-coding-eval", 2, ["golden-dataset-unit-grader", "cli-http-task-runner"]),
    ("calibrated-llm-judge", 3, ["deterministic-coding-eval", "grounded-hybrid-rag"]),
    ("risk-based-smoke-test-suite", 1, ["fp-assertions-boundaries-doubles"]),
    ("contract-property-e2e-harness", 2, ["risk-based-smoke-test-suite", "accessible-headless-primitives", "idempotent-payments-webhooks"]),
    ("container-health-config-metrics", 1, ["fp-processes-ports-dns-containers"]),
    ("blue-green-slo-pipeline", 3, ["iac-secrets-rotation-observability-stack", "idempotent-payments-webhooks"]),
]


def main() -> None:
    lines: list[str] = [
        "-- Generated by scripts/generate_4stage_d1_seed.py",
        "-- Expands all 10 tracks to Stage 0 (First Principles) -> Stage 1 (Beginner) -> Stage 2 (Intermediate) -> Stage 3 (Advanced)",
        "",
    ]

    for src in SOURCES:
        lines.append(
            "INSERT OR IGNORE INTO sources (id, type, title, authors_json, year, isbn, publisher, url, updated_at) VALUES ("
            + ", ".join([
                sql_str(str(src["id"])),
                sql_str(str(src["type"])),
                sql_str(str(src["title"])),
                sql_json(src["authors"]),
                str(src["year"]),
                sql_str(str(src["isbn"])) if src["isbn"] else "NULL",
                sql_str(str(src["publisher"])) if src["publisher"] else "NULL",
                sql_str(str(src["url"])),
                sql_str(UPDATED_AT),
            ])
            + ");"
        )

    lines.append("")
    for cid, title, definition, source_id, tags, s1, s2, s3 in CONCEPTS:
        layman = [
            {"title": s1[0], "explanation": s1[1], "analogy": s1[2]},
            {"title": s2[0], "explanation": s2[1], "analogy": s2[2]},
            {"title": s3[0], "explanation": s3[1], "analogy": s3[2]},
        ]
        quiz = [
            {
                "id": f"{cid}-q1",
                "question": f"What core failure happens when teams skip '{s1[0].lower()}' in {title}?",
                "expected_answer": s1[1],
                "explanation": f"{definition} Focusing on {s1[0].lower()} stops silent drift before downstream layers amplify bugs.",
                "common_misconception": f"Assuming defaults handle {s1[0].lower()} safely without explicit engineering checks.",
            },
            {
                "id": f"{cid}-q2",
                "question": f"How does applying '{s2[0].lower()}' improve reliability or clarity for {title}?",
                "expected_answer": s2[1],
                "explanation": f"Separating this mechanism explicitly ensures predictable behavior under scale and edge cases ({s2[0]}).",
                "common_misconception": "Adding abstractions prematurely before establishing clear boundary contracts.",
            },
            {
                "id": f"{cid}-q3",
                "question": f"What tradeoff or boundary check matters most when verifying '{s3[0].lower()}'?",
                "expected_answer": s3[1],
                "explanation": f"Automating verification around {s3[0].lower()} turns subtle failure modes into repeatable fast checks.",
                "common_misconception": "Assuming unit checks on happy paths alone verify boundary resilience.",
            },
        ]
        sources_ref = [{"source_id": source_id, "section": title}]
        lines.append(
            "INSERT OR REPLACE INTO concepts (id, title, definition, layman_steps_json, tags_json, sources_json, quiz_json, license, updated_at) VALUES ("
            + ", ".join([
                sql_str(cid),
                sql_str(title),
                sql_str(definition),
                sql_json(layman),
                sql_json(tags),
                sql_json(sources_ref),
                sql_json(quiz),
                "'CC-BY-4.0'",
                sql_str(UPDATED_AT),
            ])
            + ");"
        )

    lines.append("")
    for (
        pid, track_id, title, difficulty, stage, est_hours, runtime_tier,
        stack, builds_on, sort_order, plain_summary, first_pass, final_capstone,
        ri_repo, ri_url, ri_paths, ri_question, exercises_spec
    ) in NEW_PROJECTS:
        ri_json = [{"repo": ri_repo, "url": ri_url, "target_paths": ri_paths, "focus_question": ri_question}]
        overview_md = (
            f"## {title}\n\n"
            f"### Plain-English Goal\n\n{plain_summary}\n\n"
            f"### First Pass\n\n{first_pass}\n\n"
            f"### Final Capstone\n\n{final_capstone}\n"
        )
        lines.append(
            "INSERT OR REPLACE INTO projects (id, track_id, title, difficulty, stage, estimated_hours, runtime_tier, stack_json, builds_on_json, first_pass, final_capstone, read_and_investigate_json, overview_md, plain_english_summary, license, sort_order, updated_at) VALUES ("
            + ", ".join([
                sql_str(pid),
                sql_str(track_id),
                sql_str(title),
                sql_str(difficulty),
                sql_str(stage),
                str(est_hours),
                sql_str(runtime_tier),
                sql_json(stack),
                sql_json(builds_on),
                sql_str(first_pass),
                sql_str(final_capstone),
                sql_json(ri_json),
                sql_str(overview_md),
                sql_str(plain_summary),
                "'CC-BY-4.0'",
                str(sort_order),
                sql_str(UPDATED_AT),
            ])
            + ");"
        )

        is_ts = "TypeScript" in stack
        for idx, (slug, ex_title, concept_id, mod_name, fn_name, doc) in enumerate(exercises_spec, start=1):
            if is_ts:
                starter_contents, test_contents = make_ts_exercise_files(mod_name, fn_name, doc, ex_title)
                verify_cmd = "node --experimental-strip-types --test tests/*.test.ts"
            else:
                starter_contents, test_contents = make_py_exercise_files(mod_name, fn_name, doc, ex_title)
                verify_cmd = "pytest -q"

            try_first = [
                f"Write down the input shape and boundary failure conditions for {fn_name} before typing code.",
                f"Trace one happy-path input and one malformed input through {doc.lower()}.",
            ]
            guardrails = [
                f"Stay strictly inside `{starter_contents[0]['path']}` without adding external network calls.",
                "Keep behavior deterministic with zero random waits or OS-level process spawning.",
            ]
            verification_spec = {
                "mode": "unit_tests",
                "command": verify_cmd,
                "rubric": [
                    f"{fn_name} returns deterministic structured output for valid payloads.",
                    "Boundary and invalid inputs fail fast with explicit errors.",
                ],
            }
            prompt_md = (
                f"## Exercise {idx:02d}: {ex_title}\n\n"
                f"Implement `{fn_name}` in `{starter_contents[0]['path']}`.\n\n"
                f"### Specification\n\n{doc}\n"
            )
            ex_layman = [
                {
                    "title": "Understand what enters and leaves",
                    "explanation": f"Look at what `{fn_name}` receives and exact fields the test asserts on the return object.",
                    "analogy": "Check the envelope labels before sorting mail inside the sorting room.",
                },
                {
                    "title": "Guard invalid edges first",
                    "explanation": "Handle missing, empty, or out-of-range inputs at the very top of your function.",
                    "analogy": "Check boarding passes at the gate before seating passengers.",
                },
                {
                    "title": "Keep the core logic simple and testable",
                    "explanation": f"Focus cleanly on {doc.lower()} and run the automated test suite immediately after each small edit.",
                    "analogy": "Test each LEGO sub-assembly before snapping the full model together.",
                },
            ]
            ex_id = f"{pid}/{slug}"
            lines.append(
                "INSERT OR REPLACE INTO exercises (id, project_id, slug, title, order_num, stage, estimated_minutes, runtime_tier, concepts_json, try_first_json, scope_guardrails_json, verification_spec_json, starter_files_json, test_files_json, prompt_md, layman_steps_json, license, updated_at) VALUES ("
                + ", ".join([
                    sql_str(ex_id),
                    sql_str(pid),
                    sql_str(slug),
                    sql_str(ex_title),
                    str(idx),
                    sql_str(stage),
                    "45",
                    sql_str(runtime_tier),
                    sql_json([concept_id]),
                    sql_json(try_first),
                    sql_json(guardrails),
                    sql_json(verification_spec),
                    sql_json(starter_contents),
                    sql_json(test_contents),
                    sql_str(prompt_md),
                    sql_json(ex_layman),
                    "'CC-BY-4.0'",
                    sql_str(UPDATED_AT),
                ])
                + ");"
            )

    lines.append("")
    for pid, sort_order, builds_on in EXISTING_PROJECT_UPDATES:
        lines.append(
            f"UPDATE projects SET sort_order = {sort_order}, builds_on_json = {sql_json(builds_on)}, updated_at = {sql_str(UPDATED_AT)} WHERE id = {sql_str(pid)};"
        )

    OUT_SQL.parent.mkdir(parents=True, exist_ok=True)
    OUT_SQL.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Generated {OUT_SQL}: {len(NEW_PROJECTS)} new projects, {len(NEW_PROJECTS)*3} new exercises, {len(CONCEPTS)} new concepts, {len(SOURCES)} sources.")


if __name__ == "__main__":
    main()
