/** 공통 틀: 상단 상태 바, 연결 끊김 배너, 토스트, 화면 낭독기 알림, 내보내기 */
import { useState } from 'preact/hooks';
import type { ExportData } from '@de/devils-edit/client-safe';
import type { ConnState } from '../client';
import { formatExport, myRoleLabel, phaseLabel } from '../lib/format';
import { ConfirmDialog } from './common';
import { useClient, useClientState } from './hooks';

const CONN_TEXT: Record<ConnState, { dot: string; text: string; cls: string }> = {
  idle: { dot: '\u{25CB}', text: '연결 안 됨', cls: 'idle' },
  connecting: { dot: '\u{25D0}', text: '연결 중', cls: 'connecting' },
  online: { dot: '\u{25CF}', text: '연결됨', cls: 'online' },
  reconnecting: { dot: '\u{25D0}', text: '다시 연결 중', cls: 'reconnecting' },
  replaced: { dot: '\u{2715}', text: '다른 곳에서 접속', cls: 'replaced' },
};

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 아래 대체 방식 */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function isExportData(x: unknown): x is ExportData {
  return !!x && typeof x === 'object' && typeof (x as ExportData).caseTitle === 'string' && typeof (x as ExportData).situation === 'string';
}

function ExportButton() {
  const client = useClient();
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const onClick = async () => {
    setBusy(true);
    try {
      const data = await client.requestExport();
      if (!isExportData(data)) {
        client.toast('지금은 내보낼 사건 내용이 없어요.', 'info');
        return;
      }
      const t = formatExport(data);
      if (await copyText(t)) client.toast('내보내기 텍스트를 클립보드에 복사했어요.', 'ok');
      else setText(t);
    } catch (e) {
      client.toast(e instanceof Error ? e.message : '내보내기에 실패했어요.', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" class="btn btn-small btn-ghost" onClick={onClick} disabled={busy} aria-busy={busy}>
        내보내기
      </button>
      <ConfirmDialog open={text !== null} title="내보내기 텍스트" confirmLabel="닫기" cancelLabel={null} onConfirm={() => setText(null)} onCancel={() => setText(null)}>
        <p class="muted">자동 복사가 막혀 있어요. 아래 글을 길게 눌러 복사하세요.</p>
        <textarea class="export-text" readOnly rows={10} value={text ?? ''} aria-label="내보내기 텍스트" />
      </ConfirmDialog>
    </>
  );
}

export function StatusBar() {
  const view = useClientState((s) => s.view);
  const conn = useClientState((s) => s.conn);
  const mode = useClientState((s) => s.mode);
  const c = mode === 'fixture' ? { dot: '\u{25C7}', text: '픽스처', cls: 'fixture' } : CONN_TEXT[conn];
  return (
    <header class="statusbar">
      <div class="statusbar-inner">
        <span class="brand" aria-label="악마의 편집">
          <span aria-hidden="true">{'\u{2702}'}</span>
          <span class="brand-text">악마의 편집</span>
        </span>
        {view ? (
          <dl class="status-items">
            <div class="status-item">
              <dt>방</dt>
              <dd class="mono">{view.roomCode}</dd>
            </div>
            <div class="status-item">
              <dt>역할</dt>
              <dd>{myRoleLabel(view)}</dd>
            </div>
            <div class="status-item">
              <dt>단계</dt>
              <dd>{phaseLabel(view)}</dd>
            </div>
          </dl>
        ) : (
          <span class="status-items" />
        )}
        <span class={`conn conn-${c.cls}`} role="status">
          <span class="conn-dot" aria-hidden="true">
            {c.dot}
          </span>
          <span>{c.text}</span>
        </span>
        {view && view.phase === 'round' ? <ExportButton /> : null}
      </div>
    </header>
  );
}

export function ConnBanner() {
  const client = useClient();
  const conn = useClientState((s) => s.conn);
  const notice = useClientState((s) => s.notice);
  const hasSession = useClientState((s) => s.session !== null);
  if (conn === 'replaced') {
    return (
      <div class="banner banner-warn" role="alert">
        <p>{notice ?? '다른 곳에서 이 자리로 접속해서 여기 연결은 끊었어요.'}</p>
        <button type="button" class="btn btn-small" onClick={() => void client.resumeSaved()}>
          이 기기에서 다시 이어서 하기
        </button>
      </div>
    );
  }
  if (conn === 'reconnecting' && hasSession) {
    return (
      <div class="banner banner-info" role="status">
        <span class="spinner" aria-hidden="true" />
        <p>다시 연결 중… 공방 시계는 서버에서 계속 흘러가요.</p>
      </div>
    );
  }
  return null;
}

export function Toasts() {
  const client = useClient();
  const toasts = useClientState((s) => s.toasts);
  const polite = toasts.filter((t) => t.kind !== 'error');
  const errors = toasts.filter((t) => t.kind === 'error');
  const render = (t: (typeof toasts)[number]) => (
    <div key={t.id} class={`toast toast-${t.kind}`}>
      <span class="toast-icon" aria-hidden="true">
        {t.kind === 'error' ? '\u{26A0}' : t.kind === 'ok' ? '\u{2714}' : '\u{2139}'}
      </span>
      <span class="toast-text">{t.text}</span>
      <button type="button" class="toast-close" aria-label="알림 닫기" onClick={() => client.dismissToast(t.id)}>
        {'\u{2715}'}
      </button>
    </div>
  );
  return (
    <div class="toasts">
      <div aria-live="polite" role="status" class="toast-region">
        {polite.map(render)}
      </div>
      <div aria-live="assertive" role="alert" class="toast-region">
        {errors.map(render)}
      </div>
    </div>
  );
}

/** 턴 전환 등 화면 낭독기 알림 */
export function LiveAnnouncer() {
  const a = useClientState((s) => s.announcement);
  return (
    <div class="sr-only" aria-live="polite" aria-atomic="true">
      {a.text ? <span key={a.id}>{a.text}</span> : null}
    </div>
  );
}
