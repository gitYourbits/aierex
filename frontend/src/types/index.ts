// ============================================================
// aierex — core types & data contracts (API shapes; module names unchanged)
// Backend API contract naming
// ============================================================

export type UserRole = "author" | "reader" | "admin" | "expert" | "member";

export type ConfidenceLevel = "high" | "medium" | "low";

export type ActionType = "answer" | "clarify" | "defer" | "escalate";

export type ThreadStatus = "open" | "contested" | "closed" | "resolved";

export type KBStatus = "active" | "indexing" | "draft" | "error";

export type TrustTier = "verified" | "trusted" | "provisional" | "contested";

/** Platform category (slug in URLs, canonical label for display). */
export interface CategoryOption {
  slug: string;
  label: string;
  builtin: boolean;
}

/** Saved defaults for core-RAG / KB Q&A (merged into query options for reader flows). */
export interface ReaderRagPreferences {
  tone?: "beginner" | "concise" | "expert";
  step_by_step?: boolean;
  opposing_views?: boolean;
  assistant_mode?: QueryOptions["assistant_mode"];
}

// ---- Auth ----
export interface AuthUser {
  user_id: string;
  name: string;
  email: string;
  role: UserRole;
  avatar_url?: string;
  tenant_id: string;
  reputation_score: number;
  trust_tier: TrustTier;
  /** Multi-line profile bio (shown on private profile and public author page when opted in). */
  bio?: string;
  location?: string;
  /** Permanent opt-in to authorship; unlocks publisher workspace and public publisher profile. */
  author_opted_in?: boolean;
  author_opted_in_at?: string;
  created_at?: string;
  memberships?: UserMembership[];
  /** Free-text interests for deterministic category affinity (feed personalization). */
  reader_interests_narrative?: string;
  /** Why the user is on the platform (merged into affinity signals). */
  reader_platform_goals?: string;
  /** Explicit category slugs to boost in the reader feed. */
  reader_preferred_category_slugs?: string[];
  /** Defaults merged into KB Q&A / core-RAG options. */
  reader_rag_preferences?: ReaderRagPreferences;
}

export interface UserMembership {
  tenant_id: string;
  role: UserRole;
  joined_at: string;
}

// ---- Tenant ----
export interface Tenant {
  tenant_id: string;
  name: string;
  domain: string;
  logo_url?: string;
  plan: "starter" | "pro" | "enterprise";
}

// ---- Citation ----
export interface Citation {
  citation_id: string;
  source_title: string;
  source_type: "document" | "web" | "expert" | "thread";
  author?: string;
  kb_id?: string;
  relevance_score: number;
  excerpt: string;
  page?: number;
  url?: string;
  created_at: string;
}

/** Per-citation retriever transparency (assistant message metadata only). */
export interface CitationRetrievalChunk {
  evidence_id: string;
  text: string;
  source_ref: string;
}

export interface CitationRetrievalDetail {
  citation_index: number;
  source_ref: string;
  kb_id?: string | null;
  doc_id?: string | null;
  document_detail_path?: string | null;
  chunks: CitationRetrievalChunk[];
  chunk_count: number;
}

export interface CitationRetrievalPayload {
  version: number;
  by_citation_id: Record<string, CitationRetrievalDetail>;
  generated_at: string;
}

// ---- Evidence Bundle ----
export interface EvidenceBundleItem {
  evidence_id: string;
  atom_id: string;
  claim: string;
  support_type: "supporting" | "contradicting" | "neutral";
  citations: Citation[];
  confidence: number;
  source_kb: string;
  /** Internal evidence source ref (kb:/doc:) for citation transparency UI. */
  source_ref?: string;
}

export interface ContradictionCluster {
  cluster_id: string;
  summary: string;
  conflicting_claims: string[];
  severity: "low" | "medium" | "high";
  resolution_status: "unresolved" | "partially_resolved" | "resolved";
  related_thread_ids: string[];
}

export interface EvidenceBundle {
  evidence: EvidenceBundleItem[];
  contradictions: ContradictionCluster[];
  metadata: {
    total_sources: number;
    kb_ids: string[];
    time_range?: string;
    generated_at: string;
  };
}

// ---- Query ----
export interface QueryOptions {
  tone: "beginner" | "concise" | "expert";
  opposing_views: boolean;
  step_by_step: boolean;
  assistant_mode?: "core-rag" | "reader-personal" | "author-ops" | "public-guide" | "reader-guide" | "author-guide" | "thread-helper";
  scope_kb_ids?: string[];
  scope_doc_ids?: string[];
  scope_author_ids?: string[];
  time_range?: string;
  tenant_id?: string;
}

