// src/lib/messages-pdf.js
// Confidential PDF report of contact messages, built in the browser.
// Each message has a summary row (date, subject, name, status, handled),
// followed by a full-width block containing the complete message text.
// Email and phone are deliberately left out of the report.

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const STATUS_LABELS = {
  new: 'New',
  in_progress: 'In progress',
  replied: 'Replied',
  closed: 'Closed',
};

const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString('en-GB') : '-';

// Standard PDF fonts only cover basic Latin characters. Swap common
// typographic characters for plain equivalents, and replace anything else
// that would print as garbage with "?".
function toPdfText(value) {
  if (value === null || value === undefined) return '-';
  return String(value)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\r\n?/g, '\n')
    .split('')
    .map((ch) => (ch === '\n' || (ch >= ' ' && ch <= '\u00FF') ? ch : '?'))
    .join('');
}

export function exportMessagesPdf(messages, { statusFilter = 'all' } = {}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  // Header
  doc.setFontSize(14);
  doc.setTextColor(134, 15, 15);
  doc.text("St. Paul's Mission Hospital", 40, 40);

  doc.setFontSize(11);
  doc.setTextColor(28, 28, 30);
  doc.text('Contact messages report', 40, 58);

  doc.setFontSize(9);
  doc.setTextColor(107, 114, 128);
  doc.text(
    `Generated ${new Date().toLocaleString('en-GB')}  |  Status filter: ${
      statusFilter === 'all'
        ? 'All'
        : (STATUS_LABELS[statusFilter] ?? statusFilter)
    }  |  Records: ${messages.length}`,
    40,
    74,
  );
  doc.setTextColor(134, 15, 15);
  doc.text(
    'CONFIDENTIAL: contains personal information. Handle under the Kenya Data Protection Act (2019).',
    40,
    88,
  );

  // Each message: summary row, then a full-width block with the complete text
  const body = [];
  messages.forEach((m, index) => {
    body.push([
      fmtDate(m.created_at),
      toPdfText(m.subject),
      toPdfText(m.full_name),
      STATUS_LABELS[m.status || 'new'] ?? toPdfText(m.status),
      fmtDate(m.handled_at),
    ]);
    body.push([
      {
        content: `Message ${index + 1}:\n${toPdfText(m.message)}`,
        colSpan: 5,
        styles: {
          fontSize: 8.5,
          cellPadding: { top: 6, right: 10, bottom: 10, left: 10 },
          fillColor: [249, 246, 242],
          textColor: [28, 28, 30],
          halign: 'left',
          valign: 'top',
        },
      },
    ]);
  });

  autoTable(doc, {
    startY: 102,
    head: [['Received', 'Subject', 'Name', 'Status', 'Handled']],
    body,
    styles: {
      fontSize: 8,
      cellPadding: 4,
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: { fillColor: [134, 15, 15], textColor: 255 },
    columnStyles: {
      0: { cellWidth: 70 },
      1: { cellWidth: 200 },
      2: { cellWidth: 170 },
      3: { cellWidth: 90 },
      4: { cellWidth: 80 },
    },
    margin: { left: 40, right: 40, bottom: 40 },
  });

  // Footer with page numbers on every page
  const pages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(107, 114, 128);
    doc.text(
      `Page ${i} of ${pages}`,
      doc.internal.pageSize.getWidth() - 40,
      doc.internal.pageSize.getHeight() - 20,
      {
        align: 'right',
      },
    );
  }

  doc.save(`contact-messages-${new Date().toISOString().split('T')[0]}.pdf`);
}
