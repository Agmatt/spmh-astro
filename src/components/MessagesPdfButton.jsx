// src/components/MessagesPdfButton.jsx
// Exports the messages currently on screen (after search and status filters).

import { exportMessagesPdf } from '../lib/messages-pdf';

export default function MessagesPdfButton({ messages, statusFilter = 'all' }) {
  function handleClick() {
    if (!messages.length) {
      alert('No messages to export');
      return;
    }
    exportMessagesPdf(messages, { statusFilter });
  }

  return (
    <button
      type='button'
      onClick={handleClick}
      className='w-full px-4 py-2 rounded-lg text-sm font-semibold transition-opacity hover:opacity-90'
      style={{ background: '#860f0f', color: '#fff' }}>
      Download PDF
    </button>
  );
}