export interface ValidationRecord {
  atom_id: string;
  user_id: string;
  accepted: boolean;
  reason: string;
  created_at: string;
  validator_name: string;
  validator_trust: TrustTier;
}

export interface HumanInLoopRecommendation {
  type: "expert" | "thread" | "escalate";
  label: string;
  description: string;
  target_id?: string;
  urgency: "low" | "medium" | "high";
}

export interface QueryResponse {
  query_id: string;
  action: ActionType;
  answer: string;
  confidence: number;
  confidence_level: ConfidenceLevel;
  citations: Citation[];
  evidence_bundle: EvidenceBundle;
  related_thread_ids: string[];
  human_in_loop: HumanInLoopRecommendation[];
  validation_summary: {
    total_validators: number;
    accepted: number;
    rejected: number;
    pending: number;
  };
  metadata: {
    model: string;
    kb_ids: string[];
    doc_ids?: string[];
    doc_titles?: string[];
    query_time_ms: number;
    generated_at: string;
    tone: string;
    tokens_used: number;
    assistant_mode?: string;
    llm_synthesis_used?: boolean;
    llm_context_tokens_used?: number;
    llm_context_budget_tokens?: number;
    llm_context_recent_turns?: number;
    llm_context_cross_chat_items?: number;
    query_router_route?: string | null;
    citation_retrieval?: CitationRetrievalPayload;
  };
}

export interface ChatRoom {
  chat_id: string;
  tenant_id: string;
  owner_tenant_id?: string;
  user_id: string;
  kb_id?: string;
  kb_name?: string;
  doc_scope?: "all" | "specific";
  doc_ids?: string[];
  doc_titles?: string[];
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
}

export interface ChatMessage {
  message_id: string;
  chat_id: string;
  role: "user" | "assistant";
  content: string;
  query_response?: QueryResponse;
  related_thread_ids?: string[];
  created_at: string;
}

// ---- Knowledgebase ----
export interface KBDocument {
  doc_id: string;
  kb_id: string;
  title: string;
  file_type: string;
  file_size_kb: number;
  status: "indexed" | "indexing" | "failed" | "pending" | "queued" | "processing";
  author?: string;
  tags: string[];
  ingested_at?: string;
  page_count?: number;
  chunk_count?: number;
  /** PageIndex / metadata short lines (list API; full text is on the document detail endpoint). */
  description?: string;
  summary?: string;
  content_type?: string | null;
  created_at?: string;
  updated_at?: string;
  /** Set when upload uses async Redis ingestion; poll document list or job API for completion. */
  job_id?: string;
  ingestion_mode?: "async";
  /** True when the API stored the file and deferred OCR/indexing to the ingestion worker (fast HTTP response). */
  extraction_deferred?: boolean;
  extraction_status?: string;
}

/** KB context returned with `GET /knowledgebases/:kb_id/documents/:doc_id`. */
export interface KBDocumentKbContext {
  kb_id: string;
  name: string;
  owner_id: string;
  owner_name: string;
  domain: string;
}

/** Full document for the reader/author document viewer (includes extracted text). */
export interface KBDocumentDetail extends KBDocument {
  description: string;
  summary: string;
  extracted_text: string;
  extraction_status?: string;
  extracted_char_count?: number;
  index_warning?: string | null;
  kb: KBDocumentKbContext;
}

export interface KBIngestionEvent {
  event_id: string;
  kb_id: string;
  doc_id?: string;
  event_type: "upload" | "queued" | "indexing" | "completed" | "failed" | "reindex";
  message: string;
  created_at: string;
  metadata?: Record<string, unknown>;
}

export interface LinkedAuthor {
  author_id: string;
  name: string;
  domain: string;
  trust_score: number;
  trust_tier: TrustTier;
  doc_count: number;
  last_active: string;
  avatar_url?: string;
  bio?: string;
  desk_count?: number;
  document_count?: number;
}

export interface TrustSignal {
  signal_id: string;
  signal_type: "validation" | "dispute" | "endorsement" | "drift";
  description: string;
  impact: number; // -1 to +1
  created_at: string;
  actor_name: string;
}

