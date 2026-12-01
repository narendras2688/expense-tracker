'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { Session } from '@supabase/supabase-js';
import {
  Paperclip,
  Plus,
  RefreshCw,
  CheckCircle,
  Clock,
  Trash2,
  Pencil,
  LogOut,
  X,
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
};

type Transaction = {
  id: string;
  title: string;
  amount: number;
  payment_date: string;
  category_id: string;
  status: 'paid' | 'pending';
  receipt_url: string | null;
  categories?: { name: string; type: string };
};

export default function ExpenseTracker() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');

  const [categories, setCategories] = useState<Category[]>([]);
  const [rules, setRules] = useState<RecurringRule[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(false);

  // New Expense Form State
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);

  // New Recurring Rule Form State
  const [ruleTitle, setRuleTitle] = useState('');
  const [ruleAmount, setRuleAmount] = useState('');
  const [ruleDay, setRuleDay] = useState('1');
  const [ruleCategory, setRuleCategory] = useState('');

  // Inline New Category Modal State
  const [showNewCatModal, setShowNewCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<'fixed' | 'variable'>('variable');
  const [newCatTarget, setNewCatTarget] = useState<'expense' | 'rule' | 'edit'>('expense');

  // Edit Transaction Modal State
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editStatus, setEditStatus] = useState<'paid' | 'pending'>('paid');
  const [editFile, setEditFile] = useState<File | null>(null);

  // Edit Recurring Rule Modal State
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null);
  const [editRuleTitle, setEditRuleTitle] = useState('');
  const [editRuleAmount, setEditRuleAmount] = useState('');
  const [editRuleDay, setEditRuleDay] = useState('1');
  const [editRuleCategory, setEditRuleCategory] = useState('');
  useEffect(() => {
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const firstDayStr = new Date(now.getFullYear(), now.getMonth(), 1)
      .toISOString()
      .split('T')[0];

    setStartDate(firstDayStr);
    setEndDate(todayStr);
    setPaymentDate(todayStr);
  }, []);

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

    useEffect(() => {
    if (session && startDate && endDate) {
      fetchInitialData();
      fetchTransactions();
    }
  }, [session, startDate, endDate, filterCategory]);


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
      .order('name');
    if (catData) {
      setCategories(catData);
      if (catData.length > 0) {
        if (!categoryId) setCategoryId(catData[0].id);
        const firstFixed = catData.find((c) => c.type === 'fixed');
        if (!ruleCategory) {
          setRuleCategory(firstFixed ? firstFixed.id : catData[0].id);
        }
      }
    }

    const { data: ruleData } = await supabase
      .from('recurring_rules')
      .select('*')
      .eq('is_active', true)
      .order('due_day');
    if (ruleData) setRules(ruleData);
  }

  async function fetchTransactions() {
    let query = supabase
      .from('transactions')
      .select('*, categories(name, type)')
      .gte('payment_date', startDate)
      .lte('payment_date', endDate)
      .order('payment_date', { ascending: false });

    if (filterCategory !== 'all') {
      query = query.eq('category_id', filterCategory);
    }

    const { data } = await query;
    if (data) setTransactions(data);
  }

  async function uploadReceipt(file: File): Promise<string | null> {
    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileName = `${Date.now()}-${cleanName}`;
    const { data: uploadData, error } = await supabase.storage
      .from('receipts')
      .upload(fileName, file);

    if (error || !uploadData) {
      alert('Receipt upload failed: ' + (error?.message || 'Unknown error'));
      return null;
    }

    const { data: publicUrlData } = supabase.storage
      .from('receipts')
      .getPublicUrl(fileName);
    return publicUrlData.publicUrl;
  }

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
    });

    if (error) {
      alert(error.message);
    } else {
      setTitle('');
      setAmount('');
      setReceiptFile(null);
      await fetchTransactions();
    }
    setLoading(false);
  }

  async function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from('recurring_rules').insert({
      title: ruleTitle,
      default_amount: parseFloat(ruleAmount),
      due_day: parseInt(ruleDay, 10),
      category_id: ruleCategory || null,
    });

    if (error) {
      alert(error.message);
      return;
    }

    setRuleTitle('');
    setRuleAmount('');
    fetchInitialData();
  }

  async function handleDeleteRule(id: string) {
    if (!confirm('Delete this monthly recurring template?')) return;
    await supabase.from('recurring_rules').delete().eq('id', id);
    fetchInitialData();
  }

  function openEditRuleModal(rule: RecurringRule) {
    setEditingRule(rule);
    setEditRuleTitle(rule.title);
    setEditRuleAmount(String(rule.default_amount));
    setEditRuleDay(String(rule.due_day));
    setEditRuleCategory(rule.category_id);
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
      })
      .eq('id', editingRule.id);

    if (error) {
      alert(error.message);
      return;
    }

    setEditingRule(null);
    fetchInitialData();
  }

  async function generateMonthlyBills() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const monthStart = `${year}-${month}-01`;
    const nextMonthStart =
      now.getMonth() === 11
        ? `${year + 1}-01-01`
        : `${year}-${String(now.getMonth() + 2).padStart(2, '0')}-01`;

    const { data: existingThisMonth } = await supabase
      .from('transactions')
      .select('recurring_rule_id')
      .gte('payment_date', monthStart)
      .lt('payment_date', nextMonthStart)
      .not('recurring_rule_id', 'is', null);

    const existingRuleIds = new Set(
      (existingThisMonth || []).map((t) => t.recurring_rule_id)
    );

    const newBills = rules
      .filter((rule) => !existingRuleIds.has(rule.id))
      .map((rule) => ({
        title: rule.title,
        amount: rule.default_amount,
        payment_date: `${year}-${month}-${String(rule.due_day).padStart(2, '0')}`,
        category_id: rule.category_id,
        recurring_rule_id: rule.id,
        status: 'pending',
      }));

    if (newBills.length === 0) {
      alert('All recurring bills for this month have already been populated!');
      return;
    }

    const { error } = await supabase.from('transactions').insert(newBills);
    if (error) {
      alert(error.message);
    } else {
      fetchTransactions();
    }
  }

  async function toggleStatus(tx: Transaction) {
    const nextStatus = tx.status === 'paid' ? 'pending' : 'paid';
    await supabase
      .from('transactions')
      .update({ status: nextStatus })
      .eq('id', tx.id);
    fetchTransactions();
  }

  async function handleDeleteTransaction(id: string) {
    if (!confirm('Delete this transaction?')) return;
    await supabase.from('transactions').delete().eq('id', id);
    fetchTransactions();
  }

  function openEditTxModal(tx: Transaction) {
    setEditingTx(tx);
    setEditTitle(tx.title);
    setEditAmount(String(tx.amount));
    setEditDate(tx.payment_date);
    setEditCategory(tx.category_id);
    setEditStatus(tx.status);
    setEditFile(null);
  }

  async function handleSaveTxEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTx) return;
    setLoading(true);

    let receiptUrl = editingTx.receipt_url;
    if (editFile) {
      const uploaded = await uploadReceipt(editFile);
      if (uploaded) receiptUrl = uploaded;
    }

    const { error } = await supabase
      .from('transactions')
      .update({
        title: editTitle,
        amount: parseFloat(editAmount),
        payment_date: editDate,
        category_id: editCategory || null,
        status: editStatus,
        receipt_url: receiptUrl,
      })
      .eq('id', editingTx.id);

    setLoading(false);
    if (error) {
      alert(error.message);
      return;
    }

    setEditingTx(null);
    fetchTransactions();
  }

  function handleCategoryDropdownChange(
    value: string,
    target: 'expense' | 'rule' | 'edit'
  ) {
    if (value === '__add_new__') {
      setNewCatTarget(target);
      setNewCatType(target === 'rule' ? 'fixed' : 'variable');
      setNewCatName('');
      setShowNewCatModal(true);
      return;
    }
    if (target === 'expense') setCategoryId(value);
    if (target === 'rule') setRuleCategory(value);
    if (target === 'edit') setEditCategory(value);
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

    await fetchInitialData();
    if (data) {
      if (newCatTarget === 'expense') setCategoryId(data.id);
      if (newCatTarget === 'rule') setRuleCategory(data.id);
      if (newCatTarget === 'edit') setEditCategory(data.id);
    }
    setShowNewCatModal(false);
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
          <h1 className="text-xl font-bold">
            {isSignUp ? 'Create Account' : 'Sign In'}
          </h1>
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
            {isSignUp
              ? 'Already have an account? Sign In'
              : "Don't have an account? Sign Up"}
          </button>
        </form>
      </div>
    );
  }

  const paidTotal = transactions
    .filter((t) => t.status === 'paid')
    .reduce((sum, t) => sum + Number(t.amount), 0);
  const pendingTotal = transactions
    .filter((t) => t.status === 'pending')
    .reduce((sum, t) => sum + Number(t.amount), 0);
  const combinedTotal = paidTotal + pendingTotal;

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-6 text-gray-900">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header, Summary & Filters */}
        <div className="bg-white p-5 rounded-xl shadow-sm border space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <div>
              <h1 className="text-2xl font-bold">Expense & Proof Tracker</h1>
              <p className="text-xs text-gray-500">{session.user.email}</p>
            </div>
            <button
              onClick={handleSignOut}
              type="button"
              className="inline-flex items-center gap-1 border rounded-lg px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100"
            >
              <LogOut size={14} /> Sign Out
            </button>
          </div>

          <div className="flex flex-wrap justify-between items-center gap-4 pt-3 border-t">
            <div className="flex flex-wrap gap-6 text-sm">
              <div>
                <span className="text-gray-500 block text-xs">Paid</span>
                <span className="font-bold text-green-600 text-base">
                  ${paidTotal.toFixed(2)}
                </span>
              </div>
              <div>
                <span className="text-gray-500 block text-xs">Pending</span>
                <span className="font-bold text-amber-600 text-base">
                  ${pendingTotal.toFixed(2)}
                </span>
              </div>
              <div>
                <span className="text-gray-500 block text-xs">Total</span>
                <span className="font-bold text-black text-base">
                  ${combinedTotal.toFixed(2)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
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
          </div>
        </div>

        {/* Forms Grid */}
        <div className="grid md:grid-cols-2 gap-6">
          {/* Log Variable / Direct Expense + Receipt */}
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
              onChange={(e) =>
                handleCategoryDropdownChange(e.target.value, 'expense')
              }
              className="w-full border rounded-lg p-2 text-sm"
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
                onChange={(e) =>
                  setReceiptFile(
                    e.target.files && e.target.files.length > 0
                      ? e.target.files[0]
                      : null
                  )
                }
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

          {/* Configure Recurring Monthly Payments */}
          <div className="bg-white p-5 rounded-xl shadow-sm border space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="font-semibold text-lg">Monthly Recurring Config</h2>
              <button
                onClick={generateMonthlyBills}
                type="button"
                className="flex items-center gap-1 text-xs bg-blue-50 text-blue-600 px-3 py-1.5 rounded-lg font-medium hover:bg-blue-100"
              >
                <RefreshCw size={14} /> Populate This Month
              </button>
            </div>
            <form onSubmit={handleAddRule} className="space-y-3">
              <input
                required
                placeholder="Bill Name (e.g., Renters Insurance)"
                value={ruleTitle}
                onChange={(e) => setRuleTitle(e.target.value)}
                className="w-full border rounded-lg p-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="number"
                  step="0.01"
                  placeholder="Est. Amount ($)"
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
                onChange={(e) =>
                  handleCategoryDropdownChange(e.target.value, 'rule')
                }
                className="w-full border rounded-lg p-2 text-sm"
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
              <button
                type="submit"
                className="w-full border border-black text-black py-2 rounded-lg text-sm font-medium hover:bg-gray-100"
              >
                Add Monthly Template
              </button>
            </form>

            {/* Active Monthly Templates List */}
            <div className="pt-3 border-t space-y-2 max-h-40 overflow-y-auto">
              <p className="text-xs font-medium text-gray-500">
                Active Monthly Templates ({rules.length}):
              </p>
              {rules.length === 0 ? (
                <p className="text-xs text-gray-400">No templates added yet.</p>
              ) : (
                rules.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between text-xs bg-gray-50 px-3 py-2 rounded-lg"
                  >
                    <span>
                      <strong>{r.title}</strong> — $
                      {Number(r.default_amount).toFixed(2)} (Day {r.due_day})
                    </span>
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
                <th className="p-3">Status</th>
                <th className="p-3">Proof</th>
                <th className="p-3 text-right">Amount</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-gray-400 text-sm">
                    No transactions found for the selected filters.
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
                        title="Click to toggle status"
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium transition ${t.status === 'paid'
                            ? 'bg-green-50 text-green-700 hover:bg-green-100'
                            : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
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
                          <Paperclip size={14} /> View Receipt
                        </a>
                      ) : (
                        <button
                          onClick={() => openEditTxModal(t)}
                          className="text-xs text-gray-500 hover:text-black underline"
                        >
                          + Attach Proof
                        </button>
                      )}
                    </td>
                    <td className="p-3 text-right font-semibold">
                      ${Number(t.amount).toFixed(2)}
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => openEditTxModal(t)}
                          title="Edit Payment / Proof"
                          className="text-blue-600 hover:text-blue-800"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          onClick={() => handleDeleteTransaction(t.id)}
                          title="Delete Payment"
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

      {/* Edit Transaction Modal */}
      {editingTx && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSaveTxEdit}
            className="bg-white rounded-xl p-6 max-w-md w-full space-y-4 shadow-xl"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-lg">Edit Payment & Proof</h3>
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="text-gray-400 hover:text-black"
              >
                <X size={18} />
              </button>
            </div>
            <input
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder="Title"
              className="w-full border rounded-lg p-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                type="number"
                step="0.01"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                placeholder="Amount"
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
            <div className="grid grid-cols-2 gap-3">
              <select
                value={editCategory}
                onChange={(e) =>
                  handleCategoryDropdownChange(e.target.value, 'edit')
                }
                className="border rounded-lg p-2 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                <option value="__add_new__">+ Add new category...</option>
              </select>
              <select
                value={editStatus}
                onChange={(e) =>
                  setEditStatus(e.target.value as 'paid' | 'pending')
                }
                className="border rounded-lg p-2 text-sm"
              >
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">
                {editingTx.receipt_url
                  ? 'Replace Receipt (Optional)'
                  : 'Attach Receipt / Proof of Payment'}
              </label>
              <input
                type="file"
                accept="image/*,.pdf"
                onChange={(e) =>
                  setEditFile(
                    e.target.files && e.target.files.length > 0
                      ? e.target.files[0]
                      : null
                  )
                }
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

      {/* Edit Recurring Rule Modal */}
      {editingRule && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSaveRuleEdit}
            className="bg-white rounded-xl p-6 max-w-md w-full space-y-4 shadow-xl"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-lg">Edit Monthly Template</h3>
              <button
                type="button"
                onClick={() => setEditingRule(null)}
                className="text-gray-400 hover:text-black"
              >
                <X size={18} />
              </button>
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
            <select
              value={editRuleCategory}
              onChange={(e) => setEditRuleCategory(e.target.value)}
              className="w-full border rounded-lg p-2 text-sm"
            >
              {categories
                .filter((c) => c.type === 'fixed')
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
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
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add New Category Modal */}
      {showNewCatModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleCreateCategory}
            className="bg-white rounded-xl p-6 max-w-sm w-full space-y-4 shadow-xl"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-lg">Add New Category</h3>
              <button
                type="button"
                onClick={() => setShowNewCatModal(false)}
                className="text-gray-400 hover:text-black"
              >
                <X size={18} />
              </button>
            </div>
            <input
              required
              placeholder="Category Name (e.g., Groceries, Gym)"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              className="w-full border rounded-lg p-2 text-sm"
            />
            <select
              value={newCatType}
              onChange={(e) =>
                setNewCatType(e.target.value as 'fixed' | 'variable')
              }
              className="w-full border rounded-lg p-2 text-sm"
            >
              <option value="variable">Variable (One-off / Everyday)</option>
              <option value="fixed">Fixed (Monthly Recurring)</option>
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
    </div>
  );
}
