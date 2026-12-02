'use client';

import { useState, useEffect } from 'react';
import { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import {
  Paperclip,
  Plus,
  RefreshCw,
  CheckCircle,
  Clock,
  Trash2,
  Pencil,
  LogOut,
  FilePlus2,
} from 'lucide-react';

type Category = {
  id: string;
  name: string;
  type: 'fixed' | 'variable';
};

type RecurringRule = {
  id: string;
  title: string;
  default_amount: number;
  due_day: number;
  category_id: string;
  is_variable_amount: boolean;
};

type Transaction = {
  id: string;
  title: string;
  amount: number;
  payment_date: string;
  category_id: string;
  recurring_rule_id: string | null;
  status: 'paid' | 'pending';
  receipt_url: string | null;
  is_estimated?: boolean;
  categories?: { name: string; type: string };
};

type TimeframePreset =
  | 'current_month'
  | 'last_month'
  | 'next_month'
  | 'last_quarter'
  | 'first_half'
  | 'complete_year'
  | 'last_year'
  | 'custom';

function formatDateLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getPresetRange(preset: TimeframePreset): { start: string; end: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();

  switch (preset) {
    case 'current_month':
      return {
        start: formatDateLocal(new Date(year, month, 1)),
        end: formatDateLocal(new Date(year, month + 1, 0)),
      };
    case 'last_month':
      return {
        start: formatDateLocal(new Date(year, month - 1, 1)),
        end: formatDateLocal(new Date(year, month, 0)),
      };
    case 'next_month':
      return {
        start: formatDateLocal(new Date(year, month + 1, 1)),
        end: formatDateLocal(new Date(year, month + 2, 0)),
      };
    case 'last_quarter': {
      const currentQuarter = Math.floor(month / 3);
      const lastQuarterStartMonth = (currentQuarter - 1) * 3;
      return {
        start: formatDateLocal(new Date(year, lastQuarterStartMonth, 1)),
        end: formatDateLocal(new Date(year, lastQuarterStartMonth + 3, 0)),
      };
    }
    case 'first_half':
      return {
        start: `${year}-01-01`,
        end: `${year}-06-30`,
      };
    case 'complete_year':
      return {
        start: `${year}-01-01`,
        end: `${year}-12-31`,
      };
    case 'last_year':
      return {
        start: `${year - 1}-01-01`,
        end: `${year - 1}-12-31`,
      };
    case 'custom':
    default:
      return {
        start: formatDateLocal(new Date(year, month, 1)),
        end: formatDateLocal(new Date(year, month + 1, 0)),
      };
  }
}

export default function ExpenseTracker() {
  // Auth state
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);

  // Filter state (initialized in useEffect to avoid Next.js 16 prerender Date errors)
  const [timeframePreset, setTimeframePreset] = useState<TimeframePreset>('current_month');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('all');

  // Data state
  const [categories, setCategories] = useState<Category[]>([]);
  const [rules, setRules] = useState<RecurringRule[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(false);

  // Direct Expense Form state
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);

  // Recurring Rule Form state
  const [ruleTitle, setRuleTitle] = useState('');
  const [ruleAmount, setRuleAmount] = useState('');
  const [ruleDay, setRuleDay] = useState('1');
  const [ruleCategory, setRuleCategory] = useState('');
  const [ruleIsVariable, setRuleIsVariable] = useState(false);

  // Inline New Category Modal state
  const [showNewCatModal, setShowNewCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<'fixed' | 'variable'>('variable');
  const [newCatTarget, setNewCatTarget] = useState<'tx' | 'rule' | 'editTx' | 'editRule'>('tx');

  // Edit Transaction Modal state
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editStatus, setEditStatus] = useState<'paid' | 'pending'>('paid');
  const [editReceiptFile, setEditReceiptFile] = useState<File | null>(null);

  // Edit Recurring Rule Modal state
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null);
  const [editRuleTitle, setEditRuleTitle] = useState('');
  const [editRuleAmount, setEditRuleAmount] = useState('');
  const [editRuleDay, setEditRuleDay] = useState('1');
  const [editRuleCategory, setEditRuleCategory] = useState('');
  const [editRuleIsVariable, setEditRuleIsVariable] = useState(false);

  // Initialize default dates on client mount
  useEffect(() => {
    const initialRange = getPresetRange('current_month');
    setStartDate(initialRange.start);
    setEndDate(initialRange.end);
    setPaymentDate(formatDateLocal(new Date()));
  }, []);

  // Auth listener
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Load categories & rules once authenticated
  useEffect(() => {
    if (session) {
      fetchInitialData();
    }
  }, [session]);

  // Reload transactions whenever timeframe or category filter changes
  useEffect(() => {
    if (session && startDate && endDate) {
      fetchTransactions();
    }
  }, [session, startDate, endDate, selectedCategoryFilter]);

  function handlePresetChange(preset: TimeframePreset) {
    setTimeframePreset(preset);
    if (preset !== 'custom') {
      const range = getPresetRange(preset);
      setStartDate(range.start);
      setEndDate(range.end);
    }
  }

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const { error } = isSignUp
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      alert(error.message);
    } else if (isSignUp) {
      alert('Account created! You can now sign in.');
    }
    setLoading(false);
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setTransactions([]);
    setRules([]);
  }

  async function fetchInitialData() {
    const { data: catData } = await supabase
      .from('categories')
      .select('*')
      .order('name', { ascending: true });

    if (catData) {
      setCategories(catData);
      if (catData.length > 0) {
        if (!categoryId) setCategoryId(catData[0].id);
        const firstFixed = catData.find((c) => c.type === 'fixed');
        if (!ruleCategory) setRuleCategory(firstFixed ? firstFixed.id : catData[0].id);
      }
    }

    const { data: ruleData } = await supabase
      .from('recurring_rules')
      .select('*')
      .eq('is_active', true)
      .order('due_day', { ascending: true });

    if (ruleData) setRules(ruleData);
  }

  async function fetchTransactions() {
    let query = supabase
      .from('transactions')
      .select('*, categories(name, type)')
      .gte('payment_date', startDate)
      .lte('payment_date', endDate)
      .order('payment_date', { ascending: false });

    if (selectedCategoryFilter !== 'all') {
      query = query.eq('category_id', selectedCategoryFilter);
    }

    const { data } = await query;
    if (data) setTransactions(data);
  }

  async function uploadReceipt(file: File): Promise<string | null> {
    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const filePath = `${session?.user.id || 'public'}/${Date.now()}-${cleanName}`;
    const { data: uploadData, error } = await supabase.storage
      .from('receipts')
      .upload(filePath, file);

    if (error || !uploadData) {
      alert(`Receipt upload failed: ${error?.message || 'Unknown error'}`);
      return null;
    }

    const { data: publicUrlData } = supabase.storage
      .from('receipts')
      .getPublicUrl(filePath);

    return publicUrlData.publicUrl;
  }

  // Inline category creation from any dropdown
  function handleCategorySelect(
    value: string,
    target: 'tx' | 'rule' | 'editTx' | 'editRule'
  ) {
    if (value === '__add_new__') {
      setNewCatTarget(target);
      setNewCatType(target === 'rule' || target === 'editRule' ? 'fixed' : 'variable');
      setNewCatName('');
      setShowNewCatModal(true);
      return;
    }

    if (target === 'tx') setCategoryId(value);
    if (target === 'rule') setRuleCategory(value);
    if (target === 'editTx') setEditCategoryId(value);
    if (target === 'editRule') setEditRuleCategory(value);
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCatName.trim()) return;

    const { data, error } = await supabase
      .from('categories')
      .insert({ name: newCatName.trim(), type: newCatType })
      .select()
      .single();

    if (error) {
      alert(error.message);
      return;
    }

    if (data) {
      await fetchInitialData();
      if (newCatTarget === 'tx') setCategoryId(data.id);
      if (newCatTarget === 'rule') setRuleCategory(data.id);
      if (newCatTarget === 'editTx') setEditCategoryId(data.id);
      if (newCatTarget === 'editRule') setEditRuleCategory(data.id);
    }

    setShowNewCatModal(false);
    setNewCatName('');
  }

  // Add direct expense + receipt
  async function handleAddTransaction(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);

    let receiptUrl: string | null = null;
    if (receiptFile) {
      receiptUrl = await uploadReceipt(receiptFile);
    }

    const { error } = await supabase.from('transactions').insert({
      title,
      amount: parseFloat(amount),
      payment_date: paymentDate,
      category_id: categoryId || null,
      status: 'paid',
      receipt_url: receiptUrl,
      is_estimated: false,
    });

    if (error) {
      alert(error.message);
      setLoading(false);
      return;
    }

    setTitle('');
    setAmount('');
    setReceiptFile(null);
    await fetchTransactions();
    setLoading(false);
  }

  // Add recurring monthly rule
  async function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from('recurring_rules').insert({
      title: ruleTitle,
      default_amount: parseFloat(ruleAmount),
      due_day: parseInt(ruleDay, 10),
      category_id: ruleCategory || null,
      is_variable_amount: ruleIsVariable,
    });

    if (error) {
      alert(error.message);
      return;
    }

    setRuleTitle('');
    setRuleAmount('');
    setRuleIsVariable(false);
    fetchInitialData();
  }

  async function handleDeleteRule(id: string) {
    if (!confirm('Remove this monthly recurring template?')) return;
    await supabase.from('recurring_rules').delete().eq('id', id);
    fetchInitialData();
  }

  function openEditRuleModal(rule: RecurringRule) {
    setEditingRule(rule);
    setEditRuleTitle(rule.title);
    setEditRuleAmount(String(rule.default_amount));
    setEditRuleDay(String(rule.due_day));
    setEditRuleCategory(rule.category_id);
    setEditRuleIsVariable(Boolean(rule.is_variable_amount));
  }

  async function handleSaveRuleEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRule) return;

    const { error } = await supabase
      .from('recurring_rules')
      .update({
        title: editRuleTitle,
        default_amount: parseFloat(editRuleAmount),
        due_day: parseInt(editRuleDay, 10),
        category_id: editRuleCategory || null,
        is_variable_amount: editRuleIsVariable,
      })
      .eq('id', editingRule.id);

    if (error) {
      alert(error.message);
      return;
    }

    setEditingRule(null);
    fetchInitialData();
  }

  // Multi-month duplicate-safe population across selected timeframe
  async function generateBillsForTimeframe() {
    if (!startDate || !endDate || rules.length === 0) {
      alert('Add at least one active monthly template first.');
      return;
    }

    const [startYear, startMonth] = startDate.split('-').map(Number);
    const [endYear, endMonth] = endDate.split('-').map(Number);

    const monthsToCheck: { year: number; month: number }[] = [];
    let y = startYear;
    let m = startMonth;

    while (y < endYear || (y === endYear && m <= endMonth)) {
      monthsToCheck.push({ year: y, month: m });
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }

    const rangeStart = `${startYear}-${String(startMonth).padStart(2, '0')}-01`;
    const nextAfterEnd =
      endMonth === 12
        ? `${endYear + 1}-01-01`
        : `${endYear}-${String(endMonth + 1).padStart(2, '0')}-01`;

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
    for (const { year, month } of monthsToCheck) {
      const monthStr = String(month).padStart(2, '0');
      const yearMonthKey = `${year}-${monthStr}`;
      const lastDayOfMonth = new Date(year, month, 0).getDate();

      for (const rule of rules) {
        if (!existingKeys.has(`${rule.id}-${yearMonthKey}`)) {
          const safeDay = String(Math.min(rule.due_day, lastDayOfMonth)).padStart(2, '0');
          newBills.push({
            title: rule.title,
            amount: rule.default_amount,
            payment_date: `${yearMonthKey}-${safeDay}`,
            category_id: rule.category_id,
            recurring_rule_id: rule.id,
            status: 'pending',
            is_estimated: Boolean(rule.is_variable_amount),
          });
        }
      }
    }

    if (newBills.length === 0) {
      alert('All recurring bills for this timeframe are already populated!');
      return;
    }

    const { error } = await supabase.from('transactions').insert(newBills);
    if (error) {
      alert(error.message);
      return;
    }

    fetchTransactions();
  }

  // 1-click Paid <-> Pending status toggle
  async function toggleStatus(tx: Transaction) {
    const nextStatus = tx.status === 'paid' ? 'pending' : 'paid';
    await supabase.from('transactions').update({ status: nextStatus }).eq('id', tx.id);
    fetchTransactions();
  }

  function openEditModal(tx: Transaction) {
    setEditingTx(tx);
    setEditTitle(tx.title);
    setEditAmount(String(tx.amount));
    setEditDate(tx.payment_date);
    setEditCategoryId(tx.category_id);
    setEditStatus(tx.status);
    setEditReceiptFile(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTx) return;
    setLoading(true);

    let updatedReceiptUrl = editingTx.receipt_url;
    if (editReceiptFile) {
      const uploaded = await uploadReceipt(editReceiptFile);
      if (uploaded) updatedReceiptUrl = uploaded;
    }

    const { error } = await supabase
      .from('transactions')
      .update({
        title: editTitle,
        amount: parseFloat(editAmount),
        payment_date: editDate,
        category_id: editCategoryId || null,
        status: editStatus,
        receipt_url: updatedReceiptUrl,
        is_estimated: false,
      })
      .eq('id', editingTx.id);

    if (error) {
      alert(error.message);
      setLoading(false);
      return;
    }

    setEditingTx(null);
    await fetchTransactions();
    setLoading(false);
  }

  async function handleDeleteTransaction(id: string) {
    if (!confirm('Delete this transaction permanently?')) return;
    await supabase.from('transactions').delete().eq('id', id);
    fetchTransactions();
  }

  // Summary KPIs
  const paidTotal = transactions
    .filter((t) => t.status === 'paid')
    .reduce((sum, t) => sum + Number(t.amount), 0);

  const pendingTotal = transactions
    .filter((t) => t.status === 'pending')
    .reduce((sum, t) => sum + Number(t.amount), 0);

  const combinedTotal = paidTotal + pendingTotal;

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
          <p className="text-xs text-gray-500">
            Sign in to manage your recurring bills, variable expenses, and receipts.
          </p>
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
            className="w-full bg-black text-white py-2 rounded-lg text-sm font-medium hover:bg-gray-800"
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

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-6 text-gray-900">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header, Filters & Summary KPIs */}
        <div className="bg-white p-5 rounded-xl shadow-sm border space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <div>
              <h1 className="text-2xl font-bold">Expense & Proof Tracker</h1>
              <p className="text-xs text-gray-500">
                {session.user.email} • Showing {transactions.length} items ({startDate} to {endDate})
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={timeframePreset}
                onChange={(e) => handlePresetChange(e.target.value as TimeframePreset)}
                className="border rounded-lg p-2 text-sm bg-white"
              >
                <option value="current_month">Current Month</option>
                <option value="last_month">Last Month</option>
                <option value="next_month">Next Month</option>
                <option value="last_quarter">Last Quarter</option>
                <option value="first_half">First Half (Jan – Jun)</option>
                <option value="complete_year">Complete Year (Jan – Dec)</option>
                <option value="last_year">Last Year</option>
                <option value="custom">Custom Date Range</option>
              </select>

              {timeframePreset === 'custom' && (
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="border rounded-lg p-2 text-sm"
                  />
                  <span className="text-xs text-gray-500">to</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="border rounded-lg p-2 text-sm"
                  />
                </div>
              )}

              <select
                value={selectedCategoryFilter}
                onChange={(e) => setSelectedCategoryFilter(e.target.value)}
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
                onClick={handleSignOut}
                type="button"
                className="inline-flex items-center gap-1 border rounded-lg px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100"
              >
                <LogOut size={14} /> Sign Out
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-2 border-t text-sm">
            <div className="bg-green-50 border border-green-100 p-3 rounded-lg">
              <p className="text-xs text-green-700">Paid</p>
              <p className="text-lg font-bold text-green-900">${paidTotal.toFixed(2)}</p>
            </div>
            <div className="bg-amber-50 border border-amber-100 p-3 rounded-lg">
              <p className="text-xs text-amber-700">Pending (incl. Est.)</p>
              <p className="text-lg font-bold text-amber-900">${pendingTotal.toFixed(2)}</p>
            </div>
            <div className="bg-gray-100 border border-gray-200 p-3 rounded-lg">
              <p className="text-xs text-gray-600">Total in Timeframe</p>
              <p className="text-lg font-bold text-gray-900">${combinedTotal.toFixed(2)}</p>
            </div>
          </div>
        </div>

        {/* Two-Column Forms */}
        <div className="grid md:grid-cols-2 gap-6">
          {/* Left: Log Direct / Variable Expense + Receipt */}
          <form
            onSubmit={handleAddTransaction}
            className="bg-white p-5 rounded-xl shadow-sm border space-y-4"
          >
            <h2 className="font-semibold text-lg flex items-center gap-2">
              <Plus size={18} /> Log Payment & Receipt
            </h2>
            <input
              required
              placeholder="Description (e.g., Target Household, Credit Card)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full border rounded-lg p-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                type="number"
                step="0.01"
                placeholder="Amount ($)"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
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
            <select
              value={categoryId}
              onChange={(e) => handleCategorySelect(e.target.value, 'tx')}
              className="w-full border rounded-lg p-2 text-sm bg-white"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.type})
                </option>
              ))}
              <option value="__add_new__">+ Add new category...</option>
            </select>
            <div>
              <label className="block text-xs text-gray-500 mb-1">
                Upload Receipt / Proof of Payment (Image or PDF)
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
              {loading ? 'Saving...' : 'Save Payment'}
            </button>
          </form>

          {/* Right: Monthly Recurring Config */}
          <div className="bg-white p-5 rounded-xl shadow-sm border space-y-4">
            <div className="flex justify-between items-center gap-2">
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
              <input
                required
                placeholder="Bill Name (e.g., Rent, Electricity)"
                value={ruleTitle}
                onChange={(e) => setRuleTitle(e.target.value)}
                className="w-full border rounded-lg p-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="number"
                  step="0.01"
                  placeholder={ruleIsVariable ? 'Est. Avg Amount ($)' : 'Fixed Amount ($)'}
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
              <select
                value={ruleCategory}
                onChange={(e) => handleCategorySelect(e.target.value, 'rule')}
                className="w-full border rounded-lg p-2 text-sm bg-white"
              >
                {categories
                  .filter((c) => c.type === 'fixed')
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                <option value="__add_new__">+ Add new category...</option>
              </select>

              <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ruleIsVariable}
                  onChange={(e) => setRuleIsVariable(e.target.checked)}
                  className="rounded"
                />
                Amount changes every month (uses Est. Avg until actual bill is entered)
              </label>

              <button
                type="submit"
                className="w-full border border-black text-black py-2 rounded-lg text-sm font-medium hover:bg-gray-100"
              >
                Add Monthly Template
              </button>
            </form>

            {/* Active Monthly Templates List */}
            <div className="pt-2 border-t space-y-1.5 max-h-36 overflow-y-auto">
              <p className="text-xs font-medium text-gray-500">Active Monthly Templates:</p>
              {rules.length === 0 ? (
                <p className="text-xs text-gray-400">No recurring templates yet.</p>
              ) : (
                rules.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between text-xs bg-gray-50 px-2.5 py-1.5 rounded border"
                  >
                    <div>
                      <span className="font-medium">{r.title}</span> —{' '}
                      <span>
                        {r.is_variable_amount ? `~$${Number(r.default_amount).toFixed(2)} est.` : `$${Number(r.default_amount).toFixed(2)}`}
                      </span>{' '}
                      <span className="text-gray-500">(Day {r.due_day})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => openEditRuleModal(r)}
                        type="button"
                        title="Edit Template"
                        className="text-blue-600 hover:text-blue-800"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        onClick={() => handleDeleteRule(r.id)}
                        type="button"
                        title="Delete Template"
                        className="text-red-500 hover:text-red-700"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Scrollable Filtered Transactions Table */}
        <div className="bg-white rounded-xl shadow-sm border overflow-x-auto max-h-[500px] overflow-y-auto">
          <table className="w-full text-left text-sm min-w-[700px]">
            <thead className="bg-gray-100 border-b text-gray-600 sticky top-0 z-10">
              <tr>
                <th className="p-3">Date</th>
                <th className="p-3">Payment</th>
                <th className="p-3">Category</th>
                <th className="p-3">Status (Click to Toggle)</th>
                <th className="p-3">Proof</th>
                <th className="p-3 text-right">Amount</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-gray-400 text-sm">
                    No transactions found in this timeframe.
                  </td>
                </tr>
              ) : (
                transactions.map((t) => (
                  <tr key={t.id} className="hover:bg-gray-50">
                    <td className="p-3 whitespace-nowrap">{t.payment_date}</td>
                    <td className="p-3 font-medium">{t.title}</td>
                    <td className="p-3">
                      <span className="px-2 py-1 bg-gray-100 rounded text-xs">
                        {t.categories?.name || 'Uncategorized'}
                      </span>
                    </td>
                    <td className="p-3">
                      <button
                        onClick={() => toggleStatus(t)}
                        type="button"
                        title="Click to toggle Paid / Pending"
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium transition ${
                          t.status === 'paid'
                            ? 'bg-green-100 text-green-700 hover:bg-green-200'
                            : 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                        }`}
                      >
                        {t.status === 'paid' ? (
                          <>
                            <CheckCircle size={13} /> Paid
                          </>
                        ) : (
                          <>
                            <Clock size={13} /> Pending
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
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline text-xs font-medium"
                        >
                          <Paperclip size={13} /> View Receipt
                        </a>
                      ) : (
                        <button
                          onClick={() => openEditModal(t)}
                          type="button"
                          className="inline-flex items-center gap-1 text-gray-500 hover:text-black text-xs underline"
                        >
                          <FilePlus2 size={13} /> Attach Proof
                        </button>
                      )}
                    </td>
                    <td className="p-3 text-right font-semibold whitespace-nowrap">
                      {t.is_estimated ? (
                        <button
                          onClick={() => openEditModal(t)}
                          type="button"
                          title="Estimated amount — click to enter actual bill"
                          className="inline-flex items-center gap-1 text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded text-xs font-medium hover:bg-amber-100"
                        >
                          ~${Number(t.amount).toFixed(2)} (Est.)
                        </button>
                      ) : (
                        <span>${Number(t.amount).toFixed(2)}</span>
                      )}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => openEditModal(t)}
                          type="button"
                          title="Edit Amount / Date / Receipt"
                          className="text-blue-600 hover:text-blue-800"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          onClick={() => handleDeleteTransaction(t.id)}
                          type="button"
                          title="Delete Transaction"
                          className="text-red-500 hover:text-red-700"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal 1: Add New Category */}
      {showNewCatModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleCreateCategory}
            className="bg-white rounded-xl p-6 max-w-sm w-full space-y-4 shadow-xl"
          >
            <h3 className="font-bold text-lg">Add New Category</h3>
            <input
              required
              autoFocus
              placeholder="Category Name (e.g., Internet, Groceries)"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              className="w-full border rounded-lg p-2 text-sm"
            />
            <select
              value={newCatType}
              onChange={(e) => setNewCatType(e.target.value as 'fixed' | 'variable')}
              className="w-full border rounded-lg p-2 text-sm bg-white"
            >
              <option value="fixed">Fixed (Shows in Recurring & Direct)</option>
              <option value="variable">Variable (Shows in Direct Expenses)</option>
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewCatModal(false)}
                className="px-4 py-2 text-sm border rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm bg-black text-white rounded-lg"
              >
                Create Category
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: Edit Transaction / Enter Actual Variable Bill / Upload Proof */}
      {editingTx && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-xl p-6 max-w-md w-full space-y-4 shadow-xl"
          >
            <h3 className="font-bold text-lg">
              {editingTx.is_estimated ? 'Enter Actual Bill & Proof' : 'Edit Payment & Proof'}
            </h3>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Description</label>
              <input
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full border rounded-lg p-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Actual Amount ($)</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="w-full border rounded-lg p-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Payment Date</label>
                <input
                  required
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full border rounded-lg p-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Category</label>
                <select
                  value={editCategoryId}
                  onChange={(e) => handleCategorySelect(e.target.value, 'editTx')}
                  className="w-full border rounded-lg p-2 text-sm bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                  <option value="__add_new__">+ Add new category...</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as 'paid' | 'pending')}
                  className="w-full border rounded-lg p-2 text-sm bg-white"
                >
                  <option value="paid">Paid</option>
                  <option value="pending">Pending</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">
                {editingTx.receipt_url ? 'Replace Receipt (Optional)' : 'Upload Receipt / Proof'}
              </label>
              <input
                type="file"
                accept="image/*,.pdf"
                onChange={(e) => setEditReceiptFile(e.target.files?.[0] || null)}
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
                disabled={loading}
                type="submit"
                className="px-4 py-2 text-sm bg-black text-white rounded-lg"
              >
                {loading ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 3: Edit Monthly Recurring Template */}
      {editingRule && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSaveRuleEdit}
            className="bg-white rounded-xl p-6 max-w-md w-full space-y-4 shadow-xl"
          >
            <h3 className="font-bold text-lg">Edit Monthly Template</h3>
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
                placeholder="Est. Amount ($)"
                value={editRuleAmount}
                onChange={(e) => setEditRuleAmount(e.target.value)}
                className="border rounded-lg p-2 text-sm"
              />
              <input
                required
                type="number"
                min="1"
                max="31"
                placeholder="Due Day (1-31)"
                value={editRuleDay}
                onChange={(e) => setEditRuleDay(e.target.value)}
                className="border rounded-lg p-2 text-sm"
              />
            </div>
            <select
              value={editRuleCategory}
              onChange={(e) => handleCategorySelect(e.target.value, 'editRule')}
              className="w-full border rounded-lg p-2 text-sm bg-white"
            >
              {categories
                .filter((c) => c.type === 'fixed')
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              <option value="__add_new__">+ Add new category...</option>
            </select>
            <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
              <input
                type="checkbox"
                checked={editRuleIsVariable}
                onChange={(e) => setEditRuleIsVariable(e.target.checked)}
                className="rounded"
              />
              Amount changes every month (uses Est. Avg until actual bill is entered)
            </label>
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
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
