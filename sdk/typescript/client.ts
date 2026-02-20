export type ExperteaseClientOptions = {
  baseUrl: string;
  apiKey?: string;
  tenantId?: string;
};

export class ExperteaseClient {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly tenantId: string;

  constructor(options: ExperteaseClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.apiKey = options.apiKey;
    this.tenantId = options.tenantId ?? "t-001";
  }

  async createKb(payload: {
    name: string;
    description?: string;
    domain?: string;
    tags?: string[];
  }): Promise<Record<string, unknown>> {
    return this.post("/api/knowledgebases", {
      name: payload.name,
      description: payload.description ?? "",
      domain: payload.domain ?? "General",
      tags: payload.tags ?? [],
      tenant_id: this.tenantId,
    });
  }

  async ask(payload: {
    query: string;
    options?: Record<string, unknown>;
    user_id?: string;
    session_id?: string;
  }): Promise<Record<string, unknown>> {
    return this.post("/api/query/ask", {
      query: payload.query,
      options: payload.options ?? {},
      user_id: payload.user_id,
      session_id: payload.session_id,
      tenant_id: this.tenantId,
    });
  }

  async feedback(payload: {
    query_id: string;
    score: number;
    correction?: string;
  }): Promise<Record<string, unknown>> {
    return this.post("/api/query/feedback", {
      query_id: payload.query_id,
      score: payload.score,
      correction: payload.correction ?? "",
    });
  }

  private async post(path: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "x-tenant-id": this.tenantId,
    };
    if (this.apiKey) headers["x-api-key"] = this.apiKey;
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      throw new Error(`Expertease API ${response.status}: ${response.statusText}`);
    }
    return (await response.json()) as Record<string, unknown>;
  }
}

