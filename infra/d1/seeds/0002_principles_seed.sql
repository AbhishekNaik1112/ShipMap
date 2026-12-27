INSERT OR REPLACE INTO principles (
  id, acronym, title, category, one_liner, plain_english, layman_analogy,
  when_to_apply_json, anti_patterns_json, bad_code, good_code, code_language,
  related_tracks_json, source_citation, source_url, sort_order, updated_at
) VALUES
(
  'srp',
  'SRP',
  'Single Responsibility Principle',
  'solid',
  'A module, class, or function should have one primary reason to change.',
  'Separate code that changes for different stakeholders or business workflows so editing tax rules never accidentally breaks invoice PDF layout or database persistence.',
  'A hospital chef, pharmacist, and billing clerk each own one job—having one person cook, compound prescriptions, and audit invoices turns every menu tweak into a safety hazard.',
  '["Split domain calculation from I/O, formatting, and HTTP transport handlers.", "Group helpers around one cohesive actor or rate-of-change boundary.", "Keep functions short enough that their inputs, invariants, and side effects fit in one screen."]',
  '["Over-splitting trivial 3-line helpers into dozens of tiny one-method files.", "Confusing SRP (one actor/reason to change) with doing literally only one line of work."]',
  'class OrderService {
  async submit(order: Order) {
    const tax = order.total * 0.18; // pricing team
    await db.query("INSERT INTO orders...", [order.id, tax]); // infra
    await smtp.send(order.email, renderInvoiceHtml(order)); // comms
  }
}',
  'class OrderProcessor {
  constructor(private calcTax: TaxFn, private repo: OrderRepo, private mailer: Mailer) {}
  async submit(order: Order) {
    const priced = { ...order, tax: this.calcTax(order) };
    await this.repo.save(priced);
    await this.mailer.sendReceipt(priced);
  }
}',
  'typescript',
  '["00-foundation", "01-core-sde", "03-backend-engineering"]',
  'Robert C. Martin — Clean Architecture (Ch. 7: SRP)',
  'https://blog.cleancoder.com/uncle-bob/2014/05/08/SingleReponsibilityPrinciple.html',
  1,
  '2026-12-27T00:00:00Z'
),
(
  'ocp',
  'OCP',
  'Open/Closed Principle',
  'solid',
  'Software entities should be open for extension, but closed for modification.',
  'Design extension seams (lookup maps, strategy functions, plugin interfaces) so adding a new payment rail or exporter adds a new module rather than editing brittle if/else chains everywhere.',
  'An electrical wall outlet stays fixed inside the wall (closed for modification) while powering lamps, chargers, or monitors through one shared plug contract (open for extension).',
  '["Replace growing switch/if-else chains over types or formats with a strategy map or interface.", "Protect stable core orchestrators when new formats, providers, or rules arrive regularly."]',
  '["Creating abstract factories before a second variant even exists.", "Speculative plugin architectures around logic that changes twice a decade."]',
  'function discount(tier: string, amount: number) {
  if (tier === "student") return amount * 0.2;
  if (tier === "veteran") return amount * 0.25;
  // Must edit core switch for every new tier
  return 0;
}',
  'const DISCOUNT_RULES: Record<string, (amt: number) => number> = {
  student: (amt) => amt * 0.2,
  veteran: (amt) => amt * 0.25,
};
const discount = (tier: string, amt: number) => (DISCOUNT_RULES[tier]?.(amt) ?? 0);',
  'typescript',
  '["01-core-sde", "03-backend-engineering", "05-genai-engineering"]',
  'Bertrand Meyer — Object-Oriented Software Construction / Robert C. Martin (OCP)',
  'https://blog.cleancoder.com/uncle-bob/2014/05/12/TheOpenClosedPrinciple.html',
  2,
  '2026-12-27T00:00:00Z'
),
(
  'lsp',
  'LSP',
  'Liskov Substitution Principle',
  'solid',
  'Subtypes must be safely substitutable for their base types without breaking caller invariants.',
  'Any implementation of an interface or subclass must honor the caller''s expectations—never silently turning a write into a no-op, tightening allowed inputs, or throwing unexpected exceptions.',
  'If a rental car agency promises "any 4-seat sedan" and hands you a display prop with no engine, the contract failed even though it looks like a car.',
  '["Verify all implementations obey shared return types, postconditions, and failure modes.", "Run one shared contract test suite against every adapter or storage driver."]',
  '["Throwing NotImplementedError inside read-only subclasses of a mutable interface.", "Tightening preconditions or changing nullability guarantees in a subtype."]',
  'class ReadOnlyStore implements KeyValueStore {
  get(k: string) { return this.data.get(k); }
  set() { throw new Error("Unsupported!"); } // surprises callers
}',
  'interface ReadableStore { get(k: string): string | undefined; }
