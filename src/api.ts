import { createBrowserBackend } from './browserBackend';
import { BootstrapData, CompanyInfo, UserAccount } from './types';

declare global {
  interface Window {
    faktuflowDesktop?: {
      isDesktop: boolean;
      platform: string;
      defaultApiUrl: string;
      version: string;
    };
  }
}

let baseUrl = window.faktuflowDesktop?.defaultApiUrl || 'http://127.0.0.1:4570';
let activeCompanyId = 'faktuflow_demo';
let activeUser: UserAccount | null = null;
// or if local desktop SQLite server is not running.
let webModeForced =
  !window.faktuflowDesktop?.isDesktop &&
  typeof window !== 'undefined' &&
  window.location.protocol === 'https:';

let serverChecked = false;
let preferSharedCloudOnDesktop = false;

export function setPreferSharedCloud(val: boolean) {
  preferSharedCloudOnDesktop = val;
}

export function getPreferSharedCloud() {
  return preferSharedCloudOnDesktop;
}

const browserDb = createBrowserBackend(() => ({
  companyId: activeCompanyId,
  user: activeUser,
}));

export function isWebStandaloneMode() {
  return webModeForced || preferSharedCloudOnDesktop;
}

export function setServerUrl(url: string) {
  baseUrl = url.replace(/\/+$/, '');
  webModeForced = false;
  serverChecked = false;
}

export function getServerUrl() {
  return webModeForced ? 'Tryb Przeglądarkowy (Web / GitHub Pages)' : baseUrl;
}

export function setSessionContext(companyId: string, user: UserAccount | null) {
  activeCompanyId = companyId;
  activeUser = user;
}

async function shouldUseWebBackend(): Promise<boolean> {
  if (webModeForced || preferSharedCloudOnDesktop) return true;
  if (serverChecked) return webModeForced;

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1200);
    const res = await fetch(`${baseUrl}/api/health`, { signal: ctrl.signal });
    clearTimeout(timer);
    serverChecked = true;
    webModeForced = !res.ok;
  } catch {
    serverChecked = true;
    webModeForced = true;
  }
  return webModeForced;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Company-Id': activeCompanyId,
    ...(activeUser
      ? {
          'X-User-Role': activeUser.role,
          'X-User-Name': encodeURIComponent(activeUser.full_name),
        }
      : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data.error || `Błąd połączenia HTTP ${res.status}`);
    err.requiresManagerPin = data.requiresManagerPin;
    throw err;
  }
  return data as T;
}

async function hybrid<T>(desktopCall: () => Promise<T>, webCall: () => Promise<T>): Promise<T> {
  if (await shouldUseWebBackend()) {
    return webCall();
  }
  return desktopCall();
}

