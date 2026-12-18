'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Account } from '@/types/expense';
import { CreditCard, Landmark, Plus, Pencil, Trash2, ChevronDown, ChevronRight } from 'lucide-react';

type Props = {
  accounts: Account[];
  loanPrincipalPaid: number;
  loanInterestPaid: number;
  onRefresh: () => Promise<void>;
};

export default function AccountsSection({
  accounts,
  loanPrincipalPaid,
  loanInterestPaid,
  onRefresh,
}: Props) {
  const [isOpen, setIsOpen] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<'loan' | 'credit_card'>('credit_card');
  const [balance, setBalance] = useState('');
  const [limit, setLimit] = useState('');
  const [apr, setApr] = useState('');

  const [editing, setEditing] = useState<Account | null>(null);
  const [editName, setEditName] = useState('');
  const [editBalance, setEditBalance] = useState('');
  const [editLimit, setEditLimit] = useState('');
  const [editApr, setEditApr] = useState('');

  const totalLoanBalance = accounts
    .filter((a) => a.type === 'loan')
    .reduce((sum, a) => sum + Number(a.current_balance || 0), 0);

  const totalCreditCardBalance = accounts
    .filter((a) => a.type === 'credit_card')
    .reduce((sum, a) => sum + Number(a.current_balance || 0), 0);

  const totalCombinedDebt = totalLoanBalance + totalCreditCardBalance;

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from('accounts').insert({
      name,
      type,
      current_balance: parseFloat(balance) || 0,
      credit_limit: type === 'credit_card' && limit ? parseFloat(limit) : null,
      interest_rate: apr ? parseFloat(apr) : 0,
    });
    if (error) {
      alert(error.message);
      return;
    }
    setName('');
    setBalance('');
    setLimit('');
    setApr('');
    setShowAdd(false);
    await onRefresh();
  }

  function startEdit(acc: Account) {
    setEditing(acc);
    setEditName(acc.name);
    setEditBalance(String(acc.current_balance));
    setEditLimit(acc.credit_limit ? String(acc.credit_limit) : '');
    setEditApr(acc.interest_rate ? String(acc.interest_rate) : '');
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const { error } = await supabase
      .from('accounts')
      .update({
        name: editName,
        current_balance: parseFloat(editBalance) || 0,
        credit_limit: editing.type === 'credit_card' && editLimit ? parseFloat(editLimit) : null,
        interest_rate: editApr ? parseFloat(editApr) : 0,
      })
      .eq('id', editing.id);

    if (error) {
      alert(error.message);
      return;
    }
    setEditing(null);
    await onRefresh();
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this loan/card account? Existing transactions will remain.')) return;
    await supabase.from('accounts').delete().eq('id', id);
    await onRefresh();
  }

  return (
    <div className="bg-white p-5 rounded-xl shadow-sm border space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-2 text-left group"
        >
          {isOpen ? (
            <ChevronDown size={18} className="text-gray-500 group-hover:text-black" />
          ) : (
            <ChevronRight size={18} className="text-gray-500 group-hover:text-black" />
          )}
          <div>
            <h2 className="font-semibold text-lg flex items-center gap-2">
              Loans &amp; Credit Cards
              {!isOpen && (
                <span className="text-xs font-normal text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
                  Total Debt: ${totalCombinedDebt.toFixed(2)}
                </span>
              )}
            </h2>
            <p className="text-xs text-gray-500">
              {isOpen
                ? 'Loan payments reduce balance by Principal paid; card purchases add and card payments subtract'
                : 'Click to expand balances, principal/interest paid, and accounts'}
            </p>
          </div>
        </button>

        {isOpen && (
          <button
            type="button"
            onClick={() => setShowAdd(!showAdd)}
            className="inline-flex items-center gap-1 text-xs bg-black text-white px-3 py-1.5 rounded-lg font-medium hover:bg-gray-800"
          >
            <Plus size={14} /> {showAdd ? 'Close' : 'Add Loan / Card'}
          </button>
        )}
      </div>

      {isOpen && (
        <>
          {/* Debt & Loan Breakdown Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3">
              <div className="text-xs text-emerald-800 font-medium">Total Loans Remaining</div>
              <div className="text-lg font-bold text-emerald-950">${totalLoanBalance.toFixed(2)}</div>
            </div>
            <div className="bg-purple-50/70 border border-purple-200 rounded-lg p-3">
              <div className="text-xs text-purple-800 font-medium">Total Credit Card Debt</div>
              <div className="text-lg font-bold text-purple-950">${totalCreditCardBalance.toFixed(2)}</div>
            </div>
            <div className="bg-gray-100 border border-gray-200 rounded-lg p-3">
              <div className="text-xs text-gray-700 font-medium">Total Combined Debt</div>
              <div className="text-lg font-bold text-gray-900">${totalCombinedDebt.toFixed(2)}</div>
            </div>
            <div className="bg-teal-50/70 border border-teal-200 rounded-lg p-3">
              <div className="text-xs text-teal-800 font-medium">Loan Principal Paid</div>
              <div className="text-lg font-bold text-teal-950">${loanPrincipalPaid.toFixed(2)}</div>
            </div>
            <div className="bg-rose-50/70 border border-rose-200 rounded-lg p-3">
              <div className="text-xs text-rose-800 font-medium">Loan Interest Paid</div>
              <div className="text-lg font-bold text-rose-950">${loanInterestPaid.toFixed(2)}</div>
            </div>
          </div>

          {showAdd && (
            <form onSubmit={handleAdd} className="grid sm:grid-cols-6 gap-3 bg-gray-50 p-3 rounded-lg border">
              <select
                value={type}
                onChange={(e) => setType(e.target.value as 'loan' | 'credit_card')}
                className="border rounded-lg p-2 text-sm bg-white"
              >
                <option value="credit_card">Credit Card</option>
                <option value="loan">Loan</option>
              </select>
              <input
                required
                placeholder="Name (e.g., Auto Loan, Chase)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="border rounded-lg p-2 text-sm bg-white"
              />
              <input
                required
                type="number"
                step="0.01"
                placeholder="Current Balance ($)"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                className="border rounded-lg p-2 text-sm bg-white"
              />
              <input
                type="number"
                step="0.001"
                placeholder="APR % (Optional)"
                value={apr}
                onChange={(e) => setApr(e.target.value)}
                className="border rounded-lg p-2 text-sm bg-white"
              />
              {type === 'credit_card' ? (
                <input
                  type="number"
                  step="0.01"
                  placeholder="Credit Limit ($)"
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
                  className="border rounded-lg p-2 text-sm bg-white"
                />
              ) : (
                <div className="hidden sm:block" />
              )}
              <button type="submit" className="bg-blue-600 text-white rounded-lg p-2 text-sm font-medium hover:bg-blue-700">
                Save Account
              </button>
            </form>
          )}

          {accounts.length === 0 ? (
            <p className="text-xs text-gray-400">No loans or credit cards added yet. Click &quot;Add Loan / Card&quot; to track remaining balances.</p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {accounts.map((acc) => {
                const pct =
                  acc.type === 'credit_card' && acc.credit_limit && acc.credit_limit > 0
                    ? Math.min(100, Math.round((Number(acc.current_balance) / Number(acc.credit_limit)) * 100))
                    : null;

                return (
                  <div key={acc.id} className="border rounded-xl p-4 flex flex-col justify-between bg-gray-50/50">
                    <div className="flex justify-between items-start">
                      <div className="flex items-center gap-2">
                        {acc.type === 'credit_card' ? (
                          <CreditCard size={16} className="text-purple-600" />
                        ) : (
                          <Landmark size={16} className="text-emerald-600" />
                        )}
                        <div>
                          <div className="font-semibold text-sm">{acc.name}</div>
                          <div className="text-[11px] uppercase tracking-wide text-gray-400">
                            {acc.type === 'credit_card' ? 'Credit Card' : 'Loan'}
                            {acc.interest_rate ? ` • ${Number(acc.interest_rate)}% APR` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => startEdit(acc)} title="Edit Account" className="text-gray-500 hover:text-black">
                          <Pencil size={13} />
                        </button>
                        <button onClick={() => handleDelete(acc.id)} title="Delete" className="text-gray-400 hover:text-red-600">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3">
                      <div className="text-xs text-gray-500">Remaining Principal / Balance</div>
                      <div className="text-xl font-bold">${Number(acc.current_balance).toFixed(2)}</div>
                      {pct !== null && (
                        <div className="mt-2">
                          <div className="flex justify-between text-[11px] text-gray-500 mb-1">
                            <span>Utilization: {pct}%</span>
                            <span>Limit: ${Number(acc.credit_limit).toFixed(0)}</span>
                          </div>
                          <div className="w-full bg-gray-200 h-1.5 rounded-full overflow-hidden">
                            <div className="bg-purple-600 h-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {editing && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleSaveEdit} className="bg-white rounded-xl p-6 max-w-sm w-full space-y-4 shadow-xl">
            <h3 className="font-bold text-lg">Edit {editing.name}</h3>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Account Name</label>
              <input required value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full border rounded-lg p-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Remaining Balance ($)</label>
              <input required type="number" step="0.01" value={editBalance} onChange={(e) => setEditBalance(e.target.value)} className="w-full border rounded-lg p-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Interest Rate / APR (%)</label>
              <input type="number" step="0.001" value={editApr} onChange={(e) => setEditApr(e.target.value)} className="w-full border rounded-lg p-2 text-sm" />
            </div>
            {editing.type === 'credit_card' && (
              <div>
                <label className="block text-xs text-gray-500 mb-1">Credit Limit ($)</label>
                <input type="number" step="0.01" value={editLimit} onChange={(e) => setEditLimit(e.target.value)} className="w-full border rounded-lg p-2 text-sm" />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-sm border rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-sm bg-black text-white rounded-lg">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
