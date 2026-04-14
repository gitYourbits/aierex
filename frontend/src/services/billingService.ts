import { apiClient } from "./apiClient";
import type {
  BillingPlan,
  BillingPurchaseLot,
  BillingQuote,
  BillingUsageSummary,
  BillingWallet,
  PayoutProfile,
  PublisherEarningsResponse,
} from "@/types";

function ensureBackend(): void {
  if (!apiClient.useBackend) throw new Error("Backend mode is required for billing.");
}

export const billingService = {
  getPlans: async (): Promise<{
    plans: BillingPlan[];
    spend_rules_public: Record<string, unknown>;
    checkout: { status: string; message?: string };
  }> => {
    ensureBackend();
    return apiClient.get("/billing/plans");
  },
  getCredits: async (): Promise<{
    wallet: BillingWallet;
    purchase_lots: BillingPurchaseLot[];
    checkout: { status: string };
  }> => {
    ensureBackend();
    return apiClient.get("/billing/credits");
  },
  quoteCredits: async (body: { credits: number; region_code: string }): Promise<BillingQuote> => {
    ensureBackend();
    return apiClient.post("/billing/credits/quote", body);
  },
  createPurchaseIntent: async (body: { credits: number; region_code: string }): Promise<{ lot_id: string; status: string; message: string; quote: BillingQuote }> => {
    ensureBackend();
    return apiClient.post("/billing/credits/purchase-intent", body);
  },
  getUsage: async (): Promise<BillingUsageSummary> => {
    ensureBackend();
    return apiClient.get("/billing/usage");
  },
  getPublisherEarnings: async (): Promise<PublisherEarningsResponse> => {
    ensureBackend();
    return apiClient.get("/publisher/earnings");
  },
  getPayoutProfile: async (): Promise<PayoutProfile> => {
    ensureBackend();
    return apiClient.get("/publisher/payout-profile");
  },
  updatePayoutProfile: async (body: {
    account_holder_name: string;
    bank_name: string;
    account_last4: string;
    ifsc_or_routing_hint: string;
    country_code: string;
    notes: string;
  }): Promise<PayoutProfile> => {
    ensureBackend();
    return apiClient.patch("/publisher/payout-profile", body);
  },
};
