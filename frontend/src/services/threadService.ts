import type { Thread, ThreadMessage, ValidationRecord } from "@/types";
import { apiClient } from "./apiClient";

export const MOCK_THREADS: Thread[] = [
  {
    thread_id: "th-001",
    title: "Conflicting evidence on pembrolizumab efficacy in stage III NSCLC",
    status: "contested",
    atom_ids: ["atom-001", "atom-002"],
    kb_ids: ["kb-001"],
    tags: ["pembrolizumab", "NSCLC", "efficacy", "oncology"],
    created_by: "u-002",
    created_by_name: "Marcus Chen",
    created_at: "2024-11-20T09:00:00Z",
    updated_at: "2024-11-28T11:30:00Z",
    message_count: 14,
    participant_count: 6,
    validation_count: 8,
    rejection_count: 5,
    linked_claims: [
      "Pembrolizumab improves OS by 15% vs chemotherapy",
      "Efficacy limited to PD-L1 high expressors (TPS ≥50%)",
    ],
    metadata: { confidence_impact: -0.12, trust_impact: -0.08, priority: "high" },
  },
  {
    thread_id: "th-002",
    title: "Disputed baseline assumptions in Basel III stress tests",
    status: "open",
    atom_ids: ["atom-010"],
    kb_ids: ["kb-002"],
    tags: ["basel-iii", "stress-test", "finance"],
    created_by: "u-003",
    created_by_name: "Priya Nair",
    created_at: "2024-11-22T14:00:00Z",
    updated_at: "2024-11-27T16:45:00Z",
    message_count: 7,
    participant_count: 4,
    validation_count: 3,
    rejection_count: 2,
    linked_claims: ["Tier 1 capital ratio threshold of 8% is insufficient for systemic risk"],
    metadata: { priority: "medium" },
  },
  {
    thread_id: "th-003",
    title: "AI alignment: Is RLHF sufficient for value alignment at scale?",
    status: "open",
    atom_ids: ["atom-020", "atom-021"],
    kb_ids: ["kb-003"],
    tags: ["rlhf", "alignment", "ai-safety"],
    created_by: "u-001",
    created_by_name: "Dr. Aisha Kowalski",
    created_at: "2024-11-15T10:00:00Z",
    updated_at: "2024-11-28T08:00:00Z",
    message_count: 22,
    participant_count: 9,
    validation_count: 12,
    rejection_count: 3,
    linked_claims: ["RLHF reduces harmful outputs by 78%", "RLHF introduces reward hacking at scale"],
    metadata: { priority: "high" },
  },
  {
    thread_id: "th-004",
    title: "Resolution: Metformin dosing for T2D with CKD stage 3 — RESOLVED",
    status: "resolved",
    atom_ids: ["atom-030"],
    kb_ids: ["kb-001"],
    tags: ["metformin", "CKD", "dosing"],
    created_by: "u-001",
    created_by_name: "Dr. Aisha Kowalski",
    created_at: "2024-11-01T11:00:00Z",
    updated_at: "2024-11-10T16:00:00Z",
    message_count: 18,
    participant_count: 7,
    validation_count: 15,
    rejection_count: 2,
    linked_claims: ["Metformin is contraindicated in eGFR < 30"],
    resolution_note: "Consensus reached: dose reduction to 500mg BID when eGFR 30–45. Contraindicated below 30.",
    metadata: { priority: "critical" },
  },
  {
    thread_id: "th-005",
    title: "Climate projection methodology — contested statistical approach",
    status: "contested",
    atom_ids: ["atom-040"],
    kb_ids: ["kb-005"],
    tags: ["climate", "statistics", "methodology"],
    created_by: "u-003",
    created_by_name: "Priya Nair",
    created_at: "2024-11-25T13:00:00Z",
    updated_at: "2024-11-28T14:00:00Z",
    message_count: 9,
    participant_count: 5,
    validation_count: 2,
    rejection_count: 6,
    linked_claims: ["RCP 8.5 scenario is the most likely pathway given current emissions trends"],
    metadata: { priority: "medium" },
  },
];

