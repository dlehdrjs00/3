/** 선택 사항: 박 클릭음(WebAudio). 기본 꺼짐. 소리는 상태 전달의 유일한 수단이 아니다. */
let ctx: AudioContext | null = null;

function ac(): AudioContext | null {
  if (ctx) return ctx;
  try {
    const C = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as
      | typeof AudioContext
      | undefined;
    if (!C) return null;
    ctx = new C();
  } catch {
    ctx = null;
  }
  return ctx;
}

export function click(kind: 'beat' | 'accent' | 'fail' = 'beat'): void {
  const a = ac();
  if (!a) return;
  try {
    if (a.state === 'suspended') void a.resume();
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = kind === 'fail' ? 'sawtooth' : 'square';
    o.frequency.value = kind === 'accent' ? 1320 : kind === 'fail' ? 180 : 880;
    const t = a.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(kind === 'fail' ? 0.12 : 0.06, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'fail' ? 0.35 : 0.06));
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + 0.4);
  } catch {
    /* 소리 실패는 무시 */
  }
}