interface WritableStore extends ReadableStore { set(k: string, v: string): void; }',
  'typescript',
  '["01-core-sde", "07-benchmark-engineering", "08-qa-sdet"]',
  'Barbara Liskov & Jeannette Wing — A Behavioral Notion of Subtyping (ACM TOPLAS, 1994)',
  'https://dl.acm.org/doi/10.1145/197320.197383',
  3,
  '2026-12-27T00:00:00Z'
),
(
  'isp',
  'ISP',
  'Interface Segregation Principle',
  'solid',
  'No caller should be forced to depend on methods or properties it does not use.',
  'Prefer small, focused role interfaces over giant "god interfaces" so a cache client, health checker, or test mock only implements what that caller actually needs.',
  'Instead of handing every customer a 40-button TV remote when they only want volume and power, give them the two controls their task requires.',
  '["Accept narrow parameter types ({ query } or Pick<User, ...>) instead of huge context objects.", "Split admin/write operations from read/query interfaces so mocks stay 3 lines long."]',
  '["Creating single-method interfaces for every function when plain callbacks suffice."]',
  'interface Worker {
  compile(): void;
  deploy(): void;
  rotateKeys(): void;
  sendSlack(): void;
}
function runBuild(w: Worker) { w.compile(); }',
  'interface Compiler { compile(): void; }
