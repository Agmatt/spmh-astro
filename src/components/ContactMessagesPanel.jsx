// src/components/ContactMessagesPanel.jsx
// "Messages" tab of the appointments dashboard. Reads contact_messages through
// the cookie-based client, so RLS applies: staff and super admins only.

import { useState, useEffect, useMemo } from 'react';
import { getAppointmentsBrowserSupabase } from '../lib/appointments-supabase-browser';
import MessagesPdfButton from './MessagesPdfButton';

const supabase = getAppointmentsBrowserSupabase();

const STATUSES = [
  { value: 'new', label: 'New' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'replied', label: 'Replied' },
  { value: 'closed', label: 'Closed' },
];

const STATUS_STYLE = {
  new: { background: '#dbeafe', color: '#1e40af' },
  in_progress: { background: '#fef3c7', color: '#92400e' },
  replied: { background: '#d1fae5', color: '#065f46' },
  closed: { background: '#f3f4f6', color: '#374151' },
};

const C = {
  dark: '#1c1c1e',
  red: '#860f0f',
  redBg: '#fef2f2',
  border: '#ece8e1',
  muted: '#6b7280',
  mutedL: '#9ca3af',
};

export default function ContactMessagesPanel({ userId, role }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [saving, setSaving] = useState(false);

  const isSuperAdmin = role === 'appointments_super_admin';

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    setError('');
    const { data, error } = await supabase
      .from('contact_messages')
      .select(
        'id, full_name, email, phone, subject, message, status, created_at, handled_at, handled_by',
      )
      .order('created_at', { ascending: false })
      .limit(300);
    if (error) setError(`Failed to load messages: ${error.message}`);
    else setMessages(data || []);
    setLoading(false);
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return messages.filter((m) => {
      if (statusFilter !== 'all' && (m.status || 'new') !== statusFilter)
        return false;
      if (!q) return true;
      return [m.full_name, m.email, m.subject, m.message].some((v) =>
        (v || '').toLowerCase().includes(q),
      );
    });
  }, [messages, statusFilter, search]);

  async function setStatus(m, status) {
    setSaving(true);
    setError('');
    const patch = { status };
    if (status === 'replied' || status === 'closed') {
      patch.handled_at = new Date().toISOString();
      patch.handled_by = userId;
    }
    const { error } = await supabase
      .from('contact_messages')
      .update(patch)
      .eq('id', m.id);
    if (error) setError(`Could not update status: ${error.message}`);
    else {
      setMessages((prev) =>
        prev.map((x) => (x.id === m.id ? { ...x, ...patch } : x)),
      );
      setSelected((s) => (s && s.id === m.id ? { ...s, ...patch } : s));
    }
    setSaving(false);
  }

  async function deleteMessage(m) {
    if (
      !confirm(`Delete the message from ${m.full_name}? This cannot be undone.`)
    )
      return;
    const { error } = await supabase
      .from('contact_messages')
      .delete()
      .eq('id', m.id);
    if (error) setError(`Could not delete message: ${error.message}`);
    else {
      setMessages((prev) => prev.filter((x) => x.id !== m.id));
      setSelected(null);
    }
  }

  const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB') : '—');

  const input = 'w-full px-3 py-2 rounded-lg border text-sm outline-none';

  return (
    <div className='space-y-4'>
      {error && (
        <div
          className='p-3 rounded-lg text-sm'
          style={{
            background: C.redBg,
            color: '#b91c1c',
            border: '1px solid #fecaca',
          }}>
          {error}
        </div>
      )}

      <div
        className='bg-white rounded-xl border p-4 flex flex-col sm:flex-row gap-3 sm:items-end'
        style={{ borderColor: C.border }}>
        <div className='flex-1'>
          <label
            className='block text-xs font-medium mb-1.5'
            style={{ color: C.dark }}>
            Search
          </label>
          <input
            className='w-full px-3 py-2 rounded-lg border text-sm outline-none'
            style={{ borderColor: C.border, color: C.dark }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder='Name, email, subject or message...'
          />
        </div>

        <div className='sm:w-56'>
          <label
            className='block text-xs font-medium mb-1.5'
            style={{ color: C.dark }}>
            Status
          </label>
          <select
            className='w-full px-3 py-2 rounded-lg border text-sm outline-none'
            style={{ borderColor: C.border, color: C.dark }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}>
            <option value='all'>All statuses</option>
            {STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className='sm:w-44'>
          <MessagesPdfButton messages={filtered} statusFilter={statusFilter} />
        </div>
      </div>

      <div
        className='bg-white rounded-xl border overflow-hidden'
        style={{ borderColor: C.border }}>
        <div className='overflow-x-auto'>
          <table className='w-full text-sm'>
            <thead
              style={{
                background: '#f9f6f2',
                borderBottom: `1px solid ${C.border}`,
              }}>
              <tr>
                {['Received', 'From', 'Subject', 'Status', ''].map((h) => (
                  <th
                    key={h}
                    className='px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide'
                    style={{ color: C.red }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={5}
                    className='px-6 py-10 text-center'
                    style={{ color: C.mutedL }}>
                    Loading…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className='px-6 py-10 text-center'
                    style={{ color: C.mutedL }}>
                    No messages found
                  </td>
                </tr>
              ) : (
                filtered.map((m) => (
                  <tr
                    key={m.id}
                    className='border-b cursor-pointer hover:bg-red-50/40'
                    style={{ borderColor: '#f3f4f6' }}
                    onClick={() => setSelected(m)}>
                    <td
                      className='px-4 py-3 whitespace-nowrap text-xs'
                      style={{ color: C.muted }}>
                      {when(m.created_at)}
                    </td>
                    <td className='px-4 py-3'>
                      <p className='font-semibold' style={{ color: C.dark }}>
                        {m.full_name}
                      </p>
                      <p className='text-xs' style={{ color: C.muted }}>
                        {m.email}
                      </p>
                    </td>
                    <td className='px-4 py-3' style={{ color: C.muted }}>
                      {m.subject}
                    </td>
                    <td className='px-4 py-3'>
                      <span
                        className='px-2.5 py-1 rounded-full text-xs font-semibold'
                        style={STATUS_STYLE[m.status || 'new']}>
                        {STATUSES.find((s) => s.value === (m.status || 'new'))
                          ?.label ?? m.status}
                      </span>
                    </td>
                    <td
                      className='px-4 py-3 text-xs font-semibold'
                      style={{ color: C.red }}>
                      View →
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className='text-xs' style={{ color: C.mutedL }}>
        Showing {filtered.length} of {messages.length} messages
      </p>

      {selected && (
        <div
          className='fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50'
          onClick={() => setSelected(null)}>
          <div
            className='bg-white rounded-xl shadow-lg max-w-lg w-full max-h-[90vh] overflow-y-auto'
            onClick={(e) => e.stopPropagation()}>
            <div
              className='sticky top-0 bg-white border-b p-4 flex items-center justify-between'
              style={{ borderColor: C.border }}>
              <h3 className='text-lg font-bold' style={{ color: C.dark }}>
                Message
              </h3>
              <button
                onClick={() => setSelected(null)}
                style={{ color: C.muted }}>
                ✕
              </button>
            </div>

            <div className='p-6 space-y-4'>
              <div className='text-sm space-y-1' style={{ color: C.dark }}>
                <p>
                  <span className='font-semibold'>From:</span>{' '}
                  {selected.full_name}
                </p>
                <p>
                  <span className='font-semibold'>Email:</span>{' '}
                  <a
                    className='text-blue-600 hover:underline break-all'
                    href={`mailto:${selected.email}`}>
                    {selected.email}
                  </a>
                </p>
                <p>
                  <span className='font-semibold'>Phone:</span>{' '}
                  {selected.phone || '—'}
                </p>
                <p>
                  <span className='font-semibold'>Subject:</span>{' '}
                  {selected.subject}
                </p>
                <p>
                  <span className='font-semibold'>Received:</span>{' '}
                  {when(selected.created_at)}
                </p>
                {selected.handled_at && (
                  <p>
                    <span className='font-semibold'>Handled:</span>{' '}
                    {when(selected.handled_at)}
                  </p>
                )}
              </div>

              <div
                className='border-l-4 pl-4 py-2'
                style={{ borderColor: C.red, background: '#f8fafc' }}>
                <p
                  className='text-sm whitespace-pre-wrap'
                  style={{ color: C.dark }}>
                  {selected.message}
                </p>
              </div>

              <div>
                <label
                  className='block text-xs font-medium mb-1.5'
                  style={{ color: C.dark }}>
                  Status
                </label>
                <select
                  className={input}
                  style={{ borderColor: C.border, color: C.dark }}
                  value={selected.status || 'new'}
                  disabled={saving}
                  onChange={(e) => setStatus(selected, e.target.value)}>
                  {STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div
              className='border-t p-4 flex flex-wrap gap-2 justify-between'
              style={{ borderColor: C.border }}>
              {selected.email ? (
                <a
                  href={`mailto:${selected.email}?subject=${encodeURIComponent(`Re: ${selected.subject}`)}`}
                  className='px-4 py-2 rounded-lg text-white text-sm font-medium'
                  style={{ background: C.red }}>
                  Reply by email
                </a>
              ) : (
                <span className='text-xs' style={{ color: C.muted }}>
                  No email address given
                </span>
              )}
              {isSuperAdmin && (
                <button
                  onClick={() => deleteMessage(selected)}
                  className='px-4 py-2 rounded-lg text-sm font-medium'
                  style={{ color: '#dc2626' }}>
                  Delete message
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
