/**
 * 브라우저 로컬 저장 — Blob + a[download]. [담당: 미래·도록 UI 작업자]
 *
 * downloadText 는 숨은 앵커를 클릭해 브라우저에 다운로드를 '요청'할 뿐, 파일이 실제로 생겼는지는 알 수 없다
 * (다운로드 차단·저장 위치 묻기 취소·iPad 파일 앱 미확인 등). 그래서 true 일 때의 안내는 '저장했습니다'가 아니라
 * '다운로드를 요청했습니다'다(8차). false 는 Blob·URL·앵커 단계에서 실제로 예외가 난 경우다.
 */

/** downloadText 가 예외 없이 끝났을 때(다운로드 요청까지만 확인) 화면에 보이는 안내 */
export const DOWNLOAD_REQUESTED_TEXT = '다운로드를 요청했습니다. 브라우저의 다운로드 목록을 확인하세요.';
/** downloadText 가 예외로 실패했을 때의 안내 */
export const DOWNLOAD_FAILED_TEXT = '이 브라우저에서는 파일로 저장할 수 없습니다.';

/** downloadText 결과 → 화면 안내. 파일 저장 완료는 확인하지 않으므로 성공 쪽도 '요청'까지만 말한다. */
export function downloadResultText(ok: boolean): string {
  return ok ? DOWNLOAD_REQUESTED_TEXT : DOWNLOAD_FAILED_TEXT;
}

export function downloadText(fileName: string, mime: string, text: string): boolean {
  try {
    const blob = new Blob([text], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch {
    return false;
  }
}

/** 사람이 읽는 저장 시각(로컬 시간) */
export function savedAtText(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