function runBuild(c: Compiler) { c.compile(); }',
  'typescript',
  '["02-frontend-engineering", "03-backend-engineering", "06-ai-first-coding"]',
  'Robert C. Martin — Agile Software Development, Principles, Patterns, and Practices (ISP)',
  'https://web.archive.org/web/20150905081110/http://www.objectmentor.com/resources/articles/isp.pdf',
  4,
  '2026-12-27T00:00:00Z'
),
(
  'dip',
  'DIP',
  'Dependency Inversion Principle',
  'solid',
  'High-level business rules should not depend on low-level driver details; both should depend on abstractions.',
  'Keep core domain logic decoupled from Postgres, Stripe, or OpenAI SDK specifics by injecting tiny ports/interfaces at boundaries, making business logic testable without spinning up external services.',
  'An airline navigation system talks to a generic "Altimeter" reading contract rather than wiring directly into one specific Honeywell chip model.',
  '["Pass storage, clock, HTTP transport, and LLM clients into domain services as parameters.", "Own the interface shape in the domain module, not in the database SDK wrapper."]',
  '["Wrapping every standard library call (Math, Date) or creating interfaces with only one permanent implementation everywhere."]',
  'import { postgres } from "./pg";
export async function bill(userId: string) {
  await postgres.query("INSERT INTO charges...", [userId]);
}',
  'export interface BillingRepo { recordCharge(userId: string): Promise<void>; }
export async function bill(repo: BillingRepo, userId: string) {
  await repo.recordCharge(userId);
}',
  'typescript',
  '["00-foundation", "01-core-sde", "03-backend-engineering", "07-benchmark-engineering"]',
  'Robert C. Martin — Clean Architecture (Ch. 11: DIP)',
  'https://martinfowler.com/articles/dipInTheWild.html',
  5,
  '2026-12-27T00:00:00Z'
),
(
  'dry',
  'DRY',
  'Don''t Repeat Yourself',
  'code_craft',
  'Every piece of domain knowledge must have a single, unambiguous, authoritative representation.',
  'DRY is about single source of truth for rules and schemas—not blindly merging any two code blocks that look briefly similar. Duplicating validation logic across client, API, and DB invites drift; sharing unrelated code creates bad coupling.',
  'Keep one official train timetable board at the station instead of hand-copying departure times onto sticky notes at every gate where half go stale.',
  '["Unify validation schemas, error codes, tax formulas, and state machines in one module.", "Follow the Rule of Three: wait until a pattern truly repeats with the same reason to change before abstracting."]',
  '["Wrong abstraction: merging two accidentally similar flows with 6 boolean flags (prefer duplication over the wrong abstraction)."]',
  '// Same rule maintained in 2 places (drifts quickly)
// client.ts: if (pw.length < 10) err()
// server.ts: if (pw.length < 12) err()',
  '// shared/password-policy.ts (single source of truth)
export const MIN_PASSWORD_LEN = 12;
export const validatePassword = (pw: string) => pw.length >= MIN_PASSWORD_LEN;',
  'typescript',
  '["00-foundation", "04-fullstack-engineering", "08-qa-sdet"]',
  'Andrew Hunt & David Thomas — The Pragmatic Programmer (20th Anniversary Ed.)',
  'https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction',
  6,
  '2026-12-27T00:00:00Z'
),
(
  'kiss',
  'KISS',
  'Keep It Simple, Stupid',
  'code_craft',
  'Most systems work best when kept simple and explicit rather than unnecessarily clever.',
  'Favor plain control flow, clear names, and standard data structures over nested ternaries, reflection magic, or multi-layer enterprise abstractions that only save three lines.',
  'A sturdy mechanical deadbolt fails rarely and anyone can inspect it; a Bluetooth fingerprint lock needs batteries, firmware updates, and fails when Wi-Fi drops.',
  '["Choose a plain map, loop, or SQL query over meta-programming or generic reflection.", "Optimize for how fast a tired teammate at 2 AM can understand and fix the code."]',
  '["Confusing concise/terse code-golf tricks with simplicity."]',
  'const isAllowed = !!((u?.roles ?? []).reduce((a, r) => a | (r === "admin" ? 1 : 0), 0));',
  'const isAllowed = user?.roles?.includes("admin") ?? false;',
  'typescript',
  '["00-foundation", "02-frontend-engineering", "06-ai-first-coding"]',
  'Eric S. Raymond — The Art of Unix Programming (Rule of Simplicity)',
  'https://ericsson.github.io/unix-philosophy/',
  7,
  '2026-12-27T00:00:00Z'
),
(
  'yagni',
  'YAGNI',
  'You Aren''t Gonna Need It',
  'code_craft',
  'Do not build speculative features or extensibility until an actual requirement demands them.',
  'Build cleanly for today''s verified requirements rather than maintaining unused config flags, multi-tenant hooks, or plugin registries for hypothetical future clients that usually never arrive.',
  'Don''t pour foundations for a helipad on a two-car garage just in case you buy a helicopter someday—pour clean concrete you can expand later if needed.',
  '["Delete unused abstractions, dead feature flags, and hypothetical multi-provider wrappers.", "Spend design effort on clean boundaries instead of speculative knobs."]',
  '["Using YAGNI as an excuse to skip tests, input validation, or clean security boundaries."]',
  'interface CacheOptions<T> {
  shardingRing?: ConsistentHash;
  gossipCluster?: PeerConfig[];
  quantumSafeMode?: boolean; // unused!
}',
  'interface CacheOptions {
  maxEntries: number;
  defaultTtlMs: number;
}',
  'typescript',
  '["00-foundation", "04-fullstack-engineering", "06-ai-first-coding"]',
  'Martin Fowler — Yagni (Bliki) / Kent Beck, Extreme Programming Explained',
  'https://martinfowler.com/bliki/Yagni.html',
  8,
  '2026-12-27T00:00:00Z'
),
(
  'composition-over-inheritance',
  'COI',
  'Composition Over Inheritance',
  'code_craft',
  'Assemble behavior by combining small components rather than building deep class inheritance trees.',
  'Deep subclass hierarchies tightly lock child classes to parent internals and explode when behaviors combine (e.g. CachedRetryingJsonHttpClient). Passing small composable helpers keeps every piece swappable.',
  'LEGO bricks snap together in any combination, whereas carving a multi-tool out of one solid steel block forces a redesign whenever you want a different screwdriver head.',
  '["Combine behaviors (retry + rate limit + logging) by wrapping functions or injecting components.", "Keep class hierarchies at most 1–2 levels deep."]',
  '["Creating shallow passthrough wrappers that obscure stack traces unnecessarily."]',
  'class BaseHttpClient {}
class RetryingHttpClient extends BaseHttpClient {}
class CachedRetryingHttpClient extends RetryingHttpClient {}',
  'class HttpClient {
  constructor(private transport: Transport, private retry: RetryPolicy, private cache: Cache) {}
}',
  'typescript',
  '["01-core-sde", "02-frontend-engineering", "05-genai-engineering"]',
  'Gamma, Helm, Johnson, Vlissides (GoF) — Design Patterns (Ch. 1)',
  'https://en.wikipedia.org/wiki/Composition_over_inheritance',
  9,
  '2026-12-27T00:00:00Z'
),
(
  'law-of-demeter',
  'LoD',
  'Law of Demeter (Principle of Least Knowledge)',
  'code_craft',
  'A module should talk only to its direct collaborators, never reach through chains of internal objects.',
  'Avoid deep property trains like order.getCustomer().getAddress().getPostalCode(). Reaching across internal structures breaks whenever any middle layer refactors its storage shape.',
  'When paying a cashier, you hand over your card instead of reaching into the store''s back office safe to open the cash register yourself.',
  '["Expose clear helper methods or flattened DTOs on boundaries rather than chaining 4 getters.", "Keep domain functions dependent only on the fields they actually inspect."]',
  '["Writing pointless 1-to-1 delegating boilerplate for simple immutable data records or fluent builders."]',
  'const zip = req.session.user.profile.billingAddress.postalCode;',
  'const zip = getBillingPostalCode(req.session.user);',
  'typescript',
  '["01-core-sde", "03-backend-engineering", "04-fullstack-engineering"]',
  'Karl Lieberherr & Ian Holland — Assuring Good Style for Object-Oriented Programs (IEEE Software, 1989)',
  'https://ieeexplore.ieee.org/document/35580',
  10,
  '2026-12-27T00:00:00Z'
),
(
  'tell-dont-ask',
  'TDA',
  'Tell, Don''t Ask',
  'code_craft',
  'Bundle state checks and the mutations that act on that state inside the owning object or module.',
  'Instead of pulling raw state out of an entity, inspecting it in an external if/else, and calling setters back onto it, send one clear command to the entity so its invariants stay protected in one place.',
  'You tell an elevator "Floor 5" rather than reading its cable tension sensors, calculating motor voltage outside, and directly toggling its relays.',
  '["Put state-transition guards (e.g. circuitBreaker.recordFailure()) alongside the state they protect.", "Avoid anemic data bags manipulated from 6 different service files."]',
  '["Mixing persistence queries into pure domain entities when a simple value object calculation works better."]',
  'if (limiter.tokens >= cost) {
  limiter.tokens -= cost;
  allow = true;
}',
  'const allow = limiter.tryConsume(cost); // checks & updates atomically',
  'typescript',
  '["01-core-sde", "03-backend-engineering"]',
  'Martin Fowler — TellDontAsk (Bliki)',
  'https://martinfowler.com/bliki/TellDontAsk.html',
  11,
  '2026-12-27T00:00:00Z'
),
(
  'pola',
  'POLA',
  'Principle of Least Astonishment',
  'code_craft',
  'APIs, UI controls, and functions should behave the way experienced users naturally expect.',
  'A getter must never mutate database state, deleting an item should never silently succeed on wrong IDs without telling you, and HTTP/CLI flags should follow standard conventions so nobody hits hidden traps.',
  'A door with a flat push plate should push open—putting a pull-style handle on a push-only door guarantees bumped noses.',
  '["Keep read functions side-effect-free and honor standard status codes and exit codes.", "Make dangerous defaults (force, overwrite, cascade delete) explicit opt-in flags."]',
  '["Inventing non-standard conventions just to match a clever internal implementation."]',
  'function getUserProfile(id: string) {
  db.execute("UPDATE users SET last_seen = NOW()...", [id]); // surprising mutation in a getter!
  return db.queryOne("SELECT * FROM users...", [id]);
}',
  'function getUserProfile(id: string) { return db.queryOne("SELECT * FROM users...", [id]); }