export interface Knowledgebase {
  kb_id: string;
  name: string;
  description: string;
  owner_id: string;
  owner_name: string;
  domain: string;
  status: KBStatus;
  trust_score: number;
  trust_tier: TrustTier;
  /** Canonical trust in [0,1] from engagement + view-share algorithm. */
  trust_value?: number;
  upvote_count?: number;
  downvote_count?: number;
  like_count?: number;
  unique_view_count?: number;
  doc_count: number;
  query_count: number;
  tags: string[];
  is_public?: boolean;
  /** When true, desk is hidden from public discovery and feeds; only the owner (and admins) sees it. */
  platform_unlisted?: boolean;
  is_subscribed?: boolean;
  is_liked?: boolean;
  is_saved?: boolean;
  /** Current user's KB vote: "up" | "down" | null */
  user_vote?: "up" | "down" | null;
  personalization_score?: number;
  ranking_reason?: string;
  ranking_reason_detail?: string;
  /** Platform-wide daily trending snapshot (UTC). */
  is_platform_trending?: boolean;
  /** True when this KB matches the current reader's affinity signals. */
  reader_affinity_match?: boolean;
  tenant_id: string;
  created_at: string;
  updated_at: string;
  last_activity: string;
  /** Cover image: https URL or `/api/uploads/kb_thumbnails/...` from author upload. */
  thumbnail_url?: string;
  /** Publisher profile image from feed/list APIs (same origin as `owner_id`). */
  owner_avatar_url?: string;
  /** Short publisher bio snippet when returned by feed APIs. */
  owner_bio?: string;
}

// ---- Thread ----
export interface ThreadMessage {
  message_id: string;
  thread_id: string;
  author_id: string;
  author_name: string;
  author_trust: TrustTier;
  /** When set, show profile photo (same contract as elsewhere in the app). */
  author_avatar_url?: string;
  content: string;
  message_type: "comment" | "validation" | "moderation" | "resolution";
  validation?: { accepted: boolean; reason: string };
  created_at: string;
  upvotes: number;
  /** In-discussion Xpert assistant metadata when present. */
  xpert_metadata?: { llm_used?: boolean; model?: string };
}

export type DiscussionSource = "community" | "idea_post";

export interface Thread {
  thread_id: string;
  title: string;
  status: ThreadStatus;
  atom_ids: string[];
  kb_ids: string[];
  tags: string[];
  created_by: string;
  created_by_name: string;
  created_at: string;
  updated_at: string;
  message_count: number;
  participant_count: number;
  validation_count: number;
  rejection_count: number;
  linked_claims: string[];
  /** How the discussion was started (idea_post = Social → Threads). */
  discussion_source?: DiscussionSource | string;
  /** First human message preview for cards. */
  body_preview?: string;
  /** Present in feed payloads for filtering (optional on detail). */
  user_participates?: boolean;
  linked_author_work?: boolean;
  is_public?: boolean;
  can_resolve?: boolean;
  resolution_note?: string;
  resolution_closed_by_name?: string;
  resolution_closed_by_user_id?: string;
  resolution_closed_at?: string;
  /** "publisher" when closer owns a linked desk; otherwise "user". */
  resolution_closed_by_role?: "publisher" | "user";
  metadata: {
    confidence_impact?: number;
    trust_impact?: number;
    priority: "low" | "medium" | "high" | "critical";
    references?: {
      kb_author_id?: string;
      chat_id?: string;
      chat_message_id?: string;
      referenced_doc_ids?: string[];
      reference_note?: string;
      /** Full assistant answer when the thread was started from a desk chat. */
      assistant_context?: string;
    };
  };
}

/** In-app notification row from ``GET /api/notifications`` (no explicit “type” in UI). */
export interface AppNotification {
  notification_id: string;
  created_at: string;
  read: boolean;
  title: string;
  detail: string;
  href: string;
  context?: {
    thread_id?: string;
    thread_title?: string;
    kb_id?: string;
    doc_id?: string;
    actor_id?: string;
  };
}

/** You subscribe to an author (channel), not a separate workspace entity. */
export interface Subscription {
  author_id: string;
  name: string;
  subscribed_at: string;
  trust_tier?: TrustTier;
  reputation_score?: number;
}

/** Opted-in author card for public discovery (``GET /api/public/authors``). */
export interface PublicAuthorCard {
  user_id: string;
  name: string;
  trust_tier: TrustTier;
  reputation_score: number;
  kb_count: number;
  avatar_url?: string;
  bio?: string;
}

// ---- Reputation ----
export interface ReputationSummary {
  user_id: string;
  name: string;
  role: UserRole;
  trust_tier: TrustTier;
  score: number;
  trend: number; // delta
  accepted: number;
  rejected: number;
  total_validations: number;
  expertise_domains: string[];
  last_active: string;
  avatar_url?: string;
}