export const MOCK_THREAD_MESSAGES: Record<string, ThreadMessage[]> = {
  "th-001": [
    { message_id: "m-001", thread_id: "th-001", author_id: "u-002", author_name: "Marcus Chen", author_trust: "trusted", content: "The NEJM trial (n=1024) shows 15% OS improvement, but the subgroup analysis shows this is driven entirely by PD-L1 high expressors. The headline claim is misleading without this caveat.", message_type: "comment", created_at: "2024-11-20T09:30:00Z", upvotes: 12 },
    { message_id: "m-002", thread_id: "th-001", author_id: "u-001", author_name: "Dr. Aisha Kowalski", author_trust: "verified", content: "Agreed. I'm reviewing the supplementary tables now. The ITT population shows p=0.04 which barely meets significance threshold.", message_type: "comment", created_at: "2024-11-20T10:15:00Z", upvotes: 8 },
    { message_id: "m-003", thread_id: "th-001", author_id: "u-001", author_name: "Dr. Aisha Kowalski", author_trust: "verified", content: "Validation rejected: The original claim needs to be scoped to PD-L1 TPS ≥50%.", message_type: "validation", validation: { accepted: false, reason: "Claim is accurate only for PD-L1 high expressors" }, created_at: "2024-11-21T09:00:00Z", upvotes: 15 },
  ],
  "th-003": [
    { message_id: "m-010", thread_id: "th-003", author_id: "u-001", author_name: "Dr. Aisha Kowalski", author_trust: "verified", content: "Opening this thread to discuss whether RLHF is actually sufficient for alignment at scale. The Anthropic Constitutional AI paper suggests RLHF alone has fundamental limitations.", message_type: "comment", created_at: "2024-11-15T10:30:00Z", upvotes: 24 },
    { message_id: "m-011", thread_id: "th-003", author_id: "u-003", author_name: "Priya Nair", author_trust: "provisional", content: "The reward hacking point is well-documented. Krakovna et al. 2020 has 60 examples. RLHF doesn't solve this, it just defers it.", message_type: "comment", created_at: "2024-11-15T11:00:00Z", upvotes: 19 },
    { message_id: "m-012", thread_id: "th-003", author_id: "u-002", author_name: "Marcus Chen", author_trust: "trusted", content: "Validation accepted with caveat: RLHF reduces harmful outputs in training distribution. Extrapolation to scale requires additional mechanisms (e.g., debate, scalable oversight).", message_type: "validation", validation: { accepted: true, reason: "Claim is valid within training distribution scope" }, created_at: "2024-11-16T08:00:00Z", upvotes: 17 },
  ],
};

export const MOCK_VALIDATION_RECORDS: ValidationRecord[] = [
  { atom_id: "atom-001", user_id: "u-001", accepted: false, reason: "Claim needs PD-L1 scoping", created_at: "2024-11-21T09:00:00Z", validator_name: "Dr. Aisha Kowalski", validator_trust: "verified" },
  { atom_id: "atom-020", user_id: "u-002", accepted: true, reason: "Valid within training distribution", created_at: "2024-11-16T08:00:00Z", validator_name: "Marcus Chen", validator_trust: "trusted" },
];

export const threadService = {
  list: async (): Promise<Thread[]> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<Thread[]>("/threads");
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(400);
    return MOCK_THREADS;
  },
  getById: async (thread_id: string): Promise<Thread | undefined> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<Thread>(`/threads/${thread_id}`);
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(300);
    return MOCK_THREADS.find((t) => t.thread_id === thread_id);
  },
  getMessages: async (thread_id: string): Promise<ThreadMessage[]> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.get<ThreadMessage[]>(`/threads/${thread_id}/messages`);
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(350);
    return MOCK_THREAD_MESSAGES[thread_id] ?? [];
  },
  createThread: async (data: Partial<Thread>): Promise<Thread> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.post<Thread>("/threads", {
          title: data.title ?? "New Thread",
          kb_ids: data.kb_ids ?? [],
          atom_ids: data.atom_ids ?? [],
          tags: data.tags ?? [],
        });
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(600);
    const newThread: Thread = {
      thread_id: `th-${Date.now()}`,
      title: data.title ?? "New Thread",
      status: "open",
      atom_ids: [],
      kb_ids: data.kb_ids ?? [],
      tags: data.tags ?? [],
      created_by: "u-001",
      created_by_name: "Dr. Aisha Kowalski",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      message_count: 0,
      participant_count: 1,
      validation_count: 0,
      rejection_count: 0,
      linked_claims: [],
      metadata: { priority: "medium" },
    };
    MOCK_THREADS.unshift(newThread);
    return newThread;
  },
  resolveThread: async (thread_id: string, note: string): Promise<Thread> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.post<Thread>(`/threads/${thread_id}/resolve`, { note });
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(500);
    const thread = MOCK_THREADS.find((t) => t.thread_id === thread_id);
    if (thread) {
      thread.status = "resolved";
      thread.resolution_note = note;
      thread.updated_at = new Date().toISOString();
    }
    return thread!;
  },
  postMessage: async (thread_id: string, content: string, authorId = "u-001"): Promise<ThreadMessage> => {
    if (apiClient.useBackend) {
      try {
        return await apiClient.post<ThreadMessage>(`/threads/${thread_id}/messages`, {
          content,
          author_id: authorId,
        });
      } catch {
        // Fall through to seeded mocks.
      }
    }
    await delay(400);
    const newMsg: ThreadMessage = {
      message_id: `m-${Date.now()}`,
      thread_id,
      author_id: authorId,
      author_name: "Dr. Aisha Kowalski",
      author_trust: "verified",
      content,
      message_type: "comment",
      created_at: new Date().toISOString(),
      upvotes: 0,
    };
    if (!MOCK_THREAD_MESSAGES[thread_id]) MOCK_THREAD_MESSAGES[thread_id] = [];
    MOCK_THREAD_MESSAGES[thread_id].push(newMsg);
    const thread = MOCK_THREADS.find((t) => t.thread_id === thread_id);
    if (thread) { thread.message_count += 1; thread.updated_at = new Date().toISOString(); }
    return newMsg;
  },
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
