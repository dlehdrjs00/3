/**
 * 샘플 보고서 생성: 가짜 시계 자동 진행(tools/fake-playtest.ts) 3인 3판을 임시 SQLite에 저장한 뒤
 * 기록 도구로 보고서를 만들어 docs/playtest-report-sample.md에 쓴다.
 *
 * 실행: npx tsx tools/make-report-sample.ts [출력 경로]
 * ⚠ 결과는 정해진 각본의 자동 입력이다. 사람 플레이 기록이 아니며, 재미·균형·이해도의 근거가 아니다.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runFakePlaytest } from './fake-playtest';
import { pickRoom, readRooms, renderReport } from './playtest-report';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outPath = resolve(process.argv[2] ?? join(REPO_ROOT, 'docs', 'playtest-report-sample.md'));

const dir = mkdtempSync(join(tmpdir(), 'de-sample-'));
try {
  const dbPath = join(dir, 'sample.sqlite');
  const pt = runFakePlaytest({ dbPath });
  const code = pt.roomCode;
  const generatedAt = pt.clock.now;
  pt.close();
  const room = pickRoom(readRooms(dbPath).rooms, code);
  if (!room) throw new Error('샘플 방을 찾지 못했어요.');
  const body = renderReport({ room, dbPath: '(임시 DB — 가짜 시계 자동 진행)', generatedAt });
  const banner = [
    '<!--',
    '  자동 생성 파일: npx tsx tools/make-report-sample.ts',
    '-->',
    '',
    '> **샘플 — 가짜 시계 자동 진행 결과입니다. 사람 플레이 기록이 아닙니다.**',
    '> tools/fake-playtest.ts의 정해진 각본(연타 질문 두 개, 시간 초과 두 턴, 앞뒤 공백 자유 줄, 셋째 판 접근성 모드 등)을',
    '> 실제 방 서버 계층(RoomManager + SQLite)에 넣어 3인 3판을 돌린 뒤 `npm run playtest:report`와 같은 함수로 만든 보고서입니다.',
    '> 닉네임·선택·배심표·사과표는 모두 각본 값이며, 재미·균형·이해도에 대한 근거가 아닙니다. ‘사람 관찰’ 칸은 비어 있는 것이 정상입니다.',
    '',
  ].join('\n');
  writeFileSync(outPath, banner + '\n' + body, 'utf8');
  console.log(`샘플 보고서를 썼어요: ${outPath}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