export interface AuthorTrust {
  author_id: string;
  name: string;
  trust_score: number;
  trust_tier: TrustTier;
  domain: string;
  /** When present (e.g. discovery feed), show photo instead of initial-only avatar. */
  avatar_url?: string;
  doc_count: number;
  validated_claims: number;
  contested_claims: number;
  score_history: { date: string; score: number }[];
  trend: number;
  /** Present on discovery author rows (`/trust/authors?discovery=true`). */
  last_active?: string;
  /** Public desks owned (discovery feed). */
  desk_count?: number;
  /** Short bio when returned by discovery APIs. */
  bio?: string;
  /** Profile location / region when returned by discovery APIs. */
  location?: string;
  /** Account created (discovery rows include this from the user record). */
  created_at?: string;
}

export interface AuthorAnalyticsActivityDay {
  date: string;
  views?: number;
  upvotes?: number;
  downvotes?: number;
  likes?: number;
}

export interface AuthorAnalyticsKb {
  kb_id: string;
  name: string;
  domain: string;
  trust: number;
  trust_score: number;
  trust_tier: TrustTier;
  upvotes: number;
  downvotes: number;
  likes: number;
  unique_views: number;
  doc_count: number;
  query_count: number;
  trust_history: { date: string; trust: number; score: number }[];
  activity_by_day: AuthorAnalyticsActivityDay[];
}

/** Full author-only analytics payload (charts + per-KB trust series). */
export interface AuthorAnalytics {
  algorithm_version: number;
  /** Distinct users subscribed to this author (channel), excluding self. */
  subscriber_count: number;
  reputation: {
    value: number;
    score: number;
    tier: TrustTier;
    history: { date: string; reputation: number; score: number }[];
  };
  knowledgebases: AuthorAnalyticsKb[];
  activity_total_by_day: AuthorAnalyticsActivityDay[];
}

export interface KBTrust {
  kb_id: string;
  kb_name: string;
  trust_score: number;
  trust_tier: TrustTier;
  doc_count: number;
  contested_count: number;
  drift_alerts: number;
  /** API may return a JSON string from SQLite projections. */
  score_history: { date: string; score: number }[] | string;
  trend: number;
}

// ---- Dispute ----
export interface Dispute {
  dispute_id: string;
  thread_id: string;
  title: string;
  status: "open" | "under_review" | "resolved" | "dismissed";
  severity: "low" | "medium" | "high" | "critical";
  raised_by: string;
  raised_by_name: string;
  assigned_to?: string;
  created_at: string;
  updated_at: string;
  description: string;
  resolution?: string;
  tags: string[];
}

// ---- Drift Alert ----
export interface DriftAlert {
  alert_id: string;
  kb_id: string;
  kb_name: string;
  claim_summary: string;
  drift_type: "contradiction" | "staleness" | "source_conflict" | "confidence_drop";
  severity: "low" | "medium" | "high";
  detected_at: string;
  status: "active" | "acknowledged" | "resolved";
  confidence_delta?: number;
  related_thread_ids: string[];
}

// ---- Dashboard ----
export interface DashboardKPI {
  label: string;
  value: number | string;
  delta?: number;
  delta_label?: string;
  trend: "up" | "down" | "stable";
  icon: string;
}

export interface ActivityItem {
  activity_id: string;
  type: "query" | "thread" | "validation" | "upload" | "dispute" | "resolution";
  description: string;
  actor_name: string;
  created_at: string;
  metadata?: {
    path?: string;
    label?: string;
    chat_id?: string;
    kb_id?: string;
    thread_id?: string;
    query_id?: string;
    tenant_id?: string;
    [key: string]: unknown;
  };
}

// ---- Audit Log ----
export interface AuditLogEntry {
  log_id: string;
  action: string;
  actor_id: string;
  actor_name: string;
  target_type: string;
  target_id: string;
  details: string;
  ip_address: string;
  created_at: string;
}

export interface BillingPlan {
  plan_id: string;
  name: string;
  credits_per_usd: number;
  description: string;
  included_features: string[];
}

export interface BillingQuote {
  credits: number;
  credits_per_usd: number;
  unit_price_usd: string;
  subtotal_usd: string;
  tax_rate_pct: number;
  tax_usd: string;
  gateway_rate_pct: number;
  gateway_fixed_usd: string;
  gateway_fee_usd: string;
  total_usd: string;
  region_code: string;
  currency: string;
}

export interface BillingWallet {
  purchased_total: number;
  purchased_used: number;
  purchased_available: number;
  trial_daily: number;
  trial_used_today: number;
  trial_available_today: number;
  trial_reset_date: string;
  updated_at: string;
}

