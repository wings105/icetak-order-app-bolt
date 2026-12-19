import './order-notifications.css';

// Both checkout views already post their own notify_whatsapp field. Keep the
// original input and submit handler, including their scheduling and retry checks.
const scopeMs = 'Ini termasuk pengesahan, bayaran, semakan reka bentuk, pengeluaran, pengambilan, penghantaran dan sebarang perubahan pesanan.';
const scopeEn = 'This includes confirmation, payment, design review, production, pickup, delivery, tracking and any changes to your order.';

// Only carry a refusal through edits to this checkout. Never store a grant
// in the browser or override an unchecked input when a dialog is rebuilt.
let muted = false;

function describeTerms(dialog: HTMLElement) {
  const heading = dialog.querySelector('h2');
  if (heading?.textContent !== 'Terma & Notis Privasi' || dialog.querySelector('.order-notice-terms')) return;
  const note = document.createElement('section');
  note.className = 'order-notice-terms';
  note.innerHTML = `<h3>Notifikasi pesanan</h3>
    <p>Apabila anda mengesahkan pesanan, anda bersetuju menerima semua kemas kini daripada DecoCake.my (iCetak Trading) bagi pesanan ini melalui chat atau WhatsApp jika dipilih.</p>
    <p>${scopeMs} Kami gunakan maklumat hubungan yang anda berikan untuk urusan ini sahaja. Anda boleh matikan WhatsApp sebelum mengesahkan pesanan atau minta kami berhenti melalui chat. Tiada promosi.</p>
    <div lang="en"><h3>Order notifications</h3>
    <p>By placing your order, you agree to all updates from DecoCake.my (iCetak Trading) for this order via chat or WhatsApp if selected.</p>
    <p>${scopeEn} We use the contact details you provide for this purpose only. Turn off WhatsApp before placing the order or ask us to stop via chat at any time. No promotions.</p></div>`;
  dialog.querySelector('button.confirm')?.before(note);
}

function describeChoice(input: HTMLInputElement) {
  const label = input.closest('label');
  const copy = label?.querySelector('span');
  const button = label?.parentElement?.querySelector<HTMLButtonElement>('#confirmPlaceOrder,[data-ca-confirm-checkout]');
  if (!label || !copy || !button || button.disabled) return;
  if (!label.classList.contains('order-notice')) {
    if (muted) input.checked = false;
    label.classList.add('order-notice');
    input.addEventListener('change', () => {
      muted = !input.checked;
      describeChoice(input);
    });
  }
  const on = input.checked;
  // Keep the action in sync after an unsuccessful checkout restores its label.
  const action = on ? 'Sahkan pesanan & terima WhatsApp' : 'Sahkan pesanan tanpa WhatsApp';
  if (button.textContent !== action) button.textContent = action;
  if (copy.dataset.notifications === String(on)) return;
  copy.dataset.notifications = String(on);
  copy.innerHTML = on
    ? `<b>Notifikasi WhatsApp</b>
       <small>Dengan mengesahkan pesanan, anda bersetuju menerima semua notifikasi pesanan ini daripada DecoCake.my melalui WhatsApp atau chat, termasuk bayaran, semakan reka bentuk dan penghantaran.</small>
       <small lang="en">By placing this order, you agree to receive all updates for it from DecoCake.my via WhatsApp or chat, including payment, design review and delivery.</small>`
    : `<b>Notifikasi WhatsApp dimatikan</b>
       <small>Anda boleh teruskan tanpa WhatsApp. Semak status di halaman pesanan.</small>
       <small lang="en">WhatsApp is off. You can still place your order and check its status on the order page.</small>`;
}

export function enhanceOrderNotifications() {
  const terms = document.querySelector<HTMLElement>('main.checkout .consent #terms');
  if (!terms) {
    muted = false;
    return;
  }
  if (!terms.parentElement?.querySelector('.order-notice-summary')) {
    const summary = document.createElement('span');
    summary.className = 'order-notice-summary';
    summary.textContent = 'DecoCake.my akan mengemas kini status pesanan melalui WhatsApp atau chat. Anda boleh matikan WhatsApp sebelum mengesahkan pesanan.';
    terms.parentElement?.prepend(summary);
  }
  document.querySelectorAll<HTMLElement>('.modal-wrap > .modal').forEach(describeTerms);
  document.querySelectorAll<HTMLInputElement>(
    '.modal .whatsapp-consent #notifyWhatsapp, .ca-dialog .ca-notify [data-ca-notify]'
  ).forEach(describeChoice);
}
