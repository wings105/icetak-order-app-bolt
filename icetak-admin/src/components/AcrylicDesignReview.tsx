import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClipboardEvent, FormEvent } from 'react';
import AcrylicCustomerReview, { ApprovedBadge, reviewRequest, type ReviewCard } from './AcrylicCustomerReview';
import { AcrylicViewer, type StudioInfo } from './AcrylicViewer';
import { IconSearch, IconEdit, IconCheck, IconX, IconPlus, IconChevronRight } from './Icons';
import { CopyValue } from './TaskPanelControls';
import AcrylicTaskComments from './AcrylicTaskComments';
import ProductionTaskActions from './ProductionTaskActions';
import { dueDateMatches, dueFilters, type DueFilter } from '../lib/acrylicDueDates';
import { localDay } from '../lib/taskDashboard';

type Action = {
  id: string;
  operation: 'edit' | 'approve' | 'manual';
  state: 'queued' | 'running' | 'succeeded' | 'failed';
  error?: string;
  release_started?: boolean;
  attachment_id?: string;
};
type Task = {
  task_id: string;
  status?: string;
  title: string;
  order_reference: string;
  due_at: string | null;
  updated_at: string;
  image_url: string;
  original_url: string;
  operation?: Action['operation'];
  state?: Action['state'];
};
type Version = { id: string | null; note: string | null; created_at: string | null };
type Detail = {
  selected: string | null;
  viewed: string | null;
  versions: Version[];
  image_url: string;
  original_url: string;
  updated_at: string;
  source_attachment_id: string | null;
  action: Action | null;
};
type WorkspaceStage = 'design' | 'review' | 'production' | 'all';
const workspaceStages = [
  ['design', 'Kerja design'],
  ['review', 'Review customer'],
  ['production', 'Sedia cut'],
  ['all', 'Semua task'],
] as const;
function taskStage(status: string | undefined): Exclude<WorkspaceStage, 'all'> {
  if (status === 'review') return 'review';
  if (status === 'cake topper - printing') return 'production';
  return 'design';
}
const loginLink = '/?admin=v2&view=acrylic-production&aiReview=1';
const fileTypes = ['image/png', 'image/jpeg', 'image/webp'];
const productionNoteSnippets = ['#nota cut seperti size ni', '#nota adjust ikut size dia order.'];
const maxNoteLength = 3000;
const pendingLabels = {
  approve: 'Menunggu pengesahan ClickUp untuk masuk printing…',
  edit: 'OpenAI sedang siapkan versi baharu…',
  manual: 'Menyimpan design manual dan mengesahkan preview…',
};
const dueTime = new Intl.DateTimeFormat('en-MY', {
  timeZone: 'Asia/Kuala_Lumpur',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
function dueLabel(value: string | null) {
  const date = value ? Date.parse(value) : NaN;
  return Number.isFinite(date) ? dueTime.format(date) : 'Tiada due date';
}

async function api(body: Record<string, unknown> | FormData) {
  const { supabase } = await import('../lib/supabase');
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw Error('LOGIN_REQUIRED');
  const { data, error } = await supabase.functions.invoke('acrylic-design-review', { body });
  if (error) {
    const response = (error as { context?: Response }).context;
    const detail = typeof response?.json === 'function' ? await response.json().catch(() => null) : null;
    throw Error(detail?.error || 'Sambungan semakan terganggu. Cuba semula.');
  }
  if (!data?.ok) throw Error(data?.error || 'Tindakan semakan gagal.');
  return data;
}

const issues: Record<string, string> = {
  TASK_CHANGED: 'Task berubah di ClickUp. Muat semula sebelum teruskan.',
  OPENAI_PAUSED: 'Edit AI dijeda dalam OpenAI Control.',
  DAILY_LIMIT: 'Had penjanaan Acrylic hari ini telah dicapai.',
  GENERATION_UNKNOWN: 'OpenAI belum mengesahkan hasil edit. Hantar arahan baharu hanya jika mahu cuba lagi.',
  OPENAI_IMAGE_FAILED: 'OpenAI gagal menghasilkan versi baharu.',
  INVALID_GENERATED_SIZE: 'Saiz hasil AI tidak sepadan dengan design Acrylic.',
  UPLOAD_UNCONFIRMED: 'ClickUp belum mengesahkan lampiran versi ini.',
  COMMENT_UNCONFIRMED: 'ClickUp belum mengesahkan nota kelulusan.',
  MANUAL_PREVIEW_UNCONFIRMED: 'Lampiran disimpan. Sambung semakan untuk pastikan preview terkini.',
  ATTACHMENT_MISSING: 'Attachment design tiada pada task ClickUp.',
};
const pending = (action: Pick<Action, 'state'> | Task | null | undefined) =>
  action?.state === 'queued' || action?.state === 'running';

export default function AcrylicDesignReview({
  initialTask = '',
  onLock,
  onReleased,
  refreshSignal = 0,
  autoRefresh = true,
  reviewCards = {},
  onCustomerReviewChanged = onReleased,
}: {
  initialTask?: string;
  onLock: (locked: boolean) => void;
  onReleased: () => void;
  refreshSignal?: number;
  autoRefresh?: boolean;
  reviewCards?: Record<string, ReviewCard>;
  onCustomerReviewChanged?: () => void;
}) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selection, setSelection] = useState(initialTask);
  const [collapsed, setCollapsed] = useState(true);
  const [feature, filterFeature] = useState('');
  const [info, setInfo] = useState<StudioInfo | null>(null);
  const [infoError, setInfoError] = useState('');
  const [routing, setRouting] = useState(false);
  const [moving, setMoving] = useState(false);
  const [editing, setEditing] = useState(false);
  const editor = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const queue = useRef<HTMLUListElement>(null);
  const [syncTime, setSyncTime] = useState('');
  const [revision, setRevision] = useState(0);
  const [reloadInfo, setReloadInfo] = useState(0);
  const [workspaceStage, setWorkspaceStage] = useState<WorkspaceStage>(initialTask ? 'all' : 'design');
  const [query, setQuery] = useState('');
  const [statusOverrides, setStatusOverrides] = useState<Record<string, string>>({});
  const completedTasks = useRef(new Set<string>());
  const [detail, setDetail] = useState<Detail | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const [mode, setMode] = useState<Action['operation']>('approve');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 4200);
    return () => clearTimeout(timer);
  }, [message]);
  const customNote = note
    .split('\n')
    .filter((line) => !productionNoteSnippets.includes(line.trim().toLowerCase()))
    .join('\n')
    .trimEnd();
  const [reference, setReference] = useState<File | null>(null);
  const [editEnabled, setEditEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [listError, setListError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [filter, setFilter] = useState<DueFilter>('all');
  const [exactDate, setExactDate] = useState('');
  const [commentRefresh, setCommentRefresh] = useState(0);
  const [fallbackFor, setFallbackFor] = useState('');
  const [readyImage, setReadyImage] = useState('');
  const [filePreview, setFilePreview] = useState('');
  const listRun = useRef(0),
    detailRun = useRef(0),
    sending = useRef(false);
  const request = useRef<{
    id: string;
    action: string;
    note: string;
    file: File | null;
    version: string | null;
    source: string | null;
  } | null>(null);

  const loadList = useCallback(async () => {
    const run = ++listRun.current;
    try {
      const list = await api({ action: 'list' });
      if (run !== listRun.current) return;
      setTasks(list.items.filter((item: Task) => !completedTasks.current.has(item.task_id)));
      setStatusOverrides((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([id, status]) =>
            list.items.some((item: Task) => item.task_id === id && item.status !== status),
          ),
        ),
      );
      setSyncTime(
        new Date().toLocaleTimeString('en-GB', {
          timeZone: 'Asia/Kuala_Lumpur',
          hour: '2-digit',
          minute: '2-digit',
        }),
      );
      setEditEnabled(list.edit_enabled);
      setListError('');
    } catch (cause) {
      if (run === listRun.current)
        setListError(cause instanceof Error ? cause.message : 'Senarai semakan gagal dimuat.');
    } finally {
      if (run === listRun.current) setLoading(false);
    }
  }, []);
  const loadDetail = useCallback(async (taskId: string, version: string | null, replace = false) => {
    if (!taskId) return;
    const run = ++detailRun.current;
    try {
      const next: Detail = await api({ action: 'detail', task_id: taskId, version_id: version });
      if (run !== detailRun.current) return;
      setDetailError('');
      setDetail((previous) => {
        if (
          !replace &&
          previous &&
          previous.viewed === next.viewed &&
          previous.updated_at === next.updated_at &&
          previous.source_attachment_id === next.source_attachment_id &&
          (next.viewed || previous.image_url === next.image_url) &&
          previous.selected === next.selected &&
          previous.action?.state === next.action?.state &&
          previous.action?.id === next.action?.id
        )
          return previous;
        return next;
      });
    } catch (cause) {
      if (run === detailRun.current)
        setDetailError(cause instanceof Error ? cause.message : 'Versi design gagal dimuat.');
    }
  }, []);
  const refresh = useCallback(() => {
    void loadList();
    void loadDetail(selection, history, true);
    setCommentRefresh((value) => value + 1);
    setRevision((v) => v + 1);
    setFallbackFor('');
  }, [loadList, loadDetail, selection, history]);
  const refreshRef = useRef(refresh),
    lastRefresh = useRef(refreshSignal);
  refreshRef.current = refresh;
  useEffect(() => {
    void loadList();
    return () => {
      listRun.current++;
    };
  }, [loadList]);
  useEffect(() => {
    if (lastRefresh.current === refreshSignal) return;
    lastRefresh.current = refreshSignal;
    refreshRef.current();
  }, [refreshSignal]);
  useEffect(() => {
    setDetailError('');
    const timer = setTimeout(() => void loadDetail(selection, history), 65);
    return () => {
      clearTimeout(timer);
      detailRun.current++;
    };
  }, [loadDetail, selection, history]);
  useEffect(() => {
    if (editing || routing || moving || busy || (!autoRefresh && !pending(detail?.action))) return;
    const timer = window.setInterval(
      () => {
        if (document.visibilityState === 'visible' && !sending.current) {
          void loadList();
          void loadDetail(selection, history);
        }
      },
      pending(detail?.action) ? 5000 : 60000,
    );
    return () => window.clearInterval(timer);
  }, [
    loadList,
    loadDetail,
    selection,
    history,
    detail?.action?.state,
    autoRefresh,
    editing,
    routing,
    moving,
    busy,
  ]);
  useEffect(() => {
    if (!reference) {
      setFilePreview('');
      return;
    }
    const url = URL.createObjectURL(reference);
    setFilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [reference]);

  function changeTask(taskId: string) {
    if (taskId === selection) return;
    request.current = null;
    detailRun.current++;
    setInfo(null);
    setInfoError('');
    setDetailError('');
    setSelection(taskId);
    setHistory(null);
    setDetail(null);
    setNote('');
    setReference(null);
    setMode('approve');
    setMessage((previous) => (previous.startsWith('Task ') ? previous : ''));
    setError('');
    setReadyImage('');
    setFallbackFor('');
  }
  function changeMode(next: Action['operation']) {
    setNote('');
    setReference(null);
    setMode(next);
    setError('');
    setEditing(true);
    editor.current?.showModal();
  }
  function pickFile(file?: File) {
    if (!file) return;
    if (!fileTypes.includes(file.type) || !file.size || file.size > 8 * 1024 * 1024) {
      setReference(null);
      setError('Paste gambar PNG, JPG atau WebP sehingga 8 MB.');
      return;
    }
    setError('');
    setReference(file);
  }
  function paste(event: ClipboardEvent<HTMLElement>) {
    const file = Array.from(event.clipboardData.items)
      .find((item) => item.kind === 'file' && item.type.startsWith('image/'))
      ?.getAsFile();
    if (file) {
      event.preventDefault();
      pickFile(file);
    }
  }
  const statusFor = (item: Task) =>
    statusOverrides[item.task_id] || item.status || reviewCards[item.task_id]?.stage;
  const task = tasks.find((item) => item.task_id === selection);
  const cutting = task ? taskStage(statusFor(task)) === 'production' : false;
  const primaryImage = detail?.image_url || task?.image_url || '';
  const original = detail?.original_url || task?.original_url || '';
  const preview = fallbackFor === primaryImage ? original : primaryImage;
  const imageReady = Boolean(preview && readyImage === preview);
  const changingVersion = Boolean(history && (history === 'original' ? null : history) !== detail?.viewed);
  async function send(event: FormEvent<HTMLFormElement>, retry = false) {
    event.preventDefault();
    const manualRetry = retry && detail?.action?.operation === 'manual';
    if (
      !task ||
      (!retry && cutting) ||
      !detail ||
      detailError ||
      changingVersion ||
      sending.current ||
      pending(detail.action) ||
      (!retry && ((mode === 'manual' ? !reference : !imageReady) || detail.viewed !== detail.selected))
    )
      return;
    sending.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (retry && detail.action)
        await api({ action: 'retry', task_id: selection, id: detail.action.id, manual: manualRetry });
      else {
        const instruction = note.trim(),
          file = mode === 'approve' ? null : reference;
        const previous = request.current;
        if (
          !previous ||
          previous.action !== mode ||
          previous.note !== instruction ||
          previous.file !== file ||
          previous.version !== detail.selected ||
          previous.source !== detail.source_attachment_id
        ) {
          request.current = {
            id: crypto.randomUUID(),
            action: mode,
            note: instruction,
            file,
            version: detail.selected,
            source: detail.source_attachment_id,
          };
        }
        const body = {
          action: mode,
          task_id: selection,
          base_id: detail.selected,
          updated_at: detail.updated_at,
          id: request.current!.id,
          note: instruction,
          source_attachment_id: detail.source_attachment_id,
        };
        if (file) {
          const form = new FormData();
          for (const [key, value] of Object.entries(body)) form.set(key, value || '');
          form.set('reference', file);
          await api(form);
        } else await api(body);
        request.current = null;
        setNote('');
        setReference(null);
      }
      editor.current?.close();
      if (manualRetry || mode === 'manual') {
        setMode('approve');
      } else
        setMessage(
          retry || mode === 'approve'
            ? 'Kelulusan diterima. Menunggu semakan ClickUp.'
            : 'Arahan edit diterima. Versi baharu akan muncul di sini.',
        );
      setHistory(null);
      await Promise.all([loadList(), loadDetail(selection, null)]);
      setRevision((v) => v + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Permintaan gagal dihantar.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const today = localDay(Date.now());
  const scoped = tasks.filter((item) => {
    const card = reviewCards[item.task_id];
    return (
      (!feature ||
        (feature === 'missing'
          ? !item.image_url
          : feature === 'approved'
            ? card?.approved
            : feature === 'required'
              ? card?.review_required && !card.approved
              : card?.production_stage?.toLowerCase() === 'request editing')) &&
      [item.title, item.order_reference, item.task_id, card?.production_stage]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (exactDate
        ? Boolean(
            item.due_at &&
            Number.isFinite(Date.parse(item.due_at)) &&
            localDay(Date.parse(item.due_at)) === exactDate,
          )
        : dueDateMatches(item.due_at, filter, today))
    );
  });
  const visible = scoped.filter(
    (item) => workspaceStage === 'all' || taskStage(statusFor(item)) === workspaceStage,
  );
  const position = visible.findIndex((t) => t.task_id === selection);
  const locked = editing || busy || routing || moving;
  useEffect(() => {
    onLock(locked);
    return () => onLock(false);
  }, [locked, onLock]);
  const first = visible[0]?.task_id || '';
  useEffect(() => {
    if (!loading && !locked && position < 0 && selection !== first) changeTask(first);
  }, [first, position, locked, loading, selection]);
  useEffect(() => {
    const el = queue.current?.querySelector('button[aria-pressed=true]');
    if (!el || !queue.current) return;
    const group = queue.current,
      b = el.getBoundingClientRect(),
      area = group.getBoundingClientRect();
    if (b.top < area.top || b.bottom > area.bottom) group.scrollTop += b.top - area.top - 3;
    if (b.left < area.left || b.right > area.right) group.scrollLeft += b.left - area.left - 3;
  }, [selection]);
  // Only warm the adjacent ClickUp preview once the operator has settled on a task.
  const nextPreview = visible[position + 1]?.image_url;
  useEffect(() => {
    if (
      !imageReady ||
      !nextPreview ||
      document.hidden ||
      (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
    )
      return;
    const timer = setTimeout(() => {
      const next = new Image();
      next.referrerPolicy = 'no-referrer';
      next.fetchPriority = 'low';
      next.src = nextPreview;
    }, 450);
    return () => clearTimeout(timer);
  }, [nextPreview, imageReady]);
  const taskId = task?.task_id;
  useEffect(() => {
    if (!taskId && editing) {
      setEditing(false);
      setReference(null);
      setNote('');
    }
  }, [taskId, editing]);
  useEffect(() => {
    if (!taskId) return;
    let live = true;
    setInfoError('');
    const timer = setTimeout(() => {
      void reviewRequest({ action: 'workspace_info', task_id: taskId })
        .then((result) => {
          if (live) setInfo(result);
        })
        .catch((e) => {
          if (live) {
            setInfo(null);
            setInfoError(e.message);
          }
        });
    }, 130);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [taskId, task?.updated_at, revision, reloadInfo, detail?.action?.state]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        locked ||
        document.querySelector('dialog[open]') ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)
      )
        return;
      if (e.key === '/') {
        e.preventDefault();
        setCollapsed(false);
        requestAnimationFrame(() => search.current?.focus());
      }
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (step && visible[position + step]) {
        e.preventDefault();
        changeTask(visible[position + step].task_id);
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  async function chooseRoute(channel: string) {
    if (!info?.editable || locked || !task || info.route === channel) return;
    setRouting(true);
    setInfoError('');
    try {
      const result = await reviewRequest({
        action: 'set_route',
        task_id: task.task_id,
        previous: info.route,
        channel,
        updated: info.updated,
      });
      setInfo({ ...info, route: result.route, updated: result.updated });
      setMessage('Notice disahkan di ClickUp.');
      await loadDetail(task.task_id, history, true);
    } catch (e) {
      setInfo(null);
      setInfoError(e instanceof Error ? e.message : 'Semak semula Notice.');
    } finally {
      setRouting(false);
    }
  }
  function moveToReview(taskId: string) {
    setStatusOverrides((current) => ({ ...current, [taskId]: 'review' }));
    setMessage('Task dipindahkan ke Review customer.');
    setRevision((v) => v + 1);
    onCustomerReviewChanged();
    void loadList();
  }
  const action = detail?.action;
  const failedApproval = action?.operation === 'approve' && action.state === 'failed' && action.release_started;
  const blocked = pending(action) || busy || routing || moving || Boolean(listError);
  const manualFailed = action?.operation === 'manual' && action.state === 'failed';
  const manualNeedsSync = Boolean(manualFailed && action?.release_started);
  const manualReady =
    action?.operation === 'manual' &&
    action.state === 'succeeded' &&
    action.attachment_id === detail?.source_attachment_id;
  const viewedIndex = detail?.versions.findIndex((version) => version.id === detail.viewed) ?? -1;
  const viewed = detail?.versions[viewedIndex];
  const card = reviewCards[selection];
  const current = Boolean(detail && detail.selected === detail.viewed && !changingVersion && !detailError);
  const routeReady = info && !info.held && ['shopee', 'whatsapp'].includes(info.route);
  const unavailable = blocked || !current || Boolean(manualNeedsSync || failedApproval);
  const routeLabel = info?.held
    ? 'Manual / No Review'
    : (
        {
          shopee: 'ShopeeChat',
          whatsapp: 'WhatsApp',
          none: 'Belum dipilih',
          conflict: 'Dua laluan',
          unavailable: 'Tidak tersedia',
        } as Record<string, string>
      )[info?.route || ''];
  const versionLabel = 'V' + Math.max(viewedIndex + 1, 1);
  const otherImages = (info?.images || []).filter(
    (img) => detail?.viewed || img.id !== detail?.source_attachment_id,
  );
  const filtered = Boolean(feature || query || exactDate || filter !== 'all');
  if (listError === 'LOGIN_REQUIRED')
    return (
      <div className="acp-empty">
        <h2>Log masuk admin untuk buka Workspace Acrylic</h2>
        <a className="btn btn-outline" href={loginLink}>
          Buka halaman admin
        </a>
      </div>
    );
  return (
    <section className="ac-studio" aria-label="Workspace Acrylic">
      <nav className="acp-stages" aria-label="Peringkat Workspace Acrylic">
        {workspaceStages.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={workspaceStage === key}
            disabled={locked}
            onClick={() => {
              setWorkspaceStage(key);
              setMessage('');
            }}
          >
            {label}
            <span>{scoped.filter((item) => key === 'all' || taskStage(statusFor(item)) === key).length}</span>
          </button>
        ))}
        <small>{syncTime && 'Dikemas kini ' + syncTime}</small>
      </nav>
      <div className="ac-layout">
        <aside className="ac-queue" data-collapsed={collapsed && !filtered}>
          <div className="ac-row">
            <h2>Senarai task</h2>
            {!filtered && (
              <button className="ac-toggle" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
                {collapsed ? 'Cari & tapis' : 'Tutup tapis'}
              </button>
            )}
            {filtered ? (
              <button
                className="ac-reset"
                disabled={locked}
                onClick={() => {
                  filterFeature('');
                  setFilter('all');
                  setQuery('');
                  setExactDate('');
                }}
              >
                Reset tapis
              </button>
            ) : (
              <small>{visible.length} task</small>
            )}
          </div>
          <label className="ac-search">
            <IconSearch size={16} />
            <input
              ref={search}
              disabled={locked}
              type="search"
              aria-label="Cari task"
              placeholder="Cari order ID atau task"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <kbd>/</kbd>
          </label>
          <div className="ac-filters">
            <select
              disabled={locked}
              aria-label="Filter due date"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as DueFilter);
                setExactDate('');
              }}
            >
              {dueFilters.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <input
              disabled={locked}
              aria-label="Pilih tarikh"
              type="date"
              value={exactDate}
              onChange={(e) => {
                setExactDate(e.target.value);
                setFilter('all');
              }}
            />
          </div>
          <select
            aria-label="Tapis kerja"
            value={feature}
            disabled={locked}
            onChange={(e) => filterFeature(e.target.value)}
          >
            <option value="">Semua kerja</option>
            <option value="required">Perlu review</option>
            <option value="missing">Belum ada gambar</option>
            <option value="edit">Customer minta edit</option>
            <option value="approved">Approved</option>
          </select>
          {loading ? (
            <p role="status">Memuatkan task…</p>
          ) : visible.length === 0 ? (
            <p>Tiada task untuk pilihan ini.</p>
          ) : (
            <ul ref={queue}>
              {visible.map((item) => {
                const c = reviewCards[item.task_id];
                const late = dueDateMatches(item.due_at, 'overdue', today);
                const group = taskStage(statusFor(item));
                return (
                  <li key={item.task_id}>
                    <button
                      disabled={locked}
                      aria-pressed={selection === item.task_id}
                      onClick={() => changeTask(item.task_id)}
                    >
                      <span className="ac-row">
                        <span className={'ac-tag ' + group}>
                          {group === 'production' ? 'Sedia cut' : group === 'review' ? 'Review' : 'Acrylic'}
                        </span>
                        <small className={late ? 'ac-late' : ''}>
                          {item.due_at ? dueLabel(item.due_at).replace(/,? 20\d\d/, '') : 'Tiada due date'}
                        </small>
                      </span>
                      <strong>{item.title}</strong>
                      <span className="ac-row">
                        <span>{item.order_reference || item.task_id}</span>
                        {pending(item) ? (
                          <span className="ac-tag">Diproses</span>
                        ) : c?.approved ? (
                          <ApprovedBadge card={c} />
                        ) : !item.image_url ? (
                          <span className="ac-tag amber">Tiada gambar</span>
                        ) : c?.production_stage?.toLowerCase() === 'request editing' ? (
                          <span className="ac-tag amber">Minta edit</span>
                        ) : c?.review_required ? (
                          <span className="ac-tag amber">Perlu review</span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
        <article className="ac-detail">
          {message && (
            <p className="ac-flash" role="status">
              {message}
              <button aria-label="Tutup mesej" onClick={() => setMessage('')}>
                <IconX />
              </button>
            </p>
          )}
          {(error || listError || detailError) && !editing && (
            <p className="acp-alert" role="alert">
              {error || listError || detailError}
              <button
                onClick={() => {
                  setError('');
                  refresh();
                }}
              >
                Cuba semula
              </button>
            </p>
          )}
          {!task ? (
            <div className="ac-empty">
              {loading
                ? 'Memuatkan workspace…'
                : filtered
                  ? 'Tiada padanan. Cuba reset tapis.'
                  : 'Tiada task di peringkat ini.'}
            </div>
          ) : (
            <>
              <header className="ac-title">
                <div>
                  <h2>
                    {task.title} <ApprovedBadge card={card} />
                  </h2>
                  <div className="ac-row">
                    <span className="ac-tag">
                      {statusFor(task)}
                      {card?.production_stage ? ' · ' + card.production_stage : ''}
                    </span>
                    <small className={dueDateMatches(task.due_at, 'overdue', today) ? 'ac-late' : ''}>
                      {task.due_at ? 'Due ' + dueLabel(task.due_at) : 'Tiada due date'}
                    </small>
                  </div>
                </div>
                <div className="ac-row">
                  <div className="acp-order">
                    {task.order_reference || task.task_id}
                    <CopyValue
                      key={task.task_id}
                      value={task.order_reference || task.task_id}
                      label={task.order_reference ? 'Order ID' : 'Task ID'}
                    />
                  </div>
                  <a href={'https://app.clickup.com/t/' + task.task_id} target="_blank" rel="noreferrer">
                    ClickUp ↗
                  </a>
                  <div className="ac-step">
                    <button
                      aria-label="Task sebelumnya"
                      disabled={locked || position <= 0}
                      onClick={() => changeTask(visible[position - 1].task_id)}
                    >
                      <IconChevronRight style={{ transform: 'rotate(180deg)' }} />
                    </button>
                    <small>
                      {position + 1}/{visible.length}
                    </small>
                    <button
                      aria-label="Task seterusnya"
                      disabled={locked || position < 0 || position >= visible.length - 1}
                      onClick={() => changeTask(visible[position + 1].task_id)}
                    >
                      <IconChevronRight />
                    </button>
                  </div>
                </div>
              </header>
              <AcrylicTaskComments
                key={task.task_id}
                taskId={task.task_id}
                updatedAt={task.updated_at}
                refresh={commentRefresh}
                summary={
                  <section className="ac-routing">
                    <div className="ac-row">
                      <h3>Review customer</h3>
                      <span className={'ac-tag ' + (info?.required ? 'amber' : '')}>
                        CF Review {info?.required == null ? '—' : info.required ? '✓ Ya' : '✕ Tidak'}
                      </span>
                    </div>
                    {infoError ? (
                      <p role="alert">
                        {infoError} <button onClick={() => setReloadInfo((v) => v + 1)}>Cuba semula</button>
                      </p>
                    ) : (
                      <>
                        <div className="ac-row">
                          <span>Notice</span>
                          <strong>{routing ? 'Menyimpan…' : routeLabel || 'Menyemak…'}</strong>
                        </div>
                        {info?.editable && (
                          <div className="ac-route-choices">
                            {['shopee', 'whatsapp'].map((channel) => (
                              <button
                                key={channel}
                                disabled={blocked}
                                aria-pressed={info.route === channel}
                                onClick={() => void chooseRoute(channel)}
                              >
                                {info.route === channel ? '✓ ' : ''}
                                {channel === 'shopee' ? 'ShopeeChat' : 'WhatsApp'}
                              </button>
                            ))}
                          </div>
                        )}
                        <small>
                          {info?.held
                            ? 'Auto Review ditahan oleh Notice.'
                            : info && !routeReady
                              ? 'Semak satu laluan Notice sebelum Review.'
                              : cutting
                                ? 'Task sudah masuk printing.'
                                : 'Auto Review ikut Notice apabila status bertukar ke Review.'}
                        </small>
                      </>
                    )}
                  </section>
                }
              >
                <AcrylicViewer
                  preview={preview}
                  original={original}
                  label={detail ? 'Design ' + versionLabel + (current ? ' · Terkini' : '') : 'Memuatkan versi…'}
                  images={otherImages}
                  disabled={unavailable || cutting}
                  onUpload={() => changeMode('manual')}
                  onReady={() => setReadyImage(preview)}
                  onFail={() => {
                    if (preview !== original) setFallbackFor(primaryImage);
                    else {
                      setReadyImage('');
                      setError('Gambar gagal dimuat. Tekan Refresh.');
                    }
                  }}
                  tools={
                    <div className="ac-versions" role="group" aria-label="Versi design">
                      {detail && original ? (
                        detail.versions.map((version, index) => (
                          <button
                            key={version.id || 'original'}
                            disabled={locked}
                            aria-pressed={detail.viewed === version.id}
                            onClick={() => {
                              if (version.id === detail.viewed && !changingVersion) return;
                              setHistory(version.id ?? 'original');
                            }}
                          >
                            {manualReady && !version.id ? 'Manual edit' : 'V' + (index + 1)}
                            {version.id === detail.selected ? ' · Terkini' : ''}
                          </button>
                        ))
                      ) : (
                        <strong>Design</strong>
                      )}
                    </div>
                  }
                />
                {viewed?.note && <p className="acp-ai-version-note">{viewed.note}</p>}
              </AcrylicTaskComments>
              {cutting && !failedApproval ? (
                <ProductionTaskActions
                  key={selection}
                  taskId={task.task_id}
                  onComplete={() => {
                    completedTasks.current.add(task.task_id);
                    changeTask('');
                    setTasks((prev) => prev.filter((item) => item.task_id !== task.task_id));
                    setMessage('Task selesai dan dikeluarkan daripada Workspace Acrylic.');
                    onReleased();
                  }}
                />
              ) : (
                <>
                  {pending(action) && action && (
                    <p className="ac-flash" role="status">
                      {pendingLabels[action.operation]}
                    </p>
                  )}
                  {manualReady && imageReady && current && (
                    <p className="ac-flash" role="status">
                      Design manual disimpan pada task. Preview ini ialah design terkini.
                    </p>
                  )}
                  {action?.state === 'failed' && (
                    <p className="acp-alert" role="alert">
                      {issues[action.error || ''] || 'Tindakan belum disahkan. Semak semula.'}
                    </p>
                  )}
                  {changingVersion ? (
                    <p className="ac-flash">Memuatkan versi…</p>
                  ) : detail && detail.viewed !== detail.selected ? (
                    <p className="ac-flash">Pilih versi terkini untuk lulus atau minta edit.</p>
                  ) : (
                    detail?.selected && (
                      <p className="ac-flash">
                        Untuk Review, simpan versi AI di ClickUp melalui Manual edit dahulu.
                      </p>
                    )
                  )}
                  <footer className="ac-dock">
                    {manualNeedsSync ? (
                      <form onSubmit={(e) => void send(e, true)}>
                        <button className="acp-ai-submit" disabled={blocked || Boolean(detailError)}>
                          Sambung semakan upload
                        </button>
                      </form>
                    ) : (
                      <>
                        <button disabled={unavailable} onClick={() => changeMode('manual')}>
                          <IconPlus />
                          {original ? 'Manual edit' : 'Upload gambar'}
                        </button>
                        <button
                          className="ac-edit"
                          title={!editEnabled ? 'Edit AI dijeda dalam OpenAI Control' : ''}
                          disabled={unavailable || !original || !editEnabled}
                          onClick={() => changeMode('edit')}
                        >
                          <IconEdit /> Minta edit AI
                        </button>
                        <div className="ac-spacer" />
                        {card && original ? (
                          <AcrylicCustomerReview
                            key={'review:' + selection}
                            compact
                            card={card}
                            taskId={selection}
                            image={original}
                            sourceAttachment={detail?.source_attachment_id || undefined}
                            channel={info?.route}
                            onLock={setMoving}
                            canUseImage={Boolean(
                              card.stage === statusFor(task) &&
                              routeReady &&
                              !unavailable &&
                              imageReady &&
                              !detail?.selected &&
                              detail?.source_attachment_id,
                            )}
                            onChanged={() => moveToReview(task.task_id)}
                          />
                        ) : (
                          !card && original && <small>Semak status Review dengan Refresh</small>
                        )}
                        <button
                          className="acp-ai-submit"
                          disabled={blocked || !current || !imageReady}
                          onClick={() => changeMode('approve')}
                        >
                          <IconCheck />
                          {failedApproval ? 'Sambung kelulusan' : 'Luluskan'}
                        </button>
                      </>
                    )}
                  </footer>
                </>
              )}
              <dialog
                className="ac-editor"
                ref={editor}
                onClose={() => {
                  setEditing(false);
                  setReference(null);
                  setNote('');
                  setMode('approve');
                  setError('');
                }}
                onCancel={(e) => {
                  if (busy) e.preventDefault();
                }}
                onPaste={mode === 'approve' || busy ? undefined : paste}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (mode !== 'approve' && !busy) pickFile(e.dataTransfer.files?.[0]);
                }}
              >
                <div className="ac-row">
                  <h2>
                    {mode === 'approve' ? 'Luluskan design' : mode === 'edit' ? 'Minta edit AI' : 'Upload design'}
                  </h2>
                  <button aria-label="Tutup" disabled={busy} onClick={() => editor.current?.close()}>
                    <IconX />
                  </button>
                </div>
                <p>
                  {task.order_reference || task.task_id} · {task.title} · {versionLabel}
                </p>
                {editing && (
                  <form
                    className="acp-ai-form"
                    onSubmit={(e) => void send(e, Boolean(failedApproval && mode === 'approve'))}
                  >
                    {mode === 'approve' && preview && (
                      <img
                        className="ac-sample"
                        src={preview}
                        alt="Semak design untuk printing"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    {mode !== 'approve' && (
                      <div className="ac-drop">
                        {reference ? (
                          <>
                            {filePreview && (
                              <img
                                className="ac-sample"
                                src={filePreview}
                                alt={mode === 'manual' ? 'Design baru untuk upload' : 'Gambar rujukan terpilih'}
                              />
                            )}
                            <span>{reference.name}</span>
                            <button type="button" disabled={blocked} onClick={() => setReference(null)}>
                              Buang gambar
                            </button>
                          </>
                        ) : (
                          <>
                            <strong>Seret gambar atau paste dengan Ctrl + V</strong>
                            <small>JPG, PNG atau WebP hingga 8 MB. Guna JPG atau PNG untuk Review.</small>
                            {mode === 'manual' && (
                              <input
                                aria-label="Pilih gambar"
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                disabled={blocked}
                                onChange={(e) => pickFile(e.target.files?.[0])}
                              />
                            )}
                          </>
                        )}
                      </div>
                    )}
                    <label htmlFor="acp-ai-note">
                      {mode === 'edit'
                        ? 'Arahan edit'
                        : mode === 'manual'
                          ? 'Komen ClickUp (pilihan)'
                          : 'Nota untuk production (pilihan)'}
                    </label>
                    {mode === 'approve' && original && (
                      <div className="acp-pills" role="group" aria-label="Snippet nota production">
                        {productionNoteSnippets.map((snippet) => {
                          const value = customNote ? customNote + '\n' + snippet : snippet;
                          return (
                            <button
                              key={snippet}
                              type="button"
                              disabled={blocked || Boolean(failedApproval) || value.length > maxNoteLength}
                              aria-pressed={note === value}
                              onClick={() => setNote(value)}
                            >
                              {snippet}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <textarea
                      id="acp-ai-note"
                      autoFocus
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={maxNoteLength}
                      required={mode === 'edit'}
                      disabled={blocked || Boolean(failedApproval && mode === 'approve')}
                      placeholder={
                        mode === 'edit'
                          ? 'Taip arahan edit dan paste gambar rujukan jika perlu.'
                          : mode === 'manual'
                            ? 'Komen disimpan pada task.'
                            : 'Nota ini muncul dalam komen ClickUp.'
                      }
                    />
                    {(error || detailError || listError) && (
                      <p className="acp-alert" role="alert">
                        {error || detailError || listError}
                      </p>
                    )}
                    <button
                      className="acp-ai-submit"
                      type="submit"
                      disabled={
                        blocked ||
                        !current ||
                        (mode !== 'manual' && !imageReady) ||
                        (mode === 'edit' && (!editEnabled || !note.trim())) ||
                        (mode === 'manual' && !reference)
                      }
                    >
                      {busy
                        ? 'Menghantar…'
                        : mode === 'edit'
                          ? 'Hantar edit ke AI'
                          : mode === 'manual'
                            ? 'Simpan gambar design'
                            : failedApproval
                              ? 'Sambung kelulusan'
                              : 'Lulus & masuk printing'}
                    </button>
                  </form>
                )}
              </dialog>
            </>
          )}
        </article>
      </div>
    </section>
  );
}