function touchUserLastSeen(id: string) { db.execute("UPDATE users SET last_seen = NOW()...", [id]); }',
  'typescript',
  '["02-frontend-engineering", "03-backend-engineering", "06-ai-first-coding"]',
  'Joshua Bloch — How to Design a Good API and Why It Matters',
  'https://research.google/pubs/how-to-design-a-good-api-and-why-it-matters/',
  12,
  '2026-12-27T00:00:00Z'
),
(
  'separation-of-concerns',
  'SoC',
  'Separation of Concerns',
  'architecture',
  'Decompose a system into distinct layers or sections that each solve one cleanly bounded problem.',
  'Keep HTTP parsing/auth at the edge, business rules in pure testable modules, and SQL/storage behind repository functions. A change to transport or styling never leaks into domain math.',
  'In a restaurant, the dining room handles hospitality, the kitchen handles cooking, and the walk-in freezer handles cold storage—each team works cleanly without stepping in each other''s space.',
  '["Isolate transport/UI, domain logic, and persistence boundaries across every feature.", "Keep React components dumb UI consumers of clean typed view models."]',
  '["Putting raw SQL queries inside UI JSX files or mixing DOM event handlers with cryptographic signing logic."]',
  'export async function Page() {
  const rows = await fetch("https://api.cloudflare.com/...", { headers: { Authorization: process.env.TOKEN } });
  return <div>{/* 200 lines of SQL parsing + UI */}</div>;
}',
  'export async function Page() {
  const items = await getLivePrinciples(); // traceable service boundary
  return <PrinciplesWorkbench principles={items} />;
}',
  'typescript',
  '["00-foundation", "02-frontend-engineering", "04-fullstack-engineering"]',
  'Edsger W. Dijkstra — EWD447: On the Role of Scientific Thought (1974)',
  'https://www.cs.utexas.edu/~EWD/transcriptions/EWD04xx/EWD447.html',
  13,
  '2026-12-27T00:00:00Z'
),
(
  'cohesion-and-coupling',
  'C&C',
  'High Cohesion, Low Coupling',
  'architecture',
  'Keep things that change together inside the same module, and keep boundaries between modules minimal.',
  'High cohesion means functions inside one folder belong together around one capability. Low coupling means modules talk through small stable contracts so modifying one doesn''t ripple through ten others.',
  'A modular kitchen drawers organizer puts all measuring spoons in one tray (high cohesion) while letting you swap the fridge without remodeling the cabinets (low coupling).',
  '["Organize files by feature/domain slice rather than dumping 40 unrelated utilities in utils.ts.", "Pass narrow plain data structures across module boundaries."]',
  '["God utils.ts files imported everywhere or micro-files split across 12 folders that always edit together."]',
  '// utils.ts: formatCurrency, verifyJwt, parseYaml, retryFetch, hashSha256 (low cohesion, high fan-in)',
  '// auth/token.ts (verifyJwt) | net/retry.ts (retryFetch) | curriculum/service.ts (cache + load)',
  'typescript',
  '["01-core-sde", "04-fullstack-engineering", "06-ai-first-coding"]',
  'Edward Yourdon & Larry Constantine — Structured Design (1979)',
  'https://en.wikipedia.org/wiki/Coupling_(computer_programming)',
  14,
  '2026-12-27T00:00:00Z'
),
(
  'fail-fast',
  'FF',
  'Fail Fast & Explicit Boundaries',
  'architecture',
  'Validate inputs and invariants immediately at boundaries and surface errors loudly rather than failing silently later.',
  'Catch invalid schemas, missing env vars, or NaN inputs at entry points with clear structured errors instead of letting corrupt nulls travel 5 function calls deep and corrupting database rows.',
  'Smoke alarms screech at the first wisp of smoke in the kitchen rather than quietly recording a metric until the whole roof catches fire.',
  '["Validate request bodies, CLI flags, and config schemas synchronously at entry.", "Never swallow errors in empty catch blocks unless explicitly returning a documented fallback."]',
  '["Silently coercing invalid user input into defaults when rejecting with 400 Bad Request is safer."]',
  'function transfer(amount: unknown) {
  const n = Number(amount) || 0; // silently charges $0 on typo "10O"!
  return chargeCard(n);
}',
  'function transfer(amount: unknown) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) throw new RangeError("Invalid amount");
  return chargeCard(amount);
}',
  'typescript',
  '["00-foundation", "03-backend-engineering", "08-qa-sdet"]',
  'Jim Shore — Fail Fast (IEEE Software, 2004)',
  'https://martinfowler.com/ieeeSoftware/failFast.pdf',
  15,
  '2026-12-27T00:00:00Z'
),
(
  'idempotency',
  'IDEM',
  'Idempotency & Safe Retries',
  'architecture',
  'Applying an operation multiple times with the same key produces the same final state as applying it once.',
  'Networks drop responses all the time, forcing clients and queues to retry. Keying mutations with idempotency tokens or UPSERT constraints guarantees a retried payment or sync never double-charges or duplicates rows.',
  'Pressing an elevator call button five times while waiting still summons the elevator once rather than dispatching five separate elevators.',
  '["Attach caller-generated idempotency keys to billing, webhook handlers, and sync endpoints.", "Use deterministic primary keys / ON CONFLICT DO UPDATE for seed and import scripts."]',
  '["Retrying non-idempotent POST endpoints blindly without deduplication keys."]',
  'app.post("/charge", async (req) => {
  await ledger.insertCharge(req.userId, req.amount); // double-charges on network retry!
});',
  'app.post("/charge", async (req) => {
  await ledger.insertChargeIdempotent(req.userId, req.idempotencyKey, req.amount);
});',
  'typescript',
  '["03-backend-engineering", "04-fullstack-engineering", "09-devops-sre"]',
  'Pat Helland — Life Beyond Distributed Transactions (CIDR 2007) & RFC 9110',
  'https://www.rfc-editor.org/rfc/rfc9110#name-idempotent-methods',
  16,
  '2026-12-27T00:00:00Z'
),
(
  'postels-law',
  'POSTEL',
  'Postel''s Law (Robustness Principle) & Modern Limits',
  'architecture',
  'Be conservative in what you emit; be careful—and explicitly bounded—in what you accept.',
  'Always emit strict, canonical, well-typed outputs so downstream consumers never break. On input, accept harmless formatting differences (trailing slashes, header case) while strictly rejecting malformed or untrusted payloads per modern RFC 9413.',
  'Speak crystal-clear textbook sentences when giving air-traffic instructions, while understanding slightly accented replies—still demanding exact runway numbers before clearing takeoff.',
  '["Normalize harmless caller quirks (header case, trimmed whitespace) while emitting strict canonical JSON.", "Enforce strict schema validation on security/auth/protocol boundaries (RFC 9413)."]',
  '["Sloppily guessing intent on malformed JSON, HTML, or auth tokens, which breeds security parser differentials."]',
  'return new Response(JSON.stringify({ ok: "true", count: "22" })); // inconsistent string types emitted',
  'const limit = clamp(parseIntOrDefault(query.get("limit"), 20), 1, 100);
return Response.json({ ok: true, count: items.length, limit }); // strict typed output',
  'typescript',
  '["03-backend-engineering", "07-benchmark-engineering", "08-qa-sdet"]',
  'Jon Postel — RFC 1122 / Martin Thomson — RFC 9413: Maintaining Robust Protocols',
  'https://www.rfc-editor.org/rfc/rfc9413',
  17,
  '2026-12-27T00:00:00Z'
),
(
  'conways-law',
  'CONWAY',
  'Conway''s Law & Inverse Conway Maneuver',
  'architecture',
  'System module boundaries tend to mirror the communication structure of the teams that build them.',
  'If three separate teams own UI, API, and schema without shared vertical ownership, every simple feature hits three handoff queues. Aligning module and API boundaries around small autonomous teams prevents cross-team gridlock.',
  'If four independent contractors each design one wall of a house without talking, you inevitably end up with four incompatible doorways.',
  '["Design clean API contracts at real team ownership boundaries instead of micro-splitting one small team into 12 repos.", "Use clear domain modules inside a monorepo until scale justifies service splits."]',
  '["Splitting a 4-person startup codebase into 15 microservices across 15 repositories."]',
  '// 3 teams -> 3 tightly coupled repos requiring synchronized deploys for every small field change',
  '// Feature-aligned vertical slices with versioned internal API contracts inside one monorepo',
  'typescript',
  '["04-fullstack-engineering", "09-devops-sre"]',
  'Melvin E. Conway — How Do Committees Invent? (Datamation, 1968)',
  'https://www.melconway.com/Home/Conways_Law.html',
  18,
  '2026-12-27T00:00:00Z'
),
(
  'cap-theorem',
  'CAP',
  'CAP Theorem & Consistency Tradeoffs',
  'reliability_security',
  'Under a network partition, a distributed store must trade off linearizable consistency against total availability.',
  'Because network links always drop eventually (P), every distributed cache or DB chooses per operation: reject stale writes/reads to stay strictly consistent (CP, like ledger balances) or keep serving slightly stale cached data so users stay fast (AP, like roadmaps).',
  'Two store branches lose phone lines: Branch A either freezes gift-card redemptions until the line returns (CP) or accepts cards locally and reconciles balances tonight (AP).',
  '["Use CP transactional storage for balances, auth, and inventory.", "Use AP edge/SWR caching with freshness watermarks for read-heavy catalogs and feeds."]',
  '["Treating eventual-consistency caches as authoritative financial sources of truth."]',
  '// Serving ledger account balance from a 5-minute stale edge cache!',
  '// Balances -> authoritative DB transaction (CP); Catalog -> SWR cache + watermark validation (AP)',
  'typescript',
  '["03-backend-engineering", "09-devops-sre"]',
  'Seth Gilbert & Nancy Lynch — Brewer''s Conjecture (ACM SIGACT News, 2002)',
  'https://groups.csail.mit.edu/tds/papers/Gilbert/Brewer2.pdf',
  19,
  '2026-12-27T00:00:00Z'
),
(
  'defense-in-depth',
  'DiD',
  'Defense in Depth & Least Privilege',
  'reliability_security',
  'Layer independent security controls so no single bypassed check exposes data, granting minimum permissions per component.',
  'Never trust client checks alone: pair CSRF origin checks, session signature + DB role verification, size-bounded body readers, rate limits, and scoped tokens (e.g. D1-edit-only tokens) so one flaw stays contained.',
  'A bank vault pairs perimeter fences, badge doors, dual-custody keys, and cash-drawer limits so even if one door unlocks, the vault stays safe.',
  '["Verify auth, authorization, CSRF origin, size caps, and rate limits server-side on every mutating route.", "Scope API tokens strictly to the exact resources needed."]',
  '["Relying solely on hidden UI buttons, middleware-only checks, or client-side validation for security."]',
  'export async function POST(req: Request) {
  // Relies only on UI hiding the /admin link!
  const data = await req.json();
  await db.save(data);
}',
  'export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req).ok) return 403;
  const admin = await requireAdminSession(req); // 401/403
  await rateLimitAdmin(admin.sub); // 429
  // bounded readJsonWithSizeLimit + schema validation
}',
  'typescript',
  '["03-backend-engineering", "04-fullstack-engineering", "08-qa-sdet", "09-devops-sre"]',
  'Jerome H. Saltzer & Michael D. Schroeder — The Protection of Information in Computer Systems (IEEE, 1975)',
  'https://web.mit.edu/Saltzer/www/publications/protection/',
  20,
  '2026-12-27T00:00:00Z'
);
