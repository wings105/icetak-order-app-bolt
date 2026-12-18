type RecordValue = Record<string, unknown>;

const endpoint = 'https://icetak-mcp.msg-ebye.workers.dev/developer/mcp';
const clients = ['Roi Plus', 'Dots Business', 'Claude', 'Codex', 'ChatGPT Work'];
const pilotScope = 'module:roadmap';

// Preparing this form never enrolls an agent, creates a secret or calls a provider.
export function developerQuickStart() {
  return `<section class="eng-start" aria-label="Sambungan developer">
    <strong>Sambung satu agent</strong>
    <p>Pilih klien untuk isi borang. Skop permulaan membolehkan agent membaca Roadmap awam dan menyelaras tugas engineering selama sehari. Agent perlu baca SOP asal melalui Drive sendiri.</p>
    <div class="eng-options">${clients.map(label =>
      `<button class="rm-cancel" type="button" data-mgr-preset="${label}">${label}</button>`
    ).join('')}</div>
    <p>Semak nama, skop dan tempoh sebelum daftar. Tambah fail khusus hanya untuk kerja yang diluluskan. Setiap sambungan perlu token sendiri.</p>
    <div class="eng-server"><code>${endpoint}</code><button type="button" class="rm-cancel" data-mgr-endpoint>Salin alamat MCP</button></div>
    <ol>
      <li>Gunakan sambungan HTTP dengan OAuth dalam klien yang menyokongnya.</li>
      <li>Masukkan token sekali sahaja di borang kebenaran iCetak. Untuk klien Bearer, gunakan stor rahsia klien.</li>
      <li>Jalankan <code>dev_bootstrap</code> dan padankan ID agent dengan rekod pendaftaran. Semak kaedah SOP sebelum memulakan tugas.</li>
    </ol>
    <p aria-live="polite" data-mgr-setup-status></p>
  </section>`;
}

export function prepareDeveloper(form: HTMLFormElement, label: string) {
  if (!clients.includes(label)) return false;
  const fields = new FormData(form);
  const hasDraft = ['label', 'resources'].some(k => String(fields.get(k) ?? '').trim()) ||
    fields.get('days') !== '1' || fields.has('developer') || fields.get('sop') !== 'module:sop';
  if (hasDraft && !window.confirm('Ganti isi borang dengan tetapan permulaan ' + label + '?')) return false;
  form.querySelector<HTMLInputElement>('[name=label]')!.value = label;
  form.querySelector<HTMLTextAreaElement>('[name=resources]')!.value = pilotScope;
  form.querySelector<HTMLInputElement>('[name=days]')!.value = '1';
  form.querySelector<HTMLInputElement>('[name=developer]')!.checked = true;
  form.querySelector<HTMLSelectElement>('[name=sop]')!.value = 'module:sop-attest';
  return true;
}

export async function copyDeveloperEndpoint() {
  await navigator.clipboard.writeText(endpoint);
}
const labels = new Map([
  ['dev_verify', 'Laporan ujian agent'],
  ['dev_release', 'Menunggu semakan release'],
  ['dev_checkout', 'Check-out'],
  ['dev_handoff', 'Permintaan serahan'],
  ['dev_prepare_change', 'Cadangan perubahan'],
  ['dev_record_lesson', 'Langkah pencegahan'],
]);

export function developerEnrollment() {
  return `<fieldset class="eng-developer">
    <legend>Developer MCP</legend>
    <label><input type="checkbox" name="developer"> Aktifkan tool developer untuk agent ini</label>
    <p>Masukkan skop kerja yang diperlukan sahaja. Daftar satu identiti bagi setiap sambungan.</p>
    <label>Kaedah baca SOP<select name="sop">
      <option value="module:sop">Google Drive melalui pelayan (perlu konfigurasi)</option>
      <option value="module:sop-attest">Agent baca sendiri dan rekod versi (tiada semakan release)</option>
    </select></label>
    <details><summary>Cara sambung</summary>
      <p>Gunakan alamat ini untuk klien MCP melalui HTTP. Pilih OAuth atau simpan token dalam tetapan rahsia klien.</p>
      <code>${endpoint}</code>
      <p>Mulakan dengan dev_bootstrap. Semak identiti dan sumber SOP sebelum check-in.</p>
    </details>
  </fieldset>`;
}

export function developerGrants(form: FormData, keys: string[]) {
  const reserved = ['module:developer-mcp','module:sop','module:sop-attest'];
  if (keys.some(key => reserved.includes(key))) throw Error('Gunakan pilihan Developer MCP untuk akses ini.');
  if (!form.has('developer')) return keys;
  const sop = String(form.get('sop'));
  if (sop !== 'module:sop' && sop !== 'module:sop-attest') throw Error('Pilih kaedah SOP.');
  return [...keys, 'module:developer-mcp', sop];
}

export function showActivity(host: HTMLElement, rows: RecordValue[]) {
  host.replaceChildren();
  if (!rows.length) {
    host.textContent = 'Belum ada aktiviti Developer MCP.';
    return;
  }
  const value = (v: unknown) => Array.isArray(v) ? v.join(' · ') : String(v ?? '');
  for (const r of rows) {
    const card = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = [labels.get(value(r.action)) ?? 'Rekod', r.label, r.title].map(value).join(' · ');
    card.append(summary);
    const time = new Date(value(r.created_at)).toLocaleString('ms-MY', {timeZone:'Asia/Kuala_Lumpur'});
    const fields: [string,unknown][] = [
      ['Masa MYT', time], ['Status task sekarang', r.status], ['Task', r.task_id], ['ID agent',r.agent_id], ['Diambil operator',r.claimed_at], ['Permintaan', r.request_id],
      ['Tindakan', r.operation], ['Skop', r.resource], ['Branch',r.branch], ['SHA-256',r.digest],
      ['Commit', r.commit_sha], ['PR',r.pr], ['Semakan CI',r.ci], ['Ringkasan', r.summary],
      ['Bukti',r.evidence], ['Pemulihan',r.rollback], ['Penerima dicadang',r.recipient],
      ['Pencegahan',r.prevention], ['Seterusnya',r.next_action],
    ];
    for (const [name,data] of fields) {
      if (!value(data)) continue;
      const line = document.createElement('div');
      const label = document.createElement('strong');
      label.textContent = name;
      const content = document.createElement('span');
      content.textContent = value(data);
      line.append(label,content);
      card.append(line);
    }
    host.append(card);
  }
}
