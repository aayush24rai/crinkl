// Hand-written from docs/tasks/2026-11-29-pilot-contracts.md until
// `supabase gen types` can run against the api lane's migrations.
// Insert and Update list only the columns the contract grants to `authenticated`.

export type ReceiptStatus = 'draft' | 'confirmed';
export type PaymentMethod = 'cash' | 'credit_card' | 'debit_card' | 'check' | 'other' | 'unknown';
export type CardBrand = 'visa' | 'mastercard' | 'amex' | 'discover';

export type Firm = { id: string; name: string; created_at: string };
export type FirmMember = { firm_id: string; user_id: string; created_at: string };
export type Client = {
  id: string;
  firm_id: string;
  name: string;
  created_by: string;
  created_at: string;
};
export type Receipt = {
  id: string;
  firm_id: string;
  client_id: string;
  vendor: string | null;
  receipt_date: string | null;
  total_cents: number | null;
  payment_method: PaymentMethod | null;
  // Exactly 4 digits, and only with a card method (database checks). Never a full card number.
  card_last4: string | null;
  card_brand: CardBrand | null;
  status: ReceiptStatus;
  storage_path: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type ReceiptFields = Pick<
  Receipt,
  'vendor' | 'receipt_date' | 'total_cents' | 'payment_method' | 'card_last4' | 'card_brand'
>;

type ReadOnly<Row> = { Row: Row; Insert: never; Update: never; Relationships: [] };

export type Database = {
  public: {
    Tables: {
      firms: ReadOnly<Firm>;
      firm_members: ReadOnly<FirmMember>;
      clients: {
        Row: Client;
        Insert: Pick<Client, 'id' | 'firm_id' | 'name'>;
        Update: Partial<Pick<Client, 'name'>>;
        Relationships: [];
      };
      receipts: {
        Row: Receipt;
        // RLS: a receipt is inserted as a draft and can only move to confirmed.
        Insert: Pick<Receipt, 'id' | 'firm_id' | 'client_id' | 'storage_path'> &
          Partial<ReceiptFields> & { status?: 'draft' };
        Update: Partial<ReceiptFields> & { status?: 'confirmed' };
        Relationships: [];
      };
    };
    Views: Record<never, never>;
    Functions: Record<never, never>;
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};