export interface BillingPurchaseLot {
  lot_id: string;
  user_id: string;
  credits_added: number;
  unit_price_cents: number;
  subtotal_cents: number;
  tax_cents: number;
  gateway_fee_cents: number;
  total_cents: number;
  currency: string;
  region_code: string;
  status: string;
  payment_provider: string;
  created_at: string;
  updated_at: string;
}

export interface BillingUsageDebit {
  debit_id: string;
  query_id: string;
  kb_id?: string;
  owner_user_id?: string;
  debit_credits: number;
  debit_source: string;
  total_tokens: number;
  created_at: string;
}

export interface BillingUsageSummary {
  progress: {
    usage_percent: number;
    /** Purchased credits consumed; aligns with usage_percent vs total purchased. */
    purchased_credits_used?: number;
    /** Sum of debit_credits across fetched debits (may include trial-tagged usage; see purchased_credits_used for pool). */
    spent_credits: number;
    total_purchased_credits: number;
    simulation_mode?: boolean;
    display_total?: string;
  };
  by_publisher: Array<{ publisher_user_id: string; publisher_name: string; credits: number }>;
  by_content: Array<{ kb_id: string; kb_name: string; credits: number; publisher_user_id: string }>;
  recent_debits: BillingUsageDebit[];
}

export interface BillingQueryReadiness {
  enforced: boolean;
  can_send: boolean;
  simulation_mode?: boolean;
  desk_type?: "information" | "paid";
  chat_id?: string;
  kb_id?: string;
  estimated_tokens?: number;
  estimated_credits_needed?: number;
  trial_credits_available_today?: number;
  purchased_credits_available?: number;
  trial_credits_will_use?: number;
  purchased_credits_will_use?: number;
  message?: string;
}

export interface PublisherWithdrawalRow {
  withdrawal_id: string;
  amount_cents: number;
  currency: string;
  status: "pending" | "processing" | "paid" | "failed";
  requested_at: string;
  processed_at?: string;
  reference?: string;
}

export interface PublisherWithdrawalsResponse {
  summary: {
    total_withdrawn_usd: number;
    request_count: number;
  };
  rows: PublisherWithdrawalRow[];
  status: string;
  message: string;
}

/** One calendar day (UTC), aggregated from underlying usage ledger rows. */
export interface PublisherEarningsDailyRow {
  date: string;
  payout_cents: number;
  gross_cents: number;
  usage_events: number;
  distinct_consumers: number;
  effective_payout_rate_pct: number;
}

export interface PublisherEarningsResponse {
  summary: {
    dummy_total_usd: number;
    dummy_gross_usd: number;
    consumer_count: number;
  };
  rows: PublisherEarningsDailyRow[];
  beta_notice: string;
  simulation_mode?: boolean;
}

export interface AdminOverviewMetrics {
  traffic_events: number;
  total_users: number;
  new_signups: number;
  publishers: number;
  publisher_applications: number;
  publisher_applications_pending: number;
  publisher_application_approval_rate_pct: number;
  total_desks: number;
  open_discussions: number;
  resolved_discussions: number;
  assistant_requests: number;
  assistant_total_tokens: number;
  assistant_total_credits: number;
  purchase_count: number;
  purchase_value_usd: number;
  publisher_payout_usd: number;
  publisher_gross_usd: number;
  active_users_dau: number;
  active_users_wau: number;
  active_users_mau: number;
}

export interface AdminAnalyticsPoint {
  date: string;
  value: number;
}

export interface AdminAnalyticsRevenueTopPublisher {
  publisher_user_id: string;
  publisher_name: string;
  payout_usd: number;
}

export interface AdminAnalyticsResponse {
  window_days: number;
  generated_at: string;
  overview?: AdminOverviewMetrics;
  traffic?: { series: AdminAnalyticsPoint[]; events: number };
  users?: { series: AdminAnalyticsPoint[]; total: number; new_signups: number; publishers: number; applications_pending: number };
  content?: { total_desks: number; open_discussions: number; resolved_discussions: number; desk_series: AdminAnalyticsPoint[] };
  assistant?: { requests: number; token_total: number; credit_total: number; series: AdminAnalyticsPoint[] };
  revenue?: {
    purchase_count: number;
    purchase_value_usd: number;
    publisher_payout_usd: number;
    publisher_gross_usd: number;
    top_publishers: AdminAnalyticsRevenueTopPublisher[];
  };
  funnels?: { signup_to_application_pct: number; application_to_approval_pct: number };
}

export interface PayoutProfile {
  publisher_user_id: string;
  account_holder_name: string;
  bank_name: string;
  account_last4: string;
  ifsc_or_routing_hint: string;
  country_code: string;
  verification_status: string;
  notes: string;
  updated_at: string;
}