export const api = {
  getCompanies: () =>
    hybrid(
      () => request<{ companies: CompanyInfo[]; lanIps: string[]; port: number; dataDir: string }>('/api/companies'),
      () => browserDb.getCompanies()
    ),
  createCompany: (payload: { name: string; nip: string; city: string; address: string }) =>
    hybrid(
      () =>
        request<{ company: CompanyInfo; companies: CompanyInfo[] }>('/api/companies', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => browserDb.createCompany(payload)
    ),
  getLoginUsers: (companyId: string) =>
    hybrid(
      () =>
        request<{ company: CompanyInfo; users: UserAccount[]; offlineMode: boolean }>(
          `/api/login-users?companyId=${encodeURIComponent(companyId)}`
        ),
      () => browserDb.getLoginUsers(companyId)
    ),
  loginStandard: (companyId: string, login: string, password: string) =>
    hybrid(
      () =>
        request<{ user: UserAccount; company: CompanyInfo }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ companyId, login, password }),
        }),
      () => browserDb.loginStandard(companyId, login, password)
    ),
  loginPinOrCard: (companyId: string, payload: { pin?: string; cardCode?: string }) =>
    hybrid(
      () =>
        request<{ user: UserAccount; company: CompanyInfo }>('/api/auth/pin', {
          method: 'POST',
          body: JSON.stringify({ companyId, ...payload }),
        }),
      () => browserDb.loginPinOrCard(companyId, payload)
    ),
  verifyManagerPin: (pin: string) =>
    hybrid(
      () =>
        request<{ ok: boolean; approvedBy: string }>('/api/auth/verify-manager', {
          method: 'POST',
          body: JSON.stringify({ pin }),
        }),
      () => browserDb.verifyManagerPin(pin)
    ),
  forgotPasswordRequest: (companyId: string, login: string, note: string) =>
    hybrid(
      () =>
        request<{ ok: boolean; message: string }>('/api/auth/forgot-request', {
          method: 'POST',
          body: JSON.stringify({ companyId, login, note }),
        }),
      () => browserDb.forgotPasswordRequest(companyId, login, note)
    ),
  recoverOwnerWithKey: (companyId: string, recoveryKey: string, newPassword: string, newPin: string) =>
    hybrid(
      () =>
        request<{ ok: boolean; message: string }>('/api/auth/recover-owner', {
          method: 'POST',
          body: JSON.stringify({ companyId, recoveryKey, newPassword, newPin }),
        }),
      () => browserDb.recoverOwnerWithKey(companyId, recoveryKey, newPassword, newPin)
    ),
  getBootstrap: () =>
    hybrid(
      () => request<BootstrapData>('/api/bootstrap'),
      () => browserDb.getBootstrap()
    ),
  lookupGus: (nip: string) =>
    hybrid(
      () =>
        request<{
          source: string;
          data: { name: string; nip: string; regon: string; address: string; postal_code: string; city: string };
        }>(`/api/gus/${encodeURIComponent(nip)}`),
      () => browserDb.lookupGus(nip)
    ),
  createDocument: (payload: any) =>
    hybrid(
      () =>
        request<{ document: any }>('/api/documents', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => browserDb.createDocument(payload)
    ),
  approveDocument: (id: number) =>
    hybrid(
      () =>
        request<{ ok: boolean; docNumber: string; ksefStatus: string; ksefNumber: string }>(
          `/api/documents/${id}/approve`,
          { method: 'POST' }
        ),
      () => browserDb.approveDocument(id)
    ),
  convertDocument: (id: number, targetType: 'FV' | 'PA') =>
    hybrid(
      () =>
        request<{ ok: boolean; docNumber: string }>(`/api/documents/${id}/convert`, {
          method: 'POST',
          body: JSON.stringify({ targetType }),
        }),
      () => browserDb.convertDocument(id, targetType)
    ),
  sendInvoiceEmail: (id: number, email: string) =>
    hybrid(
      () =>
        request<{ ok: boolean; sentAt: string }>(`/api/documents/${id}/send-email`, {
          method: 'POST',
          body: JSON.stringify({ email }),
        }),
      () => browserDb.sendInvoiceEmail(id, email)
    ),
  sendToKsef: (id: number) =>
    hybrid(
      () =>
        request<{ ok?: boolean; queued?: boolean; ksefNumber?: string; upo?: string; message?: string }>(
          `/api/ksef/send/${id}`,
          { method: 'POST' }
        ),
      () => browserDb.sendToKsef(id)
    ),
  flushKsefQueue: () =>
    hybrid(
      () =>
        request<{ ok: boolean; sentCount: number }>('/api/ksef/flush-queue', {
          method: 'POST',
        }),
      () => browserDb.flushKsefQueue()
    ),
  getKsefXml: (id: number) =>
    hybrid(
      () => request<{ xml: string; ksefNumber: string; upo: string }>(`/api/ksef/xml/${id}`),
      () => browserDb.getKsefXml(id)
    ),
  createPzFromKsefIncoming: (id: number) =>
    hybrid(
      () =>
        request<{ ok: boolean; pzNumber: string }>(`/api/ksef/incoming/${id}/create-pz`, {
          method: 'POST',
        }),
      () => browserDb.createPzFromKsefIncoming(id)
    ),
  createProduct: (payload: any) =>
    hybrid(
      () =>
        request<{ ok: boolean }>('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => browserDb.createProduct(payload)
    ),
  updateProduct: (id: number, payload: any) =>
    hybrid(
      () =>
        request<{ ok: boolean }>(`/api/products/${id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        }),
      () => browserDb.updateProduct(id, payload)
    ),
  createWarehouseDoc: (payload: any) =>
    hybrid(
      () =>
        request<{ ok: boolean; docNumber: string }>('/api/warehouse/docs', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => browserDb.createWarehouseDoc(payload)
    ),
  importDeliveryFile: (payload: { format: string; supplierName: string; content: string }) =>
    hybrid(
      () =>
        request<{ ok: boolean; pzNumber: string; importedCount: number }>('/api/warehouse/import-delivery', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => browserDb.importDeliveryFile(payload)
    ),
  submitInventory: (payload: { branch: string; items: any[] }) =>
    hybrid(
      () =>
        request<{ ok: boolean; invNumber: string; surplusCount: number; shortageCount: number }>(
          '/api/warehouse/inventories',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          }
        ),
      () => browserDb.submitInventory(payload)
    ),
  createContractor: (payload: any) =>
    hybrid(
      () =>
        request<{ ok: boolean }>('/api/contractors', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => browserDb.createContractor(payload)
    ),
  updateContractor: (id: number, payload: any) =>
    hybrid(
      () =>
        request<{ ok: boolean }>(`/api/contractors/${id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        }),
      () => browserDb.updateContractor(id, payload)
    ),
  createFinanceOp: (payload: any) =>
    hybrid(
      () =>
        request<{ ok: boolean; opNumber: string }>('/api/finance', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => browserDb.createFinanceOp(payload)
    ),
  autoPairBankTransfers: () =>
    hybrid(
      () =>
        request<{ ok: boolean; pairedCount: number; paired: any[] }>('/api/finance/auto-pair', {
          method: 'POST',
        }),
      () => browserDb.autoPairBankTransfers()
    ),
  exportAccountingFile: (type: 'JPK_V7M' | 'JPK_FA' | 'CSV' | 'PACKAGE') =>
    hybrid(
      () => request<{ fileName: string; mimeType: string; content: string }>(`/api/reports/export?type=${type}`),
      () => browserDb.exportAccountingFile(type)
    ),
  getAiInsights: () =>
    hybrid(
      () => request<{ forecast: any[]; priceRecs: any[]; anomalies: any[]; slowMovingCount: number }>('/api/ai/insights'),
      () => browserDb.getAiInsights()
    ),
  sendAiPrompt: (prompt: string) =>
    hybrid(
      () =>
        request<{ reply: string; navigateTo?: string; createdDraft?: string }>('/api/ai/chat', {
          method: 'POST',
          body: JSON.stringify({ prompt }),
        }),
      () => browserDb.sendAiPrompt(prompt)
    ),
  generateProductDescription: (productId: number) =>
    hybrid(
      () =>
        request<{ ok: boolean; description: string }>('/api/ai/describe-product', {
          method: 'POST',
          body: JSON.stringify({ productId }),
        }),
      () => browserDb.generateProductDescription(productId)
    ),
  createUser: (payload: any) =>
    hybrid(
      () =>
        request<{ ok: boolean }>('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => browserDb.createUser(payload)
    ),
  resetUserCredentials: (id: number, payload: { newPassword?: string; newPin?: string; toggleActive?: boolean }) =>
    hybrid(
      () =>
        request<{ ok: boolean }>(`/api/admin/users/${id}/reset-credentials`, {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => browserDb.resetUserCredentials(id, payload)
    ),
  updateSettings: (payload: Record<string, string>) =>
    hybrid(
      () =>
        request<{ ok: boolean; settings: Record<string, string> }>('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify(payload),
        }),
      () => browserDb.updateSettings(payload)
    ),
  updateDevice: (id: number, payload: any) =>
    hybrid(
      () =>
        request<{ ok: boolean }>(`/api/admin/devices/${id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        }),
      () => browserDb.updateDevice(id, payload)
    ),
  createBackup: () =>
    hybrid(
      () =>
        request<{ ok: boolean; backup: any; backups: any[] }>('/api/admin/backups', {
          method: 'POST',
        }),
      () => browserDb.createBackup()
    ),
  restoreBackup: (fileName: string) =>
    hybrid(
      () =>
        request<{ ok: boolean }>('/api/admin/backups/restore', {
          method: 'POST',
          body: JSON.stringify({ fileName }),
        }),
      () => browserDb.restoreBackup(fileName)
    ),
};

export function downloadTextFile(fileName: string, content: string, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
