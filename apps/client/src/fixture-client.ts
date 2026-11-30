/**
 * 개발용 픽스처 클라이언트: 서버 없이 고정 뷰로 렌더한다.
 * 명령 전송은 콘솔 기록 + 토스트만 하고 상태는 바꾸지 않는다.
 */
import type { CommandMap, CommandType, ExportData } from '@de/devils-edit/client-safe';
import { BaseClient, type GameClient } from './client';
import type { FixtureResult } from './fixtures/index';
import type { CommandOutcome } from './lib/netlogic';

export class FixtureClient extends BaseClient implements GameClient {
  constructor(
    readonly fixtureName: string,
    fx: FixtureResult,
  ) {
    super('fixture');
    this.store.set({
      conn: 'online',
      view: fx.view,
      version: 1,
      savedSession: fx.savedSession ?? null,
      session: fx.view ? { gameId: fx.view.gameId, roomId: fx.view.roomId, seatId: fx.view.you.seatId, reconnectKey: 'fixture', roomCode: fx.view.roomCode } : null,
      fixtureDraft: fx.draft ?? null,
    });
  }

  serverNow(): number {
    return Date.now();
  }

  private log(what: string, detail: unknown): void {
    console.info(`[픽스처] ${what}`, JSON.stringify(detail));
  }

  async create(nickname: string): Promise<boolean> {
    this.log('create', { nickname });
    this.toast(`픽스처 모드: 방 만들기 요청을 기록했어요 (${nickname}).`);
    return false;
  }

  async join(roomCode: string, nickname: string): Promise<boolean> {
    this.log('join', { roomCode, nickname });
    this.toast(`픽스처 모드: ${roomCode} 방 입장 요청을 기록했어요.`);
    return false;
  }

  async resumeSaved(): Promise<boolean> {
    this.log('resume', this.store.get().savedSession);
    this.toast('픽스처 모드: 이어서 하기 요청을 기록했어요.');
    return false;
  }

  forgetSession(): void {
    this.log('forget', null);
    this.store.set({ savedSession: null });
  }

  leaveRoom(): void {
    this.log('leave', null);
    this.toast('픽스처 모드: 방 나가기 요청을 기록했어요.');
  }

  async command<T extends CommandType>(type: T, payload: CommandMap[T]): Promise<CommandOutcome> {
    this.log(`command ${type}`, payload);
    this.toast(`픽스처 모드: '${type}' 명령을 보냈어요 (서버 없음).`, 'ok');
    return 'fixture';
  }

  async requestExport(): Promise<unknown> {
    const v = this.store.get().view;
    const r = v?.round;
    if (!v || !r) return null;
    const data: ExportData = {
      game: '악마의 편집',
      caseTitle: r.caseTitle,
      situation: r.situation,
      issues: r.issues,
      characters: r.characters,
      rules: ['(픽스처) 서버가 주는 규칙 요약이 여기에 들어가요.'],
      cuts:
        r.jury?.kind === 'juror'
          ? r.jury.cards.map((c) => ({ label: c.label, lines: c.lines }))
          : [],
    };
    if (r.reveal) {
      data.full = { lines: r.reveal.lines, truth: r.reveal.truth, cuts: r.reveal.cuts, score: r.reveal.score };
    }
    return data;
  }
}
