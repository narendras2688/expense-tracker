'use client';

import { useState, useEffect } from 'react';
import { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import {
  Account,
  Category,
  RecurringRule,
  Transaction,
  TxType,
  estimateLoanSplit,
  getBalanceDelta,
} from '@/types/expense';
import AccountsSection from '@/components/AccountsSection';
import {
  Paperclip,
  Plus,
  RefreshCw,
  CheckCircle,
  Clock,
  LogOut,
  Trash2,
  Pencil,
} from 'lucide-react';

type TimeframePreset =
  | 'current_month'
  | 'last_month'
  | 'next_month'
  | 'last_quarter'
  | 'first_half'
  | 'full_year'
  | 'last_year'
  | 'custom';

function computePresetDates(preset: TimeframePreset): { start: string; end: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;

  switch (preset) {
    case 'last_month':
      return { start: fmt(new Date(y, m - 1, 1)), end: fmt(new Date(y, m, 0)) };
    case 'next_month':
      return { start: fmt(new Date(y, m + 1, 1)), end: fmt(new Date(y, m + 2, 0)) };
    case 'last_quarter': {
      const qStartMonth = Math.floor(m / 3) * 3 - 3;
      return {
        start: fmt(new Date(y, qStartMonth, 1)),
        end: fmt(new Date(y, qStartMonth + 3, 0)),
      };
    }
    case 'first_half':
      return { start: `${y}-01-01`, end: `${y}-06-30` };
    case 'full_year':
      return { start: `${y}-01-01`, end: `${y}-12-31` };
    case 'last_year':
      return { start: `${y - 1}-01-01`, end: `${y - 1}-12-31` };
    case 'current_month':
    default:
      return { start: fmt(new Date(y, m, 1)), end: fmt(new Date(y, m + 1, 0)) };
  }
}

export default function ExpenseTracker() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);

  const [preset, setPreset] = useState<TimeframePreset>('current_month');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterAccount, setFilterAccount] = useState('all');

  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [rules, setRules] = useState<RecurringRule[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(false);

  // Add Transaction Form
  const [txType, setTxType] = useState<TxType>('expense');
  const [accountId, setAccountId] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [principalAmount, setPrincipalAmount] = useState('');
  const [interestAmount, setInterestAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);

  // Add Recurring Rule Form
  const [ruleTxType, setRuleTxType] = useState<'expense' | 'loan_payment' | 'cc_payment'>('expense');
  const [ruleAccountId, setRuleAccountId] = useState('');
  const [ruleTitle, setRuleTitle] = useState('');
  const [ruleAmount, setRuleAmount] = useState('');
  const [ruleDay, setRuleDay] = useState('1');
  const [ruleCategory, setRuleCategory] = useState('');
  const [ruleIsVariable, setRuleIsVariable] = useState(false);

  // Edit Recurring Rule Modal
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null);
  const [editRuleTxType, setEditRuleTxType] = useState<'expense' | 'loan_payment' | 'cc_payment'>('expense');
  const [editRuleAccountId, setEditRuleAccountId] = useState('');
  const [editRuleTitle, setEditRuleTitle] = useState('');
  const [editRuleAmount, setEditRuleAmount] = useState('');
  const [editRuleDay, setEditRuleDay] = useState('1');
  const [editRuleCategory, setEditRuleCategory] = useState('');
  const [editRuleIsVariable, setEditRuleIsVariable] = useState(false);

  // Edit Transaction Modal
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editTxType, setEditTxType] = useState<TxType>('expense');
  const [editAccountId, setEditAccountId] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editPrincipal, setEditPrincipal] = useState('');
  const [editInterest, setEditInterest] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editStatus, setEditStatus] = useState<'paid' | 'pending'>('paid');
  const [editFile, setEditFile] = useState<File | null>(null);

  useEffect(() => {
    const { start, end } = computePresetDates('current_month');
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(now.getDate()).padStart(2, '0')}`;
    setStartDate(start);
    setEndDate(end);
    setPaymentDate(todayStr);

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setAuthLoading(false);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, session) => setSession(session));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session && startDate && endDate) {
      fetchReferenceData();
      fetchTransactions();
    }
  }, [session, startDate, endDate, filterCategory, filterAccount]);

  async function fetchReferenceData() {
    const [{ data: catData }, { data: accData }, { data: ruleData }] = await Promise.all([
      supabase.from('categories').select('*').order('name'),
      supabase.from('accounts').select('*').order('name'),
      supabase.from('recurring_rules').select('*').eq('is_active', true).order('due_day'),
    ]);

    if (catData) {
      setCategories(catData);
      if (!categoryId && catData.length > 0) setCategoryId(catData[0].id);
      if (!ruleCategory && catData.length > 0) {
        const fixed = catData.find((c) => c.type === 'fixed');
        setRuleCategory(fixed ? fixed.id : catData[0].id);
      }
    }
    if (accData) setAccounts(accData);
    if (ruleData) setRules(ruleData);
  }

  async function fetchTransactions() {
    let query = supabase
      .from('transactions')
      .select('*, categories(name, type), accounts(name, type)')
      .gte('payment_date', startDate)
      .lte('payment_date', endDate)
      .order('payment_date', { ascending: false });

    if (filterCategory !== 'all') {
      query = query.eq('category_id', filterCategory);
    }

    if (filterAccount === 'none') {
      query = query.is('account_id', null);
    } else if (filterAccount === 'all_cards') {
      const cardIds = accounts.filter((a) => a.type === 'credit_card').map((a) => a.id);
      query = cardIds.length > 0 ? query.in('account_id', cardIds) : query.eq('id', '00000000-0000-0000-0000-000000000000');
    } else if (filterAccount === 'all_loans') {
      const loanIds = accounts.filter((a) => a.type === 'loan').map((a) => a.id);
      query = loanIds.length > 0 ? query.in('account_id', loanIds) : query.eq('id', '00000000-0000-0000-0000-000000000000');
    } else if (filterAccount !== 'all') {
      query = query.eq('account_id', filterAccount);
    }

    const { data, error } = await query;
    if (error) console.error(error.message);
    if (data) setTransactions(data);
  }

  async function adjustAccountBalance(accId: string | null | undefined, delta: number) {
    if (!accId || delta === 0) return;
    const { data: acc } = await supabase
      .from('accounts')
      .select('current_balance')
      .eq('id', accId)
      .single();
    if (!acc) return;
    const updated = Math.max(0, Number(acc.current_balance) + delta);
    await supabase.from('accounts').update({ current_balance: updated }).eq('id', accId);
  }

  async function uploadReceipt(file: File): Promise<string | null> {
    const fileName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
    const { data, error } = await supabase.storage.from('receipts').upload(fileName, file);
    if (error || !data) return null;
    return supabase.storage.from('receipts').getPublicUrl(fileName).data.publicUrl;
  }

  function recalculateLoanSplit(totalStr: string, selectedAccId: string) {
    const total = parseFloat(totalStr) || 0;
    const loan = accounts.find((a) => a.id === selectedAccId);
    if (!loan || total <= 0) {
      setPrincipalAmount(totalStr);
      setInterestAmount('0');
      return;
    }
    const split = estimateLoanSplit(total, loan.current_balance, loan.interest_rate);
    setPrincipalAmount(String(split.principal));
    setInterestAmount(String(split.interest));
  }

  async function handleAddTransaction(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const receiptUrl = receiptFile ? await uploadReceipt(receiptFile) : null;
    const numAmount = parseFloat(amount) || 0;
    const linkedAccId = txType === 'expense' ? null : accountId || null;

    const numPrincipal = txType === 'loan_payment' ? parseFloat(principalAmount) || 0 : null;
    const numInterest = txType === 'loan_payment' ? parseFloat(interestAmount) || 0 : null;

    const { error } = await supabase.from('transactions').insert({
      title,
      amount: numAmount,
      payment_date: paymentDate,
      category_id: categoryId || null,
      account_id: linkedAccId,
      tx_type: txType,
      status: 'paid',
      principal_amount: numPrincipal,
      interest_amount: numInterest,
      receipt_url: receiptUrl,
      is_estimated: false,
    });

    if (error) {
      alert(error.message);
      setLoading(false);
      return;
    }

    await adjustAccountBalance(
      linkedAccId,
      getBalanceDelta(txType, numAmount, 'paid', numPrincipal)
    );
    setTitle('');
    setAmount('');
    setPrincipalAmount('');
    setInterestAmount('');
    setReceiptFile(null);
    await Promise.all([fetchReferenceData(), fetchTransactions()]);
    setLoading(false);
  }

  async function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    const linkedAccId = ruleTxType === 'expense' ? null : ruleAccountId || null;
    const { error } = await supabase.from('recurring_rules').insert({
      title: ruleTitle,
      default_amount: parseFloat(ruleAmount) || 0,
      due_day: parseInt(ruleDay, 10),
      category_id: ruleCategory || null,
      is_variable_amount: ruleIsVariable,
      account_id: linkedAccId,
      tx_type: ruleTxType,
    });
    if (error) {
      alert(error.message);
      return;
    }
    setRuleTitle('');
    setRuleAmount('');
    setRuleIsVariable(false);
    await fetchReferenceData();
  }

  function openEditRuleModal(rule: RecurringRule) {
    setEditingRule(rule);
    setEditRuleTxType(rule.tx_type || 'expense');
    setEditRuleAccountId(rule.account_id || '');
    setEditRuleTitle(rule.title);
    setEditRuleAmount(String(rule.default_amount));
    setEditRuleDay(String(rule.due_day));
    setEditRuleCategory(rule.category_id || '');
    setEditRuleIsVariable(Boolean(rule.is_variable_amount));
  }

  async function handleSaveRuleEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRule) return;
    const linkedAccId = editRuleTxType === 'expense' ? null : editRuleAccountId || null;

    const { error } = await supabase
      .from('recurring_rules')
      .update({
        title: editRuleTitle,
        default_amount: parseFloat(editRuleAmount) || 0,
        due_day: parseInt(editRuleDay, 10),
        category_id: editRuleCategory || null,
        is_variable_amount: editRuleIsVariable,
        account_id: linkedAccId,
        tx_type: editRuleTxType,
      })
      .eq('id', editingRule.id);

    if (error) {
      alert(error.message);
      return;
    }
    setEditingRule(null);
    await fetchReferenceData();
  }

  async function generateBillsForTimeframe() {
    if (!startDate || !endDate || rules.length === 0) return;
    const [sy, sm] = startDate.split('-').map(Number);
    const [ey, em] = endDate.split('-').map(Number);

    const months: { y: number; m: number }[] = [];
    let cy = sy,
      cm = sm;
    while (cy < ey || (cy === ey && cm <= em)) {
      months.push({ y: cy, m: cm });
      cm++;
      if (cm > 12) {
        cm = 1;
        cy++;
      }
    }

    const rangeStart = `${sy}-${String(sm).padStart(2, '0')}-01`;
    const nextAfterEnd =
      em === 12 ? `${ey + 1}-01-01` : `${ey}-${String(em + 1).padStart(2, '0')}-01`;

    const { data: existing } = await supabase
      .from('transactions')
      .select('recurring_rule_id, payment_date')
      .gte('payment_date', rangeStart)
      .lt('payment_date', nextAfterEnd)
      .not('recurring_rule_id', 'is', null);

    const existingKeys = new Set(
      (existing || []).map((t) => `${t.recurring_rule_id}-${t.payment_date.slice(0, 7)}`)
    );

    const newBills = [];
    for (const { y, m } of months) {
      const ymKey = `${y}-${String(m).padStart(2, '0')}`;
      const lastDay = new Date(y, m, 0).getDate();
      for (const r of rules) {
        if (!existingKeys.has(`${r.id}-${ymKey}`)) {
          let pAmt: number | null = null;
          let iAmt: number | null = null;
          if (r.tx_type === 'loan_payment' && r.account_id) {
            const loan = accounts.find((a) => a.id === r.account_id);
            if (loan) {
              const split = estimateLoanSplit(
                r.default_amount,
                loan.current_balance,
                loan.interest_rate
              );
              pAmt = split.principal;
              iAmt = split.interest;
            }
          }

          newBills.push({
            title: r.title,
            amount: r.default_amount,
            payment_date: `${ymKey}-${String(Math.min(r.due_day, lastDay)).padStart(2, '0')}`,
            category_id: r.category_id,
            recurring_rule_id: r.id,
            account_id: r.account_id || null,
            tx_type: r.tx_type || 'expense',
            principal_amount: pAmt,
            interest_amount: iAmt,
            status: 'pending',
            is_estimated: Boolean(r.is_variable_amount),
          });
        }
      }
    }

    if (newBills.length === 0) {
      alert('All recurring bills for this timeframe are already populated!');
      return;
    }

    await supabase.from('transactions').insert(newBills);
    await fetchTransactions();
  }

  async function toggleStatus(tx: Transaction) {
    const nextStatus = tx.status === 'paid' ? 'pending' : 'paid';
    const oldDelta = getBalanceDelta(tx.tx_type, tx.amount, tx.status, tx.principal_amount);
    const newDelta = getBalanceDelta(tx.tx_type, tx.amount, nextStatus, tx.principal_amount);

    await supabase.from('transactions').update({ status: nextStatus }).eq('id', tx.id);
    await adjustAccountBalance(tx.account_id, newDelta - oldDelta);
    await Promise.all([fetchReferenceData(), fetchTransactions()]);
  }

  function openEditModal(tx: Transaction) {
    setEditingTx(tx);
    setEditTitle(tx.title);
    setEditAmount(String(tx.amount));
    setEditDate(tx.payment_date);
    setEditCategoryId(
      tx.categories ? categories.find((c) => c.name === tx.categories?.name)?.id || '' : ''
    );
    setEditStatus(tx.status);
    setEditFile(null);

    const currentType = tx.tx_type || 'expense';
    setEditTxType(currentType);
    setEditAccountId(tx.account_id || '');

    if (currentType === 'loan_payment') {
      if (tx.principal_amount !== null && tx.principal_amount !== undefined) {
        setEditPrincipal(String(tx.principal_amount));
        setEditInterest(String(tx.interest_amount ?? 0));
      } else {
        const loan = accounts.find((a) => a.id === tx.account_id);
        const split = estimateLoanSplit(
          tx.amount,
          loan?.current_balance || 0,
          loan?.interest_rate
        );
        setEditPrincipal(String(split.principal));
        setEditInterest(String(split.interest));
      }
    } else {
      setEditPrincipal('');
      setEditInterest('');
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTx) return;
    const newAmt = parseFloat(editAmount) || 0;
    const receiptUrl = editFile ? await uploadReceipt(editFile) : editingTx.receipt_url;
    const linkedAccId = editTxType === 'expense' ? null : editAccountId || null;

    const newPrincipal = editTxType === 'loan_payment' ? parseFloat(editPrincipal) || 0 : null;
    const newInterest = editTxType === 'loan_payment' ? parseFloat(editInterest) || 0 : null;

    const oldDelta = getBalanceDelta(
      editingTx.tx_type,
      editingTx.amount,
      editingTx.status,
      editingTx.principal_amount
    );
    const newDelta = getBalanceDelta(editTxType, newAmt, editStatus, newPrincipal);

    await supabase
      .from('transactions')
      .update({
        title: editTitle,
        amount: newAmt,
        payment_date: editDate,
        category_id: editCategoryId || null,
        account_id: linkedAccId,
        tx_type: editTxType,
        status: editStatus,
        principal_amount: newPrincipal,
        interest_amount: newInterest,
        receipt_url: receiptUrl,
        is_estimated: false,
      })
      .eq('id', editingTx.id);

    if (editingTx.account_id === linkedAccId) {
      await adjustAccountBalance(linkedAccId, newDelta - oldDelta);
    } else {
      await adjustAccountBalance(editingTx.account_id, -oldDelta);
      await adjustAccountBalance(linkedAccId, newDelta);
    }

    setEditingTx(null);
    await Promise.all([fetchReferenceData(), fetchTransactions()]);
  }

  async function handleDeleteTx(tx: Transaction) {
    if (!confirm(`Delete "${tx.title}"?`)) return;
    const oldDelta = getBalanceDelta(tx.tx_type, tx.amount, tx.status, tx.principal_amount);
    await supabase.from('transactions').delete().eq('id', tx.id);
    await adjustAccountBalance(tx.account_id, -oldDelta);
    await Promise.all([fetchReferenceData(), fetchTransactions()]);
  }

  async function handleCreateInlineCategory(setter: (id: string) => void) {
    const name = prompt('New category name:');
    if (!name?.trim()) return;
    const isFixed = confirm(
      'Click OK if this is a FIXED recurring category, or Cancel for VARIABLE spending.'
    );
    const { data, error } = await supabase
      .from('categories')
      .insert({ name: name.trim(), type: isFixed ? 'fixed' : 'variable' })
      .select()
      .single();
    if (error) {
      alert(error.message);
      return;
    }
    await fetchReferenceData();
    if (data) setter(data.id);
  }

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const { error } = isSignUp
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password });
    if (error) alert(error.message);
    setLoading(false);
  }

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-gray-500">
        Loading...
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4 text-gray-900">
        <form
          onSubmit={handleAuth}
          className="bg-white p-6 rounded-xl shadow-sm border max-w-sm w-full space-y-4"
        >
          <h1 className="text-xl font-bold">{isSignUp ? 'Create Account' : 'Sign In'}</h1>
          <input
            required
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full border rounded-lg p-2 text-sm"
          />
          <input
            required
            type="password"
            minLength={6}
            placeholder="Password (min 6 chars)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full border rounded-lg p-2 text-sm"
          />
          <button
            disabled={loading}
            type="submit"
            className="w-full bg-black text-white py-2 rounded-lg text-sm font-medium"
          >
            {loading ? 'Please wait...' : isSignUp ? 'Sign Up' : 'Sign In'}
          </button>
          <button
            type="button"
            onClick={() => setIsSignUp(!isSignUp)}
            className="w-full text-xs text-blue-600 hover:underline"
          >
            {isSignUp ? 'Already have an account? Sign In' : "Don't have an account? Sign Up"}
          </button>
        </form>
      </div>
    );
  }

  // Header overall totals (all visible transactions)
  const headerPaidTotal = transactions
    .filter((t) => t.status === 'paid')
    .reduce((s, t) => s + Number(t.amount || 0), 0);

  const headerPendingTotal = transactions
    .filter((t) => t.status === 'pending')
    .reduce((s, t) => s + Number(t.amount || 0), 0);

  const headerAllTotal = headerPaidTotal + headerPendingTotal;

  // Detailed KPI breakdowns
  const trueSpendingPaid = transactions
    .filter((t) => t.status === 'paid' && t.tx_type !== 'cc_payment')
    .reduce((s, t) => s + Number(t.amount || 0), 0);

  const trueSpendingPending = transactions
    .filter((t) => t.status === 'pending' && t.tx_type !== 'cc_payment')
    .reduce((s, t) => s + Number(t.amount || 0), 0);

  const ccPaymentsPaid = transactions
    .filter((t) => t.status === 'paid' && t.tx_type === 'cc_payment')
    .reduce((s, t) => s + Number(t.amount || 0), 0);

  const ccPaymentsPending = transactions
    .filter((t) => t.status === 'pending' && t.tx_type === 'cc_payment')
    .reduce((s, t) => s + Number(t.amount || 0), 0);

  const ccPaymentsTotal = ccPaymentsPaid + ccPaymentsPending;

  const loanPrincipalPaid = transactions
    .filter((t) => t.status === 'paid' && t.tx_type === 'loan_payment')
    .reduce((s, t) => s + Number(t.principal_amount ?? t.amount ?? 0), 0);

  const loanInterestPaid = transactions
    .filter((t) => t.status === 'paid' && t.tx_type === 'loan_payment')
    .reduce((s, t) => s + Number(t.interest_amount ?? 0), 0);

  const creditCards = accounts.filter((a) => a.type === 'credit_card');
  const loans = accounts.filter((a) => a.type === 'loan');

  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-6 text-gray-900">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Header Card: Timeframe, Filters, and Overall Totals */}
        <div className="bg-white p-5 rounded-xl shadow-sm border space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-4">
            <div>
              <h1 className="text-2xl font-bold">Expense, Debt &amp; Receipt Tracker</h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600 mt-1">
                <span>
                  Showing <strong>{startDate}</strong> to <strong>{endDate}</strong>
                </span>
                <span className="text-gray-300">|</span>
                <span>
                  All Total: <strong className="text-gray-900">${headerAllTotal.toFixed(2)}</strong>
                </span>
                <span>
                  Paid: <strong className="text-green-700">${headerPaidTotal.toFixed(2)}</strong>
                </span>
                <span>
                  Pending: <strong className="text-amber-600">${headerPendingTotal.toFixed(2)}</strong>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={preset}
                onChange={(e) => {
                  const val = e.target.value as TimeframePreset;
                  setPreset(val);
                  if (val !== 'custom') {
                    const { start, end } = computePresetDates(val);
                    setStartDate(start);
                    setEndDate(end);
                  }
                }}
                className="border rounded-lg p-2 text-sm bg-white"
              >
                <option value="current_month">Current Month</option>
                <option value="last_month">Last Month</option>
                <option value="next_month">Next Month</option>
                <option value="last_quarter">Last Quarter</option>
                <option value="first_half">First Half (Jan - Jun)</option>
                <option value="full_year">Complete Year</option>
                <option value="last_year">Last Year</option>
                <option value="custom">Custom Date Range</option>
              </select>

              {preset === 'custom' && (
                <>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="border rounded-lg p-2 text-sm"
                  />
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="border rounded-lg p-2 text-sm"
                  />
                </>
              )}

              {/* Account / Card / Loan Filter */}
              <select
                value={filterAccount}
                onChange={(e) => setFilterAccount(e.target.value)}
                className="border rounded-lg p-2 text-sm bg-white"
              >
                <option value="all">All Cards &amp; Loans</option>
                <option value="none">Direct / Non-Debt Only</option>
                {creditCards.length > 0 && <option value="all_cards">All Credit Cards</option>}
                {loans.length > 0 && <option value="all_loans">All Loans</option>}
                {creditCards.length > 0 && (
                  <optgroup label="Credit Cards">
                    {creditCards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {loans.length > 0 && (
                  <optgroup label="Loans">
                    {loans.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              {/* Category Filter */}
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="border rounded-lg p-2 text-sm bg-white"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <button
                onClick={() => supabase.auth.signOut()}
                className="inline-flex items-center gap-1 border rounded-lg px-3 py-2 text-xs font-medium hover:bg-gray-100"
              >
                <LogOut size={14} /> Sign Out
              </button>
            </div>
          </div>

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t text-sm">
            <div className="bg-green-50 p-3 rounded-lg">
              <div className="text-xs text-green-700">Paid Outflow (Excl. CC Pay)</div>
              <div className="text-lg font-bold text-green-900">${trueSpendingPaid.toFixed(2)}</div>
            </div>
            <div className="bg-amber-50 p-3 rounded-lg">
              <div className="text-xs text-amber-700">Pending / Scheduled</div>
              <div className="text-lg font-bold text-amber-900">
                ${trueSpendingPending.toFixed(2)}
              </div>
            </div>
            <div className="bg-purple-50 p-3 rounded-lg">
              <div className="text-xs text-purple-700">Credit Card Payments (cc_payment)</div>
              <div className="text-lg font-bold text-purple-900">${ccPaymentsTotal.toFixed(2)}</div>
              {(ccPaymentsPaid > 0 || ccPaymentsPending > 0) && (
                <div className="text-[11px] text-purple-700 mt-0.5">
                  Paid: ${ccPaymentsPaid.toFixed(2)} • Pending: ${ccPaymentsPending.toFixed(2)}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Collapsible Loans & Credit Card Remaining Balances + Loan Principal/Interest */}
        <AccountsSection
          accounts={accounts}
          loanPrincipalPaid={loanPrincipalPaid}
          loanInterestPaid={loanInterestPaid}
          onRefresh={fetchReferenceData}
        />

        {/* Forms Grid */}
        <div className="grid md:grid-cols-2 gap-6">
          {/* Log Payment / Card Purchase */}
          <form
            onSubmit={handleAddTransaction}
            className="bg-white p-5 rounded-xl shadow-sm border space-y-3"
          >
            <h2 className="font-semibold text-lg flex items-center gap-2">
              <Plus size={18} /> Log Payment or Purchase
            </h2>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={txType}
                onChange={(e) => {
                  const val = e.target.value as TxType;
                  setTxType(val);
                  if (val === 'cc_purchase' || val === 'cc_payment') {
                    setAccountId(creditCards[0]?.id || '');
                  } else if (val === 'loan_payment') {
                    const defaultLoan = loans[0]?.id || '';
                    setAccountId(defaultLoan);
                    recalculateLoanSplit(amount, defaultLoan);
                  } else {
                    setAccountId('');
                  }
                }}
                className="border rounded-lg p-2 text-sm bg-white font-medium"
              >
                <option value="expense">Standard Expense / Bill</option>
                <option value="cc_purchase">Credit Card Purchase (+Bal)</option>
                <option value="cc_payment">Credit Card Payment (-Bal)</option>
                <option value="loan_payment">Loan Payment (Principal + Int)</option>
              </select>

              {txType !== 'expense' && (
                <select
                  required
                  value={accountId}
                  onChange={(e) => {
                    setAccountId(e.target.value);
                    if (txType === 'loan_payment') recalculateLoanSplit(amount, e.target.value);
                  }}
                  className="border rounded-lg p-2 text-sm bg-white"
                >
                  <option value="">
                    Select {txType === 'loan_payment' ? 'Loan' : 'Credit Card'}...
                  </option>
                  {(txType === 'loan_payment' ? loans : creditCards).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} (${Number(a.current_balance).toFixed(2)})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <input
              required
              placeholder="Description (e.g., Target, Chase Payment, Auto Loan)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full border rounded-lg p-2 text-sm"
            />

            <div className="grid grid-cols-2 gap-3">
              <input
                required
                type="number"
                step="0.01"
                placeholder="Total Payment ($)"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (txType === 'loan_payment') recalculateLoanSplit(e.target.value, accountId);
                }}
                className="border rounded-lg p-2 text-sm"
              />
              <input
                required
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="border rounded-lg p-2 text-sm"
              />
            </div>

            {txType === 'loan_payment' && (
              <div className="grid grid-cols-2 gap-3 bg-emerald-50/70 p-2.5 rounded-lg border border-emerald-200">
                <div>
                  <label className="block text-[11px] text-emerald-800 font-medium mb-1">
                    Principal Paid (-Balance)
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    value={principalAmount}
                    onChange={(e) => {
                      setPrincipalAmount(e.target.value);
                      const tot = parseFloat(amount) || 0;
                      const p = parseFloat(e.target.value) || 0;
                      if (tot >= p) setInterestAmount((tot - p).toFixed(2));
                    }}
                    className="w-full border rounded p-1.5 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-emerald-800 font-medium mb-1">
                    Interest Paid
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    value={interestAmount}
                    onChange={(e) => {
                      setInterestAmount(e.target.value);
                      const tot = parseFloat(amount) || 0;
                      const i = parseFloat(e.target.value) || 0;
                      if (tot >= i) setPrincipalAmount((tot - i).toFixed(2));
                    }}
                    className="w-full border rounded p-1.5 text-sm bg-white"
                  />
                </div>
              </div>
            )}

            <select
              value={categoryId}
              onChange={(e) =>
                e.target.value === '__new__'
                  ? handleCreateInlineCategory(setCategoryId)
                  : setCategoryId(e.target.value)
              }
              className="w-full border rounded-lg p-2 text-sm bg-white"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.type})
                </option>
              ))}
              <option value="__new__">+ Add new category...</option>
            </select>

            <div>
              <label className="block text-xs text-gray-500 mb-1">
                Upload Proof / Receipt (Image or PDF)
              </label>
              <input
                type="file"
                accept="image/*,.pdf"
                onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                className="w-full text-sm"
              />
            </div>

            <button
              disabled={loading}
              type="submit"
              className="w-full bg-black text-white py-2 rounded-lg text-sm font-medium hover:bg-gray-800"
            >
              {loading ? 'Saving...' : 'Save Transaction'}
            </button>
          </form>

          {/* Recurring Templates */}
          <div className="bg-white p-5 rounded-xl shadow-sm border space-y-3">
            <div className="flex justify-between items-center">
              <h2 className="font-semibold text-lg">Monthly Recurring Config</h2>
              <button
                onClick={generateBillsForTimeframe}
                type="button"
                className="flex items-center gap-1 text-xs bg-blue-50 text-blue-600 px-3 py-1.5 rounded-lg font-medium hover:bg-blue-100"
              >
                <RefreshCw size={14} /> Populate Timeframe
              </button>
            </div>

            <form onSubmit={handleAddRule} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={ruleTxType}
                  onChange={(e) => {
                    const val = e.target.value as 'expense' | 'loan_payment' | 'cc_payment';
                    setRuleTxType(val);
                    if (val === 'cc_payment') setRuleAccountId(creditCards[0]?.id || '');
                    else if (val === 'loan_payment') setRuleAccountId(loans[0]?.id || '');
                    else setRuleAccountId('');
                  }}
                  className="border rounded-lg p-2 text-sm bg-white"
                >
                  <option value="expense">Regular Monthly Bill</option>
                  <option value="loan_payment">Recurring Loan Payment</option>
                  <option value="cc_payment">Recurring CC Payment</option>
                </select>

                {ruleTxType !== 'expense' && (
                  <select
                    required
                    value={ruleAccountId}
                    onChange={(e) => setRuleAccountId(e.target.value)}
                    className="border rounded-lg p-2 text-sm bg-white"
                  >
                    <option value="">
                      Select {ruleTxType === 'loan_payment' ? 'Loan' : 'Card'}...
                    </option>
                    {(ruleTxType === 'loan_payment' ? loans : creditCards).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <input
                required
                placeholder="Bill Name (e.g., Rent, Auto Loan, Electricity)"
                value={ruleTitle}
                onChange={(e) => setRuleTitle(e.target.value)}
                className="w-full border rounded-lg p-2 text-sm"
              />

              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="number"
                  step="0.01"
                  placeholder="Amount / Est. ($)"
                  value={ruleAmount}
                  onChange={(e) => setRuleAmount(e.target.value)}
                  className="border rounded-lg p-2 text-sm"
                />
                <input
                  required
                  type="number"
                  min="1"
                  max="31"
                  placeholder="Due Day (1-31)"
                  value={ruleDay}
                  onChange={(e) => setRuleDay(e.target.value)}
                  className="border rounded-lg p-2 text-sm"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-gray-600">
                <input
                  type="checkbox"
                  checked={ruleIsVariable}
                  onChange={(e) => setRuleIsVariable(e.target.checked)}
                />
                Amount varies each month (populates as estimate until updated)
              </label>

              <select
                value={ruleCategory}
                onChange={(e) =>
                  e.target.value === '__new__'
                    ? handleCreateInlineCategory(setRuleCategory)
                    : setRuleCategory(e.target.value)
                }
                className="w-full border rounded-lg p-2 text-sm bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.type})
                  </option>
                ))}
                <option value="__new__">+ Add new category...</option>
              </select>

              <button
                type="submit"
                className="w-full border border-black text-black py-2 rounded-lg text-sm font-medium hover:bg-gray-100"
              >
                Add Monthly Template
              </button>
            </form>

            <div className="space-y-1.5 pt-2 border-t max-h-36 overflow-y-auto text-xs">
              {rules.map((r) => (
                <div
                  key={r.id}
                  className="flex justify-between items-center bg-gray-50 px-2.5 py-1.5 rounded"
                >
                  <span>
                    <strong>{r.title}</strong> —{' '}
                    {r.is_variable_amount ? `~$${r.default_amount}` : `$${r.default_amount}`} (Day{' '}
                    {r.due_day})
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => openEditRuleModal(r)}
                      title="Edit Template"
                      className="text-blue-600 hover:text-blue-800"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      onClick={async () => {
                        await supabase.from('recurring_rules').delete().eq('id', r.id);
                        fetchReferenceData();
                      }}
                      title="Delete Template"
                      className="text-red-500 hover:text-red-700"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Scrollable Ledger Table */}
        <div className="bg-white rounded-xl shadow-sm border overflow-x-auto max-h-[500px] overflow-y-auto">
          <table className="w-full text-left text-sm min-w-[780px]">
            <thead className="bg-gray-100 border-b text-gray-600 sticky top-0 z-10">
              <tr>
                <th className="p-3">Date</th>
                <th className="p-3">Description</th>
                <th className="p-3">Type / Account</th>
                <th className="p-3">Category</th>
                <th className="p-3">Status</th>
                <th className="p-3">Proof</th>
                <th className="p-3 text-right">Amount</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {transactions.map((t) => (
                <tr key={t.id} className="hover:bg-gray-50">
                  <td className="p-3 whitespace-nowrap">{t.payment_date}</td>
                  <td className="p-3 font-medium">
                    <div>{t.title}</div>
                    {t.tx_type === 'loan_payment' && t.principal_amount != null && (
                      <div className="text-[11px] text-emerald-700 font-normal">
                        Principal: ${Number(t.principal_amount).toFixed(2)} • Interest: $
                        {Number(t.interest_amount || 0).toFixed(2)}
                      </div>
                    )}
                  </td>
                  <td className="p-3 text-xs">
                    {t.tx_type === 'cc_purchase' && (
                      <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800">
                        CC Purchase ({t.accounts?.name})
                      </span>
                    )}
                    {t.tx_type === 'cc_payment' && (
                      <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                        CC Payment ({t.accounts?.name})
                      </span>
                    )}
                    {t.tx_type === 'loan_payment' && (
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                        Loan Payment ({t.accounts?.name})
                      </span>
                    )}
                    {(!t.tx_type || t.tx_type === 'expense') && (
                      <span className="text-gray-500">Expense</span>
                    )}
                  </td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 bg-gray-100 rounded text-xs">
                      {t.categories?.name}
                    </span>
                  </td>
                  <td className="p-3">
                    <button
                      onClick={() => toggleStatus(t)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                        t.status === 'paid'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {t.status === 'paid' ? (
                        <>
                          <CheckCircle size={12} /> Paid
                        </>
                      ) : (
                        <>
                          <Clock size={12} /> Pending
                        </>
                      )}
                    </button>
                  </td>
                  <td className="p-3">
                    {t.receipt_url ? (
                      <a
                        href={t.receipt_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-blue-600 hover:underline text-xs"
                      >
                        <Paperclip size={13} /> View
                      </a>
                    ) : (
                      <button
                        onClick={() => openEditModal(t)}
                        className="text-xs text-gray-400 hover:text-black underline"
                      >
                        + Attach
                      </button>
                    )}
                  </td>
                  <td className="p-3 text-right font-semibold">
                    {t.is_estimated ? (
                      <button
                        onClick={() => openEditModal(t)}
                        className="text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded text-xs"
                      >
                        ~${Number(t.amount).toFixed(2)} (Est.)
                      </button>
                    ) : (
                      <span>${Number(t.amount).toFixed(2)}</span>
                    )}
                  </td>
                  <td className="p-3 text-right space-x-2">
                    <button
                      onClick={() => openEditModal(t)}
                      className="text-gray-500 hover:text-black"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      onClick={() => handleDeleteTx(t)}
                      className="text-red-500 hover:text-red-700"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Edit Recurring Rule Modal */}
        {editingRule && (
          <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
            <form
              onSubmit={handleSaveRuleEdit}
              className="bg-white rounded-xl p-6 max-w-md w-full space-y-4 shadow-xl"
            >
              <h3 className="font-bold text-lg">Edit Monthly Template</h3>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={editRuleTxType}
                  onChange={(e) => {
                    const val = e.target.value as 'expense' | 'loan_payment' | 'cc_payment';
                    setEditRuleTxType(val);
                    if (val === 'cc_payment') setEditRuleAccountId(creditCards[0]?.id || '');
                    else if (val === 'loan_payment') setEditRuleAccountId(loans[0]?.id || '');
                    else setEditRuleAccountId('');
                  }}
                  className="border rounded-lg p-2 text-sm bg-white"
                >
                  <option value="expense">Regular Monthly Bill</option>
                  <option value="loan_payment">Recurring Loan Payment</option>
                  <option value="cc_payment">Recurring CC Payment</option>
                </select>

                {editRuleTxType !== 'expense' && (
                  <select
                    required
                    value={editRuleAccountId}
                    onChange={(e) => setEditRuleAccountId(e.target.value)}
                    className="border rounded-lg p-2 text-sm bg-white"
                  >
                    <option value="">
                      Select {editRuleTxType === 'loan_payment' ? 'Loan' : 'Card'}...
                    </option>
                    {(editRuleTxType === 'loan_payment' ? loans : creditCards).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <input
                required
                value={editRuleTitle}
                onChange={(e) => setEditRuleTitle(e.target.value)}
                className="w-full border rounded-lg p-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="number"
                  step="0.01"
                  value={editRuleAmount}
                  onChange={(e) => setEditRuleAmount(e.target.value)}
                  className="border rounded-lg p-2 text-sm"
                />
                <input
                  required
                  type="number"
                  min="1"
                  max="31"
                  value={editRuleDay}
                  onChange={(e) => setEditRuleDay(e.target.value)}
                  className="border rounded-lg p-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-gray-600">
                <input
                  type="checkbox"
                  checked={editRuleIsVariable}
                  onChange={(e) => setEditRuleIsVariable(e.target.checked)}
                />
                Amount varies each month
              </label>
              <select
                value={editRuleCategory}
                onChange={(e) => setEditRuleCategory(e.target.value)}
                className="w-full border rounded-lg p-2 text-sm bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.type})
                  </option>
                ))}
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRule(null)}
                  className="px-4 py-2 text-sm border rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm bg-black text-white rounded-lg"
                >
                  Save Template
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Edit Transaction Modal */}
        {editingTx && (
          <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
            <form
              onSubmit={handleSaveEdit}
              className="bg-white rounded-xl p-6 max-w-md w-full space-y-4 shadow-xl"
            >
              <h3 className="font-bold text-lg">Edit Transaction &amp; Proof</h3>

              <div className="grid grid-cols-2 gap-3">
                <select
                  value={editTxType}
                  onChange={(e) => {
                    const val = e.target.value as TxType;
                    setEditTxType(val);
                    if (val === 'cc_purchase' || val === 'cc_payment') {
                      setEditAccountId(creditCards[0]?.id || '');
                    } else if (val === 'loan_payment') {
                      const defaultLoan = loans[0]?.id || '';
                      setEditAccountId(defaultLoan);
                      const loan = accounts.find((a) => a.id === defaultLoan);
                      const split = estimateLoanSplit(
                        parseFloat(editAmount) || 0,
                        loan?.current_balance || 0,
                        loan?.interest_rate
                      );
                      setEditPrincipal(String(split.principal));
                      setEditInterest(String(split.interest));
                    } else {
                      setEditAccountId('');
                    }
                  }}
                  className="border rounded-lg p-2 text-sm bg-white font-medium"
                >
                  <option value="expense">Standard Expense / Bill</option>
                  <option value="cc_purchase">Credit Card Purchase (+Bal)</option>
                  <option value="cc_payment">Credit Card Payment (-Bal)</option>
                  <option value="loan_payment">Loan Payment (Principal + Int)</option>
                </select>

                {editTxType !== 'expense' && (
                  <select
                    required
                    value={editAccountId}
                    onChange={(e) => {
                      setEditAccountId(e.target.value);
                      if (editTxType === 'loan_payment') {
                        const loan = accounts.find((a) => a.id === e.target.value);
                        const split = estimateLoanSplit(
                          parseFloat(editAmount) || 0,
                          loan?.current_balance || 0,
                          loan?.interest_rate
                        );
                        setEditPrincipal(String(split.principal));
                        setEditInterest(String(split.interest));
                      }
                    }}
                    className="border rounded-lg p-2 text-sm bg-white"
                  >
                    <option value="">
                      Select {editTxType === 'loan_payment' ? 'Loan' : 'Credit Card'}...
                    </option>
                    {(editTxType === 'loan_payment' ? loans : creditCards).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} (${Number(a.current_balance).toFixed(2)})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <input
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full border rounded-lg p-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="number"
                  step="0.01"
                  value={editAmount}
                  onChange={(e) => {
                    setEditAmount(e.target.value);
                    if (editTxType === 'loan_payment') {
                      const loan = accounts.find((a) => a.id === editAccountId);
                      const split = estimateLoanSplit(
                        parseFloat(e.target.value) || 0,
                        loan?.current_balance || 0,
                        loan?.interest_rate
                      );
                      setEditPrincipal(String(split.principal));
                      setEditInterest(String(split.interest));
                    }
                  }}
                  className="border rounded-lg p-2 text-sm"
                />
                <input
                  required
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="border rounded-lg p-2 text-sm"
                />
              </div>

              {editTxType === 'loan_payment' && (
                <div className="grid grid-cols-2 gap-3 bg-emerald-50/70 p-2.5 rounded-lg border border-emerald-200">
                  <div>
                    <label className="block text-[11px] text-emerald-800 font-medium mb-1">
                      Principal Paid (-Balance)
                    </label>
                    <input
                      required
                      type="number"
                      step="0.01"
                      value={editPrincipal}
                      onChange={(e) => {
                        setEditPrincipal(e.target.value);
                        const tot = parseFloat(editAmount) || 0;
                        const p = parseFloat(e.target.value) || 0;
                        if (tot >= p) setEditInterest((tot - p).toFixed(2));
                      }}
                      className="w-full border rounded p-1.5 text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-emerald-800 font-medium mb-1">
                      Interest Paid
                    </label>
                    <input
                      required
                      type="number"
                      step="0.01"
                      value={editInterest}
                      onChange={(e) => {
                        setEditInterest(e.target.value);
                        const tot = parseFloat(editAmount) || 0;
                        const i = parseFloat(e.target.value) || 0;
                        if (tot >= i) setEditPrincipal((tot - i).toFixed(2));
                      }}
                      className="w-full border rounded p-1.5 text-sm bg-white"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <select
                  value={editCategoryId}
                  onChange={(e) => setEditCategoryId(e.target.value)}
                  className="border rounded-lg p-2 text-sm bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as 'paid' | 'pending')}
                  className="border rounded-lg p-2 text-sm bg-white"
                >
                  <option value="paid">Paid</option>
                  <option value="pending">Pending</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Attach / Replace Receipt</label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => setEditFile(e.target.files?.[0] || null)}
                  className="w-full text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingTx(null)}
                  className="px-4 py-2 text-sm border rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm bg-black text-white rounded-lg"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
