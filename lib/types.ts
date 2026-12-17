export interface VoucherRecord {
  id: string;
  requestId: string;
  voucherHash: string;
  voucherUrl: string;
  targetPhone: string;
  status: "SUCCESS" | "FAILED" | "PENDING";
  code: string;
  amount: number;
  currency: string;
  ownerName: string | null;
  messageTh: string;
  messageEn: string;
  transportUsed: string;
  executionTimeMs: number;
  source: "WEB" | "API_V1";
  apiKeyId: string | null;
  apiClient?: { id: string; name: string } | null;
  ipAddress: string | null;
  isMock: boolean;
  rawResponse: string | null;
  redeemedAt: string | null;
  createdAt: string;
}

export interface VoucherStats {
  totalAmount: number;
  todayAmount: number;
  todaySuccessCount: number;
  successCount: number;
  failedCount: number;
  successRate: number;
  avgExecutionMs: number;
  transports: Array<{ name: string; count: number }>;
}

export interface ApiClientRecord {
  id: string;
  name: string;
  apiKey: string;
  targetPhone: string | null;
  webhookUrl: string | null;
  webhookSecret: string | null;
  allowedIps: string;
  rateLimitPerMin: number;
  quotaLimit: number | null;
  quotaUsed: number;
  totalRequests: number;
  isActive: boolean;
  expiresAt: string | null;
  createdAt: string;
  _count?: { redemptions: number };
}

export interface WebhookDeliveryRecord {
  id: string;
  apiKeyId: string;
  eventType: string;
  targetUrl: string;
  responseStatus: number | null;
  responseBody: string | null;
  attemptCount: number;
  nextRetryAt: string | null;
  status: "PENDING" | "SUCCESS" | "FAILED";
  createdAt: string;
}

export interface SystemSettingsState {
  truemoney_phone: string;
  master_api_key: string;
  angpao_api_endpoint: string;
  tmn_proxy_url: string;
  discord_webhook_url: string;
  prevent_duplicate_redeem: string;
}
