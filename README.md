# 《악마의 편집》

한국어 3~8인 브라우저 파티 게임. 두 배역이 같은 대화를 12턴 동안 번갈아 쓰고, 각자 **고칠 수 없는 연속 세 줄**만 잘라 배심원에게 내민다. 한 줄도 고치지 않았는데 무엇을 생략했는지에 따라 판결이 달라진다.

- 선서 질문은 카드에서 골라 묻고, 선서 답 ‘응/아니’는 **받은 질문 중 가장 오래된 것(FIFO)** 에 대해 서버가 비공개 사실표대로 쓴다.
- 연타 토큰(3개)으로 한 턴에 두 줄을 낼 수 있다. 질문 두 개를 붙이면 뒤따르는 ‘응’이 실제로는 첫 질문의 답인데도 두 번째 질문의 답처럼 보인다.
- 배심원(1~6명)은 두 장만 보고 쟁점 A/B의 참·거짓·보류와 “누가 사과해야 할까?”를 비밀 투표한다. 원문 공개 후 사과표만 바꿀 수 있고 점수는 고정된다.

> 이 문서는 통합 단계에서 실제 명령으로 검증해 갱신한다.

## 요구 사항

- Node.js **22.13 이상** (내장 `node:sqlite` 사용 — 실행 시 ExperimentalWarning이 한 번 출력될 수 있음)
- npm 10 이상

## 설치

```bash
npm install
```

## 실행

```bash
npm run build      # 클라이언트 빌드 (apps/client/dist)
npm start          # 방 서버 + 정적 파일: http://localhost:8787
```

같은 Wi-Fi의 휴대폰·태블릿에서는 서버가 출력하는 LAN 주소(예: `http://192.168.0.10:8787`)로 접속한다.

개발 모드(핫 리로드): `npm run dev` → http://localhost:5173

환경 변수: `PORT`(기본 8787), `HOST`(기본 0.0.0.0), `DB_PATH`(기본 `data/devils-edit.sqlite`).

## 테스트

```bash
npm test                 # 전체 단위·인수 테스트 (vitest)
npm run typecheck        # 타입 검사
npm run validate:content # 사건 카드 데이터 검증
npm run sim              # E6: 1,000판 시뮬레이션 → docs/sim-report.md
```

## 문서

- `docs/original-brief.md` — 원문 요구사항
- `docs/SPEC.md` — 구현 명세(결정 사항)
- `docs/content-review.md` — 사건 카드 검토표
- `docs/sim-report.md` — 시뮬레이션 보고서
