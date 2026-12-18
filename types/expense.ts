export type Category = {
  id: string;
  name: string;
  type: 'fixed' | 'variable';
};

export type Account = {
  id: string;
  name: string;
  type: 'loan' | 'credit_card';
  current_balance: number;
  credit_limit: number | null;
  interest_rate?: number | null;
};

export type TxType = 'expense' | 'cc_purchase' | 'cc_payment' | 'loan_payment';

export type RecurringRule = {
  id: string;
  title: string;
  default_amount: number;
  due_day: number;
  category_id: string;
  is_variable_amount?: boolean;
  account_id?: string | null;
  tx_type?: 'expense' | 'loan_payment' | 'cc_payment';
};

export type Transaction = {
  id: string;
  title: string;
  amount: number;
  payment_date: string;
  status: 'paid' | 'pending';
  receipt_url: string | null;
  is_estimated?: boolean;
  account_id?: string | null;
  tx_type?: TxType;
  principal_amount?: number | null;
  interest_amount?: number | null;
  categories?: { name: string; type: string };
  accounts?: { name: string; type: string; interest_rate?: number | null };
};

export function getBalanceDelta(
  txType: TxType | undefined,
  amount: number,
  status: 'paid' | 'pending',
  principalAmount?: number | null
): number {
  if (status !== 'paid') return 0;
  const val = Number(amount) || 0;
  if (txType === 'cc_purchase') return val;
  if (txType === 'cc_payment') return -val;
  if (txType === 'loan_payment') {
    const principal = principalAmount !== null && principalAmount !== undefined ? Number(principalAmount) : val;
    return -principal;
  }
  return 0;
}

export function estimateLoanSplit(
  paymentAmount: number,
  currentBalance: number,
  annualRatePct?: number | null
): { principal: number; interest: number } {
  const pay = Math.max(0, Number(paymentAmount) || 0);
  const bal = Math.max(0, Number(currentBalance) || 0);
  const apr = Math.max(0, Number(annualRatePct) || 0);

  if (apr === 0 || bal === 0) {
    return { principal: Number(pay.toFixed(2)), interest: 0 };
  }

  const rawInterest = bal * (apr / 100 / 12);
  const interest = Number(Math.min(pay, rawInterest).toFixed(2));
  const principal = Number(Math.max(0, pay - interest).toFixed(2));
  return { principal, interest };
}
