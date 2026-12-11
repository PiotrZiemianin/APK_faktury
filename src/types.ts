export type UserRole = 'OWNER' | 'MANAGER' | 'CASHIER' | 'WAREHOUSE' | 'ACCOUNTANT';

export type SectionId =
  | 'sales'
  | 'pos'
  | 'warehouse'
  | 'invoicing'
  | 'contractors'
  | 'finance'
  | 'reports'
  | 'ai'
  | 'admin';

export interface CompanyInfo {
  id: string;
  name: string;
  nip: string;
  city: string;
  address: string;
  dbFile: string;
  licensedSeats: number;
}

export interface UserAccount {
  id: number;
  login: string;
  full_name: string;
  pin?: string;
  card_code: string;
  role: UserRole;
  position: string;
  active: number;
  last_login?: string;
}

export interface Product {
  id: number;
  sku: string;
  ean: string;
  name: string;
  category: string;
  unit: string;
  vat_rate: number;
  purchase_price_net: number | null;
  sale_price_net: number;
  sale_price_gross: number;
  margin_percent?: number;
  margin_hidden?: boolean;
  stock_main: number;
  stock_warehouse: number;
  stock_gallery: number;
  min_stock: number;
  batch_no: string;
  serial_no: string;
  expiry_date: string;
  web_description: string;
  last_sold_at: string;
}

export interface Contractor {
  id: number;
  type: 'B2B' | 'DETAL' | 'DOSTAWCA';
  name: string;
  nip: string;
  address: string;
  city: string;
  postal_code: string;
  email: string;
  phone: string;
  discount_percent: number;
  credit_limit: number;
  current_balance: number;
  loyalty_card: string;
  loyalty_points: number;
  loyalty_tier: string;
}

export interface DocLineItem {
  sku: string;
  name: string;
  qty: number;
  unit?: string;
  priceNet: number;
  vatRate?: number;
}

export interface SalesDocument {
  id: number;
  doc_number: string;
  doc_type: 'PA' | 'FV' | 'FZAL' | 'FP' | 'FKOR' | 'ZK' | 'FCYK';
  contractor_id: number | null;
  contractor_name: string;
  contractor_nip: string;
  issue_date: string;
  due_date: string;
  total_net: number;
  total_vat: number;
  total_gross: number;
  discount_percent: number;
  payment_method: string;
  payment_status: 'PAID' | 'UNPAID' | 'PARTIAL';
  paid_amount: number;
  status: 'APPROVED' | 'PENDING_APPROVAL' | 'SZKIC_AI';
  ksef_status: 'SENT' | 'OFFLINE_QUEUE' | 'NOT_APPLICABLE' | 'READY' | 'ERROR';
  ksef_number: string;
  ksef_upo: string;
  cyclic_interval: string;
  related_doc_number: string;
  cashier_name: string;
  notes: string;
  items: DocLineItem[];
  email_sent_at: string;
}

export interface WarehouseDoc {
  id: number;
  doc_number: string;
  doc_type: 'PZ' | 'WZ' | 'RW' | 'PW' | 'MM';
  contractor_name: string;
  source_branch: string;
  target_branch: string;
  issue_date: string;
  total_net: number;
  created_by: string;
  ksef_source_number: string;
  notes: string;
  items: DocLineItem[];
}

export interface KsefIncomingInvoice {
  id: number;
  ksef_number: string;
  supplier_name: string;
  supplier_nip: string;
  invoice_number: string;
  issue_date: string;
  total_net: number;
  total_gross: number;
  imported_pz_number: string;
  items: DocLineItem[];
}

export interface FinanceOperation {
  id: number;
  op_number: string;
  op_type: 'KP' | 'KW' | 'BANK_IN' | 'BANK_OUT';
  contractor_name: string;
  contractor_nip: string;
  title: string;
  amount: number;
  op_date: string;
  matched_doc_id: number | null;
  matched_doc_number: string;
  status: 'MATCHED' | 'UNMATCHED';
}

export interface InventorySheet {
  id: number;
  inv_number: string;
  branch: string;
  created_at: string;
  created_by: string;
  approved_by: string;
  status: 'OPEN' | 'APPROVED';
  items: { sku: string; name: string; expectedQty: number; countedQty: number }[];
}

export interface HardwareDevice {
  id: number;
  dev_type: 'FISCAL_PRINTER' | 'BARCODE_SCANNER' | 'PAYMENT_TERMINAL' | 'DATA_COLLECTOR';
  name: string;
  connection_port: string;
  status: string;
  auto_send_amount: number;
}

export interface PasswordResetRequest {
  id: number;
  user_login: string;
  note: string;
  status: 'OPEN' | 'RESOLVED';
  created_at: string;
  resolved_by?: string;
}

export interface BackupEntry {
  fileName: string;
  fullPath: string;
  sizeBytes: number;
  createdAt: string;
}

export interface BootstrapData {
  company: CompanyInfo;
  companyId: string;
  settings: Record<string, string>;
  products: Product[];
  contractors: Contractor[];
  documents: SalesDocument[];
  warehouseDocs: WarehouseDoc[];
  ksefIncoming: KsefIncomingInvoice[];
  financeOps: FinanceOperation[];
  inventories: InventorySheet[];
  devices: HardwareDevice[];
  users: UserAccount[];
  resetRequests: PasswordResetRequest[];
  backups: BackupEntry[];
  lanIps: string[];
  port: number;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  OWNER: 'Główny Administrator (Właściciel)',
  MANAGER: 'Administrator / Kierownik',
  CASHIER: 'Sprzedawca / Kasjer (Operacyjny)',
  WAREHOUSE: 'Magazynier (Operacyjny)',
  ACCOUNTANT: 'Księgowość / Biuro Rachunkowe',
};

export const ROLE_ALLOWED_SECTIONS: Record<UserRole, SectionId[]> = {
  OWNER: ['sales', 'pos', 'warehouse', 'invoicing', 'contractors', 'finance', 'reports', 'ai', 'admin'],
  MANAGER: ['sales', 'pos', 'warehouse', 'invoicing', 'contractors', 'finance', 'reports', 'ai', 'admin'],
  CASHIER: ['sales', 'pos', 'warehouse', 'invoicing', 'contractors', 'ai'],
  WAREHOUSE: ['warehouse', 'contractors', 'ai'],
  ACCOUNTANT: ['invoicing', 'finance', 'reports', 'ai'],
};
