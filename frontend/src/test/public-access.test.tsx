import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import KBDetailPage from "@/pages/KBDetailPage";
import QueryStudioPage from "@/pages/QueryStudioPage";

const knowledgebaseServiceMock = vi.hoisted(() => ({
  getById: vi.fn(),
  getDocuments: vi.fn(),
  getIngestionHistory: vi.fn(),
  getLinkedAuthors: vi.fn(),
  getTrustSignals: vi.fn(),
  list: vi.fn(),
  recordView: vi.fn(),
  recordPublicView: vi.fn(),
}));

const subscriptionServiceMock = vi.hoisted(() => ({
  list: vi.fn(),
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
}));

const authServiceMock = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  isAuthenticated: vi.fn(),
}));

const queryServiceMock = vi.hoisted(() => ({
  ask: vi.fn(),
  askReaderGuide: vi.fn(),
  submitFeedback: vi.fn(),
}));

const chatServiceMock = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
}));

vi.mock("@/services/knowledgebaseService", () => ({
  knowledgebaseService: knowledgebaseServiceMock,
}));

vi.mock("@/services/subscriptionService", () => ({
  subscriptionService: subscriptionServiceMock,
}));

vi.mock("@/services/authService", () => ({
  authService: authServiceMock,
}));

vi.mock("@/services/queryService", () => ({
  queryService: queryServiceMock,
}));

vi.mock("@/services/chatService", () => ({
  chatService: chatServiceMock,
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

describe("public author/reader access UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    knowledgebaseServiceMock.recordView.mockResolvedValue(undefined);
    knowledgebaseServiceMock.recordPublicView.mockResolvedValue(undefined);
  });

  it("hides management controls on reader KB detail pages", async () => {
    authServiceMock.isAuthenticated.mockReturnValue(true);
    authServiceMock.getCurrentUser.mockReturnValue({
      user_id: "reader-1",
      name: "Reader One",
      email: "reader@example.com",
      role: "reader",
      tenant_id: "reader-tenant",
      reputation_score: 50,
      trust_tier: "trusted",
    });
    knowledgebaseServiceMock.getById.mockResolvedValue({
      kb_id: "kb-public",
      name: "Public KB",
      description: "Published KB",
      owner_id: "author-1",
      owner_name: "Author One",
      domain: "Testing",
      status: "active",
      trust_score: 87,
      trust_tier: "trusted",
      doc_count: 1,
      query_count: 12,
      tags: ["testing"],
      tenant_id: "author-tenant",
      created_at: "2026-02-01T00:00:00Z",
      updated_at: "2026-02-01T00:00:00Z",
      last_activity: "2026-02-01T00:00:00Z",
    });
    knowledgebaseServiceMock.getDocuments.mockResolvedValue([
      {
        doc_id: "doc-1",
        kb_id: "kb-public",
        title: "Public Document",
        file_type: "txt",
        file_size_kb: 1,
        status: "indexed",
        tags: [],
      },
    ]);
    knowledgebaseServiceMock.getIngestionHistory.mockResolvedValue([]);
    knowledgebaseServiceMock.getLinkedAuthors.mockResolvedValue([]);
    knowledgebaseServiceMock.getTrustSignals.mockResolvedValue([]);
    subscriptionServiceMock.list.mockResolvedValue([]);
    chatServiceMock.list.mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={["/reader/knowledgebases/kb-public"]}>
        <Routes>
          <Route path="/reader/knowledgebases/:kb_id" element={<KBDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Public KB")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Subscribe" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Query this KB" })).toBeInTheDocument();
    expect(screen.queryByText("Drag & drop files here")).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /ingestion log/i })).not.toBeInTheDocument();
  });

  it("preserves KB scope when auto-submitting a deep-linked query", async () => {
    knowledgebaseServiceMock.list.mockResolvedValue([{ kb_id: "kb-public", name: "Public KB" }]);
    queryServiceMock.ask.mockResolvedValue({
      query_id: "q-1",
      action: "answer",
      answer: "Scoped answer",
      confidence: 0.82,
      confidence_level: "high",
      citations: [],
      evidence_bundle: {
        evidence: [],
        contradictions: [],
        metadata: { total_sources: 0, kb_ids: ["kb-public"], generated_at: "2026-02-01T00:00:00Z" },
      },
      related_thread_ids: [],
      human_in_loop: [],
      validation_summary: { total_validators: 0, accepted: 0, rejected: 0, pending: 0 },
      metadata: {
        model: "xpert-core",
        kb_ids: ["kb-public"],
        query_time_ms: 120,
        generated_at: "2026-02-01T00:00:00Z",
        tone: "expert",
        tokens_used: 120,
      },
    });

    render(
      <MemoryRouter initialEntries={["/reader/query/studio?q=public%20question&kb=kb-public"]}>
        <Routes>
          <Route path="/reader/query/studio" element={<QueryStudioPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(queryServiceMock.ask).toHaveBeenCalledWith(
        "public question",
        expect.objectContaining({ scope_kb_ids: ["kb-public"] }),
      ),
    );
  });
});
