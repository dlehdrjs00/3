#!/usr/bin/env node
/**
 * 검수 E2E — `npm run e2e`
 *
 * 빌드 미리보기 서버(vite preview, 4173)를 스스로 띄우고(이미 떠 있으면 재사용) Playwright Chromium 으로
 * D6(터치 첫 플레이)·D2/D1/D4/D5 화면판·레이아웃(L-*)·세 패널 동시 표시(P-*, 팀장 해석 '한눈에' = 동시에 보임, 세 패널 모두 ≥ 60%)·
 * 3단계 규칙 화면판(N-*: 안내 틀린 칸 R-12.12, 교대 전 퇴장 STILL_BOUND R-5.10, 걸쇠 유지 실패 R-7.4b)·입력(I-*)을 자동 실행·단언한다.
 * 4단계 추가: N-3b(드래그를 다른 배우·제자리에 놓기), N-6(잠금 전 걸쇠 유지 실패 +4 표시, R-7.4b 확장), N-7(리허설 2 소개 카드 진입 방향),
 *   N-8(교대 실패 처방: 연결 안 된 장치·멈춘 바퀴, R-12.6), D3-UI-3(이동 미리보기 노출 예상 = 엔진 판정), D6-9(O-1 리허설 2 [N박 보기]),
 *   L-10(O-7 미리보기 꼬리표가 있으면 겹침 이름표 숨김), L-11(O-8 미리보기 줄의 '◉ +10 노출 예상'이 휴대폰 판정 줄 안에 보이는지 — 밖이면 WARN).
 *   N-3(결함 F4)은 4단계 UX 수정 뒤 PASS 가 기대값. 스크린샷은 CSS 애니메이션을 멈춰(animations:'disabled') 찍어 같은 화면이면 같은 바이트.
 * 5단계 추가: I-3b(키보드만으로 설치 예약·한 박 — 1280×800·iPad Pro 11 가로, Tab 횟수 ≤ 15·초점이 BODY 로 떨어지지 않음),
 *   I-3c(겹침 창 aria-modal·Tab 가두기·Esc 닫기·연 요소로 초점 복원, 안내 말풍선 role=region), N-8 c 항목(가동 중인 장치 → 주기·위상·자리 처방),
 *   N-8b(O-9: 잘못된 위상 + 6박 예비 턱 부채 — 꼬리가 예비 장치를 짚지 않음), N-9(O-12: 바퀴 정지·재가동으로 잠금 뒤 '멈춘 채 틀린 자세'),
 *   N-4 에 CueCheck.moved=true·data-moved="1" 단언. L-11 은 휴대폰에서도 '◉ +10 노출 예상(막내)' 이 판정 줄 안에 보여야 PASS(밖이면 FAIL).
 * 5단계 보완(접근성 검토 B1·B2·B3 회귀): I-3d(초점을 가진 조작 버튼이 비활성·숨김이 돼도 초점이 BODY 로 떨어지지 않음 — P 재생/정지,
 *   0박 되감기, 실패 창 '직전 박', 결과 뒤 되감기), I-3e(타임라인 선택 칸 초점 테두리, 안내 틀린 칸 키보드 재시도 뒤 초점·예약 덮어쓰기 없음).
 * 6단계 추가(팀장 결정 D1~D4): N-8c(D1 — 못을 엉뚱한 장치에 건 T1: 장치 IoU 모두 < 0.05 면 '가동 중인 …'과 '연결 안 된 …'을 함께 짚고
 *   '3박 못 연결을 … 옮겨 걸기' 처방, 경계 IoU ≥ 0.05 는 a 생략), N-9b(D2 — 잠금 뒤 멈춘 채 틀린 자세 지목 반례 M1·M2 → 24박 조정, M3 a·b·c → 22박 옮기기),
 *   N-9 메시지 = 새 계약 문장·원인 30박 '그 뒤 31박(●) 꼬리 큐부터 어긋남', I-3f(D3 — 분류 버튼 초점에서 N = 한 박·Space = 그 버튼, ㅜ·조합 중 N,
 *   리허설 1 박 진행 단계에서 키보드 초점 '▶ 한 박', 포인터 사용자 대조), I-3g(D4 — 화면 전환 초점·h1/h2·grid>row·분류 버튼 묶음·live 영역 하나·
 *   모달 배경 inert·배우 칸 aria·칸 설명 조사), I-3e(b) 에 진입 직후 '다음' 초점(Tab 0)·박 진행 단계 '▶ 한 박' 초점 단언.
 * 7단계 추가(팀장 결정 E1~E3): N-9c·N-10(E1 반사실 지목 — 6단계 검토관 반례 M6·M7 → 24박 조정, M13 → 40박 맏이 정지, M11 → 18박 둘째 조정,
 *   패널 문구 '이 행동을 빼면 F박(●) … 큐가 통과함(다시 계산해 확인)'을 브라우저 엔진으로 행동을 뺀 계획을 다시 계산해 대조), N-8d(E2 — T2: 집게 3레일·1열이면
 *   '맞는 자리' 단정 없이 '…도 지금 자리로는 맞지 않음', 다시 걸기 계산 T2 실패·T1 성공), I-3h(E3 — 키 자동 반복 무시·실패 패널 비모달·'안내 다시 보기' 초점·
 *   숫자 키 알림·안내 박 진행 보류·키 문구·배우 칸 aria 오차·'출구 출구' 없음), O-16(E3-9 — Pixel 7 실패 패널 첫 고칠 것이 맨 앞·스크롤 없이 보임).
 *   계약 변경으로 바뀐 단언: N-9·N-9b 원인 문구('그 뒤 F박(●) … 어긋남' → '이 행동을 빼면 … 통과함')·N-9 처방('…빼기(31박이 꼬리 필수 박…)')·첫 고칠 것 맨 앞,
 *   I-3c 실패 패널(aria-modal·Tab 가두기 → 비모달: aria-modal 없음·inert 0·Tab 이 밖으로, Esc 는 창 안에서).
 * 8단계 추가(팀장 결정 G1~G9 — 7단계 완결성 검토관 결함): N-11(G1 침입 장치 — I5 10박 꼬리 부채 설치·U1 40박 큰 우산을 짚음, G3 잔여 원인 — O3 '(이것만 고치면 23박(●) …)'),
 *   N-12(G5 의심 갈래 — U6 (1) 역할 큐 지목 9박 우산·U8 (2) '이 행동을 빼면 32박까지 의심 8 < 100', G6 다른 부위 — X1 '다른 부위도 어긋남: 날개 42박(●)부터 — 40박 맏이 …'),
 *   N-8e(G4 위상 시험 — T1-위상1 '…는 자리는 맞음 — 3박 못을 그 장치로 옮겨 걸고 턱 바퀴 위상을 0으로 조정'), N-13(G2 사전 설치 역할 — 리허설 2 R2a [2박 보기] → 막내·2),
 *   I-3i(G8 — 안내 박 진행 단계에서 시작한 재생이 다음 보류 단계에서 멈춤·7/7 문구·잠금 뒤 '안내 다시 보기' 0박·낡은 실패 패널 닫기 + #sr-live·패널 마지막 버튼 Tab → btn-rewind).
 *   각 지목은 행동을 뺀(또는 처방대로 고친) 계획을 브라우저 엔진으로 다시 계산해 대조한다. 기존 70항목의 단언은 바꾸지 않았다(I-3h 의 '처음 나간 곳 BODY' 는 관측값만 — 8단계부터 btn-rewind).
 * 8단계 보완 추가(처방 따라하기 검증의 막는 결함 B1·B2 수정 뒤): N-14(B1 — 의심 처방이 교대를 앞둔 장치를 빼라고 하지 않고 값 바꾸기 '2박 조정을 주기 4·위상 0으로 바꾸기'(81068),
 *   B2 — 멈춘 바퀴 처방은 계산으로 확인한 박만: 81037 '16박에 … 가동'(18박은 토글 홀짝이 반대), 82014 '3박 조정 위상 0 + 7박 가동', main-frozen-jaw '어느 빈 박에 가동해도 … 성립하지 않음(계산해 봄)',
 *   I-c — 의심 (1) 갈래 역할 큐 culprit 이 의심을 못 내리면 '다른 부위도' 줄로(81012)). 각 처방·'성립하지 않음'을 빈 칸마다 가동을 넣는 등 브라우저 엔진 다시 계산과 대조.
 *   바뀐 기존 단언: N-8 b(main-frozen-jaw 첫 고칠 것) — '바퀴가 멈춰 있음·가동·다음 박부터 효력' 정규식 → 새 계약 문장 전문 '…가동해도(다음 박부터 효력) 8박 교대가 성립하지 않음(계산해 봄): …'.
 * 9단계 추가(팀장 결정 H1~H7 — 8단계 완결성 검토관 공백): N-15(H3 교대 실패 편집 처방 — wingphase 대표 2건 '5박 조정을 주기 4·위상 2로 바꾸기 … 그러면 39박 날개 교대 성공'·
 *   '7박 조정을 빼기 …', H4 위상 처방 실제 편집 — main-A 날개 4·0 → 31박 의심 '5박 조정을 …위상 2로'[5박 보기], 꼬리 D1 '8박 꼬리 못을 그 장치로 옮겨 걸고 10박 조정을 …'[8박]·
 *   '함께 고칠 것 … 10박'[10박]), N-16(H1 R144 의심 처방이 날개 캠 연결을 빼라고 하지 않음 — 처방 + 7박을 빼면 31박 날개 교대 성공, H5 R1b '9박 조정을 빼거나 …'[9박],
 *   H6 a·b R24 '(원인 하나로 정해지지 않음)' 모순 줄 0·'부위별로 어긋남:'), P-9(H2 실패 패널 첫 열기 지연 — case117·case174·worst-main-A-7 을 1280×800·Pixel 7 새 문맥 ×3,
 *   < 200ms PASS·200~300 WARN·그 이상 FAIL, 다시 열기 = 캐시). 각 처방은 처방대로 고친 계획을 브라우저 엔진으로 다시 계산해 그 교대 성공·첫 실패 해소를 대조한다.
 *   바뀐 기존 단언(계약 변경): N-8 c·N-8b(main-wrong-phase 첫 고칠 것 [7박] 일반 문구 → [3박] '3박 조정을 주기 4·위상 0으로 바꾸기 … 그러면 8박 턱 교대 성공', 처방대로 다시 계산),
 *   N-8 a(I-g 연결 예약 상태·작업대 도구 이름 문장을 더 좁힘), N-8e(T1P1 '턱 바퀴 위상을 0으로 조정(교대 전 빈 박)' → '5박 조정을 주기 4·위상 0으로 바꾸기(지금 …)' + 다음 줄 [5박]),
 *   I-3i(4)(H7 — 되감기만이면 #sr-live '되감아 실패 원인 창을 닫음 — 다시 진행해 확인', 계획이 바뀌면 '계획이 바뀌어 …'; 뒤 화면 '⏮ 되감기' 마우스·터치 항목 추가).
 * 9단계 보완 추가(검수 2회차 — 처방 따라하기 검증의 막는 결함 R211 수정 뒤): N-17(R211 = A + 6박 막내 날개 2·0 + 33박 맏이 날개 4·2 → 45박 막차 놓침 첫 고칠 것
 *   '6박 조정을 빼기 — 그러면 39박 날개 교대 성공'[6박 보기] → 막내·6, 보완 전 처방 '33박 조정을 주기 4·위상 1로 바꾸기'(교대는 고치지만 40박 의심 92 → 100 으로 첫 실패를
 *   앞당김) 없음 — 두 편집을 브라우저 엔진으로 다시 계산해 대조), P-9 계획에 R211 추가(실패 하나의 교대 실패 지목이 예산을 거의 다 씀). 기존 79항목의 단언은 바꾸지 않았다.
 * 10단계 추가(팀장 결정 J1~J8 — 9단계 완결성 검토관 topGaps): 실패 패널은 먼저 뜨고 원인·고칠 것 줄은 다음 작업에서 채운다(J7) — 패널을 기다리는 곳은 모두 줄 채움까지
 *   기다린다(waitFill: 대기 목록 [aria-busy="true"]·[data-testid=diag-pending] 이 없어질 때까지 — openPage 가 waitForSelector('…fail-panel…')를 감싸고 readFailPanel 도 먼저 기다림).
 *   P-9 를 둘로 나눔: P-9 패널 보임(클릭 → 패널 DOM < 100ms PASS·100~200 WARN·그 이상 FAIL, 다시 열기 = 캐시)·P-10 줄 채움(클릭 → 대기 목록이 모두 채워진 때
 *   < 200ms PASS·200~300 WARN·그 이상 FAIL, 그리기까지 = 채움 뒤 rAF 2번은 관측) — 계획에 검토관 9단계 최악 R237·R145·Y22·M-main-81024(pwplans9) 추가, 앱 훅 diagStats.shellMs·fillMs 함께.
 *   I-3j(J7 껍데기·채움·취소: 껍데기에 대기 줄 = 실패 수·aria-busy·초점 = 패널 자체, 채운 뒤 aria-busy=false·첫 버튼 초점·#sr-live '· 고칠 것: …', 클릭과 같은 작업에서 Esc → canceled ≥ 1·calls 0).
 *   N-18(J1·J2 — 검토관 wheelsrc A(Pixel 7)·B(1280×800): 첫 고칠 것이 다른 교대를 잃는 '5박 조정 4·0 + 7박 날개 바퀴 가동' 처방이 아니라 '2박(3박) … 연결 바퀴를 턱 바퀴로 바꾸기
 *   — 그러면 8박 턱 교대 성공'[2(3)박 보기], 처방대로 고친 계획 = 8박 턱 교대 성공·날개 교대 유지·끝까지 성공, 옛 처방은 날개 교대를 잃음; Y210 은 그 편집을 단정 없이 단서로만
 *   '…하면 8박 교대는 되지만 31박 날개 교대를 잃음(계산해 봄)' — 단서 사실을 다시 계산), N-19(J5·J6 — wheelsrc A 꼬리 바퀴(손이 닿지 않아 거부): 닿지 않는 바퀴를 처방하지 않고
 *   버튼 = 거부된 연결 박, Z119 I-g 줄 [거부된 4박 보기], R109 인사 래치 '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 …'[6박 보기], R24 같은 부위 줄 한 번, R186 둘째 단계
 *   버튼 배우 = 첫 편집 배우(맏이)·'함께 확인할 것 — 막내:'), N-20(J3·J4 — X74 '7박 조정을 주기 4·위상 0으로 바꾸기'(2·0 이면 10박 POST_EXIT_CUE), R80 계산된 지목
 *   '12박 꼬리 회전팔 설치를 빼거나 … (같은 박(36박) 턱 퇴장 뒤 부위 큐 실패는 이 패널의 다른 항목 — 따로 고침)').
 *   바뀐 기존 단언(계약 변경): N-8 a(I-g 일반 문구 → J2 넣기 '7박에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공', 따르면 성공),
 *   N-16 R24(J4 — 첫 고칠 것이 '오차 박을 탭해 …'[19] → 계산된 지목 '17박 꼬리 회전팔 설치를 빼거나 …(같은 박(45박) 맏이 막차 놓침은 …)'[17박 보기], 원인 '부위별로 어긋남: 꼬리' →
 *   '17박 둘째: … — 이 행동을 빼면 19박(●) 꼬리 큐가 통과함'), P-9(J7 — 첫 열기는 껍데기라 기준 200 → 100, 줄 채움은 P-10).
 * 11단계 추가(팀장 결정 K1~K7·O-46 — 10단계 완결성 검토관 topGaps 1~6): 원인·고칠 것 줄은 Web Worker(src/ui/diagWorker.ts)가 계산한다(K1).
 *   P-10 기준을 K1(O-46)으로: 줄 채움 사례별 3회 최솟값의 최댓값 < 300ms PASS·300~500 WARN·그 이상 FAIL, 계획에 검토관 10단계 Chromium 최악 12계획(phase10 critic pwworst10.json) 가운데
 *   가장 무거운 다섯 Q105·T1·R134·T13·R41 추가(P-9 와 같은 실행), 표본마다 diagStats().worker·syncCalls 를 함께 적음.
 *   P-11(K1 새 항목): (a) 채우기 전(껍데기 그린 뒤 rAF 2번)·채운 뒤 '⏮ 직전 박'·'↺ 리허설 복원…'·'계속 보기' 화면 위치 차 ≤ 2px(1280×800·Pixel 7·iPad Pro 11 가로·320×640, R237·case174),
 *   (b) __game.diagHold(600)으로 줄 넣기를 늦춘 채 껍데기 '⏮ 직전 박' 자리를 250ms 뒤 실제 탭(1280×800 은 마우스 클릭) → 대기 줄이 남은 동안 눌림·그 버튼·직전 박으로 되감기,
 *   (c) 클릭 → 줄 채움에 주 스레드 진단 0(diagStats.syncCalls 0·worker true·workerCalls = 실패 수), 긴 작업(__game.longTasks, > 50ms)은 관측 — 같은 계획의 동기 경로
 *   (diagWorker(false)) 긴 작업과 대조, (d) Worker 를 지운 페이지(addInitScript)에서 동기 폴백으로 같은 줄(worker false).
 *   N-21(K3·K4): Q8 첫 고칠 것 '1박 날개 회전팔 설치 칸을 1레일·2열로 바꾸기 … (같은 박(35박) 둘째 막차 놓침의 처방이 바뀔 수 있음 — …)'[1박 보기](10단계 '4박 꼬리 회전팔 설치를 빼'
 *   없음) — 따르면 둘째 꼬리 장치가 남고 둘째 패널 '11박 꼬리 못 연결을 12박으로 옮기기 …'[12박 보기], 그것도 따르면 성공(10단계 빼기 + 같은 처방은 19박 꼬리 교대 실패 = 막다른 길);
 *   Q53 '2박 하품 캠 연결 바퀴를 턱 바퀴로 바꾸기 …'[2박 보기](retune '…7박에 막내가 날개 바퀴 ‘가동’' 없음) — 따르면 맏이 패널 '1박에 맏이가 날개 회전팔을 …'[1박], 따르면 성공
 *   (10단계 retune + 맏이 실수 되돌림은 39박 날개 교대 실패).
 *   N-22(K5·K6·K7): R57 래치 자리 뺏김 '9박 맏이의 날개 캠 연결이 머리 경첩에 이미 신호를 걸어 …(래치로 바꾸면 …)'[9박 보기] → 래치로 바꾸면 인사 성공, (s) 퇴장 이동 S7(당기기)·S9(넣기)·
 *   S2(경로 바꾸기)·S0(리허설 1 미루기) '…— 그러면 N박 탑승(다시 계산해 확인)'[이동 박 보기]·'더 일찍 교대하고' 없음 → 따르면 그 박에 탑승, K7 X10 꼬리 '(그러면 18박 둘째 큰 우산 옮기기가
 *   거부됨)' → 따르면 실제로 그 행동이 거부됨, O-47(리허설 1 + 6박 집게 옮기기) '6박 빨래집게 옮기기를 빼기'(10단계 우회 '1박 … 7박으로 옮기기'는 6박 BAD_SHIFT 부작용).
 *   바뀐 기존 단언(계약 변경 K3): N-16·N-19 R24 첫 고칠 것 꼬리 '(같은 박(45박) 맏이 막차 놓침은 이 패널의 다른 항목 — 따로 고침)' → '(같은 박(45박) 맏이 막차 놓침의 처방이 바뀔 수 있음 —
 *   고친 뒤 다시 진행해 확인)', N-20 R80 '(같은 박(36박) 턱 퇴장 뒤 부위 큐 실패는 … — 따로 고침)' → '…실패의 처방이 바뀔 수 있음 — …)'(예산 48 에서 동반 처방을 함께 확인하지 못함 — 단정 없는 단서),
 *   P-10 기준 200/300 → 300/500. E2E_BASE 환경 변수로 이미 떠 있는 다른 서버(대조 빌드)를 볼 수 있다(그때는 빌드·서버를 띄우지 않음).
 * 11단계 보완 추가(처방 따라하기 막는 결함 R185 — K7 의 짝 K7′ newlyAccepted):
 *   N-23: R185(해법 B + 24박 맏이 날개 부채 3레일·3열로 옮기기 + 33박 맏이 큰 우산 3레일·3열 설치) 첫 고칠 것 '…24박 날개 부채 옮기기를 빼기 — 그러면 31박 날개 교대 성공(다시 계산해 확인)
 *   (그러면 33박 맏이 큰 우산 설치가 새로 받아들여짐) (이것만 고치면 36박 퇴장 뒤 부위 큐 실패(턱)로 다시 멈춤 — …)'[24박 보기] — 따르면 31박 교대 성공·33박 설치 받아들여짐(원래
 *   CELL_HAS_DEVICE)·인사 1회 → 0회·첫 실패 36박 턱(예고대로), 그 패널(R185@2) '…33박 큰 우산 설치를 빼거나 …'[33박 보기], 따르면 성공(인사 1회); T14 꼬리 '(그러면 41박 맏이 큰 우산
 *   설치가 새로 받아들여짐)' → 따르면 41박 설치가 실제로 받아들여짐(원래 NO_TOOL); 대조 Q29 '1박에 막내가 턱 부채를 …(그 박 빈 칸에 넣기)' — 3박 연결이 살아나지만(목표 8박 이하 = 수단) 꼬리 없음.
 * 12단계 추가(팀장 결정 L1~L8·O-52 — 11단계 완결성 검토관 topGaps 1~9, 패널 예산 48 → 64):
 *   P-10 을 '실제 흐름'으로(팀장 결정): 계획을 넣고(편집 — 미리 진단 시작) 실패 박 앞으로 간 뒤 1초 기다려 '한 박' → 줄 채움 사례별 3회 최솟값의 최댓값 < 300ms PASS·300~500 WARN·
 *   그 이상 FAIL(새 문맥마다, 13계획 × 1280×800·Pixel 7, diagStats().pf 관측). P-9·I-3j 는 미리 진단을 끈 패널(11단계 K1 경로 — 껍데기 → 채움)을 그대로 재고, K1 경로 줄 채움은 P-9 관측으로 남긴다.
 *   P-12(L7 새 항목): (a) 차가운 흐름(계획을 넣고 실패 박 앞으로 가자마자 '한 박') 줄 채움 < 500ms PASS·그 이상 FAIL, (b) 실제 흐름(미리 진단)·차가운 흐름·동기 경로 줄이 같음,
 *   (c) 편집 연타(A→B→A→B)·되감기 뒤 낡은 미리 진단이 패널을 채우지 않음, (d) 답하지 않는 Worker — 첫 패널만 5초 기한, 다음 패널은 기다리지 않음(< 1.5초·동기)·같은 줄.
 *   N-24(L1): YY42 첫 고칠 것 = 부작용 없는 고쳐짐 '7박에 막내가 못을 턱 바퀴에 …(그 박 빈 칸에 넣기)'(따르면 인사 1회 유지 — 11단계 처방은 4박 래치 받아들여짐·12박 NO_TOOL·인사 0회),
 *   R15 목표 뒤 새 거부 '(그러면 25박 맏이 날개 부채 옮기기가 거부됨)'·Y27 목표 이하 길 밖 새 받아들여짐 '(그러면 4박 맏이 날개 캠 연결이 새로 받아들여짐)' — 따르면 밝힌 대로·성공,
 *   Q29(꼬리 없음)·R185(K7′ 꼬리)는 N-23 사례를 함께 셈. N-25(L2): W6·W26 K4 과차단 바로잡기 — 계산 처방(7박 턱 바퀴 가동·3박 조정 4·0), '…교대를 잃음' 거짓 단서 없음, 연쇄 2번 성공,
 *   Q53(K4 원래 목표)은 N-21 사례. N-26(L3·L5): main-late-maknae·main-late-mat '…{D}박 이동을 ‘달려서 2레일·3열 → 트랩으로 퇴장’으로 바꾸기 — 그러면 {D}박 탑승', 원인 [D+1박] 그대로,
 *   X89 '28박 날개 부채 설치를 빼거나 … (그러면 32박 맏이 날개 부채 옮기기도 대상이 없어 거부됨)' — 따르면 성공(11단계 '32박 옮길 칸' 처방은 예고 없는 45박 꼬리 실패).
 *   N-27(L4·L6·L8): Y33 계산 처방 승격 '꼬리 19박(●) 교대 실패 — 6박 …'[6박 보기]·일반 문구는 다음 줄(Y210 은 N-18), Q8 꼬리 원인 줄 복구(N-21), YY53 다른 부위 줄 단서,
 *   R57 K5 '래치로 바꾸기'만(N-22). scenarioBlame10 의 모든 사례에서 다른 부위 줄은 계산 표지나 '확인하지 못함' 단서를 가짐(L8 a).
 *   바뀐 기존 단언(계약 변경 — 예산 64·L1~L8): N-12 X1·N-14 IC·N-20 R80 다른 부위 줄 끝 '(이 행동을 빼면 통과 — 다시 계산해 확인)'(L8 a), N-16 R144 원인 순서 [5,6,8] → [5,6,13](턱 다른 부위
 *   줄이 계산된 13박 지목 — 예산 64), N-16·N-19 R24·N-20 R80 동반 꼬리 '…처방이 바뀔 수 있음 — …' → '…이 패널의 다른 항목 — 따로 고침'(64 에서 동반 처방과 함께 확인)·R24 원인 순서에 12 추가,
 *   N-16 R155 기본 예산은 (2) 갈래 '29박 조정을 빼거나 …'(64) — (3) 갈래는 R155@48(__game.diagBudget(48))로, N-18 Y210 첫 고칠 것 = L4 승격 줄 [6박]·단서는 다음 줄,
 *   N-22 R57 '…래치로 바꾸거나 빼기(래치로 바꾸면 …)' → '…래치로 바꾸기(그러면 …)'(L8 b), X10 '…가 거부됨' → '…도 대상이 없어 거부됨'(L5), P-10 기준 흐름(K1 클릭 → 채움 → 실제 흐름).
 * 13단계 추가(팀장 결정 M1~M8 — 12단계 완결성 검토관 topGaps 1·2·3·4·6·7·8d, O-59~O-63):
 *   P-12 (a) 를 둘로(M8): (a-wait) 지금 방식(Playwright '한 박' 왕복 사이 디바운스가 지나 미리 진단 계산 중 — 대개 wait)·(a-miss) 같은 evaluate 안에서 setPlan·goto 뒤 디바운스 전에
 *   element.click() '한 박'(미리 진단을 보내기 전 — miss, 11단계 K1 경로), 둘 다 < 500ms. P-13(M3 새 항목): 미리 진단 Worker 만 무응답(패널 Worker 정상)일 때 실제 흐름 첫 패널부터
 *   줄 채움 < 1.5초·같은 줄(기다림이 1초를 넘으면 같은 키를 패널 Worker 에도 보내 먼저 온 결과를 씀).
 *   N-28(M1·M2·M7): MM756 승격 확인 몫으로 올린 '꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 바퀴를 꼬리 바퀴로 …'(따르면 35박 실패 둘 다 해소)·Q107 승격 줄 끝 '(이것만 고치면 29박 의심
 *   한도 도달은 그대로 남음 — 그다음 고칠 것 참고)'·MM4945·R145(반증된 처방 뒤 승격 — M7). N-29(M4): Y117·YY65 '(그러면 인사 0회·이른 인사 0회가 됨 — 계산해 봄)'(따르면 밝힌 대로),
 *   R185 '(그러면 인사가 0회가 됨 — 계산해 봄)'·YY42 꼬리 없음(N-23·N-24 사례). N-30(M5·M6): M5 '그 연결을 빼도 9박 인사 래치 연결이 거부됨(계산해 봄)'·R177@2 예산 단서,
 *   DEP3·DEP4 '외 1개'·'외 2개 이상도 대상이 없어 거부됨', L2 '고칠 길이 막힘'·'잃음', FRESH 잔여 예고 freshFailure, K5 '바꿔도 거부됨'·'바꾸면 … 교대를 잃음'. 스크린샷 78~84.
 *   새 꼴마다 처방(또는 단서·사실)의 편집을 브라우저 엔진으로 처음부터 다시 계산해 대조(인사 수·이른 인사 수까지). 낭독 '고칠 것: …'(srLead)·꼬리가 첫 고칠 것 한 줄에만(onlyLead).
 *   바뀐 기존 단언(계약 변경 M2·M4 — 문구가 덧붙음, 사실은 outs 로 다시 계산): N-11 U1·N-12 U6·U8 첫 고칠 것 끝 '(그러면 인사가 1회가 됨 — 계산해 봄)'(따르면 인사 0 → 1),
 *   N-18·N-27 Y210 첫 고칠 것 끝 '(그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄) (이것만 고치면 20박 막내 막차 놓침은 그대로 남음 — 그다음 고칠 것 참고)'·다른 부위 줄 끝 인사 꼬리,
 *   N-22 X10 끝 '(그러면 인사가 1회가 됨 — 계산해 봄)', N-23·N-24 R185 K7′ 꼬리 뒤 '(그러면 인사가 0회가 됨 — 계산해 봄)'·R185@2 끝 '(그러면 인사가 1회가 됨 — 계산해 봄)',
 *   N-27 Y33 끝 '(이것만 고치면 20박 막내 막차 놓침은 그대로 남음 — 그다음 고칠 것 참고)', N-24 YY42 인사 꼬리 없음 단언 추가.
 * 14단계 추가(팀장 결정 N1~N8 — 13단계 완결성 검토관 topGaps 1·2·4·6·7, O-71~O-75):
 *   P-14(N3 새 항목 — UI 흐름 담당 패치): (a) 패널 Worker 만 무응답 + miss 패널 → 보낸 지 1초 뒤 미리 진단 Worker 에도(대칭 경합) 첫 패널 < 1.5초, 멈춤 판정 뒤 기한 0,
 *   (b) 미리 진단 Worker 멈춤 판정·복구로 다시 보낸 미리 진단 직후 패널 → 경합 기한 0(raceLimit 0·raceAt < 100ms) — 줄은 모두 동기 줄과 같음.
 *   N-31(N1): 인사 래치 연결 자신의 값(동력원·작동기)이 인사 규칙과 맞지 않음 — BB10(Pixel 7) 첫 고칠 것 '9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(지금 빨래집게 — 거부됨: …)
 *   — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)'[9박 보기] → 맏이·9, 13단계 '…그 연결을 다른 작동기로 옮기기(…)' 없음, 따르면 9박 래치 ok·끝까지 성공(인사 1·이른 0),
 *   13단계 명령대로 2박 하품 캠을 꼬리 회전팔로 옮기면 20박 막차 놓침(대조) / Y187(1280×800) '…동력원을 커튼콜 큐로·작동기를 머리 경첩으로 바꾸기(지금 턱 바퀴·빨래집게 — …)' → 따르면 해법 A.
 *   N-32(N2): 두 편집 묶음 — WW13(Pixel 7, 같은 배우 두 실수) '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 못 연결 작동기를 빨래집게로 바꾸기(지금 날개 회전팔) · 3박 조정을 주기 4·위상 0으로
 *   바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 4박 맏이 쌍못 연결이 새로 받아들여짐)'[2박 보기] → 막내·2(같은 배우 — 함께 고칠 것 줄·[3박] 버튼 없음),
 *   낭독 '고칠 것: …', 하나씩만 고치면 8박 턱 교대 실패·둘 다면 성공·끝까지 성공 / YY42 3단계(1280×800, 배우가 다른 꼴) '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 하품 캠 연결을 빼기
 *   · 4박 인사 래치 연결 도구를 쌍못으로 바꾸기(…) — …'[2박 보기] → 막내·2 + 다음 줄 '함께 고칠 것(2박 하품 캠 연결 빼기와 함께) — 맏이: …'[4박 보기] → 맏이·4, 따르면 끝까지 성공.
 *   바뀐 기존 단언(계약 변경 N2·N6 — 묶음 줄이 첫 항목 첫 고칠 것 자리에 들어가고 원래 첫 고칠 것은 그다음): N-8d T2 첫 고칠 것 = 묶음 '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기:
 *   1박 빨래집게 설치 칸을 2레일·1열로 바꾸기(지금 3레일·1열) · 3박 못 연결 작동기를 빨래집게로 바꾸기(지금 턱 부채) — …'[1박 보기] → 막내·1, 7단계 '…지금 자리로는 맞지 않음 …' 줄은
 *   그다음 고칠 것 [3박 보기](따르면 = T1 다시 걸기 계획 → 끝까지 성공), N-19 Z119 첫 고칠 것 = 묶음 '…4박 못 연결을 3박으로 옮기기(…) · 7박에 막내가 턱 바퀴를 주기 4·위상 0으로 조정(그 박 빈 칸에 넣기)
 *   — …'[3박 보기](I-g 줄은 그다음 [4박 보기], 따르면 끝까지 성공), N-27 YY53 첫 고칠 것 = 묶음 '…1박 턱 부채 설치 칸을 3레일·1열로 바꾸기(…) · 2박 못 연결 작동기를 턱 부채로 바꾸기(…) — …'
 *   [1박 보기](원래 첫 고칠 것은 그다음 [8박 보기], 따르면 8박 턱 교대 성공·첫 실패 24박 의심으로 뒤로), N-30 M5 첫 고칠 것 = 인사 래치 묶음 '9박 인사 래치 연결 거부 — 두 곳을 함께 고치기:
 *   6박 못 연결을 빼기 · 8박 꼬리 못 연결을 빼기 — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)'[6박 보기] + '함께 고칠 것(6박 못 연결 빼기와 함께) — 둘째: 8박 꼬리 못 연결을 빼기'
 *   [8박 보기] + 13단계 줄 끝 N6 꼬리 '(빼면 8박 둘째의 꼬리 못 연결이 새로 받아들여져 머리 경첩을 다시 막음)' — 따르면 9박 래치 ok·끝까지 성공(인사 1·이른 0). 스크린샷 85~87.
 * 15단계 추가(팀장 결정 V1~V9 — 14단계 완결성 검토관 topGaps 3·4a·5·8, O-79·O-81~O-83):
 *   N-33(V2): R177(Pixel 7) J5 받아들여지는 갈래 '…그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)'[6박 보기] → 막내·6 — 14단계 '…빼거나 다른 작동기로'
 *   없음, 따르면 9박 래치 ok·교대 유지·끝까지 성공(인사 1·이른 0), 대조 '다른 작동기로'대로 꼬리 부채로 옮기면 35박 의심 한도.
 *   N-34(V3): 래치 연결 예약이 있으면 거부 사유와 무관하게 래치 자신의 값·박 — RB(Pixel 7) '7박 인사 래치 연결을 9박으로 옮기기(지금 7박에서는 거부됨: …) — …'[9박 보기],
 *   NSA(1280×800) '9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(지금 턱 부채 — 거부됨: 설치된 작동기가 없음) — …', EARLY(Pixel 7) '…동력원을 커튼콜 큐로 바꾸기(지금 턱 바퀴)
 *   — 그러면 인사 1회·이른 인사 0회가 됨(다시 계산해 확인)'(따르면 인사 1·이른 0), NOLEGAL 사실 '…같은 배우의 다른 빈 박으로 옮겨도 받아들여지지 않음(계산해 봄) (인사 래치는 맏이 작업대 도구)'
 *   (4·7·9·12박 다시 계산), V_4 묶음(1280×800) '9박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 7박 하품 캠 연결을 빼기 · 9박 … 동력원을 커튼콜 큐로 바꾸기(…) — …'[7박 보기]
 *   + 함께 고칠 것 [9박 보기] — 7박만 빼면 이른 인사로 실패·값만이면 거부·둘 다면 성공. 14단계 일반 문구 '맏이가 퇴장 전 빈 박에 ‘설치 → 인사 래치’를 …' 없음.
 *   N-35(V4): O2_10(Pixel 7) 설치 빠뜨림 묶음 '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 막내가 빨래집게를 2레일·1열에 설치(그 박 빈 칸에 넣기) · 2박 하품 캠 연결 작동기를
 *   빨래집게로 바꾸기(…) — …'[1박 보기], 원인 줄 끝 계산 사실 '· 턱 창 안에 설치된 장치 없음(막내 작업대의 빨래집게·턱 부채 설치 예약 없음)'(8박 시작 상태·계획·장치 IoU 로 대조),
 *   하나씩은 8박 실패·둘 다면 성공 / O2_4(1280×800) — 1회차(Q 80)는 묶음 없이 사실만, 15단계 보완 Q 96 에서 '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 맏이가 날개 회전팔을
 *   1레일·2열에 설치(…) · 4박 쌍못 연결 작동기를 날개 회전팔로·바퀴를 날개 바퀴로 바꾸기(…) — …'[1박 보기] → 맏이·1, 원인 줄 사실은 그대로, 하나씩은 39박 실패·둘 다면 끝까지 성공.
 *   N-36(V5): OO44 3단계(1280×800)·W2_2 2단계(Pixel 7) G7 표지 힌트 '…{b}박 조정을 빼면 39박 날개 교대를 잃음(계산해 봄) — 바퀴 주기·위상을 다시 맞추기(…)'(빼기 명령·'그 전 값' 없음)
 *   — 빼면(그 전 값이어도) 39박 날개 교대 실패·원래 성공. 15단계 보완(되살리기 묶음 blameRestorePair): W2_2 2단계 첫 고칠 것 = '턱 장치는 … — 두 곳을 함께 고치기: 4박 쌍못 연결 바퀴를
 *   턱 바퀴로 바꾸기(지금 날개 바퀴) · 33박 조정을 빼기 — 그러면 39박 날개 교대 성공 · 44박까지 실패 없음(다시 계산해 확인)'[4박 보기] → 맏이·4, V5 사실 단서는 그다음 고칠 것 [33박 보기] —
 *   묶음대로면 39박 교대·44박까지 실패 0·끝까지 성공(인사 1·이른 0), 빼기만 45박 막차 놓침·바꾸기만 44박 턱 큐(스크린샷 94). OO44 3단계는 후보 안에 없어 V5 단서 그대로.
 *   15단계 보완(Q 96 — 1회차 Q 80 에서 잃은 14단계 묶음): N-32 에 OO37(Pixel 7) '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 4박 쌍못 연결 바퀴를 날개 바퀴로 바꾸기(지금 턱 바퀴)
 *   · 5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 8·위상 5 — 거부됨: 허용 주기: 2·4) — …'[4박 보기] → 맏이·4 — 하나씩은 39박 실패(동력원만은 31박 의심 한도)·둘 다면 해법 A(끝까지 성공).
 *   바뀐 기존 단언(계약 변경 V2·V6): N-19 R109 첫 고칠 것 '…빼거나 다른 작동기로(빼면 …)' → '…그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)'(스크린샷 59),
 *   N-30 R177@2 예산 단서 '…빼거나 다른 작동기로(빼면 래치 연결이 받아들여지는지는 …)' → '…그 연결을 빼면 9박 인사 래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함',
 *   N-32 YY42 3단계(V6 — O-82)·N-30 M5 에 '함께 고칠 것' 줄 위치 단언 추가(첫 항목 둘째 줄·class fix partner·창 안·스크롤 0, YY42 3단계·V_4 는 Tab 순서까지 — 스크린샷 87·81 다시 찍음).
 *   스크린샷 88~94(94 는 2회차 — 되살리기 묶음).
 * 독립 검수 수정(15단계 75cbe48 외부 검수 RV1~RV5 — 팀장 결정):
 *   N-37(RV2 lock.py): 해법 A 43박(마지막 퇴장 — 잠김)에서 맏이 초상 → ◀ → 43박 읽기 전용(🗑·분류 없음·잠금 이유), 키보드·칸 탭·끌어 놓기·타임라인 지난 박도 계획 그대로,
 *   '↺ 42박으로 복원…'·실패 패널 '리허설 복원…'(기본 42박) 뒤 다시 편집. N-38(RV4): 첫 리허설 집게 드래그·탭 설치 뒤 4/7 '설치' 버튼이 화면 안(Pixel 7·iPad 가로).
 *   N-39·N-39b·N-39c(RV5): 세 무대 마지막 박에 첫 완주·처음부터 관람·새로고침 계속하기 어느 길로도 결과 창(+'다음 무대'). 스크린샷 95~97.
 *   N-40(RV3 bow.mjs): 110박 인사 실패 패널의 '인사 래치 연결 예약이 없음 — …신호…' 줄과 '인사 판정: …창 안 n회(구간) · 이른 인사 k회(…) — C박 커튼콜 …' 줄이
 *   같은 페이지 엔진 기록(bowTrack 다시 세기 = outcome.bowCount·earlyBows, 커튼콜 bowClass, 계획 래치·머리 경첩 연결)과 같음 — NAIL(중복·이른 24)·NOLATCH(0회)·EARLY(이른 1). 스크린샷 98.
 *   D3-UI-4(RV1 cover.mjs): 해법 A + 40박 날개 정지 42박 맏이·날개 가동 지연 10박 막내 = 노출 141/383·'◉ 노출 최대 37%'·+10, 해법 A 같은 박 +0. 스크린샷 99.
 *   바뀐 기존 단언(계약 변경 RV2): I-3i (4a) — 잠긴 M6 44박 패널의 둘째 24박 🗑 는 이제 없음(읽기 전용) → G8-3 '계획이 바뀌어 …'는 잠기지 않은 main-late-mat 45박 패널에서
 *   맏이 45박 🗑 로 본다(staleDeleteRV2). D3-UI-2 는 단언 그대로(≤ 0.10·+0)이고 42박 값만 0.010 → 0.023(목표 윤곽을 엄폐물로 세지 않음).
 * 재검수(1864b0b 외부 재검수 RV6~RV10 — 56e668a·bcc01a7·1ba1c57, RV6 보강 ui-c):
 *   N-41(RV6 restore.cjs S1·S2·S3·S6): 결과 창(성공·실패)에서 연 '↺ 리허설 복원…'을 '취소'·Esc·바깥 탭으로 닫으면 같은 결과 창·'다음 무대'·처음 초점, 마지막 박(22)으로
 *   확정하면 그 결과 창(21박 확정은 결과 없이 21박), 실패 패널(리허설 1 16박·잠긴 46박)에서 연 '취소'·Esc 는 그 박 패널(같은 줄·진단 계측 그대로), 잠금 이유 '취소'는 닫기만.
 *   N-42(RV7 S4·S5): main-A 108박 재생 중 메뉴 → '↺ 리허설 복원…' 3.8초 동안 박·복원 창 그대로(110박 결과 창이 덮지 않음)·취소해도 다시 재생 안 함, 메뉴만·내보내기도 멈춤.
 *   N-43(RV8 stopped-signal): 해법 B 9박 쌍못(턱 바퀴→머리 경첩)·12박 턱 바퀴 정지 → 110박 래치 줄 '…턱 바퀴에 이어져 있지만 턱 바퀴가 12박 맏이의 정지로 멈춰 있어
 *   신호가 오지 않음'('신호를 받음' 없음)·판정 관측 줄·처방 줄 1864b0b 그대로, 가동 안 된 바퀴(IDLE)·가동 중 발화 없음(QUIET — M6 K5 LOST) 갈래도 엔진 기록(R-6.2·6.3 다시 셈)과 같음.
 *   N-40 은 래치 줄 정규식을 RV8 갈래 전체로 넓히고('…신호를 받음' 끝만 → rv8CheckLatch) 갈래마다 엔진 기록(바퀴 가동·가동 이력·멈춘 박·배우)과 대조한다(NAIL = 받음).
 *   N-44(RV9, iPad Pro 11 프로필은 Chromium — W-1): 같은 계획 110박(35박 퇴장 뒤 잠김) 패널 꼬리 fail-tail '🔒 35박 … ‘N박 보기’로 원인을 확인한 뒤 ‘↺ 리허설 복원…’(기본 34박)…'
 *   = 패널·잠금 칩 복원 창 기본값 34·'9박 보기' 뒤 잠금 안내. N-45(RV10): 리허설 1 작은 집게 16박 실패 → 새로고침 → '계속하기' = 16박 패널·btn-fail-reopen(Worker 3초 늦춰도 같은 줄),
 *   22박 실패 결과 창 btn-result-failpanel '✕ 16박 실패 원인 보기' → 16박 패널 → '계속 보기' → 결과 창(이어하기 뒤에도). N-46(RV6 보강 result-reopen.cjs A~E): 결과 창을
 *   Esc·바깥 탭으로 닫으면 마지막 박 진행 조작 줄 '재생' 자리에 '🏁 결과'(btn-result-reopen — 화면 안·44px·Tab 으로 닿음) → 같은 결과 창 → '다음 무대', 실패 결과·비모달 패널 중에도,
 *   마지막 박 전·모달·결과 창 열림에서는 숨김. 기준 빌드(1864b0b, E2E_BASE)에서는 N-41~N-46 FAIL·N-37~N-40·D3-UI-4 PASS. 스크린샷 100~105.
 * 재재검수(a97aae9 외부 재재검수 O-112·O-115 — 팀장 결정 1~8):
 *   N-47(O-112 locked-guidance.py·impl/o112.cjs, 1280×800·Pixel 7): main-late-dul 50박(43박 마지막 퇴장 뒤 잠김)에서 다시 연 35박 실패 패널 꼬리 '(기본 34박)'·패널 복원 34 →
 *   '취소' → '35박 보기' = 잠금 칩 '↺ 34박으로 복원…'·안내 '…고치려면 ‘34박으로 복원…’'·칩 복원 창 기본 34(빠른 칸 '잠기기 전(42박)'·잠금 이유 본문 '…42박 이전으로' 그대로), 같은 커서의
 *   다음 박·타임라인에서 유지·메뉴 복원은 42, 결과 창 첫 실패 줄 '35박 보기'도 34 → 확정하면 34박에서 35박 둘째 편집, 되감기·무대 다시 불러오기·실패 맥락 없는 타임라인 보기는 42,
 *   RV9 계획 '9박 보기'는 34 그대로. N-48(O-115 focus.py·impl/o115.cjs): 잠긴 커서 '9박 보기'(110박 인사 실패)·'35박 보기'(50박) 뒤 250ms 초점 = 잠금 칩 btn-lock-restore
 *   (1280×800 Enter·클릭, Pixel 7 탭 — 5.5초 뒤에도), 칩 aria-label ⊇ 보이는 글 '34박으로 복원…'·'리허설 복원'·'{박}박 {배우}'·'고칠 수 있'(맥락 없으면 '42박으로 복원…'·보던 박),
 *   잠기지 않은 키보드 보기 = 분류 버튼, 배우 없는 줄 = 진행 조작 줄. 기준 빌드(a97aae9, E2E_BASE)에서는 N-47·N-48 FAIL·N-37~N-46·D3-UI-4 PASS. 스크린샷 106·107.
 * 결과 표를 stdout 에 내고, FAIL 이 하나라도 있으면 종료 코드 1. 띄운 서버는 끝날 때 반드시 종료한다.
 *
 * 옵션
 *   --no-shots    스크린샷(docs/qa/*.png)을 찍지 않는다(일시정지도 하지 않고 순수 연속 재생).
 *   --no-build    서버를 직접 띄울 때 `vite build` 를 건너뛴다(dist/ 를 그대로 씀).
 *   --only=a,b    일부 묶음만: d6, drag, d2, main, fail, judge, bound, hold, reh2, d5, layout, keys, a11y, blame, lat, webkit, rv
 *                 (5단계: I-3b·I-3c·I-3d·I-3e 는 keys, N-8b 는 bound, N-9 는 hold 묶음.
 *                  6단계: N-8c 는 bound, N-9b 는 hold, I-3f·I-3g 는 keys 에 들고 a11y 로 그 둘만 돌릴 수도 있다.
 *                  7단계: N-9c·N-10 은 hold, N-8d 는 bound, O-16 은 fail, I-3h 는 keys·a11y 에 들고, 새 묶음 blame = N-9c·N-10·N-8d·O-16.
 *                  8단계: N-11·N-12 는 hold, N-8e·N-14 는 bound, N-13 은 reh2, I-3i 는 keys·a11y 에 들고, blame = 7단계 넷 + N-11·N-12·N-8e·N-13·N-14.
 *                  9단계: N-15 는 bound, N-16 은 hold, P-9 는 fail 에 들고, blame 에 N-15·N-16 을 더하고, 새 묶음 lat = P-9 만.
 *                  9단계 보완: N-17 은 bound·blame.
 *                  10단계: N-18 은 bound·blame, N-19 는 hold·blame, N-20 은 bound·blame, P-10·I-3j 는 fail·lat(P-9 와 같은 실행), I-3j 는 a11y 에도.
 *                  11단계: P-11 은 fail·lat(P-9·P-10 다음), N-21 은 bound·blame, N-22 는 hold·blame. 11단계 보완: N-23 은 bound·blame.
 *                  12단계: P-10(실제 흐름)·P-12 는 fail·lat(P-11 다음), N-24·N-25·N-27 은 bound·blame, N-26 은 hold·blame.
 *                  13단계: P-13 은 fail·lat(P-12 와 같은 실행), N-28·N-29 는 bound·blame, N-30 은 hold·blame.
 *                  14단계: P-14 는 fail·lat(P-13 과 같은 실행), N-31·N-30 은 hold·blame, N-32 는 bound·blame.
 *                  15단계: N-33·N-34·N-36 은 hold·blame, N-35 는 bound·blame.
 *                  독립 검수 수정: N-37·N-39 는 d5, N-38 은 drag, N-40 은 hold·blame, D3-UI-4 는 judge, 새 묶음 rv = N-37~N-40·D3-UI-4.
 *                  재검수: N-41·N-42·N-44·N-45·N-46 은 d5, N-43 은 hold·blame 에 들고, rv = N-37~N-46·D3-UI-4.
 *                  재재검수: N-47 은 d5, N-48 은 d5·a11y 에 들고, rv = N-37~N-48·D3-UI-4)
 *
 * 스크린샷: 기기 이름 에뮬레이션(Pixel 7·iPad 등)은 그 기기의 배율로 찍고, 장당 500KB 를 넘으면
 *   브라우저 캔버스로 CSS 2배 크기로 다시 표본화하고, 그래도 크면 채널당 색 단계를 64→32 로 줄인 PNG,
 *   마지막으로 1.5배·1배로 내린다(JPEG 는 쓰지 않는다).
 *   기기 이름이 없는 360×740 은 사람용 배율 2 로 찍는다. 결과 JSON 은 docs/qa/tmp/e2e-results.json(gitignore).
 *
 * 조작은 화면과 같은 경로를 쓴다: 버튼은 page.tap(터치), 무대 뒤 캔버스는 window.__game.point(대상)로 얻은
 * 화면 좌표를 터치로 탭, 드래그는 CDP Input.dispatchTouchEvent 로 touchStart→touchMove×N→touchEnd.
 * 상태 확인에는 QA 훅 window.__game(src/ui/debug.ts)을 읽는다.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QA_DIR = path.join(ROOT, 'docs', 'qa');
const TMP_DIR = path.join(QA_DIR, 'tmp');
const PORT = 4173;
// 11단계: E2E_BASE 가 있으면 이미 떠 있는 그 서버만 본다(대조 빌드 확인용 — 빌드·서버를 띄우지 않음)
const EXT_BASE = process.env.E2E_BASE || null;
const BASE = EXT_BASE ?? `http://localhost:${PORT}/`;
const SHOT_LIMIT = 500 * 1000; // 500KB(10진) — 장당 한도

const argv = process.argv.slice(2);
const NO_SHOTS = argv.includes('--no-shots');
const NO_BUILD = argv.includes('--no-build');
const ONLY = (() => {
  const a = argv.find((x) => x.startsWith('--only='));
  return a ? new Set(a.slice(7).split(',').map((s) => s.trim()).filter(Boolean)) : null;
})();
const want = (k) => !ONLY || ONLY.has(k);

// ───────────────────────────── Playwright 불러오기(전역 설치) ─────────────────────────────

const require = createRequire(import.meta.url);
function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    const r = spawnSync('npm', ['root', '-g'], { encoding: 'utf8' });
    const g = (r.stdout || '').trim();
    if (g) return createRequire(path.join(g, 'noop.js'))('playwright');
    throw new Error('playwright 를 찾을 수 없음 (전역 설치 필요, 이 스크립트는 설치하지 않는다)');
  }
}
const pw = loadPlaywright();
const { chromium, devices } = pw;
const PW_VERSION = (() => {
  try {
    return require('playwright/package.json').version;
  } catch {
    return '?';
  }
})();

// ───────────────────────────── 결과 표 ─────────────────────────────

/** @type {Array<{id:string,title:string,env:string,observed:string,verdict:'PASS'|'FAIL'|'WARN'|'INFO',kind:string}>} */
const results = [];
function record(id, title, env, verdict, observed, kind = '에뮬레이션(헤드리스 Chromium)') {
  results.push({ id, title, env, observed, verdict, kind });
  const mark = verdict === 'PASS' ? '✓' : verdict === 'FAIL' ? '✕' : verdict === 'WARN' ? '△' : '·';
  console.log(`  ${mark} ${id} ${title} — ${verdict} · ${observed}`);
}
const shots = [];
const consoleErrors = [];

// ───────────────────────────── 유틸 ─────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function stableStringify(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  return `{${Object.keys(v)
    .sort()
    .filter((k) => v[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`)
    .join(',')}}`;
}
const hashOf = (v) => createHash('sha256').update(stableStringify(v)).digest('hex').slice(0, 16);

async function alive() {
  try {
    const r = await fetch(BASE, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
}

// ───────────────────────────── 서버 ─────────────────────────────

let server = null;
let serverNote = '';
async function ensureServer() {
  if (await alive()) {
    serverNote = `이미 떠 있는 ${BASE} 재사용(빌드 생략)`;
    return;
  }
  if (EXT_BASE) throw new Error(`E2E_BASE ${EXT_BASE} 가 응답하지 않음(서버를 먼저 띄울 것)`);
  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!NO_BUILD) {
    process.stdout.write('· vite build … ');
    const b = spawnSync(process.execPath, [viteBin, 'build'], { cwd: ROOT, encoding: 'utf8' });
    if (b.status !== 0) {
      console.log('실패');
      console.log(b.stdout, b.stderr);
      throw new Error('vite build 실패');
    }
    console.log('완료');
  }
  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) throw new Error('dist/index.html 없음 — npm run build 먼저');
  server = spawn(process.execPath, [viteBin, 'preview', '--host', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  server.stdout.on('data', (d) => (log += d));
  server.stderr.on('data', (d) => (log += d));
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    if (await alive()) {
      serverNote = `vite preview --host --port ${PORT} --strictPort 직접 실행(pid ${server.pid})${NO_BUILD ? ', 빌드 생략' : ', 직전 vite build'}`;
      return;
    }
    if (server.exitCode !== null) break;
    await sleep(200);
  }
  stopServer();
  throw new Error(`미리보기 서버가 뜨지 않음\n${log}`);
}
function stopServer() {
  if (!server || server.exitCode !== null) return;
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch {
    try {
      server.kill('SIGTERM');
    } catch {
      /* 이미 종료 */
    }
  }
}
process.on('SIGINT', () => {
  stopServer();
  process.exit(130);
});
process.on('exit', stopServer);

// ───────────────────────────── 브라우저·문맥 ─────────────────────────────

let browser = null;
let helper = null; // 스크린샷 재표본화용 빈 페이지

const LAYOUTS = [
  { id: 'L-1', name: 'Pixel 7 세로', device: 'Pixel 7', shot: null, addressBar: true },
  { id: 'L-2', name: 'Pixel 7 가로', device: 'Pixel 7 landscape', shot: '12-L2-pixel7-가로-종합무대' },
  { id: 'L-3', name: 'Galaxy S9+ 세로', device: 'Galaxy S9+', shot: '13-L3-galaxy-s9plus-세로-종합무대' },
  {
    id: 'L-4',
    name: '360×740 세로(안드로이드 표준 폭)',
    custom: { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    shot: '14-L4-360x740-세로-종합무대',
  },
  { id: 'L-5', name: 'iPad (gen 7) 세로', device: 'iPad (gen 7)', shot: '15-L5-ipad7-세로-종합무대' },
  { id: 'L-6', name: 'iPad (gen 7) 가로', device: 'iPad (gen 7) landscape', shot: '16-L6-ipad7-가로-종합무대' },
  { id: 'L-7', name: 'iPad Pro 11 가로', device: 'iPad Pro 11 landscape', shot: '17-L7-ipadpro11-가로-종합무대' },
];

function ctxOptions(spec) {
  if (spec.device) {
    const d = devices[spec.device];
    if (!d) throw new Error(`기기 이름 없음: ${spec.device}`);
    const { defaultBrowserType: _ignored, ...rest } = d;
    return rest;
  }
  // 사용자 지정 크기: 기본은 안드로이드 UA(360×740), spec.custom.userAgent 가 있으면 그것(1280×800 은 데스크톱 Chrome UA)
  const ua = devices['Galaxy S9+'].userAgent;
  return { userAgent: ua, ...spec.custom };
}
function envLabel(spec) {
  const o = ctxOptions(spec);
  const vp = o.viewport;
  return `${spec.device ? `${spec.device}` : '사용자 지정'} ${vp.width}×${vp.height} 배율 ${o.deviceScaleFactor ?? 1}${o.hasTouch ? ' 터치' : ''}${o.isMobile ? ' 모바일' : ''}`;
}

/** 키보드 검사(I-3b·I-3c·I-3d·I-3e) 크기: 데스크톱 1280×800(터치 없음) · iPad Pro 11 가로(키보드 연결 태블릿) */
const KBD_SPECS = [
  {
    name: '1280×800',
    custom: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false, userAgent: devices['Desktop Chrome'].userAgent },
    shot: '29-I3b-키보드-건너뛰기링크-1280x800',
    shotTl: '30-I3e-타임라인-선택칸-초점테두리-1280x800',
    shotStep: '34-I3f-리허설1-박진행단계-한박초점-1280x800',
    shotMenu: '35-I3g-메뉴-키안내-배경inert-1280x800',
    shotHold: '40-I3h-리허설1-안내보류-힌트-1280x800',
    shotFlow: '47-I3i-리허설1-재생보류-7of7-1280x800',
  },
  { name: 'iPad Pro 11 가로', device: 'iPad Pro 11 landscape' },
];

async function openPage(spec, tag) {
  const ctx = await browser.newContext(ctxOptions(spec));
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text());
  });
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('dialog', (d) => d.accept().catch(() => {}));
  page._errs = errs;
  page._tag = tag;
  page._spec = spec;
  // 10단계 J7: 실패 패널은 먼저 뜨고 원인·고칠 것 줄은 다음 작업에서 채운다. 실패 패널을 기다리는 곳(선택자에 fail-panel, state ≠ detached)은
  // 줄 채움까지 기다린다(waitFill — 패널이 없거나(결과 창) 대기 목록이 없으면 바로 통과). 껍데기를 직접 보는 검사(I-3j)는 page._wfs(원래 함수)를 쓴다.
  const wfs = page.waitForSelector.bind(page);
  page._wfs = wfs;
  page.waitForSelector = async (sel, opts) => {
    const r = await wfs(sel, opts);
    if (typeof sel === 'string' && sel.includes('fail-panel') && opts?.state !== 'detached') await waitFill(page, opts?.timeout ?? 30000);
    return r;
  };
  return { ctx, page, errs };
}

/**
 * 10단계 J7 — 실패 패널 줄 채움 대기. 패널이 없거나, 패널 안에 대기 목록(ul[aria-busy="true"]·li[data-testid=diag-pending])이 없으면 통과.
 * 9단계 이전 빌드(대조 확인)는 대기 목록이 없으므로 바로 통과한다.
 */
async function waitFill(page, timeout = 30000) {
  await page.waitForFunction(
    () => {
      const p = document.querySelector('[data-testid=fail-panel]');
      return !p || (!p.querySelector('[aria-busy="true"]') && !p.querySelector('[data-testid=diag-pending]'));
    },
    null,
    { timeout, polling: 20 },
  );
}
async function closePage(ctx, page) {
  for (const e of page._errs) consoleErrors.push({ tag: page._tag, text: e });
  await ctx.close();
}

async function fresh(page) {
  await page.goto(BASE);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('[data-testid=title]');
}

const g = (page, fn, arg) => page.evaluate(fn, arg);

/** 부드러운 스크롤·다시 그리기가 멈출 때까지 */
async function settle(page, ms = 120) {
  // 화면은 선택·예약 뒤 rAF 두 번 뒤에 부드러운 스크롤을 건다 → 먼저 두 프레임 기다린 뒤 멈춤을 잰다
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  let last = await page.evaluate(() => window.scrollY);
  for (let i = 0; i < 25; i++) {
    await sleep(ms);
    const y = await page.evaluate(() => window.scrollY);
    if (y === last) break;
    last = y;
  }
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function waitGame(page, fn, arg, timeout = 6000) {
  await page.waitForFunction(fn, arg, { timeout, polling: 50 });
}

/** 무대 뒤 캔버스 대상 탭(도크에 가리면 사람처럼 스크롤). 반환: 스크롤했는지 */
async function tapTarget(page, t) {
  await settle(page);
  let p = await g(page, (t) => window.__game.point(t), t);
  if (!p) throw new Error(`대상 좌표 없음 ${JSON.stringify(t)}`);
  // 화면에 고정된(position:fixed) 도크만 가린다. 휴대폰 가로(land)의 도크는 흐름 안(display:contents, 크기 0)이라 가리지 않는다
  const dockTop = await g(page, () => {
    const d = document.querySelector('[data-testid=dock]');
    if (!d) return innerHeight;
    const r = d.getBoundingClientRect();
    return getComputedStyle(d).position === 'fixed' && r.height > 0 ? r.top : innerHeight;
  });
  let scrolled = false;
  if (p.y > dockTop - 6 || p.y < 4) {
    scrolled = true;
    await page.evaluate((dy) => window.scrollBy(0, dy), p.y < 4 ? p.y - 60 : p.y - dockTop + 40);
    await settle(page);
    p = await g(page, (t) => window.__game.point(t), t);
  }
  await page.touchscreen.tap(p.x, p.y);
  return scrolled;
}

const planList = (page) =>
  g(page, () =>
    (window.__game.plan()?.entries ?? []).map((e) => ({ beat: e.beat, actor: e.actor, action: e.action })),
  );
const planStr = (page) => g(page, () => JSON.stringify(window.__game.plan()));
const stateHash = async (page) => hashOf(await g(page, () => window.__game.state()));
const shortPlan = (entries) =>
  entries
    .map((e) => {
      const a = e.action;
      const where = a.cell ? `(${a.cell.r},${a.cell.c})` : a.path ? a.path.map((p) => ('exit' in p ? `출구:${p.exit}` : `(${p.r},${p.c})`)).join('→') : a.source ? `${a.tool}@${a.source}→${a.actuator}` : a.wheel ? `${a.wheel}${a.type === 'tune' ? ` 주기${a.period}·위상${a.phase}` : ''}` : '';
      return `${e.beat}:${e.actor}:${a.type}${where ? ' ' + where : ''}`;
    })
    .join(', ');

/** 측정: 가로 스크롤·44px 미만 터치 대상 */
async function measure(page) {
  return g(page, () => {
    const sel = 'button, a[href], input, select, textarea, summary, [role=button], [role=tab], [role=slider], [tabindex]:not([tabindex="-1"])';
    const small = [];
    let total = 0;
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || el.closest('[hidden]')) continue;
      if (el.tagName === 'CANVAS') continue; // 캔버스 안 대상은 도면 칸 크기로 따로 잰다
      total++;
      if (r.width < 44 || r.height < 44)
        small.push(`${el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.className || el.tagName}(${Math.round(r.width)}×${Math.round(r.height)})`);
    }
    const de = document.documentElement;
    const dockEl = document.querySelector('[data-testid=dock]');
    const dock = dockEl?.getBoundingClientRect();
    return {
      dockPos: !dockEl ? 'none' : getComputedStyle(dockEl).display === 'contents' ? 'display:contents' : getComputedStyle(dockEl).position,
      scrollW: Math.max(de.scrollWidth, document.body.scrollWidth),
      innerW: window.innerWidth,
      innerH: window.innerHeight,
      clientW: de.clientWidth,
      total,
      small,
      dockH: dock ? Math.round(dock.height) : 0,
      dockBottom: dock ? Math.round(dock.bottom) : 0,
    };
  });
}

/**
 * 세 패널이 지금 화면(스크롤 없이)에 보이는 비율 0~1 — 두 방법으로 재고 작은 값을 판정에 쓴다.
 *  (1) 훅 window.__game.panelsVisible(): 면적 비율, 고정 도크에 가린 부분 제외, timeline = max(전체, 미니)
 *  (2) 검수 독립 측정: 패널 사각형을 24×24 격자로 나눠 각 점의 document.elementFromPoint 가 그 패널(또는 자손)인 비율
 *      — 말풍선·카드·겹침 이름표 등 무엇이든 위에 덮이면 빠진다. timeline = max(전체, 미니)
 * 훅이 없으면 (2)만 쓴다.
 */
const PANEL_MIN = 0.6;
async function panelsVisible(page) {
  return g(page, (min) => {
    const hook = typeof window.__game?.panelsVisible === 'function' ? window.__game.panelsVisible() : null;
    const hit = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return 0;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return 0;
      const N = 24;
      let ok = 0;
      for (let i = 0; i < N; i++)
        for (let j = 0; j < N; j++) {
          const x = r.left + ((i + 0.5) * r.width) / N;
          const y = r.top + ((j + 0.5) * r.height) / N;
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
          const t = document.elementFromPoint(x, y);
          if (t && (t === el || el.contains(t))) ok++;
        }
      return Math.round((ok / (N * N)) * 1000) / 1000;
    };
    const s = {
      screen: hit('[data-testid=screen]'),
      backstage: hit('[data-testid=backstage]'),
      timelineFull: hit('[data-testid=timeline]'),
      timelineMini: hit('[data-testid=mini-timeline]'),
    };
    s.timeline = Math.max(s.timelineFull, s.timelineMini);
    const pick = (k) => (hook ? Math.min(hook[k], s[k]) : s[k]);
    const v = { screen: pick('screen'), backstage: pick('backstage'), timeline: pick('timeline') };
    return {
      ...v,
      ok: v.screen >= min && v.backstage >= min && v.timeline >= min,
      hook,
      hit: s,
      mode: hook?.mode ?? window.__game?.ui?.()?.mode ?? '?',
      which: hook ? (hook.timelineMini >= hook.timelineFull ? '미니' : '전체') : s.timelineMini >= s.timelineFull ? '미니' : '전체',
    };
  }, PANEL_MIN);
}
const pct = (x) => `${Math.round(x * 100)}%`;
const fix2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
/** 가시 비율 한 줄: "스크린 100% · 무대 뒤 89% · 타임라인(미니) 100% [훅 1/0.89/1 · 격자 0.83/0.88/1]" */
const visLine = (v) =>
  `스크린 ${pct(v.screen)} · 무대 뒤 ${pct(v.backstage)} · 타임라인(${v.which}) ${pct(v.timeline)} [훅 ${v.hook ? `${fix2(v.hook.screen)}/${fix2(v.hook.backstage)}/${fix2(v.hook.timeline)}` : '없음'} · 격자 ${fix2(v.hit.screen)}/${fix2(v.hit.backstage)}/${fix2(v.hit.timeline)}, 모드 ${v.mode}]`;

// ───────────────────────────── 스크린샷 ─────────────────────────────

async function getHelper() {
  if (helper) return helper;
  const ctx = await browser.newContext({ viewport: { width: 64, height: 64 }, deviceScaleFactor: 1 });
  helper = await ctx.newPage();
  await helper.goto('about:blank');
  return helper;
}
async function resample(buf, w, h, post) {
  const hp = await getHelper();
  const b64 = await hp.evaluate(
    async ({ src, w, h, post }) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const x = c.getContext('2d');
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = 'high';
      x.drawImage(img, 0, 0, w, h);
      if (post > 1) {
        const d = x.getImageData(0, 0, w, h);
        const a = d.data;
        for (let i = 0; i < a.length; i += 4) {
          a[i] = Math.min(255, Math.round(a[i] / post) * post);
          a[i + 1] = Math.min(255, Math.round(a[i + 1] / post) * post);
          a[i + 2] = Math.min(255, Math.round(a[i + 2] / post) * post);
        }
        x.putImageData(d, 0, 0);
      }
      return c.toDataURL('image/png').slice('data:image/png;base64,'.length);
    },
    { src: `data:image/png;base64,${buf.toString('base64')}`, w, h, post },
  );
  return Buffer.from(b64, 'base64');
}

async function shot(page, name, caption) {
  if (NO_SHOTS) return;
  await settle(page, 80);
  // CSS 애니메이션(안내 강조 tutPulse 등 무한 반복)은 Playwright 'disabled' 로 멈춰 찍는다 — 같은 화면이면 실행마다 같은 바이트(4단계: 02·03·19 가 실행마다 달랐음)
  const buf = await page.screenshot({ type: 'png', animations: 'disabled' });
  const dpr = await page.evaluate(() => devicePixelRatio);
  const vp = page.viewportSize();
  let out = buf;
  let how = `배율 ${dpr} 원본`;
  if (out.length > SHOT_LIMIT) {
    // 사람용 배율 2 를 먼저 지키고(색 단계 64→32), 그래도 크면 1.5배·1배로 내린다
    const s2 = Math.min(dpr, 2);
    const ladder = [];
    if (dpr > 2) ladder.push({ s: 2, post: 0 });
    ladder.push({ s: s2, post: 4 }, { s: s2, post: 8 }, { s: Math.min(dpr, 1.5), post: 4 }, { s: 1, post: 8 });
    for (const st of ladder) {
      const w = Math.round(vp.width * st.s);
      const h = Math.round(vp.height * st.s);
      const b = await resample(buf, w, h, st.post);
      out = b;
      how = `배율 ${dpr} → CSS ${st.s}배 재표본화${st.post ? `·색 단계 ${Math.round(256 / st.post)}` : ''}`;
      if (b.length <= SHOT_LIMIT) break;
    }
  }
  const file = path.join(QA_DIR, `${name}.png`);
  fs.writeFileSync(file, out);
  shots.push({ file: path.relative(ROOT, file), bytes: out.length, how, caption, env: envLabel(page._spec) });
}

// ───────────────────────────── 시나리오 ─────────────────────────────

const PIXEL7 = { device: 'Pixel 7' };

/** D6 터치 첫 플레이: '첫 리허설' → 안내 따라 탭으로 옮기기·설치·조정 예약 → 한 박 진행 → 끝까지 */
async function scenarioD6() {
  console.log('\n[D6] 터치 첫 플레이 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'D6');
  const tutCount = () => g(page, () => document.querySelector('[data-testid=tutorial] .tut-count')?.textContent ?? null);
  const scrolls = [];
  try {
    await fresh(page);
    await shot(page, '01-D6-첫화면-pixel7', "첫 화면: '첫 리허설' / '계속하기' / 무대 선택");
    const t0 = Date.now();
    await page.tap('[data-testid=btn-first]');
    await page.waitForSelector('[data-testid=play]');
    await page.waitForSelector('[data-testid=tutorial]');
    await settle(page);
    const lv = await g(page, () => window.__game.levelId());
    const vis = await panelsVisible(page);
    const c1 = await tutCount();
    const ok0 = lv === 'rehearsal1' && /1\s*\/\s*7/.test(c1 ?? '');
    // 팀장 해석: '시작 1분 안에 세 패널을 한눈에' = 동시에 보임(휴대폰 포함). 세 패널 모두 ≥ 0.6 이어야 PASS
    record(
      'D6-1',
      "첫 화면 '첫 리허설' → 안내 1단계, 세 패널 동시 표시(≥ 60%)",
      env,
      ok0 && vis.ok ? 'PASS' : 'FAIL',
      `레벨 ${lv}, 안내 ${c1}, 스크롤 없이 보이는 비율: ${visLine(vis)}`,
      '에뮬레이션(헤드리스 Chromium)',
    );

    // 2단계: 집게 탭 → 틀린 칸(1레일·1열, 3레일·2열)으로 먼저 옮겨 보기 → 안내가 머묾(R-12.12) → 2레일·1열
    await page.tap('[data-testid=btn-tut-next]');
    await waitGame(page, () => /2\s*\/\s*7/.test(document.querySelector('[data-testid=tutorial] .tut-count')?.textContent ?? ''));
    const tutAlert = () =>
      g(page, () => {
        const t = document.querySelector('[data-testid=tutorial]');
        const a = t?.querySelector('[role=alert]');
        const r = a?.getBoundingClientRect();
        return {
          count: t?.querySelector('.tut-count')?.textContent ?? null,
          alert: a?.textContent ?? null,
          retry: !!t?.classList.contains('tut-retry'),
          inView: !!r && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight,
          planBeat: window.__game.ui().planBeat,
        };
      });
    const wrongs = [];
    let cands = [];
    let ui1 = null;
    for (const cell of [{ r: 0, c: 0 }, { r: 2, c: 1 }]) {
      scrolls.push(await tapTarget(page, { kind: 'actuator', toolId: 'clamp' }));
      await waitGame(page, () => (window.__game.targets() ?? []).length > 0);
      ui1 = await g(page, () => window.__game.ui());
      cands = await g(page, () => window.__game.targets());
      if (!wrongs.length) await shot(page, '02-D6-집게탭-후보칸-pixel7', '안내 2단계: 집게를 탭하면 옮길 수 있는 칸(파란 칸 3개)과 커질 그림자 미리보기가 뜬다 — 세 패널(스크린·무대 뒤·미니 타임라인)이 한 화면에');
      scrolls.push(await tapTarget(page, { kind: 'cell', cell }));
      await waitGame(page, (c) => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 1 && e.action.type === 'shift' && e.action.cell.r === c.r && e.action.cell.c === c.c), cell);
      await settle(page);
      const t = await tutAlert();
      wrongs.push({ cell, ...t });
      if (wrongs.length === 1) await shot(page, '19-N1-튜토리얼-틀린칸-안내-pixel7', "리허설 1 안내 2단계: 집게를 1레일·1열(틀린 칸)로 옮기면 '✕ 그 칸이 아니에요' — 단계는 그대로, 같은 1박을 다시 고치게 함");
    }
    // 정답 칸
    scrolls.push(await tapTarget(page, { kind: 'actuator', toolId: 'clamp' }));
    await waitGame(page, () => (window.__game.targets() ?? []).length > 0);
    scrolls.push(await tapTarget(page, { kind: 'cell', cell: { r: 1, c: 0 } }));
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 1 && e.action.type === 'shift' && e.action.cell.r === 1 && e.action.cell.c === 0));
    await settle(page);
    const right = await tutAlert();
    const p1 = await planList(page);
    const wrongOk = wrongs.every((w) => /그 칸이 아니에요/.test(w.alert ?? '') && w.retry && w.inView && /2\s*\/\s*7/.test(w.count ?? '') && w.planBeat === 1);
    const rightOk = /3\s*\/\s*7/.test(right.count ?? '') && !right.retry && p1.length === 1 && p1[0].beat === 1;
    record(
      'N-1',
      '안내 틀린 칸(R-12.12): 1레일·1열·3레일·2열 → ✕ 안내·단계 유지, 2레일·1열 → 다음 단계',
      env,
      wrongOk && rightOk ? 'PASS' : 'FAIL',
      wrongs.map((w) => `${w.cell.r + 1}레일·${w.cell.c + 1}열 → 안내 ${w.count}, 「${(w.alert ?? '없음').trim()}」(화면 안 ${w.inView}), 계획 박 ${w.planBeat}`).join(' / ') +
        ` / 2레일·1열 → 안내 ${right.count}, ✕ 표시 ${right.retry ? '남음' : '사라짐'}, 계획 [${shortPlan(p1)}](틀린 예약을 같은 1박에서 덮어씀), 계획 박 ${right.planBeat}`,
    );
    const shiftOk = p1.some((e) => e.beat === 1 && e.action.type === 'shift' && e.action.cell.r === 1 && e.action.cell.c === 0);
    record(
      'D6-2',
      '탭 선택 → 옮기기 예약(집게 → 2레일)',
      env,
      shiftOk && ui1?.selectedActor === 'maknae' ? 'PASS' : 'FAIL',
      `집게 탭 → 배우 자동 선택 ${ui1?.selectedActor}, 후보 칸 ${cands.length}개(${cands.map((c) => (c.cell ? `${c.cell.r + 1}레일·${c.cell.c + 1}열` : c.kind)).join(', ')}); 칸 탭 → 계획 [${shortPlan(p1)}], 안내 ${await tutCount()}`,
    );

    // 3단계: 한 박
    await page.tap('[data-testid=btn-step]');
    await waitGame(page, () => window.__game.beat() === 1);
    const r1 = await g(page, () => window.__game.report(1));
    record(
      'D6-3',
      "'▶ 한 박'으로 1박(빈 박) 진행",
      env,
      r1 && r1.actions.some((a) => a.actorId === 'maknae' && a.ok && a.action.type === 'shift') ? 'PASS' : 'FAIL',
      `커서 1, 1박 행동 ${r1?.actions.map((a) => `${a.actorId}:${a.action.type}:${a.ok ? 'ok' : a.reason}`).join(' ')}, 안내 ${await tutCount()}`,
    );

    // 4단계: 설치(못 고정·연결) → 바퀴 탭
    await page.tap('[data-testid=cat-install]');
    await waitGame(page, () => window.__game.ui().pick.category === 'install');
    scrolls.push(await tapTarget(page, { kind: 'source', id: 'jawWheel' }));
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 2 && e.action.type === 'attach'));
    // 5단계: 바퀴 탭 → '주기 4 · 위상 0'
    scrolls.push(await tapTarget(page, { kind: 'source', id: 'jawWheel' }));
    await waitGame(page, () => window.__game.ui().pick.sub === 'src:jawWheel');
    await settle(page);
    await page.locator('.cand', { hasText: '주기 4 · 위상 0' }).first().tap();
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 3 && e.action.type === 'tune'));
    const p2 = await planList(page);
    const attach = p2.find((e) => e.beat === 2);
    const tune = p2.find((e) => e.beat === 3);
    record(
      'D6-4',
      "탭 선택 → 설치(못 고정·연결) · 조정(위상) 예약",
      env,
      attach?.action.type === 'attach' && tune?.action.period === 4 && tune?.action.phase === 0 ? 'PASS' : 'FAIL',
      `계획 [${shortPlan(p2)}], 안내 ${await tutCount()}`,
    );

    // 6단계: 4박(필수 박)까지 한 박씩 — 예약 없이 두면 자동 하품
    for (let k = 2; k <= 4; k++) {
      await page.tap('[data-testid=btn-step]');
      await waitGame(page, (k) => window.__game.beat() === k, k);
    }
    const r4 = await g(page, () => window.__game.report(4));
    const auto4 = r4?.actions.find((a) => a.actorId === 'maknae');
    const cue4 = r4?.cueChecks?.[0];
    await sleep(400); // 한 박 애니메이션(70ms×4)이 끝난 정지 장면을 찍는다
    await shot(page, '03-D6-4박-필수박-자동연기-pixel7', '4박(● 필수 박): 예약 없이 두면 막내가 자리에서 자동으로 하품 — 안내 마지막 단계');
    record(
      'D6-5',
      '4박 필수 박 진행(손이 연기에 묶임)',
      env,
      auto4?.auto === true && auto4?.ok ? 'PASS' : 'FAIL',
      `4박 막내 ${auto4?.action.type}${auto4?.auto ? '(자동 연기)' : ''}, 턱 큐 ${cue4 ? (cue4.ok ? '충족' : '실패') : '-'}, 의심 ${r4?.suspicionAfter}, 안내 ${await tutCount()}`,
    );

    // 7단계 이후: 남은 예약을 탭으로(5 가동, 8 교대, 9 트랩) → 4× 재생
    await page.tap('[data-testid=btn-tut-next]');
    await settle(page);
    scrolls.push(await tapTarget(page, { kind: 'source', id: 'jawWheel' }));
    await waitGame(page, () => window.__game.ui().pick.sub === 'src:jawWheel');
    await settle(page);
    await page.locator('.cand', { hasText: '가동' }).first().tap();
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 5 && e.action.type === 'start'));
    while ((await g(page, () => window.__game.ui().planBeat)) < 8) {
      await page.tap('[data-testid=btn-planbeat-next]');
      await sleep(60);
    }
    await page.tap('[data-testid=cat-act]');
    await settle(page);
    await page.locator('.cand', { hasText: '교대' }).first().tap();
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 8 && e.action.type === 'handover'));
    scrolls.push(await tapTarget(page, { kind: 'exit', exitId: 'trap' }));
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 9 && e.action.type === 'move'));
    const p3 = await planList(page);
    await page.tap('[data-testid=btn-speed-4]');
    await page.tap('[data-testid=btn-play]');
    await page.waitForSelector('[data-testid=result], [data-testid=fail-panel]', { timeout: 60000 });
    const head = await page.locator('[data-testid=result] h2, [data-testid=fail-panel] h2').first().textContent();
    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    await shot(page, '04-D6-리허설1-통과-pixel7', "탭만으로 예약한 계획을 4×로 재생 → '리허설 통과'");
    record(
      'D6-6',
      '남은 예약(가동·교대·트랩)도 탭으로 → 4× 재생 → 결과',
      env,
      /리허설 통과/.test(head ?? '') ? 'PASS' : 'FAIL',
      `계획 [${shortPlan(p3)}] → "${head?.trim()}"; 자동 조작 소요 ${elapsed}초; 도크에 가려 스크롤한 탭 ${scrolls.filter(Boolean).length}/${scrolls.length}회`,
    );
  } catch (e) {
    record('D6-x', '터치 첫 플레이 진행 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

/** I-2 드래그(CDP 터치): 장치→칸, 배우→칸, 작업대 도구→칸 */
async function scenarioDrag() {
  console.log('\n[I-2] 터치 드래그 — Pixel 7, CDP Input.dispatchTouchEvent');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'drag');
  try {
    await fresh(page);
    const cdp = await ctx.newCDPSession(page);
    const touchDrag = async (a, b, steps = 12, jitter = { x: 0, y: 0 }) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] });
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: a.x + (b.x + jitter.x - a.x) * t, y: a.y + (b.y + jitter.y - a.y) * t }],
        });
        await sleep(16);
      }
      await sleep(80);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(250);
    };
    const pt = (t) => g(page, (t) => window.__game.point(t), t);
    const showBs = async () => {
      await page.locator('[data-testid=backstage]').scrollIntoViewIfNeeded();
      await settle(page);
    };

    // (a) 리허설 1: 설치된 장치(집게) → 2레일 칸, 손가락이 칸 아래로 18px 빗나감
    await g(page, () => window.__game.load('rehearsal1'));
    await showBs();
    let a = await pt({ kind: 'actuator', toolId: 'clamp' });
    let b = await pt({ kind: 'cell', cell: { r: 1, c: 0 } });
    await touchDrag(a, b, 12, { x: 6, y: 18 });
    let p = await planList(page);
    record(
      'I-2a',
      '드래그: 무대의 장치 → 칸 (옮기기)',
      env,
      p.length === 1 && p[0].action.type === 'shift' && p[0].action.cell.r === 1 && p[0].action.cell.c === 0 ? 'PASS' : 'FAIL',
      `리허설 1, 집게 → 2레일·1열(+6,+18px 빗나감) → 계획 [${shortPlan(p)}]`,
    );

    // (b) 종합 무대: 배우(막내) → 이웃 칸
    await g(page, () => window.__game.load('main'));
    await showBs();
    a = await pt({ kind: 'actor', actorId: 'maknae' });
    b = await pt({ kind: 'cell', cell: { r: 2, c: 2 } });
    await touchDrag(a, b);
    p = await planList(page);
    record(
      'I-2b',
      '드래그: 배우 → 칸 (이동)',
      env,
      p.length === 1 && p[0].action.type === 'move' && p[0].actor === 'maknae' ? 'PASS' : 'FAIL',
      `종합 무대, 막내 → 3레일·3열 → 계획 [${shortPlan(p)}]`,
    );

    // (c) 종합 무대 1박: 막내 선택 → '설치' → 작업대 집게 칩 → 2레일·1열
    await g(page, () => {
      window.__game.setPlan({ levelId: 'main', entries: [] });
      window.__game.select(null);
    });
    await settle(page);
    await page.tap('[data-testid=portrait-maknae]');
    await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
    await page.tap('[data-testid=cat-install]');
    await waitGame(page, () => window.__game.ui().pick.category === 'install');
    await settle(page);
    const chipBox = await page.locator('[data-testid=tool-clamp]').boundingBox();
    const chip = { x: chipBox.x + chipBox.width / 2, y: chipBox.y + chipBox.height / 2 };
    b = await pt({ kind: 'cell', cell: { r: 1, c: 0 } });
    const dockTop = await g(page, () => document.querySelector('[data-testid=dock]').getBoundingClientRect().top);
    await touchDrag(chip, b, 16);
    p = await planList(page);
    await shot(page, '05-I2-드래그-작업대집게-칸-pixel7', '작업대의 집게 칩을 2레일·1열 칸으로 끌어 놓아 1박 설치를 예약한 직후');
    record(
      'I-2c',
      '드래그: 작업대 도구 → 칸 (설치)',
      env,
      p.length === 1 && p[0].action.type === 'install' && p[0].action.tool === 'clamp' && p[0].action.cell.r === 1 && p[0].action.cell.c === 0 ? 'PASS' : 'FAIL',
      `작업대 집게 칩(y ${Math.round(chip.y)}) → 칸(y ${Math.round(b.y)}, 도크 위 ${Math.round(dockTop)}) → 계획 [${shortPlan(p)}]`,
    );
  } catch (e) {
    record('I-2x', '드래그 진행 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

/** D2 화면판: 필수 박(4박)에 작업을 예약하려 하면 미리 표시 */
async function scenarioD2() {
  console.log('\n[D2] 필수 박 충돌 사전 표시 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'D2');
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    await page.tap('[data-testid=portrait-maknae]');
    await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
    while ((await g(page, () => window.__game.ui().planBeat)) < 4) {
      await page.tap('[data-testid=btn-planbeat-next]');
      await sleep(60);
    }
    await settle(page);
    const ui = await g(page, () => {
      const q = (s) => document.querySelector(s);
      const cat = (c) => ({ disabled: q(`[data-testid=cat-${c}]`)?.getAttribute('aria-disabled'), text: q(`[data-testid=cat-${c}]`)?.textContent });
      const rc = q('[data-testid=req-conflict]');
      const r = rc?.getBoundingClientRect();
      return {
        planBeat: q('[data-testid=plan-beat]')?.textContent,
        req: rc?.textContent ?? null,
        reqVisible: !!r && r.height > 0 && r.bottom > 0 && r.top < innerHeight,
        install: cat('install'),
        move: cat('move'),
        adjust: cat('adjust'),
        act: cat('act'),
        tl4: q('[data-testid=tl-maknae-4]')?.textContent,
        tl3: q('[data-testid=tl-maknae-3]')?.textContent,
        computedUntil: window.__game.ui().computedUntil,
      };
    });
    const pre = !!ui.req && /4박은 턱 필수 박/.test(ui.req) && ui.reqVisible && ui.install.disabled === 'true' && ui.move.disabled === 'true' && ui.adjust.disabled === 'true';
    record(
      'D2-UI-1',
      '필수 박(4박) 계획 화면에 충돌 사전 표시',
      env,
      pre ? 'PASS' : 'FAIL',
      `계획 박 "${ui.planBeat}", 표시 "${ui.req}" (화면 안 ${ui.reqVisible}), 분류 설치/이동/조정 비활성 ${ui.install.disabled}/${ui.move.disabled}/${ui.adjust.disabled}, 수동 연기 ${ui.act.disabled}; 타임라인 4박 "${ui.tl4}" 3박 "${ui.tl3}"; 진행 전(계산 ${ui.computedUntil}박)`,
    );
    // 훅으로 같은 설치를 4박·3박에 예약(화면은 막으므로 계획 데이터로 주입) → 타임라인 ⚠ / 없음
    const iss4 = await g(page, () => window.__game.schedule(4, 'maknae', { type: 'install', tool: 'clamp', cell: { r: 1, c: 0 } }));
    await settle(page);
    const tl4 = await g(page, () => document.querySelector('[data-testid=tl-maknae-4]')?.textContent);
    const line4 = await g(page, () => document.querySelector('[data-testid=entry-line]')?.textContent ?? '');
    await shot(page, '06-D2-4박-필수박-충돌표시-pixel7', '4박(턱 필수 박)에는 설치·이동·조정 분류가 ⛔, 같은 설치를 넣으면 타임라인 4박에 ⚠');
    await g(page, () => window.__game.schedule(4, 'maknae', null));
    const iss3 = await g(page, () => window.__game.schedule(3, 'maknae', { type: 'install', tool: 'clamp', cell: { r: 1, c: 0 } }));
    await settle(page);
    const tl3 = await g(page, () => document.querySelector('[data-testid=tl-maknae-3]')?.textContent);
    const cu = await g(page, () => window.__game.ui().computedUntil);
    record(
      'D2-UI-2',
      '같은 설치: 4박(필수)은 ⚠ 거부 예고, 3박(빈 박)은 통과',
      env,
      iss4.some((i) => i.reason === 'REQUIRED_BEAT_CONFLICT') && /⚠/.test(tl4 ?? '') && iss3.length === 0 && !/⚠/.test(tl3 ?? '') ? 'PASS' : 'FAIL',
      `4박: ${iss4.map((i) => `${i.reason} "${i.message}"`).join('; ')} · 타임라인 "${tl4}" · 예약 줄 "${line4.trim()}"; 3박: 문제 ${iss3.length}건 · 타임라인 "${tl3}"; 진행 없이(계산 ${cu}박) 표시`,
    );
  } catch (e) {
    record('D2-UI-x', '필수 박 충돌 화면 확인 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

let mainAFinalHash = null;

/** D1/D4 화면판: 메뉴에서 기준 해법 A 불러와 4× 재생 → 승강장·차창 → 결과 */
async function scenarioMainA() {
  console.log('\n[D1·D4] 기준 해법 main-A 4× 재생 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'mainA');
  try {
    await fresh(page);
    await page.tap('[data-testid=stage-main]');
    await page.waitForSelector('[data-testid=briefing]');
    await page.tap('[data-testid=btn-briefing-start]');
    await page.tap('[data-testid=btn-menu]');
    await page.waitForSelector('[data-testid=menu-sol-main-A]');
    await page.tap('[data-testid=menu-sol-main-A]');
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).length > 0);
    const nEntries = await g(page, () => window.__game.plan().entries.length);
    await page.tap('[data-testid=btn-speed-4]');
    await page.tap('[data-testid=btn-play]');
    const seen = { platformMin: null, platformMax: null, busMin: null, stageMax: 0, fail: false, labels: {} };
    let shotPlat = false;
    let shotBow = false;
    let bowB = null;
    const t0 = Date.now();
    let paused = 0;
    while (Date.now() - t0 < 150000) {
      const s = await g(page, () => ({
        shown: parseInt(document.querySelector('[data-testid=beat]')?.textContent ?? '0', 10),
        label: document.querySelector('.frame-label')?.textContent ?? '',
        fail: !!document.querySelector('[data-testid=fail-panel]'),
        result: !!document.querySelector('[data-testid=result]'),
      }));
      if (/승강장/.test(s.label)) {
        seen.platformMin = seen.platformMin === null ? s.shown : Math.min(seen.platformMin, s.shown);
        seen.platformMax = Math.max(seen.platformMax ?? 0, s.shown);
      } else if (/차창/.test(s.label)) seen.busMin = seen.busMin === null ? s.shown : Math.min(seen.busMin, s.shown);
      else seen.stageMax = Math.max(seen.stageMax, s.shown);
      if (s.fail) seen.fail = true;
      if (s.result || s.fail) break;
      if (!NO_SHOTS && !shotPlat && s.shown >= 46 && /승강장/.test(s.label)) {
        shotPlat = true;
        paused++;
        await g(page, () => window.__game.pause());
        await shot(page, '07-D1-승강장-46박-pixel7', '43박 맏이 퇴장 → 무대 입력 잠김, 50박 전에는 승강장 틀(탑승 3명, 막차까지 남은 박)');
        await g(page, () => window.__game.play());
      }
      if (!NO_SHOTS && !shotBow && s.shown >= 104) {
        shotBow = true;
        paused++;
        await g(page, () => window.__game.pause());
        await g(page, () => window.__game.goto(105));
        bowB = await g(page, () => window.__game.report(105)?.subposes.map((x) => x.bowClass).join(''));
        await shot(page, '08-D1-차창-105박-인사-pixel7', '105박: 차창 틀 안에서 장치만으로 용이 인사(머리 숙임), 창가에 탑승한 세 배우');
        await g(page, () => window.__game.play());
      }
      await sleep(60);
    }
    const playSec = ((Date.now() - t0) / 1000).toFixed(1);
    const res = await g(page, () => {
      const card = document.querySelector('[data-testid=result]');
      return card
        ? {
            h2: card.querySelector('h2')?.textContent ?? '',
            stats: card.querySelector('.result-stats')?.textContent ?? '',
            rows: [...card.querySelectorAll('tbody tr')].map((tr) => tr.textContent),
            cards: document.querySelectorAll('[data-testid=result]').length,
          }
        : null;
    });
    if (bowB === null) bowB = await g(page, () => window.__game.report(105)?.subposes.map((x) => x.bowClass).join(''));
    const st = await g(page, () => window.__game.state());
    mainAFinalHash = hashOf(st);
    await shot(page, '09-D1-D4-main-A-결과-성공-pixel7', "기준 해법 A 4× 재생 결과: '성공 — 용은 막차를 탔다', 의심 8, 인사 1회");
    const boardedOk = res ? res.rows.filter((r) => /탑승/.test(r) && /✓/.test(r)).length : 0;
    record(
      'D1-UI-1',
      '메뉴 → 참조 해법 A 불러오기 → 4× 연속 재생',
      env,
      nEntries === 22 && !seen.fail && res ? 'PASS' : 'FAIL',
      `계획 ${nEntries}개 예약, 재생 ${playSec}초${paused ? `(스크린샷용 일시정지 ${paused}회)` : ''}, 실패 패널 ${seen.fail ? '뜸' : '없음'}, 커서 ${st.beat}박`,
    );
    record(
      'D1-UI-2',
      '승강장 → 차창 틀 전환',
      env,
      seen.platformMin !== null && seen.platformMin >= 43 && seen.platformMin <= 49 && seen.busMin !== null && seen.busMin >= 50 && seen.busMin <= 52 && seen.stageMax <= 44 ? 'PASS' : 'FAIL',
      `무대 틀 마지막 ${seen.stageMax}박, 승강장 ${seen.platformMin}~${seen.platformMax}박, 차창 처음 ${seen.busMin}박 (잠금 43박, 막차 50박)`,
    );
    record(
      'D1-UI-3',
      "결과 화면: 성공 · 전원 탑승 · 인사 1회",
      env,
      res && /성공/.test(res.h2) && /인사 1회/.test(res.stats) && boardedOk === 3 && res.cards === 1 ? 'PASS' : 'FAIL',
      res ? `"${res.h2.trim()}" · ${res.stats.trim()} · 탑승 ✓ ${boardedOk}/3 · 결과 카드 ${res.cards}개 · 105박 머리 분류 ${bowB}` : '결과 카드 없음',
    );
  } catch (e) {
    record('D1-UI-x', 'main-A 재생 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

/** D6 실패 설명: 대조군 main-late-maknae → 실패 원인 패널에 배우·박 */
async function scenarioFail() {
  console.log('\n[D6] 대조군 실패 원인 패널 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'fail');
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    await g(page, () => {
      const sol = window.__game.solutions().find((s) => s.id === 'main-late-maknae');
      window.__game.setPlan(sol.plan);
    });
    await page.tap('[data-testid=btn-speed-4]');
    await page.tap('[data-testid=btn-play]');
    await page.waitForSelector('[data-testid=fail-panel], [data-testid=result]', { timeout: 60000 });
    await settle(page);
    const info = await g(page, () => {
      const p = document.querySelector('[data-testid=fail-panel]');
      return {
        panel: !!p,
        h2: p?.querySelector('h2')?.textContent ?? '',
        head: p?.querySelector('.fail-head')?.textContent ?? '',
        diag: [...(p?.querySelectorAll('.diag') ?? [])].map((li) => li.textContent),
        gos: [...(p?.querySelectorAll('[data-testid^=diag-go-]') ?? [])].map((b) => b.getAttribute('data-testid')),
        beat: window.__game.beat(),
        tlFail: document.querySelector('[data-testid=tl-head-20]')?.className ?? '',
      };
    });
    await shot(page, '10-D6-대조군-막내21박-실패원인-pixel7', '대조군 main-late-maknae: 20박에서 멈추고 누가(막내)·몇 박(21박 예약, 마감 20박)·무엇을 고칠지 표시');
    const okPanel = info.panel && /막내/.test(info.head) && /20박/.test(info.head) && info.diag.some((d) => /21박/.test(d) && /마감 20박/.test(d)) && info.diag.some((d) => /고칠 것/.test(d));
    record(
      'D6-7',
      '실패 원인 패널: 배우·박·고칠 것 표시',
      env,
      okPanel ? 'PASS' : 'FAIL',
      `멈춘 박 ${info.beat}, 제목 "${info.h2}", 머리 "${info.head.trim()}", 원인/고칠 것 ${info.diag.length}줄: ${info.diag.map((d) => `「${d.trim()}」`).join(' ')}`,
    );
    // 'N박 보기' → 그 배우·그 박 계획이 바로 열림
    const go = info.gos.find((x) => x === 'diag-go-21') ?? info.gos[0];
    if (go) {
      await page.tap(`[data-testid=${go}]`);
      await settle(page);
      const ui = await g(page, () => ({ ...window.__game.ui(), entry: document.querySelector('[data-testid=entry-line]')?.textContent ?? '' }));
      record(
        'D6-8',
        "'N박 보기' → 그 배우의 그 박 계획 열기",
        env,
        ui.selectedActor === 'maknae' && ui.planBeat === Number(go.split('-').pop()) ? 'PASS' : 'FAIL',
        `${go} 탭 → 선택 ${ui.selectedActor}, 계획 박 ${ui.planBeat}, 예약 줄 "${ui.entry.trim()}"`,
      );
    } else record('D6-8', "'N박 보기' 버튼", env, 'FAIL', '버튼 없음');
  } catch (e) {
    record('D6-x2', '실패 패널 확인 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

/** 실패 패널 읽기(제목·머리·메시지·원인/고칠 것·N박 보기 버튼·세부 자세·판정 막대) — 10단계 J7: 줄 채움을 먼저 기다린다 */
const readFailPanel = async (page) => {
  await waitFill(page);
  return readFailPanelNow(page);
};
const readFailPanelNow = (page) =>
  g(page, () => {
    const p = document.querySelector('[data-testid=fail-panel]');
    const r = p?.getBoundingClientRect();
    return {
      panel: !!p,
      h2: p?.querySelector('h2')?.textContent ?? '',
      heads: [...(p?.querySelectorAll('.fail-head') ?? [])].map((x) => x.textContent.trim()),
      msgs: [...(p?.querySelectorAll('.msg') ?? [])].map((x) => x.textContent.trim()),
      diag: [...(p?.querySelectorAll('.diag') ?? [])].map((li) => ({
        kind: li.classList.contains('cause') ? '원인' : '고칠 것',
        text: li.querySelector('.dtext')?.textContent?.trim() ?? li.textContent.trim(),
        go: li.querySelector('[data-testid^=diag-go-]')?.getAttribute('data-testid') ?? null,
        // 7단계(E3-9, O-16): 첫 '고칠 것' 줄은 class lead 이고 DOM 맨 앞
        lead: li.classList.contains('lead'),
        // 10단계(J6): 몇째 실패 항목(.fail-list > li)의 줄인가 — 같은 부위 줄 한 번
        li: [...p.querySelectorAll('.fail-list > li')].indexOf(li.closest('.fail-list > li')),
      })),
      modal: p?.getAttribute('aria-modal') ?? null,
      inView: !!r && r.top >= 0 && r.bottom <= innerHeight + 1,
      pressedQ: [...document.querySelectorAll('.inspect-bar [aria-pressed=true]')].map((x) => x.textContent.trim()),
      judge: [...document.querySelectorAll('[data-testid=judge-line] [data-cue]')].map((x) => `${x.getAttribute('data-cue')}:${x.textContent.trim()}`),
      // 5단계(O-12): 판정 막대 hold 항목의 data-moved("1" = 빈 박에 움직임, "0" = 멈춘 채 틀린 자세)
      holdItems: [...document.querySelectorAll('[data-testid=judge-line] [data-cue=hold]')].map((x) => ({ moved: x.getAttribute('data-moved'), text: x.textContent.trim() })),
      beat: window.__game.beat(),
    };
  });
const diagStr = (info) => info.diag.map((d) => `${d.kind}「${d.text}」${d.go ? `[${d.go.replace('diag-go-', '')}박 보기]` : ''}`).join(' ');

/** R-5.10 STILL_BOUND: 역할 소품을 쥔 배우는 출구로 못 나감 — 거부 사유가 화면에 보이는가 */
async function scenarioBound() {
  console.log('\n[R-5.10] 교대 전 퇴장(STILL_BOUND) — Pixel 7');
  const env = envLabel(PIXEL7);
  let { ctx, page } = await openPage(PIXEL7, 'bound');
  // 알림(#toast)과 예약 줄의 확인 문구(.flash)를 따로 읽는다 — 새 예약이 생기면 .flash 가 '✓ N박 …'으로 바뀐다
  const toastOnly = () => g(page, () => document.getElementById('toast')?.textContent?.trim() ?? '');
  const flashOnly = () => g(page, () => document.querySelector('.flash')?.textContent?.trim() ?? '');
  const clearToast = () =>
    g(page, () => {
      const t = document.getElementById('toast');
      if (t) {
        t.textContent = '';
        t.classList.remove('show'); // 글자만 비우고 'show' 를 남기면 빈 알림 상자가 스크린샷에 찍힌다
      }
    });
  let stage = 'N-2';
  try {
    // (N-2) 계획에 든 교대 전 퇴장 예약(main-no-handover = A 에서 8박 교대만 뺌, 11박 트랩) → 행동 바·타임라인 표시 → 'N박 교대로'로 해소
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-no-handover').plan));
    await settle(page);
    const iss = await g(page, () => window.__game.schedule(11, 'maknae', window.__game.plan().entries.find((e) => e.beat === 11 && e.actor === 'maknae').action));
    if ((await g(page, () => window.__game.ui().selectedActor)) !== 'maknae') await page.tap('[data-testid=portrait-maknae]');
    await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
    while ((await g(page, () => window.__game.ui().planBeat)) < 11) {
      await page.tap('[data-testid=btn-planbeat-next]');
      await sleep(50);
    }
    await settle(page);
    const sb = await g(page, () => {
      const e = document.querySelector('[data-testid=still-bound]');
      const r = e?.getBoundingClientRect();
      const tl = document.querySelector('[data-testid=tl-maknae-11]');
      return {
        text: e?.textContent?.trim() ?? null,
        inView: !!r && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight,
        go: e?.querySelector('[data-testid^=still-bound-go-]')?.getAttribute('data-testid') ?? null,
        tl: tl?.textContent ?? null,
        tlLabel: tl?.getAttribute('aria-label') ?? null,
        mini: document.querySelector('[data-testid=mini-grid]')?.getAttribute('aria-label') ?? null,
      };
    });
    await shot(page, '20-N2-교대전퇴장-거부표시-pixel7', "교대 없이 11박 트랩 예약(main-no-handover): 행동 바 '🔒 턱 역할을 쥔 채 퇴장 불가 — 먼저 8박(●)에 교대' + [8박 교대로], 타임라인 11박 🔒⚠");
    let fixed = null;
    if (sb.go) {
      await page.tap(`[data-testid=${sb.go}]`);
      await waitGame(page, () => window.__game.ui().planBeat === 8);
      await settle(page);
      const cands = await g(page, () => [...document.querySelectorAll('.cand')].map((c) => c.textContent.trim()));
      await page.locator('.cand', { hasText: '교대' }).first().tap();
      await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 8 && e.actor === 'maknae' && e.action.type === 'handover'));
      await settle(page);
      const after = await g(page, () => ({
        tl: document.querySelector('[data-testid=tl-maknae-11]')?.textContent ?? null,
        sb: !!document.querySelector('[data-testid=still-bound]'),
      }));
      const iss2 = await g(page, () => window.__game.schedule(11, 'maknae', window.__game.plan().entries.find((e) => e.beat === 11 && e.actor === 'maknae').action));
      const o = await g(page, () => {
        const x = window.__game.outcome();
        return { success: x.success, reasons: [...new Set(x.failures.map((f) => f.reason))].join(','), susp: x.suspicionFinal, exits: x.exitBeats };
      });
      fixed = { cands, after, iss2, o };
    }
    const n2ok =
      iss.some((i) => i.reason === 'STILL_BOUND') &&
      /턱 역할을 쥔 채 퇴장 불가/.test(sb.text ?? '') &&
      /8박/.test(sb.text ?? '') &&
      sb.inView &&
      sb.go === 'still-bound-go-8' &&
      /🔒/.test(sb.tl ?? '') &&
      /⚠/.test(sb.tl ?? '') &&
      fixed &&
      fixed.iss2.length === 0 &&
      !/⚠/.test(fixed.after.tl ?? '') &&
      fixed.o.success;
    record(
      'N-2',
      '교대 전 퇴장 예약(R-5.10) → 행동 바·타임라인에 거부 사유, [N박 교대로]로 고침',
      env,
      n2ok ? 'PASS' : 'FAIL',
      `11박 예약 점검 ${iss.map((i) => `${i.reason} "${i.message}"`).join('; ') || '없음'}; 행동 바 「${sb.text}」(화면 안 ${sb.inView}, 버튼 ${sb.go}); 타임라인 11박 "${sb.tl}"` +
        (fixed
          ? `; [8박 교대로] → 계획 박 8, 후보 [${fixed.cands.join(' | ')}] → '교대' → 11박 "${fixed.after.tl}", 점검 ${fixed.iss2.length}건, 결과 ${fixed.o.success ? '성공' : '실패'}(의심 ${fixed.o.susp}, 퇴장 ${Object.values(fixed.o.exits).join('/')})`
          : ''),
    );

    // (N-5) 교대 없이 재생 → 실패 패널에 '11박 막내 퇴장 거부' 원인과 8박 교대 처방
    await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-no-handover').plan));
    await g(page, () => window.__game.select(null));
    await settle(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.tap('[data-testid=btn-speed-4]');
    await page.tap('[data-testid=btn-play]');
    await page.waitForSelector('[data-testid=fail-panel], [data-testid=result]', { timeout: 60000 });
    await settle(page);
    const fp = await readFailPanel(page);
    const n5ok =
      fp.panel &&
      fp.heads.some((h) => /막내/.test(h) && /20박/.test(h)) &&
      fp.diag.some((d) => d.kind === '원인' && /11박/.test(d.text) && /막내/.test(d.text) && /역할을 쥔 채 퇴장 불가/.test(d.text) && d.go === 'diag-go-11') &&
      fp.diag.some((d) => d.go === 'diag-go-8');
    record(
      'N-5',
      '교대 없이 나가기(main-no-handover) 실패 패널: 퇴장 거부 원인·교대할 박',
      env,
      n5ok ? 'PASS' : 'FAIL',
      `멈춘 박 ${fp.beat}, 머리 「${fp.heads.join(' / ')}」; ${diagStr(fp)}`,
    );

    // (N-3) 화면 조작으로 교대 전에 트랩 예약 시도: 1박 통로 칸 탭(이동) → 2박 트랩 탭 / 막내를 트랩으로 드래그
    //  새 문맥에서 시작(앞 페이지가 떠날 때 남긴 저장이 섞이지 않게)
    await closePage(ctx, page);
    ({ ctx, page } = await openPage(PIXEL7, 'bound2'));
    await fresh(page);
    await page.tap('[data-testid=stage-main]');
    await page.waitForSelector('[data-testid=briefing]');
    await page.tap('[data-testid=btn-briefing-start]');
    await settle(page);
    stage = 'N-3 막내 선택';
    await page.tap('[data-testid=portrait-maknae]');
    await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
    stage = 'N-3 1박 통로 칸 탭';
    await tapTarget(page, { kind: 'cell', cell: { r: 1, c: 2 } });
    await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 1 && e.actor === 'maknae' && e.action.type === 'move'));
    stage = 'N-3 계획 박 2';
    await waitGame(page, () => window.__game.ui().planBeat === 2);
    await settle(page);
    const isTarget = await g(page, () => (window.__game.targets() ?? []).some((t) => t.kind === 'exit'));
    const flashBefore = await flashOnly();
    await clearToast();
    await tapTarget(page, { kind: 'exit', exitId: 'trap' });
    await sleep(250);
    const tapMsg = await toastOnly();
    const flashTap = await flashOnly();
    const pTap = await planList(page);
    await shot(page, '21-N3-교대전-트랩탭-pixel7', "교대 전(턱 역할을 쥔 채) 2박에 트랩을 탭한 직후 — 예약 없이 「갈 수 없음: 🔒 턱 역할을 쥔 채 퇴장 불가 — 4박(●)에 교대한 뒤 퇴장」 알림(결함 F4 수정 확인)");
    const tapBad = pTap.filter((e) => e.beat === 2 && e.actor === 'maknae');
    // 드래그: 2박 예약을 지우고 막내 아이콘을 트랩 문으로 끌어 놓기
    await g(page, () => {
      window.__game.schedule(2, 'maknae', null);
      window.__game.select('maknae');
      window.__game.planBeat(2);
    });
    await settle(page);
    const cdp = await ctx.newCDPSession(page);
    const touchDrag = async (a, b, path = null) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] });
      const pts = path ?? Array.from({ length: 12 }, (_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / 12, y: a.y + ((b.y - a.y) * (i + 1)) / 12 }));
      for (const p of pts) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y }] });
        await sleep(16);
      }
      await sleep(80);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(300);
    };
    const a = await g(page, () => window.__game.point({ kind: 'actor', actorId: 'maknae' }));
    const b = await g(page, () => window.__game.point({ kind: 'exit', exitId: 'trap' }));
    const c23 = await g(page, () => window.__game.point({ kind: 'cell', cell: { r: 2, c: 3 } }));
    await clearToast();
    await touchDrag(a, b);
    const dragMsg = await toastOnly();
    const flashDrag = await flashOnly();
    const pDrag = await planList(page);
    const dragBad = pDrag.filter((e) => e.beat === 2 && e.actor === 'maknae');
    const n3ok =
      !isTarget &&
      !tapBad.length &&
      /역할을 쥔 채 퇴장 불가/.test(tapMsg) &&
      /교대한 뒤 퇴장|먼저 \d+박/.test(tapMsg) &&
      !dragBad.length &&
      /역할을 쥔 채 퇴장 불가/.test(dragMsg) &&
      !/✓ 2박/.test(flashTap) &&
      !/✓ 2박/.test(flashDrag);
    record(
      'N-3',
      '교대 전에 트랩을 탭·드래그 → 거부 사유 문구, 엉뚱한 예약 없음(결함 F4 회귀)',
      env,
      n3ok ? 'PASS' : 'FAIL',
      `1박 통로 이동 예약 뒤 2박: 트랩 후보 ${isTarget ? '있음' : '없음'}; 트랩 탭 → 알림 「${tapMsg || '없음'}」, 2박 계획 [${shortPlan(tapBad) || '없음'}], 예약 줄 「${flashTap || flashBefore || '-'}」; ` +
        `막내→트랩 드래그 → 알림 「${dragMsg || '없음'}」, 2박 계획 [${shortPlan(dragBad) || '없음'}], 예약 줄 「${flashDrag || '(확인 문구 사라짐 — 새 예약 없음)'}」` +
        (tapBad.length || dragBad.length
          ? ` — 트랩 문(${Math.round(b.x)},${Math.round(b.y)})이 후보 칸 3레일·4열 중심(${Math.round(c23.x)},${Math.round(c23.y)})에서 ${Math.round(Math.hypot(b.x - c23.x, b.y - c23.y))}px, 출구가 후보가 아닌데 가장 가까운 후보 칸으로 스냅·드롭됨(F4 재발, src/ui/play.ts·backstage.ts resolvePointer)`
          : ''),
    );

    // (N-3b) 드래그 일반화: 막내를 다른 배우(둘째) 아이콘·제자리에 놓으면 예약 없음(앞의 것은 사유 알림, 뒤의 것은 조용히 취소)
    stage = 'N-3b';
    const resetBeat1 = async () => {
      await g(page, () => {
        window.__game.setPlan({ levelId: 'main', entries: [] });
        window.__game.select('maknae');
        window.__game.planBeat(1);
      });
      await settle(page);
      await clearToast();
    };
    await resetBeat1();
    const pm = await g(page, () => window.__game.point({ kind: 'actor', actorId: 'maknae' }));
    const pd = await g(page, () => window.__game.point({ kind: 'actor', actorId: 'dul' }));
    await touchDrag(pm, pd);
    const onDul = { msg: await toastOnly(), plan: await planList(page) };
    await resetBeat1();
    const pm2 = await g(page, () => window.__game.point({ kind: 'actor', actorId: 'maknae' }));
    // 손가락이 조금 움직였다가(드래그로 인식) 제자리로 돌아와 놓음
    await touchDrag(pm2, pm2, [[6, 0], [14, 0], [22, 4], [12, 2], [2, 1], [0, 0]].map(([dx, dy]) => ({ x: pm2.x + dx, y: pm2.y + dy })));
    const onSelf = { msg: await toastOnly(), plan: await planList(page) };
    record(
      'N-3b',
      '드래그 일반화: 막내를 둘째 아이콘에 놓기 → 사유 알림·예약 없음 / 제자리에 놓기 → 취소·예약 없음',
      env,
      onDul.plan.length === 0 && /놓을 수 없음/.test(onDul.msg) && onSelf.plan.length === 0 ? 'PASS' : 'FAIL',
      `1박, 막내→둘째 아이콘: 알림 「${onDul.msg || '없음'}」, 계획 ${onDul.plan.length}건${onDul.plan.length ? ` [${shortPlan(onDul.plan)}]` : ''}; 막내 끌었다 제자리: 알림 「${onSelf.msg || '없음'}」, 계획 ${onSelf.plan.length}건${onSelf.plan.length ? ` [${shortPlan(onSelf.plan)}]` : ''}`,
    );

    // (N-8) 교대 실패 처방(R-12.6 연결 장치 마스크, 5단계 O-9 꼬리 세 갈래):
    //   a 못 없는 집게(A 에서 2박 못 고정만 뺌) → '연결 안 된 …' / b 바퀴가 멈춘 집게(main-frozen-jaw) → '바퀴가 멈춘 …'
    //   c 가동 중인 집게(main-wrong-phase, 턱 바퀴 위상만 틀림) → '가동 중인 …' — 바퀴 주기·위상·장치 자리 확인
    // (N-8b, O-9 회귀) c + 6박 막내 예비 턱 부채(연결 안 함, 3레일·1열): 꼬리가 예비 부채를 짚지 않고 처방에 '못·캠' 이 없어야 함
    stage = 'N-8';
    await g(page, () => window.__game.load('main'));
    const fixRows = [];
    for (const which of ['nonail', 'frozen', 'wrong', 'wrongfan']) {
      stage = `N-8 ${which}`;
      await g(
        page,
        (which) => {
          const sol = (id) => window.__game.solutions().find((s) => s.id === id).plan;
          if (which === 'nonail') {
            const p = sol('main-A');
            p.entries = p.entries.filter((e) => !(e.beat === 2 && e.actor === 'maknae'));
            window.__game.setPlan(p);
          } else if (which === 'frozen') window.__game.setPlan(sol('main-frozen-jaw'));
          else if (which === 'wrong') window.__game.setPlan(sol('main-wrong-phase'));
          else {
            const p = sol('main-wrong-phase');
            p.entries.push({ beat: 6, actor: 'maknae', action: { type: 'install', tool: 'jawFan', cell: { r: 2, c: 0 } } });
            window.__game.setPlan(p);
          }
          window.__game.select(null);
          window.__game.goto(19);
        },
        which,
      );
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page);
      await page.tap('[data-testid=btn-step]');
      await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
      await settle(page);
      const fp2 = await readFailPanel(page);
      const h8 = await g(page, () => window.__game.report(8)?.handovers?.[0] ?? null);
      const fan6 = await g(page, () => window.__game.report(6)?.actions.find((a) => a.actorId === 'maknae' && a.action.type === 'install' && a.action.tool === 'jawFan') ?? null);
      if (which === 'nonail') await shot(page, '25-N8-교대실패-못없는집게-처방-pixel7', "못을 걸지 않은 집게: 8박 교대 실패 원인 '연결 안 된 빨래집게(장치로 치지 않음)', 첫 고칠 것(10단계 J2 빠진 연결 넣기) '7박에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)' [7박 보기] — 9단계 I-g 일반 문구 대신");
      if (which === 'wrongfan') await shot(page, '28-N8b-교대실패-가동중집게-위상처방-pixel7', "(O-9·9단계 H3) 잘못된 위상 + 6박 예비 턱 부채: 8박 교대 실패 원인 꼬리 '가동 중인 빨래집게(2레일·1열) — 바퀴 주기·위상·장치 자리 확인'(예비 부채는 짚지 않음), 첫 고칠 것 '3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)' [3박 보기]");
      // 첫 고칠 것(맨 앞, class lead)의 [N박 보기]를 누른다 — a·b 는 7박, c·wrongfan 은 9단계(H3)부터 3박
      const leadGo = fp2.diag.find((d) => d.lead)?.go ?? null;
      let go = null;
      if (leadGo) {
        await page.locator(`[data-testid=fail-panel] .diag.fix.lead [data-testid=${leadGo}]`).first().tap();
        await settle(page);
        go = await g(page, () => window.__game.ui());
      }
      // 9단계(H3): c·wrongfan 처방(3박 조정 주기 4·위상 1 → 4·0)대로 고친 계획을 브라우저 엔진으로 다시 계산 — 8박 턱 교대·끝까지
      let fixed = null;
      // 10단계(J2): a 처방(7박에 막내 못 → 턱 바퀴 → 빨래집게 넣기)대로 고친 계획 다시 계산
      if (which === 'nonail') {
        fixed = await g(page, () => {
          const p = window.__game.plan();
          if (p.entries.some((x) => x.beat === 7 && x.actor === 'maknae')) return null;
          p.entries.push({ beat: 7, actor: 'maknae', action: { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' } });
          window.__game.setPlan(p);
          const h = window.__game.report(8)?.handovers?.find((x) => x.roleId === 'jaw') ?? null;
          const a7 = window.__game.report(7)?.actions.find((a) => a.actorId === 'maknae') ?? null;
          return { ok: h?.ok ?? null, success: window.__game.outcome().success, a7: a7 ? (a7.ok ? 'ok' : a7.reason) : '-' };
        });
      }
      if (which === 'wrong' || which === 'wrongfan') {
        fixed = await g(page, () => {
          const p = window.__game.plan();
          const e = p.entries.find((x) => x.beat === 3 && x.actor === 'maknae' && x.action.type === 'tune');
          if (!e) return null;
          e.action = { ...e.action, period: 4, phase: 0 };
          window.__game.setPlan(p);
          const h = window.__game.report(8)?.handovers?.find((x) => x.roleId === 'jaw') ?? null;
          return { ok: h?.ok ?? null, success: window.__game.outcome().success };
        });
      }
      fixRows.push({ which, fp: fp2, h8, go, leadGo, fan6, fixed });
    }
    const [nn, fz, wp, wf] = fixRows;
    const cause8 = (r) => r.fp.diag.find((d) => d.kind === '원인' && /8박 막내 교대 실패/.test(d.text) && d.go === 'diag-go-8') ?? null;
    const fix7 = (r) => r.fp.diag.find((d) => d.kind === '고칠 것' && d.go === 'diag-go-7') ?? null;
    const leadOf = (r) => r.fp.diag.find((d) => d.lead) ?? null;
    const leadGoOk = (r, beat) => r.leadGo === `diag-go-${beat}` && r.go?.selectedActor === 'maknae' && r.go?.planBeat === beat;
    const go7ok = (r) => fix7(r)?.lead === true && leadGoOk(r, 7);
    // a: 10단계(J2 빠진 연결 넣기) 계약 변경 — 9단계 I-g 일반 문구('…신호가 없어 장치로 치지 않음(교대 전 빨래집게 연결 예약이 없음): 교대 전 빈 박(○)에 못·캠으로 바퀴에 연결 — …')
    //    대신 교대 실패 지목(blameHandover (c) 넣기)이 계산으로 찾은 편집 — 교대 전 가장 늦은 합법 빈 칸(7박)에 작업대의 못을 턱 바퀴에 걸어 빨래집게에 연결. [7박 보기] 그대로.
    //    처방대로 7박에 연결을 넣은 계획을 브라우저 엔진으로 다시 계산 → 8박 교대 성공·끝까지 성공(nn.fixed)
    const NN_FIX = `${HO9('막내', '턱')}7박에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)`;
    const nnOk =
      nn.h8 && !nn.h8.ok && Math.max(...nn.h8.deviceIoU) === 0 &&
      /연결 안 된 빨래집게\(2레일·1열\)\(장치로 치지 않음\) — 못·캠 연결/.test(cause8(nn)?.text ?? '') &&
      fix7(nn)?.text === NN_FIX && !nn.fp.diag.some((d) => /신호가 없어 장치로 치지 않음/.test(d.text)) &&
      go7ok(nn) && nn.fixed?.ok === true && nn.fixed?.success === true;
    // b: 8단계 보완(B2) 뒤 계약 문장 — 멈춘 바퀴 처방은 계산(probeWheelStart)으로 확인한 박만 단정한다. main-frozen-jaw 는 위상까지 틀려(정답 모양만 맞는 장치)
    //    교대 전 어느 빈 박에 가동해도 8박 교대가 성립하지 않으므로 '…가동해도 … 성립하지 않음(계산해 봄)'(옛 '교대 전 박에 바퀴 ‘가동’' 단정 없음).
    //    '성립하지 않음'은 N-14 FZ 가 빈 박마다 가동을 넣어 브라우저 엔진으로 다시 계산해 대조한다.
    const FZ_FIX =
      '빨래집게(2레일·1열)의 바퀴가 멈춰 있음 — 그러나 교대 전 어느 빈 박에 가동해도(다음 박부터 효력) 8박 교대가 성립하지 않음(계산해 봄): 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인';
    const fzOk =
      fz.h8 && !fz.h8.ok &&
      /바퀴가 멈춘 빨래집게\(2레일·1열\) — 바퀴 가동\(다음 박부터 효력\)/.test(cause8(fz)?.text ?? '') &&
      (fix7(fz)?.text ?? '').endsWith(`— ${FZ_FIX}`) && fix7(fz)?.lead === true && !/교대 전 박에 바퀴 ‘가동’/.test(fix7(fz)?.text ?? '') &&
      go7ok(fz);
    // c: 계약 문자열 그대로(엔진 stuckDeviceHint) — 꼬리 앞부분은 현재 엔진 출력 형식 'q1 IoU 0.13 < 0.80'
    const C_TAIL = '턱: 장치 그림자 q1 IoU 0.13 < 0.80 · 턱 창 안 장치: 가동 중인 빨래집게(2레일·1열) — 바퀴 주기·위상·장치 자리 확인';
    // 9단계(H3) 계약 변경: c 의 첫 고칠 것은 일반 문구('교대 전 박에 빨래집게(2레일·1열)의 바퀴 주기·위상(조정)이나 장치 자리를 확인 …')·[7박 보기] 대신
    //   교대 실패 지목(blameHandover)이 계산으로 찾은 편집 — 3박 조정 값 바꾸기 [3박 보기]. 처방대로 고친 계획은 브라우저 엔진으로 다시 계산해 8박 교대 성공·끝까지 성공
    const C_FIX = '막내: 턱 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)';
    const cOk = (r) =>
      r.h8 && !r.h8.ok && r.h8.reason === C_TAIL &&
      (cause8(r)?.text ?? '').includes(C_TAIL) &&
      !/연결 안 된|턱 부채|못·캠/.test(cause8(r)?.text ?? '') &&
      leadOf(r)?.text === C_FIX &&
      !r.fp.diag.some((d) => /못·캠|장치 자리를 확인 — 목표 윤곽과 겹치게/.test(d.text)) &&
      leadGoOk(r, 3) && r.fixed?.ok === true && r.fixed?.success === true;
    const wpOk = cOk(wp) && !wp.fan6;
    const wfOk = cOk(wf) && wf.fan6?.ok === true;
    const fixStr = (r, name) =>
      `${name}: ${r.fp.beat}박 멈춤, 8박 교대 장치 IoU ${r.h8 ? r.h8.deviceIoU.map(fix2).join('/') : '-'}${r.fan6 ? `(6박 예비 턱 부채 설치 ${r.fan6.ok ? 'ok' : r.fan6.reason})` : ''}; ${diagStr({ diag: r.fp.diag.filter((d) => /교대/.test(d.text)) })}; ` +
      `첫 고칠 것 [${(r.leadGo ?? '-').replace('diag-go-', '')}박 보기] → ${r.go ? `${r.go.selectedActor}·계획 박 ${r.go.planBeat}` : '버튼 없음'}` +
      `${r.fixed ? `; 처방대로(${r.which === 'nonail' ? `7박 막내 못 → 턱 바퀴 → 빨래집게 넣기 ${r.fixed.a7}` : '3박 조정 4·0'}) 다시 계산 → 8박 교대 ${r.fixed.ok ? '성공' : '실패'}·끝까지 ${r.fixed.success ? '성공' : '실패'}` : ''}`;
    record(
      'N-8',
      '교대 실패 처방(R-12.6·O-9 세 갈래): a 못 없는 집게 → 연결 안 됨·(10단계 J2) \'7박에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)\' [7박 보기] / b 멈춘 바퀴(위상도 틀림) → \'어느 빈 박에 가동해도 8박 교대가 성립하지 않음(계산해 봄)\'(8단계 보완 B2) [7박 보기] / c 가동 중(잘못된 위상) → (9단계 H3) \'3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)\' [3박 보기] — 처방대로 고친 계획 다시 계산 = 8박 교대 성공',
      env,
      nnOk && fzOk && wpOk ? 'PASS' : 'FAIL',
      `a ${fixStr(nn, 'A − 2박 못')} / b ${fixStr(fz, 'main-frozen-jaw')} / c ${fixStr(wp, 'main-wrong-phase')}`,
    );
    record(
      'N-8b',
      "(O-9 회귀·9단계 H3) 잘못된 위상 + 6박 예비 턱 부채 → 사유 꼬리 '가동 중인 빨래집게(2레일·1열)', 예비 '턱 부채'·'못·캠' 처방 없음, 첫 고칠 것 = c 와 같은 3박 조정 값 바꾸기 [3박 보기](예비 부채가 남아도 따르면 성공)",
      env,
      wfOk ? 'PASS' : 'FAIL',
      `${fixStr(wf, 'main-wrong-phase + 6박 막내 턱 부채 3레일·1열(연결 안 함)')}; 엔진 사유 「${wf.h8?.reason ?? '-'}」(예비 부채가 없는 c 와 ${wf.h8?.reason === wp.h8?.reason ? '글자까지 같음' : '다름'})`,
    );

    // (N-8c, 6단계 D1 — 검토관 O-9 반례 T1) 못을 엉뚱한 장치에 건 계획: 연결된 장치 IoU 가 모든 지정 서브포즈에서 0.05 미만이면
    //   '가동 중인 …'(c) 뒤에 '연결 안 된 …'(a)도 짚고 처방 '못·캠 연결'을 더한다. 경계(0.05 이상 하나라도)면 지금처럼 a 생략.
    //   T1   = A 의 막내 1·2·3·5박을 바꿈: 1박 빨래집게 2레일·1열(맞는 자리), 2박 턱 부채 2레일·2열(엉뚱한 자리), 3박 못 턱 바퀴 → 턱 부채,
    //          5박 턱 바퀴 주기 4·위상 0, 6박 가동, 8박 교대(tests/fixtures/o9Plans.ts T1_ITEMS)
    //   edge = 같은 자리에 1박 턱 부채 2레일·1열(연결 안 함), 2박 빨래집게 3레일·1열, 3박 못 → 빨래집게, 5박 주기 4·위상 1, 6박 가동
    //          (smallClampSpareFanItems(1): 장치 IoU 둘 다 0.80 미만이지만 0.05 이상 → a 생략)
    stage = 'N-8c';
    const T1_TAIL =
      ' · 턱 창 안 장치: 가동 중인 턱 부채(2레일·2열), 연결 안 된 빨래집게(2레일·1열)(장치로 치지 않음) — 바퀴 주기·위상·장치 자리 확인 / 못·캠 연결';
    const MAKNAE_SETUP = [
      [1, 'maknae'],
      [2, 'maknae'],
      [3, 'maknae'],
      [5, 'maknae'],
    ];
    const D1_CASES = {
      T1: [
        [1, 'maknae', { type: 'install', tool: 'clamp', cell: { r: 1, c: 0 } }],
        [2, 'maknae', { type: 'install', tool: 'jawFan', cell: { r: 1, c: 1 } }],
        [3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'jawFan' }],
        [5, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }],
        [6, 'maknae', { type: 'start', wheel: 'jawWheel' }],
      ],
      edge: [
        [1, 'maknae', { type: 'install', tool: 'jawFan', cell: { r: 1, c: 0 } }],
        [2, 'maknae', { type: 'install', tool: 'clamp', cell: { r: 2, c: 0 } }],
        [3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' }],
        [5, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 1 }],
        [6, 'maknae', { type: 'start', wheel: 'jawWheel' }],
      ],
    };
    const d1 = {};
    for (const [which, add] of Object.entries(D1_CASES)) {
      stage = `N-8c ${which}`;
      const info = await editA(page, MAKNAE_SETUP, add);
      await g(page, () => {
        window.__game.select(null);
        window.__game.goto(19);
      });
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page);
      await page.tap('[data-testid=btn-step]');
      await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
      await settle(page);
      const fp3 = await readFailPanel(page);
      const eng = await g(page, () => {
        const acts = [1, 2, 3, 5, 6].map((n) => window.__game.report(n)?.actions.find((a) => a.actorId === 'maknae') ?? null);
        return { h8: window.__game.report(8)?.handovers?.[0] ?? null, acts: acts.map((a) => (a ? `${a.action.type}${a.action.tool ? ':' + a.action.tool : ''}:${a.ok ? 'ok' : a.reason}` : '-')) };
      });
      if (which === 'T1') await shot(page, '31-N8c-교대실패-엉뚱한장치연결-3박처방-pixel7', "(6단계 D1, T1) 못을 엉뚱한 자리(2레일·2열)의 턱 부채에 건 계획: 8박 교대 실패 꼬리 '가동 중인 턱 부채(2레일·2열), 연결 안 된 빨래집게(2레일·1열) — … / 못·캠 연결', 원인 3박 못 연결, 고칠 것 [3박 보기]");
      const firstFix = fp3.diag.find((d) => d.kind === '고칠 것') ?? null;
      const want = which === 'T1' ? 3 : 7;
      let go = null;
      const fixSel = `[data-testid=fail-panel] .diag.fix [data-testid=diag-go-${want}]`;
      if (await page.locator(fixSel).count()) {
        await page.locator(fixSel).first().tap();
        await settle(page);
        go = await g(page, () => ({ ...window.__game.ui(), overlay: !!document.querySelector('[data-testid=fail-panel]') }));
      }
      d1[which] = { info, fp: fp3, eng, firstFix, go, want };
    }
    const t1 = d1.T1;
    const ed = d1.edge;
    const c8 = (r) => r.fp.diag.find((d) => d.kind === '원인' && d.go === 'diag-go-8' && /8박 막내 교대 실패/.test(d.text)) ?? null;
    const goOk = (r) => r.go?.selectedActor === 'maknae' && r.go?.planBeat === r.want && r.go?.overlay === false;
    const t1Ok =
      t1.info.ok && t1.eng.acts.every((a) => /:ok$/.test(a)) &&
      t1.fp.panel && t1.fp.beat === 20 &&
      t1.eng.h8 && !t1.eng.h8.ok && Math.max(...t1.eng.h8.deviceIoU) < 0.05 &&
      /^턱: 장치 그림자 /.test(t1.eng.h8.reason) && t1.eng.h8.reason.endsWith(T1_TAIL) &&
      (c8(t1)?.text ?? '').includes(T1_TAIL) &&
      t1.fp.diag.some((d) => d.kind === '원인' && d.go === 'diag-go-3' && /^3박 막내: 못을 턱 바퀴에 고정하고 턱 부채에 연결/.test(d.text) && d.text.includes('빨래집게(2레일·1열)')) &&
      t1.firstFix?.go === 'diag-go-3' &&
      (t1.firstFix?.text ?? '').includes('3박 못 연결을 맞는 자리의 장치(연결 안 된 빨래집게(2레일·1열))로 옮겨 걸기') &&
      (t1.firstFix?.text ?? '').includes('턱 부채(2레일·2열)의 바퀴 주기·위상(조정)이나 장치 자리를 확인') &&
      goOk(t1);
    const edOk =
      ed.info.ok && ed.eng.acts.every((a) => /:ok$/.test(a)) &&
      ed.eng.h8 && !ed.eng.h8.ok && Math.min(...ed.eng.h8.deviceIoU) >= 0.05 && Math.max(...ed.eng.h8.deviceIoU) < 0.8 &&
      ed.eng.h8.reason.includes('· 턱 창 안 장치: 가동 중인 빨래집게(3레일·1열) — 바퀴 주기·위상·장치 자리 확인') &&
      !/연결 안 된|못·캠/.test(ed.eng.h8.reason) &&
      !ed.fp.diag.some((d) => /옮겨 걸기|못·캠/.test(d.text)) &&
      ed.firstFix?.go === 'diag-go-7' && goOk(ed);
    const d1Str = (r, name) =>
      `${name}: 막내 1·2·3·5·6박 [${r.eng.acts.join(', ')}], ${r.fp.beat}박 멈춤, 8박 교대 장치 IoU ${r.eng.h8 ? r.eng.h8.deviceIoU.map(fix2).join('/') : '-'}, 엔진 사유 「${r.eng.h8?.reason ?? '-'}」; ` +
      `${diagStr(r.fp)}; 첫 고칠 것 [${(r.firstFix?.go ?? '-').replace('diag-go-', '')}박 보기] → ${r.go ? `${r.go.selectedActor}·계획 박 ${r.go.planBeat}·패널 ${r.go.overlay ? '남음' : '닫힘'}` : '버튼 없음'}`;
    record(
      'N-8c',
      "(6단계 D1, O-9 반례 T1) 못을 엉뚱한 장치에 건 교대 실패: 장치 IoU 모두 < 0.05 → 꼬리에 '가동 중인 턱 부채(2레일·2열)'·'연결 안 된 빨래집게(2레일·1열)' 둘 다, 고칠 것 '3박 못 연결을 … 빨래집게로 옮겨 걸기' [3박 보기] / 경계(IoU ≥ 0.05)는 a 생략",
      env,
      t1Ok && edOk ? 'PASS' : 'FAIL',
      `${d1Str(t1, 'T1')} / ${d1Str(ed, '경계 smallClampSpareFanItems(1)')}`,
    );
  } catch (e) {
    record('N-x', '교대 전 퇴장 확인 중 예외', env, 'FAIL', `[${stage}] ${String(e.message).split('\n')[0]}`);
  } finally {
    await closePage(ctx, page);
  }
}

/** R-7.4b 걸쇠 유지 실패 대조군(main-double-yawn) 재생 → 실패 패널에 박·배우·'제자리' 원인 */
async function scenarioHold() {
  console.log('\n[R-7.4b] 걸쇠 유지 실패 대조군 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'hold');
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-double-yawn').plan));
    await settle(page);
    const t0 = Date.now();
    await page.tap('[data-testid=btn-speed-4]');
    await page.tap('[data-testid=btn-play]');
    await page.waitForSelector('[data-testid=fail-panel], [data-testid=result]', { timeout: 90000 });
    await settle(page);
    const sec = ((Date.now() - t0) / 1000).toFixed(1);
    const fp = await readFailPanel(page);
    const rep = await g(page, () => window.__game.report(46));
    const hold = rep?.cueChecks.find((c) => c.kind === 'hold' && c.roleId === 'jaw');
    // 4단계(R-7.4b 잠금 전 확장): 잠금 전 42박도 턱 걸쇠 유지 실패 +4(실패 기록 없음), 끝까지 판정하면 의심 116(POST_EXIT_CUE + SUSPICION)
    const rep42 = await g(page, () => window.__game.report(42));
    const out = await g(page, () => {
      const o = window.__game.outcome();
      return { susp: o.suspicionFinal, reasons: [...new Set(o.failures.map((f) => f.reason))].sort().join(','), first: o.failures[0] ? `${o.failures[0].beat}박 ${o.failures[0].reason}` : '-' };
    });
    const pre42ok = rep42 && rep42.errorAdded === 4 && rep42.failures.length === 0 && rep42.cueChecks.some((c) => c.kind === 'hold' && c.roleId === 'jaw' && !c.ok);
    await shot(page, '22-N4-걸쇠유지실패-46박-pixel7', "대조군 main-double-yawn(턱 바퀴 주기 2): 잠금 뒤 46박(턱 빈 박) 턱이 '제자리'를 못 지킴 — 원인 3박 막내 바퀴 주기, 세부 자세 2/4(q1), (9단계 H5) 첫 고칠 것 '3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 0)'");
    // '3박 보기' → 막내·3박 계획(조정)이 열림
    let go3 = null;
    if (fp.diag.some((d) => d.go === 'diag-go-3')) {
      await page.locator('[data-testid=diag-go-3]').first().tap();
      await settle(page);
      go3 = await g(page, () => ({ ...window.__game.ui(), entry: document.querySelector('[data-testid=entry-line]')?.textContent?.trim() ?? '' }));
    }
    const ok =
      fp.panel &&
      fp.beat === 46 &&
      /46박/.test(fp.h2) &&
      fp.msgs.some((m) => /46박\(턱 빈 박\)/.test(m) && /제자리/.test(m)) &&
      fp.diag.some((d) => d.kind === '원인' && /46박/.test(d.text) && /제자리/.test(d.text) && d.go === 'diag-go-46') &&
      fp.diag.some((d) => /3박 막내/.test(d.text) && /주기 2/.test(d.text)) &&
      fp.pressedQ.includes('2/4') &&
      fp.judge.some((j) => /^hold:✕/.test(j) && /턱 제자리/.test(j)) &&
      // 5단계(O-12): 46박은 집게가 그 박에 움직였다(moved=true) → 예전 문구 '엉뚱한 박에 움직임'·'빈 박(○)엔 멈춰 있어야 함', data-moved="1"
      fp.holdItems.some((h) => h.moved === '1' && /턱 제자리/.test(h.text) && /빈 박\(○\)엔 멈춰 있어야 함/.test(h.text)) &&
      !fp.holdItems.some((h) => h.moved === '0') &&
      fp.diag.some((d) => d.go === 'diag-go-46' && /엉뚱한 박에 움직임/.test(d.text)) &&
      fp.msgs.some((m) => /엉뚱한 박에 움직이는 턱 장치의 주기·위상·못을 확인하세요/.test(m)) &&
      hold && !hold.ok && hold.ious.length === 4 && hold.moved === true &&
      go3?.selectedActor === 'maknae' && go3?.planBeat === 3 &&
      pre42ok && out.susp === 116 && out.reasons === 'POST_EXIT_CUE,SUSPICION' && out.first === '46박 POST_EXIT_CUE';
    record(
      'N-4',
      '걸쇠 유지 실패 대조군(main-double-yawn) → 실패 패널에 배우·박·제자리 원인',
      env,
      ok ? 'PASS' : 'FAIL',
      `4× 재생 ${sec}초 → ${fp.beat}박 멈춤 「${fp.h2}」 머리 「${fp.heads.join(' / ')}」 메시지 「${fp.msgs.join(' / ')}」; ${diagStr(fp)}; 세부 자세 ${fp.pressedQ.join(',')} 자동 선택; 판정 막대 ${fp.judge.join(' · ')}; ` +
        `46박 hold 큐 ious(q0~q3) ${hold ? hold.ious.map(fix2).join('/') : '-'}·moved ${hold?.moved}, 판정 막대 data-moved ${fp.holdItems.map((h) => h.moved).join(',') || '-'}; [3박 보기] → 선택 ${go3?.selectedActor} · 계획 박 ${go3?.planBeat} · 예약 줄 "${go3?.entry ?? ''}"; ` +
        `잠금 전 42박 오차 +${rep42?.errorAdded ?? '-'}·실패 기록 ${rep42?.failures.length ?? '-'}건(hold 턱 ${rep42?.cueChecks.find((c) => c.kind === 'hold')?.ious.map(fix2).join('/') ?? '-'}); 끝까지 판정 의심 ${out.susp}, 사유 ${out.reasons}, 첫 실패 ${out.first}`,
    );
  } catch (e) {
    record('N-4', '걸쇠 유지 실패 패널 확인 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

/**
 * N-6 (R-7.4b 4단계 확장): 잠금 전 빈 박에 창 안 장치가 움직이면 걸쇠 유지 검사 — 실패는 +4 만(POST_EXIT_CUE 아님).
 * main-early-double-yawn 6박(턱), main-flap-wing 12박(날개)을 '한 박'으로 진행해 판정 막대·타임라인 머리 칸·미니 타임라인을 읽는다.
 */
async function scenarioPreLockHold() {
  console.log('\n[R-7.4b 확장] 잠금 전 걸쇠 유지 실패 +4 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'prelock');
  const rows = [];
  try {
    await fresh(page);
    const CASES = [
      { sol: 'main-early-double-yawn', beat: 6, role: '턱', roleId: 'jaw', susp: 28 },
      { sol: 'main-flap-wing', beat: 12, role: '날개', roleId: 'wing', susp: 56 },
    ];
    for (const c of CASES) {
      await g(page, () => window.__game.load('main'));
      await g(page, (id) => window.__game.setPlan(window.__game.solutions().find((s) => s.id === id).plan), c.sol);
      await g(page, (n) => window.__game.goto(n), c.beat - 1);
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page);
      await page.tap('[data-testid=btn-step]');
      await waitGame(page, (n) => window.__game.beat() === n, c.beat);
      await sleep(400); // 한 박 애니메이션 뒤 정지 장면
      const ui = await g(page, (n) => {
        const hd = document.querySelector(`[data-testid=tl-head-${n}]`);
        const mini = document.querySelector('[data-testid=mini-grid]');
        const miniCell = [...(mini?.querySelectorAll('[title]') ?? [])].find((x) => x.getAttribute('title').startsWith(`${n}박 `));
        return {
          judge: [...document.querySelectorAll('[data-testid=judge-line] .j-item')].map((x) => ({ cue: x.getAttribute('data-cue'), moved: x.getAttribute('data-moved'), text: x.textContent.trim(), title: x.getAttribute('title') ?? '' })),
          judgeAll: document.querySelector('[data-testid=judge-line]')?.textContent ?? '',
          headLabel: hd?.getAttribute('aria-label') ?? '',
          headTitle: hd?.getAttribute('title') ?? '',
          headText: hd?.textContent ?? '',
          miniLabel: mini?.getAttribute('aria-label') ?? '',
          miniTitle: miniCell?.getAttribute('title') ?? '',
          failPanel: !!document.querySelector('[data-testid=fail-panel]'),
          gauge: document.querySelector('[data-testid=gauge]')?.textContent?.trim() ?? '',
        };
      }, c.beat);
      const rep = await g(page, (n) => window.__game.report(n), c.beat);
      const locked = await g(page, () => window.__game.state().locked);
      const hold = rep.cueChecks.find((x) => x.kind === 'hold' && x.roleId === c.roleId);
      // 타임라인 머리 칸 탭 → 그 박 보기(가장 나쁜 세부 자세 자동 선택)
      await page.locator(`[data-testid=tl-head-${c.beat}]`).scrollIntoViewIfNeeded();
      await settle(page);
      await page.tap(`[data-testid=tl-head-${c.beat}]`).catch(() => {});
      await settle(page);
      const pressed = await g(page, () => [...document.querySelectorAll('.inspect-bar [aria-pressed=true]')].map((x) => x.textContent.trim()));
      await page.evaluate(() => window.scrollTo(0, 0));
      if (c.sol === 'main-early-double-yawn') await shot(page, '23-N6-잠금전-제자리실패-6박-pixel7', "잠금 전 6박(턱 빈 박)에 집게가 하품(main-early-double-yawn): 판정 막대 '✕ 턱 제자리 0.49 — 빈 박(○)엔 멈춰 있어야 함', 의심 +4, 실패 패널 없음");
      const o = await g(page, () => {
        const x = window.__game.outcome();
        return { success: x.success, susp: x.suspicionFinal, post: x.postExitCueFailures.length, fails: x.failures.length };
      });
      const holdItem = ui.judge.find((j) => j.cue === 'hold' && /^✕/.test(j.text));
      const noPost = (t) => !/퇴장 뒤|POST_EXIT_CUE|마지막 퇴장/.test(t);
      const ok =
        !locked &&
        rep.errorAdded === 4 &&
        rep.failures.length === 0 &&
        hold && !hold.ok && hold.ious.length === 4 &&
        holdItem && new RegExp(`${c.role} 제자리 ${fix2(Math.min(...hold.ious))} — 빈 박\\(○\\)엔 멈춰 있어야 함`).test(holdItem.text) &&
        ui.judge.some((j) => /^의심 \+4 →/.test(j.text)) &&
        new RegExp(`오차 \\+4\\(${c.role} 제자리 [0-9.]+: 빈 박에 움직임\\)`).test(ui.headLabel) &&
        /\+4/.test(ui.headText) &&
        new RegExp(`${c.beat}박 오차 \\+4: ${c.role} 제자리`).test(ui.miniLabel) &&
        !ui.failPanel &&
        noPost(ui.judgeAll) && noPost(ui.headLabel) && noPost(ui.miniLabel) &&
        pressed.includes('2/4') &&
        o.success && o.susp === c.susp && o.post === 0 && o.fails === 0 &&
        // 5단계(O-10): 오차 사건 문구는 걸쇠 유지 실패를 '제자리 실패(부위)' 로 적는다(필수 큐 실패 '부위 큐 실패' 와 구별) — 판정 막대 끝 사건 줄에도
        rep.events.some((e) => e.includes(`제자리 실패(${c.role})`)) && !rep.events.some((e) => /부위 큐 실패/.test(e)) &&
        ui.judgeAll.includes(`제자리 실패(${c.role})`) &&
        hold.moved === true && ui.judge.some((j) => j.cue === 'hold' && j.moved === '1');
      rows.push({ c, ok, ui, rep, hold, holdItem, pressed, o, locked });
    }
    record(
      'N-6',
      "잠금 전 걸쇠 유지 실패(R-7.4b 확장): 판정 막대 ✕ 제자리(data-moved=1)·의심 +4·타임라인 까닭, 오차 사건 '제자리 실패(부위)'(O-10), POST_EXIT_CUE 문구 없음",
      env,
      rows.length === 2 && rows.every((r) => r.ok) ? 'PASS' : 'FAIL',
      rows
        .map(
          (r) =>
            `${r.c.sol} ${r.c.beat}박(잠금 ${r.locked ? '뒤' : '전'}): 판정 막대 「${r.holdItem?.text ?? '없음'}」(title ${r.holdItem?.title ?? '-'}), 「${r.ui.judge.find((j) => /^의심/.test(j.text))?.text ?? '-'}」, 실패 패널 ${r.ui.failPanel ? '뜸' : '없음'}; ` +
            `타임라인 머리 "${r.ui.headText}" aria「${r.ui.headLabel}」; 미니 칸 title「${r.ui.miniTitle}」; 엔진 오차 +${r.rep.errorAdded}·실패 ${r.rep.failures.length}·hold ${r.hold ? r.hold.ious.map(fix2).join('/') : '-'}·moved ${r.hold?.moved}, 사건 「${r.rep.events.join(' / ')}」; 머리 칸 탭 → 세부 자세 ${r.pressed.join(',') || '없음'}; 끝까지 ${r.o.success ? '성공' : '실패'} 의심 ${r.o.susp}(기대 ${r.c.susp}), POST_EXIT_CUE ${r.o.post}`,
        )
        .join(' / '),
    );
  } catch (e) {
    record('N-6', '잠금 전 걸쇠 유지 표시 확인 중 예외', env, 'FAIL', `${String(e.message).split('\n')[0]} (완료 ${rows.length}/2)`);
  } finally {
    await closePage(ctx, page);
  }
}

/**
 * 6단계 D2 계약 문장(engine.ts POST_EXIT_CUE, moved=false) — 계약에서 조립한다(tests/fixtures/o12Plans.ts stuckHoldMessage 와 같은 문장).
 * roleSubj 는 조사까지 붙인 부위 이름('꼬리가').
 */
const stuckHoldMsg = (beat, role, roleSubj) =>
  `마지막 퇴장 뒤 ${beat}박(${role} 빈 박) ${roleSubj} 제자리를 지키지 못함 — ${role} 장치가 직전 자세와 다른 자세로 멈춰 있음: ` +
  '바퀴 정지·재가동·주기 변경이나 장치 옮기기로 필수 박 동작·자세가 어긋났는지 확인하세요';

/**
 * 해법 A 를 고친 계획을 훅으로 넣는다(remove = [박, 배우] 빼기, add = [박, 배우, 행동] 더하기).
 * tests/fixtures/o12Plans.ts·o9Plans.ts 의 editItems(MAIN_A_ITEMS, …) 와 같은 편집 — e2e(.mjs)는 TS 고정물을 읽지 않으므로 같은 항목을 여기 적는다.
 */
const editA = (page, remove, add) =>
  g(
    page,
    ({ remove, add }) => {
      const p = window.__game.solutions().find((s) => s.id === 'main-A').plan;
      p.entries = p.entries.filter((e) => !remove.some(([b, a]) => e.beat === b && e.actor === a));
      p.entries.push(...add.map(([beat, actor, action]) => ({ beat, actor, action })));
      return { ok: window.__game.setPlan(p), n: p.entries.length };
    },
    { remove, add },
  );
const WALK_PASS = { type: 'move', path: [{ r: 1, c: 2 }], gait: 'walk' }; // 통로 2레일·3열
const WALK_OUT = { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' };
/** 둘째의 26·27박 퇴장을 빼고 34박 통로·35박 트랩(마감 35박 정각) — O-12 원 재현·M1·M2 공통 */
const LATE_DUL_REMOVE = [
  [26, 'dul'],
  [27, 'dul'],
];
const LATE_DUL_ADD = [
  [34, 'dul', WALK_PASS],
  [35, 'dul', WALK_OUT],
];

/**
 * 교대 박 뒤 그 역할 부위 큐(required·hold)가 처음 실패한 박 F 를 엔진 보고서에서 찾는다(지목 기준의 F — 화면과 무관한 독립 확인).
 * 반환: { F, kind } 또는 null
 */
const firstRoleCueFail = (page, roleId, afterBeat, upto) =>
  g(
    page,
    ({ roleId, afterBeat, upto }) => {
      for (let n = afterBeat + 1; n <= upto; n++) {
        const c = window.__game.report(n)?.cueChecks.find((x) => x.roleId === roleId && !x.ok);
        if (c) return { F: n, kind: c.kind };
      }
      return null;
    },
    { roleId, afterBeat, upto },
  );

/**
 * 반사실 독립 확인(7단계 E1 — 패널의 '이 행동을 빼면 … 통과함(다시 계산해 확인)'을 화면·blame.ts 와 따로 셈):
 * 지금 넣은 계획을 브라우저 엔진 보고서(`__game.report(n)`, 1박부터 판정)로 upto 박까지 읽어
 * 그 역할의 첫 성공 교대 박 H 와, H 뒤 그 역할 부위 큐(required·hold)가 처음 실패한 박 failAt(없으면 null)을 돌려준다.
 * '고쳐짐'(팀장 계약) = H ≠ null 이고 failAt = null.
 */
const roleAfterHandover = (page, roleId, upto) =>
  g(
    page,
    ({ roleId, upto }) => {
      let H = null;
      for (let n = 1; n <= upto; n++) {
        const r = window.__game.report(n);
        if (H === null) {
          if (r?.handovers.some((h) => h.roleId === roleId && h.ok)) H = n;
          continue;
        }
        const bad = r?.cueChecks.find((c) => c.roleId === roleId && !c.ok);
        if (bad) return { H, failAt: n, kind: bad.kind };
      }
      return { H, failAt: null, kind: null };
    },
    { roleId, upto },
  );
const cfStr = (r) => (r ? `교대 ${r.H ?? '없음'}박${r.failAt ? `·${r.failAt}박 ${r.kind} 실패` : '·큐 모두 통과'}` : '-');

/**
 * N-9 (O-12, 5단계): 잠금 뒤 빈 박에 '움직이지 않았는데' 제자리를 못 지킴(CueCheck.moved=false).
 * 검토관 재현 계획 = 해법 A 에서 둘째 26·27박 퇴장을 빼고 30박 꼬리 바퀴 정지·32박 재가동·34박 통로·35박 트랩.
 *   (계획에서 셈: 30박 정지는 31박부터, 32박 재가동은 33박부터 효력 → 꼬리 못(주기 2·위상 0) 31박 발화 하나가 빠져 위상이 어긋남.
 *    맏이 43박 퇴장 → 잠금, 44박은 꼬리 빈 박이고 c=0 이라 발화 없음 → 직전 자세 유지인데 그 자세가 목표와 다름)
 * 계획은 훅(__game.solutions·setPlan)으로 넣고 43박에서 '한 박' 버튼을 터치로 눌러 44박 실패 패널을 읽는다.
 * 6단계(D2): 메시지 = 새 계약 문장 전문, 원인 30박 줄 끝 '— 그 뒤 31박(●) 꼬리 큐부터 어긋남'(F = 31), 30박 원인이 32박보다 먼저.
 *
 * N-9b (6단계 D2, 검토관 O-12 지목 반례 M1·M2·M3): 지목 기준 = 교대(19박) 뒤 꼬리 큐가 처음 실패한 박 F 이전의 마지막 꼬리 장치·바퀴 행동.
 *   M1  A + 둘째 24박 꼬리 바퀴 주기 4·위상 0, 28박 주기 2·위상 0, 34·35박 퇴장 — 25박부터 n ≡ 1 (mod 4) 에만 발화 → 27박(●) 실패, F = 27 → 24박 조정
 *   M2  M1 + 31박 정지·32박 재가동(F 뒤, 무해) → 여전히 24박, 31·32박은 어디에도 지목하지 않음
 *   M3  A + 22박 둘째 꼬리 회전팔 옮기기(a 2레일·5열 / b 3레일·5열 / c 1레일·4열) — 옮기기는 22박 끝 적용 → 23박(●) 실패, F = 23 → 22박 옮기기
 *   각 계획: 첫 실패 44박 POST_EXIT_CUE(꼬리 hold moved=false)·메시지 = 계약 문장, 첫 지목 원인 줄·첫 고칠 것 [N박 보기] → 둘째·계획 박 N.
 *   M2·M3a 는 스크린샷 32·33.
 */
async function scenarioStuck() {
  console.log('\n[O-12] 잠금 뒤 멈춘 채 틀린 자세(moved=false) — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'stuck');
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    const planInfo = await g(page, () => {
      const p = window.__game.solutions().find((s) => s.id === 'main-A').plan;
      p.entries = p.entries.filter((e) => !(e.actor === 'dul' && (e.beat === 26 || e.beat === 27)));
      p.entries.push(
        { beat: 30, actor: 'dul', action: { type: 'stop', wheel: 'tailWheel' } },
        { beat: 32, actor: 'dul', action: { type: 'start', wheel: 'tailWheel' } },
        { beat: 34, actor: 'dul', action: { type: 'move', path: [{ r: 1, c: 2 }], gait: 'walk' } },
        { beat: 35, actor: 'dul', action: { type: 'move', path: [{ exit: 'trap' }], gait: 'walk' } },
      );
      const ok = window.__game.setPlan(p);
      window.__game.select(null);
      window.__game.goto(43);
      return { ok, n: p.entries.length };
    });
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page);
    await page.tap('[data-testid=btn-step]');
    await page.waitForSelector('[data-testid=fail-panel]', { timeout: 10000 });
    await settle(page);
    const fp = await readFailPanel(page);
    const eng = await g(page, () => {
      const r = window.__game.report(44);
      const o = window.__game.outcome();
      const st43 = window.__game.state();
      return {
        hold: r?.cueChecks.find((c) => c.kind === 'hold' && c.roleId === 'tail') ?? null,
        fails: r?.failures.map((f) => `${f.reason}:${f.roleId ?? ''}`) ?? [],
        events: r?.events ?? [],
        first: o.failures[0] ? `${o.failures[0].beat}박 ${o.failures[0].reason}` : '-',
        exits: o.exitBeats,
        lastExit: o.lastExitBeat,
        locked: st43?.locked,
      };
    });
    const tl44 = await g(page, () => document.querySelector('[data-testid=tl-head-44]')?.getAttribute('aria-label') ?? '');
    const fRole = await firstRoleCueFail(page, 'tail', 19, 44);
    await shot(page, '27-N9-잠금뒤-멈춘자세-44박-pixel7', "(O-12) A + 둘째 30박 꼬리 바퀴 정지·32박 재가동·35박 퇴장: 잠금 뒤 44박(꼬리 빈 박) '움직임 없이 직전 자세와 다른 자세로 멈춰 있음' — 맨 위 첫 고칠 것 '30박 정지·32박 재가동을 빼기(31박이 꼬리 필수 박…)' [30박 보기], 원인 30박 정지(이 행동을 빼면 31박 꼬리 큐 통과 — 7단계 반사실)·32박 재가동");
    const firstFix = fp.diag.find((d) => d.kind === '고칠 것') ?? null;
    let go30 = null;
    if (fp.diag.some((d) => d.go === 'diag-go-30')) {
      await page.locator('[data-testid=diag-go-30]').first().tap();
      await settle(page);
      go30 = await g(page, () => ({ ...window.__game.ui(), overlay: !!document.querySelector('[data-testid=fail-panel]') }));
    }
    // 7단계: 30박 정지만 뺀 계획(= 32박 재가동·34·35박 퇴장은 그대로)을 다시 계산 → 19박 꼬리 교대 성공·31박까지 꼬리 큐 통과(culprit 독립 확인)
    await editA(page, LATE_DUL_REMOVE, [[32, 'dul', { type: 'start', wheel: 'tailWheel' }], ...LATE_DUL_ADD]);
    const cf30 = await roleAfterHandover(page, 'tail', 31);
    const c44 = fp.diag.find((d) => d.kind === '원인' && d.go === 'diag-go-44') ?? null;
    const i30 = fp.diag.findIndex((d) => d.kind === '원인' && d.go === 'diag-go-30');
    const i32 = fp.diag.findIndex((d) => d.kind === '원인' && d.go === 'diag-go-32');
    const ok =
      planInfo.ok &&
      fp.panel && fp.beat === 44 &&
      eng.first === '44박 POST_EXIT_CUE' && eng.lastExit === 43 && eng.exits.dul === 35 &&
      eng.hold && !eng.hold.ok && eng.hold.moved === false && eng.hold.ious.length === 4 &&
      eng.events.some((e) => /제자리 실패\(꼬리\)/.test(e)) &&
      // 6단계 D2: 메시지 = 계약 문장 전문(바퀴 정지·재가동·주기 변경이나 장치 옮기기 …)
      fp.msgs.includes(stuckHoldMsg(44, '꼬리', '꼬리가')) &&
      !fp.msgs.some((m) => /엉뚱한 박에 움직/.test(m)) &&
      /44박\(꼬리 빈 박\)에 꼬리 장치가 움직임 없이 직전 자세와 다른 자세로 멈춰 있음/.test(c44?.text ?? '') && /필수 박 동작이 빠짐/.test(c44?.text ?? '') &&
      // 지목 기준(7단계 E1 반사실): F = 교대(19박) 뒤 꼬리 큐 첫 실패 = 31박(30박 정지가 31박부터 효력) → 30박 정지를 빼면 31박 통과 = culprit, 짝 32박 재가동은 둘째
      fRole?.F === 31 &&
      i30 >= 0 && fp.diag[i30].text === '30박 둘째: 꼬리 바퀴 정지 — 이 행동을 빼면 31박(●) 꼬리 큐가 통과함(다시 계산해 확인)' &&
      i32 > i30 && /^32박 둘째: 꼬리 바퀴 재가동/.test(fp.diag[i32].text) &&
      // 첫 고칠 것: 31박이 꼬리 필수 박이라 '다음 박에 재가동'으로는 못 고침 → '빼기'(7단계 정지 처방), DOM 맨 앞(O-16)
      firstFix?.go === 'diag-go-30' && firstFix?.lead && fp.diag[0] === firstFix &&
      /30박 정지·32박 재가동을 빼기\(31박이 꼬리 필수 박\(●\)이라 바퀴가 멈추면 그 박 동작이 빠짐\)/.test(firstFix?.text ?? '') &&
      cf30?.H === 19 && cf30?.failAt === null &&
      fp.holdItems.some((h) => h.moved === '0' && /꼬리 제자리/.test(h.text) && /멈춘 채 틀린 자세/.test(h.text)) &&
      /꼬리 제자리 [0-9.]+: 멈춘 채 틀린 자세/.test(tl44) &&
      go30?.selectedActor === 'dul' && go30?.planBeat === 30 && go30?.overlay === false;
    record(
      'N-9',
      "(O-12) 잠금 뒤 빈 박에 '멈춘 채 틀린 자세'(CueCheck.moved=false) → 원인 '멈춰 있음'·30박 둘째(7단계 반사실: '이 행동을 빼면 31박(●) 꼬리 큐가 통과함')·32박, 첫 고칠 것(맨 앞) '30박 정지·32박 재가동을 빼기' [30박 보기] → 둘째·계획 박 30",
      env,
      ok ? 'PASS' : 'FAIL',
      `계획 ${planInfo.n}개(setPlan ${planInfo.ok}) 43박 → '한 박' → ${fp.beat}박 멈춤 「${fp.h2}」 메시지 「${fp.msgs.join(' / ')}」; ${diagStr(fp)}; ` +
        `판정 막대 hold ${fp.holdItems.map((h) => `[data-moved=${h.moved}]「${h.text}」`).join(' ') || '없음'}; 타임라인 44박 머리 aria「${tl44}」; ` +
        `엔진 44박 꼬리 hold ok ${eng.hold?.ok}·moved ${eng.hold?.moved}·ious ${eng.hold ? eng.hold.ious.map(fix2).join('/') : '-'}, 사건 「${eng.events.join(' / ')}」, 첫 실패 ${eng.first}, 둘째 퇴장 ${eng.exits.dul}박·잠금 ${eng.lastExit}박; ` +
        `교대 뒤 꼬리 큐 첫 실패 F = ${fRole ? `${fRole.F}박(${fRole.kind})` : '없음'}(기대 31박); 반사실(30박 정지만 뺀 계획 다시 계산) ${cfStr(cf30)}(기대 교대 19박·31박까지 통과); ` +
        `[30박 보기] → ${go30 ? `선택 ${go30.selectedActor}·계획 박 ${go30.planBeat}·패널 ${go30.overlay ? '남음' : '닫힘'}` : '버튼 없음'}`,
    );
  } catch (e) {
    record('N-9', '잠금 뒤 멈춘 채 틀린 자세 확인 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  }

  // ── N-9b (6단계 D2) 지목 반례 M1·M2·M3 ──
  const tune = (period, phase) => ({ type: 'tune', wheel: 'tailWheel', period, phase });
  const M1_ADD = [[24, 'dul', tune(4, 0)], [28, 'dul', tune(2, 0)], ...LATE_DUL_ADD];
  const m3 = (cell, label) => ({
    remove: [],
    add: [[22, 'dul', { type: 'shift', actuator: 'tailArm', cell }]],
    F: 23,
    first: 22,
    cause: `22박 둘째: 꼬리 회전팔을 ${label}로 옮기기(원래 1레일·5열) — 이 행동을 빼면 23박(●) 꼬리 큐가 통과함(다시 계산해 확인)`,
    fix: '22박 옮기기를 빼거나 장치를 원래 자리(1레일·5열)로 되돌리기',
    exitDul: 27,
    notFirst: [2, 8],
    never: [],
  });
  const CASES = [
    {
      id: 'M1', remove: LATE_DUL_REMOVE, add: M1_ADD, F: 27, first: 24, exitDul: 35,
      cause: '24박 둘째: 꼬리 바퀴를 주기 4·위상 0으로 조정 — 이 행동을 빼면 27박(●) 꼬리 큐가 통과함(다시 계산해 확인)',
      fix: '24박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기', notFirst: [28], never: [],
    },
    {
      id: 'M2', remove: LATE_DUL_REMOVE, add: [...M1_ADD, [31, 'dul', { type: 'stop', wheel: 'tailWheel' }], [32, 'dul', { type: 'start', wheel: 'tailWheel' }]], F: 27, first: 24, exitDul: 35,
      cause: '24박 둘째: 꼬리 바퀴를 주기 4·위상 0으로 조정 — 이 행동을 빼면 27박(●) 꼬리 큐가 통과함(다시 계산해 확인)',
      fix: '24박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기', notFirst: [28, 31, 32], never: [31, 32],
      shot: ['32-N9b-잠금뒤-조정지목-24박-M2-pixel7', '(6단계 D2·7단계 E1, M2) A + 둘째 24박 꼬리 바퀴 주기 4·28박 되돌림·31박 정지·32박 재가동: 44박 실패 패널 맨 위 첫 고칠 것 [24박 보기], 원인 첫 지목 24박 조정(이 행동을 빼면 27박 꼬리 큐 통과), 31·32박은 지목하지 않음'],
    },
    { id: 'M3a', ...m3({ r: 1, c: 4 }, '2레일·5열'), shot: ['33-N9b-잠금뒤-옮기기지목-22박-M3a-pixel7', '(6단계 D2·7단계 E1, M3a) A + 22박 둘째 꼬리 회전팔을 2레일·5열로 옮기기: 44박 실패 패널 맨 위 첫 고칠 것 [22박 보기], 원인 첫 지목 22박 옮기기(이 행동을 빼면 23박 꼬리 큐 통과)'] },
    { id: 'M3b', ...m3({ r: 2, c: 4 }, '3레일·5열') },
    { id: 'M3c', ...m3({ r: 0, c: 3 }, '1레일·4열') },
  ];
  const rowsB = [];
  try {
    for (const c of CASES) {
      const info = await editA(page, c.remove, c.add);
      await g(page, () => {
        window.__game.select(null);
        window.__game.goto(43);
      });
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page);
      await page.tap('[data-testid=btn-step]');
      await page.waitForSelector('[data-testid=fail-panel]', { timeout: 10000 });
      await settle(page);
      const fp = await readFailPanel(page);
      const eng = await g(page, () => {
        const o = window.__game.outcome();
        const hold = window.__game.report(44)?.cueChecks.find((x) => x.kind === 'hold' && x.roleId === 'tail') ?? null;
        const h19 = window.__game.report(19)?.handovers.find((h) => h.actorId === 'dul') ?? null;
        const rej = [];
        for (let n = 1; n <= 44; n++) for (const a of window.__game.report(n)?.actions ?? []) if (!a.ok && !a.auto) rej.push(`${n}:${a.actorId}:${a.action.type}:${a.reason}`);
        return { first: o.failures[0] ? `${o.failures[0].beat}박 ${o.failures[0].reason}` : '-', exitDul: o.exitBeats.dul, lastExit: o.lastExitBeat, hold, h19: h19 ? h19.ok : null, rej };
      });
      const fRole = await firstRoleCueFail(page, 'tail', 19, 44);
      if (c.shot) await shot(page, c.shot[0], c.shot[1]);
      const causes = fp.diag.filter((d) => d.kind === '원인' && d.go !== 'diag-go-44');
      const firstPtr = causes[0] ?? null;
      const firstFix = fp.diag.find((d) => d.kind === '고칠 것') ?? null;
      const pointed = fp.diag.map((d) => Number((d.go ?? '').replace('diag-go-', ''))).filter((n) => n > 0);
      let go = null;
      const fixSel = `[data-testid=fail-panel] .diag.fix [data-testid=diag-go-${c.first}]`;
      if (await page.locator(fixSel).count()) {
        await page.locator(fixSel).first().tap();
        await settle(page);
        go = await g(page, () => ({ ...window.__game.ui(), overlay: !!document.querySelector('[data-testid=fail-panel]') }));
      }
      const ok =
        info.ok && eng.rej.length === 0 && eng.h19 === true &&
        fp.panel && fp.beat === 44 && eng.first === '44박 POST_EXIT_CUE' && eng.lastExit === 43 && eng.exitDul === c.exitDul &&
        eng.hold && !eng.hold.ok && eng.hold.moved === false &&
        fp.msgs.includes(stuckHoldMsg(44, '꼬리', '꼬리가')) &&
        fRole?.F === c.F &&
        firstPtr?.go === `diag-go-${c.first}` && firstPtr?.text === c.cause &&
        !c.notFirst.some((n) => firstPtr?.go === `diag-go-${n}`) &&
        !c.never.some((n) => pointed.includes(n) || fp.diag.some((d) => d.text.includes(`${n}박`))) &&
        firstFix?.go === `diag-go-${c.first}` && (firstFix?.text ?? '').includes(c.fix) &&
        firstFix?.lead && fp.diag[0] === firstFix &&
        go?.selectedActor === 'dul' && go?.planBeat === c.first && go?.overlay === false;
      rowsB.push({ c, ok, info, fp, eng, fRole, firstPtr, firstFix, pointed, go });
    }
  } catch (e) {
    rowsB.push({ c: { id: '예외' }, ok: false, err: String(e.message).split('\n')[0] });
  } finally {
    await closePage(ctx, page);
  }
  const strB = (r) =>
    r.err
      ? `예외 ${r.err}`
      : `${r.c.id}: 계획 ${r.info.n}개, 거부 ${r.eng.rej.length}건, 19박 꼬리 교대 ${r.eng.h19 ? 'ok' : '실패'}, ${r.fp.beat}박 멈춤(첫 실패 ${r.eng.first}, hold moved ${r.eng.hold?.moved}·최저 ${r.eng.hold ? fix2(Math.min(...r.eng.hold.ious)) : '-'}, 둘째 퇴장 ${r.eng.exitDul}박); ` +
        `F = ${r.fRole ? `${r.fRole.F}박(${r.fRole.kind})` : '없음'}(기대 ${r.c.F}); 첫 지목 원인 「${r.firstPtr?.text ?? '없음'}」[${(r.firstPtr?.go ?? '-').replace('diag-go-', '')}박 보기]; ` +
        `지목 박 [${[...new Set(r.pointed)].join(',')}]${r.c.never.length ? `(${r.c.never.join('·')}박 없어야 함)` : ''}; 첫 고칠 것 「${r.firstFix?.text ?? '없음'}」 → ${r.go ? `선택 ${r.go.selectedActor}·계획 박 ${r.go.planBeat}·패널 ${r.go.overlay ? '남음' : '닫힘'}` : '버튼 없음'}${r.ok ? '' : ' ✕'}`;
  record(
    'N-9b',
    "(6단계 D2·7단계 E1) 잠금 뒤 멈춘 채 틀린 자세 지목 반례: M1·M2 → 24박 조정(M2 의 31·32박 지목 없음), M3 a·b·c → 22박 옮기기 — 원인 줄 '이 행동을 빼면 F박(●) 꼬리 큐가 통과함', 첫 고칠 것(맨 앞) [N박 보기] → 둘째·N박",
    env,
    rowsB.length === CASES.length && rowsB.every((r) => r.ok) ? 'PASS' : 'FAIL',
    `메시지(모두) 「${stuckHoldMsg(44, '꼬리', '꼬리가')}」 / ` + rowsB.map(strB).join(' / '),
  );
}

// ───────────────────────────── 7단계(E1·E2·E3-9) 반사실 지목·옮겨 걸기 문구·실패 패널 첫 고칠 것 ─────────────────────────────

/** 실패 패널을 '한 박'으로 띄우며 클릭 → 패널이 DOM 에 붙을 때까지 걸린 시간(ms, 페이지 안 performance.now — 측정용, 게임 상태와 무관) */
async function stepToPanel(page, at, touch = true) {
  await g(
    page,
    (at) => {
      window.__game.select(null);
      window.__game.goto(at);
    },
    at,
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page);
  await g(page, () => {
    window.__qaPanel = { click: null, panel: null };
    document.addEventListener(
      'click',
      (e) => {
        if (e.target?.closest?.('[data-testid=btn-step]')) window.__qaPanel.click = performance.now();
      },
      { capture: true, once: true },
    );
    const mo = new MutationObserver(() => {
      if (document.querySelector('[data-testid=fail-panel]')) {
        window.__qaPanel.panel = performance.now();
        mo.disconnect();
      }
    });
    mo.observe(document.body, { subtree: true, childList: true });
  });
  if (touch) await page.tap('[data-testid=btn-step]');
  else await page.click('[data-testid=btn-step]');
  await page.waitForSelector('[data-testid=fail-panel]', { timeout: 10000 });
  const ms = await g(page, () => (window.__qaPanel.click !== null && window.__qaPanel.panel !== null ? Math.round(window.__qaPanel.panel - window.__qaPanel.click) : null));
  await settle(page);
  return ms;
}

/** 떠 있는 실패 패널을 Esc 로 닫고 사라질 때까지 기다린다(다음 사례의 패널 대기가 옛 패널에 걸리지 않게) */
async function closePanel(page) {
  if (!(await page.locator('[data-testid=fail-panel]').count())) return;
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid=fail-panel]', { state: 'detached', timeout: 4000 });
}

/** 7단계 계약 문장(diagnose.ts — R-12.14 반사실 지목) */
const NO_SINGLE_FIX = ' (이 행동 하나만 빼서는 고쳐지지 않음 — 여러 행동이 겹쳤을 수 있음)';
const culpritLine = (beat, who, act, F, part) => `${beat}박 ${who}: ${act} — 이 행동을 빼면 ${F}박(●) ${part} 큐가 통과함(다시 계산해 확인)`;

/**
 * N-9c·N-10 (7단계 E1 — 6단계 검토관 지목 반례 M6·M7·M13·M11, 반사실 지목 R-12.14) — Pixel 7.
 * 지목 기준(팀장 결정): H = 그 역할의 성공한 교대 박, F = H 뒤 그 역할 부위 큐(required·hold)가 처음 실패한 박.
 * F 이전의 받아들여진 장치·바퀴 행동 하나를 빼고 다시 계산했을 때 '교대 성공 + F 까지 그 역할 큐 통과'가 되는 가장 최근 행동 = culprit.
 * 같은 값 조정·가동 중 가동·정지 중 정지는 noop(지목 안 함). culprit 이 없으면 6단계 D2 지목 + '(이 행동 하나만 빼서는 고쳐지지 않음 …)'.
 * 계획은 tests/fixtures/blamePlans.ts 와 같은 항목을 여기 다시 적고(.mjs 는 TS 고정물을 읽지 않음), F 는 규칙에서 손으로 셈한다:
 *  N-9c M6 = M1 + 둘째 25박 꼬리 바퀴 정지·26박 재가동 — 24박 조정 → 25박부터 주기 4·위상 0(n ≡ 1 mod 4 발화), 25 정지 → 26박 멈춤,
 *            26 재가동 → 27박 c = 3 발화 없음 → F = 27. 26·25박은 빼도 27박 실패, 24박을 빼면 27박 c = 27 mod 2 = 1 발화 → 첫 지목 24박
 *       M7 = M1 + 둘째 26박 같은 값(주기 4·위상 0) 재조정 — 26박은 noop, 24박 하나만 빼면 26박이 진짜 조정(2·0 → 4·0)이 되어 27박 실패 →
 *            culprit 없음: 첫 지목 24박 + NO_SINGLE_FIX, 보조 줄 '24박·26박 … 둘 다 빼면 27박(●) 꼬리 큐가 통과함', 처방 '그 전 값 주기 2·위상 0'
 *  N-10 M13 = A + 맏이 40박 날개 바퀴 정지 — 39박 날개 교대 성공, 41박부터 멈춤 → 42박(날개 필수 박 n ≡ 2,3 mod 4) 쌍못 발화 없음 → F = 42.
 *            첫 실패 46박 POST_EXIT_CUE(required): 원인 40박 맏이 정지·'39박 맏이 교대는 성공 — 그 뒤 42박(●) 날개 큐부터 어긋남',
 *            처방 '40박 정지를 빼거나 바로 다음 박(41박)에 재가동'(41박은 빈 박) — 처방대로 41박 재가동을 넣은 계획(M13-ctl)이 성공하는지도 확인
 *       M11 = A + 둘째 18박 꼬리 바퀴 주기 4·위상 2 — c = (n+2) mod 4 = 1 ⇔ n ≡ 3 (mod 4): 19박 발화(교대 성공), 21박 발화 없음 → F = 21.
 *            첫 실패 45박 POST_EXIT_CUE(required): 원인 18박 둘째 조정·19박 교대는 성공
 * 각 사례: (1) 패널 문구·[N박 보기] → 그 배우·그 박, (2) 반사실을 브라우저 엔진으로 따로 다시 계산(roleAfterHandover)해 패널의
 *   '이 행동을 빼면 … 통과함'·'하나만 빼서는 고쳐지지 않음'이 사실인지, (3) 처방대로 고친 계획의 outcome. 클릭 → 패널까지 ms 를 함께 적는다(판정과 무관).
 *   스크린샷 36(M6)·37(M7)·38(M13).
 */
async function scenarioBlame() {
  console.log('\n[E1] 반사실 지목 M6·M7·M13·M11 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'blame');
  const tune = (wheel, period, phase) => ({ type: 'tune', wheel, period, phase });
  const STOP = (wheel) => ({ type: 'stop', wheel });
  const START = (wheel) => ({ type: 'start', wheel });
  const M1_ADD = [[24, 'dul', tune('tailWheel', 4, 0)], [28, 'dul', tune('tailWheel', 2, 0)], ...LATE_DUL_ADD];
  const without = (add, beats) => add.filter(([b]) => !beats.includes(b));
  const TAIL_FIX_HEAD = '꼬리 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — ';
  const CASES = [
    {
      id: 'M6', item: 'N-9c', role: 'tail', part: '꼬리', H: 19, F: 27, at: 43, failBeat: 44, first: '44박 POST_EXIT_CUE', kind: 'hold',
      remove: LATE_DUL_REMOVE, add: [...M1_ADD, [25, 'dul', STOP('tailWheel')], [26, 'dul', START('tailWheel')]],
      msg: stuckHoldMsg(44, '꼬리', '꼬리가'),
      lead: { go: 24, actor: 'dul', has: [`${TAIL_FIX_HEAD}24박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 2·위상 0)`] },
      causes: [{ go: 24, text: culpritLine(24, '둘째', '꼬리 바퀴를 주기 4·위상 0으로 조정', 27, '꼬리'), first: true }],
      absentGo: [25, 26, 8], absentText: [/^2[56]박 /],
      cfs: [
        { drop: [24], fixed: true, label: '24박 조정만 뺌' },
        { drop: [25], fixed: false, label: '25박 정지만 뺌' },
        { drop: [26], fixed: false, label: '26박 재가동만 뺌' },
      ],
      ctl: [{ label: 'M6-ctl(24·28박 조정을 뺌, 25·26박 그대로)', drop: [24, 28], success: true }],
      shot: ['36-N9c-반사실지목-24박조정-M6-pixel7', '(7단계 E1, M6) A + 둘째 24박 꼬리 바퀴 주기 4·25박 정지·26박 재가동·28박 되돌림: 44박 실패 패널 맨 위 첫 고칠 것 [24박 보기], 원인 「24박 둘째: … 조정 — 이 행동을 빼면 27박(●) 꼬리 큐가 통과함(다시 계산해 확인)」 — 25·26박은 지목하지 않음'],
    },
    {
      id: 'M7', item: 'N-9c', role: 'tail', part: '꼬리', H: 19, F: 27, at: 43, failBeat: 44, first: '44박 POST_EXIT_CUE', kind: 'hold',
      remove: LATE_DUL_REMOVE, add: [...M1_ADD, [26, 'dul', tune('tailWheel', 4, 0)]],
      msg: stuckHoldMsg(44, '꼬리', '꼬리가'),
      lead: { go: 24, actor: 'dul', has: [`${TAIL_FIX_HEAD}24박·26박 조정을 함께 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 2·위상 0)`] },
      causes: [
        { go: 24, text: `24박 둘째: 꼬리 바퀴를 주기 4·위상 0으로 조정 — 그 뒤 27박(●) 꼬리 큐부터 어긋남${NO_SINGLE_FIX}`, first: true },
        { go: 26, text: '24박·26박 둘째: 꼬리 바퀴를 주기 4·위상 0으로 조정(26박은 같은 값 다시 걸기) — 둘 다 빼면 27박(●) 꼬리 큐가 통과함(다시 계산해 확인)' },
      ],
      absentGo: [8, 28], absentText: [/^26박 /, /그 전 값 주기 4·위상 0/, /이 행동을 빼면/],
      cfs: [
        { drop: [24], fixed: false, label: '24박 조정만 뺌' },
        { drop: [26], fixed: false, label: '26박 재조정만 뺌(= M1)' },
        { drop: [24, 26], fixed: true, label: '24·26박을 함께 뺌' },
      ],
      ctl: [],
      shot: ['37-N9c-지목-같은값재조정-M7-pixel7', "(7단계 E1, M7) M1 + 둘째 26박 같은 값(주기 4·위상 0) 재조정: 하나만 빼서는 안 고쳐짐 — 원인 「24박 … (이 행동 하나만 빼서는 고쳐지지 않음 — 여러 행동이 겹쳤을 수 있음)」·「24박·26박 … 둘 다 빼면 27박(●) 꼬리 큐가 통과함」, 첫 고칠 것 '24박·26박 조정을 함께 빼거나 …(그 전 값 주기 2·위상 0)' [24박 보기]"],
    },
    {
      id: 'M13', item: 'N-10', role: 'wing', part: '날개', H: 39, F: 42, at: 45, failBeat: 46, first: '46박 POST_EXIT_CUE', kind: 'required',
      remove: [], add: [[40, 'mat', STOP('wingWheel')]],
      msg: '마지막 퇴장 뒤 46박 날개 큐 실패',
      lead: { go: 40, actor: 'mat', has: ['날개 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — 40박 정지를 빼거나 바로 다음 박(41박)에 재가동'] },
      causes: [
        { go: 40, text: culpritLine(40, '맏이', '날개 바퀴 정지', 42, '날개'), first: true },
        { go: 39, text: '39박 맏이 교대는 성공 — 그 뒤 42박(●) 날개 큐부터 어긋남' },
      ],
      absentGo: [8, 5], absentText: [],
      cfs: [{ drop: [40], fixed: true, label: '40박 정지만 뺌' }],
      ctl: [{ label: 'M13-ctl(처방대로 41박 맏이 날개 바퀴 재가동을 더함)', add: [[41, 'mat', START('wingWheel')]], success: true }],
      shot: ['38-N10-반사실지목-40박정지-M13-pixel7', "(7단계 E1, M13) A + 맏이 40박 날개 바퀴 정지: 46박 실패 패널 맨 위 첫 고칠 것 '40박 정지를 빼거나 바로 다음 박(41박)에 재가동' [40박 보기], 원인 「40박 맏이: 날개 바퀴 정지 — 이 행동을 빼면 42박(●) 날개 큐가 통과함」·「39박 맏이 교대는 성공 — 그 뒤 42박(●) 날개 큐부터 어긋남」"],
    },
    {
      id: 'M11', item: 'N-10', role: 'tail', part: '꼬리', H: 19, F: 21, at: 44, failBeat: 45, first: '45박 POST_EXIT_CUE', kind: 'required',
      remove: [], add: [[18, 'dul', tune('tailWheel', 4, 2)]],
      msg: '마지막 퇴장 뒤 45박 꼬리 큐 실패',
      lead: { go: 18, actor: 'dul', has: [`${TAIL_FIX_HEAD}18박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 2·위상 0)`] },
      causes: [
        { go: 18, text: culpritLine(18, '둘째', '꼬리 바퀴를 주기 4·위상 2로 조정', 21, '꼬리'), first: true },
        { go: 19, text: '19박 둘째 교대는 성공 — 그 뒤 21박(●) 꼬리 큐부터 어긋남' },
      ],
      absentGo: [8], absentText: [],
      cfs: [{ drop: [18], fixed: true, label: '18박 조정만 뺌(= 해법 A)' }],
      ctl: [],
      shot: null,
    },
  ];
  const rows = [];
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    for (const c of CASES) {
      let stage = `${c.id} 계획`;
      try {
        const info = await editA(page, c.remove, c.add);
        stage = `${c.id} 실패 패널`;
        const ms = await stepToPanel(page, c.at);
        const fp = await readFailPanel(page);
        const eng = await g(
          page,
          ({ role, H, failBeat }) => {
            const o = window.__game.outcome();
            const f0 = o.failures[0];
            const rej = [];
            for (let n = 1; n <= failBeat; n++) for (const a of window.__game.report(n)?.actions ?? []) if (!a.ok && !a.auto) rej.push(`${n}:${a.actorId}:${a.action.type}:${a.reason}`);
            const cc = window.__game.report(failBeat)?.cueChecks.find((x) => x.roleId === role && !x.ok) ?? null;
            return {
              first: f0 ? `${f0.beat}박 ${f0.reason}` : '-',
              firstRole: f0?.roleId ?? null,
              cue: cc ? { kind: cc.kind, moved: cc.moved ?? null, ious: cc.ious } : null,
              hOk: window.__game.report(H)?.handovers.find((h) => h.roleId === role)?.ok ?? null,
              rej,
            };
          },
          { role: c.role, H: c.H, failBeat: c.failBeat },
        );
        const fRole = await firstRoleCueFail(page, c.role, c.H, c.failBeat);
        if (c.shot) await shot(page, c.shot[0], c.shot[1]);
        const lead = fp.diag.find((d) => d.kind === '고칠 것') ?? null;
        const causes = fp.diag.filter((d) => d.kind === '원인' && d.go !== `diag-go-${c.failBeat}`);
        const pointed = [...new Set(fp.diag.map((d) => Number((d.go ?? '').replace('diag-go-', ''))).filter((n) => n > 0))];
        // [N박 보기](첫 고칠 것) → 그 배우·그 박, 패널 닫힘
        stage = `${c.id} [${c.lead.go}박 보기]`;
        let go = null;
        const sel = `[data-testid=fail-panel] .diag.fix.lead [data-testid=diag-go-${c.lead.go}]`;
        if (await page.locator(sel).count()) {
          await page.locator(sel).first().tap();
          await settle(page);
          go = await g(page, () => ({ ...window.__game.ui(), overlay: !!document.querySelector('[data-testid=fail-panel]') }));
        }
        // 같은 계획·같은 실패를 다시 열기(캐시) — 직전 박으로 되돌린 뒤 '한 박'
        stage = `${c.id} 다시 열기`;
        const ms2 = await stepToPanel(page, c.at);
        await closePanel(page);
        // 반사실 독립 확인: 행동을 뺀 계획을 브라우저 엔진으로 다시 계산
        stage = `${c.id} 반사실`;
        const cf = [];
        for (const x of c.cfs) {
          await editA(page, c.remove, without(c.add, x.drop));
          const r = await roleAfterHandover(page, c.role, c.F);
          cf.push({ ...x, r, ok: (r.H !== null && r.failAt === null) === x.fixed });
        }
        const ctl = [];
        for (const x of c.ctl) {
          await editA(page, c.remove, x.drop ? without(c.add, x.drop) : [...c.add, ...x.add]);
          const o = await g(page, () => {
            const o = window.__game.outcome();
            return { success: o.success, susp: o.suspicionFinal, reasons: [...new Set(o.failures.map((f) => f.reason))].join(',') };
          });
          ctl.push({ ...x, o, ok: o.success === x.success });
        }
        const leadOk =
          !!lead && lead.lead && fp.diag[0] === lead && lead.go === `diag-go-${c.lead.go}` && c.lead.has.every((t) => lead.text.includes(t));
        const causeOk = c.causes.every((x) => fp.diag.some((d) => d.kind === '원인' && d.go === `diag-go-${x.go}` && d.text === x.text)) &&
          causes[0]?.text === c.causes.find((x) => x.first)?.text;
        const absentOk = !c.absentGo.some((n) => pointed.includes(n)) && !fp.diag.some((d) => c.absentText.some((re) => re.test(d.text)));
        const ok =
          info.ok && eng.rej.length === 0 && eng.hOk === true &&
          fp.panel && fp.beat === c.failBeat && fp.modal === null && eng.first === c.first && eng.firstRole === c.role &&
          eng.cue?.kind === c.kind && (c.kind !== 'hold' || eng.cue.moved === false) &&
          fp.msgs.some((m) => m.includes(c.msg)) &&
          fRole?.F === c.F &&
          leadOk && causeOk && absentOk &&
          go?.selectedActor === c.lead.actor && go?.planBeat === c.lead.go && go?.overlay === false &&
          cf.every((x) => x.ok) && ctl.every((x) => x.ok);
        rows.push({ c, ok, info, ms, ms2, fp, eng, fRole, lead, causes, pointed, go, cf, ctl });
      } catch (e) {
        rows.push({ c, ok: false, err: `[${stage}] ${String(e.message).split('\n')[0]}` });
      }
    }
  } catch (e) {
    rows.push({ c: { id: '준비', item: 'N-9c' }, ok: false, err: String(e.message).split('\n')[0] });
  } finally {
    await closePage(ctx, page);
  }
  const str = (r) =>
    r.err
      ? `${r.c.id}: 예외 ${r.err}`
      : `${r.c.id}: 계획 ${r.info.n}개·거부 ${r.eng.rej.length}건, ${r.c.H}박 교대 ${r.eng.hOk ? 'ok' : '실패'}, ${r.fp.beat}박 멈춤(첫 실패 ${r.eng.first} ${r.eng.firstRole}·${r.eng.cue?.kind}${r.eng.cue?.kind === 'hold' ? ` moved ${r.eng.cue.moved}` : ''}, aria-modal ${r.fp.modal ?? '없음'}), 메시지 「${r.fp.msgs.join(' / ')}」; ` +
        `F(엔진 보고서, 교대 뒤 ${r.c.part} 큐 첫 실패) = ${r.fRole ? `${r.fRole.F}박(${r.fRole.kind})` : '없음'}(기대 ${r.c.F}); ${diagStr(r.fp)}; 지목 박 [${r.pointed.join(',')}](없어야 함 [${r.c.absentGo.join(',')}]); ` +
        `첫 고칠 것(맨 앞 ${r.lead?.lead && r.fp.diag[0] === r.lead ? '예' : '아니오'}) [${r.c.lead.go}박 보기] → ${r.go ? `${r.go.selectedActor}·계획 박 ${r.go.planBeat}·패널 ${r.go.overlay ? '남음' : '닫힘'}` : '버튼 없음'}; ` +
        `반사실 다시 계산 ${r.cf.map((x) => `${x.label} → ${cfStr(x.r)}(기대 ${x.fixed ? '고쳐짐' : '안 고쳐짐'})${x.ok ? '' : ' ✕'}`).join(', ')}` +
        `${r.ctl.length ? `; ${r.ctl.map((x) => `${x.label} → ${x.o.success ? '성공' : `실패(${x.o.reasons})`}·의심 ${x.o.susp}${x.ok ? '' : ' ✕'}`).join(', ')}` : ''}; ` +
        `클릭 → 패널 ${r.ms ?? '-'}ms(다시 열기 ${r.ms2 ?? '-'}ms)${r.ok ? '' : ' ✕'}`;
  const pick = (item) => rows.filter((r) => r.c.item === item);
  record(
    'N-9c',
    "(7단계 E1 반사실 지목) M6(25·26박 무해한 정지·재가동) → 첫 지목 24박 조정 '이 행동을 빼면 27박(●) 꼬리 큐가 통과함', 25·26박 지목 없음 / M7(26박 같은 값 재조정) → 24박 + '하나만 빼서는 고쳐지지 않음'·'24박·26박 둘 다 빼면 통과', '그 전 값 4·0' 없음 — [24박 보기] → 둘째·24박, 반사실 다시 계산과 일치",
    env,
    pick('N-9c').length === 2 && pick('N-9c').every((r) => r.ok) ? 'PASS' : 'FAIL',
    pick('N-9c').map(str).join(' / '),
  );
  record(
    'N-10',
    "(7단계 E1 반사실 지목, POST_EXIT_CUE 필수 박 갈래) M13(퇴장 전 40박 날개 바퀴 정지) → 40박 맏이 정지·'39박 교대는 성공', 처방 '바로 다음 박(41박)에 재가동'(처방대로 고친 계획 성공) [40박 보기] → 맏이·40 / M11(18박 둘째 주기 4·위상 2) → 18박 둘째 조정 [18박 보기] → 둘째·18",
    env,
    pick('N-10').length === 2 && pick('N-10').every((r) => r.ok) ? 'PASS' : 'FAIL',
    pick('N-10').map(str).join(' / '),
  );
}

/** T1·T2 공통: 해법 A 에서 막내 1·2·3·5박을 바꾸는 편집(6단계 N-8c 와 같은 항목) */
const MAKNAE_SETUP7 = [
  [1, 'maknae'],
  [2, 'maknae'],
  [3, 'maknae'],
  [5, 'maknae'],
];
/** clampCell = 빨래집게 자리, nailTo = 3박 못을 걸 작동기 — T1 = (2레일·1열, 턱 부채), T2 = (3레일·1열, 턱 부채) */
const wrongLinkItems = (clampCell, nailTo) => [
  [1, 'maknae', { type: 'install', tool: 'clamp', cell: clampCell }],
  [2, 'maknae', { type: 'install', tool: 'jawFan', cell: { r: 1, c: 1 } }],
  [3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: nailTo }],
  [5, 'maknae', { type: 'tune', wheel: 'jawWheel', period: 4, phase: 0 }],
  [6, 'maknae', { type: 'start', wheel: 'jawWheel' }],
];

/** 14단계 N2: T2 패널 첫 고칠 것(두 편집 묶음 — 같은 배우라 함께 고칠 것 줄 없음) */
const PAIR_T2 =
  '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박 빨래집게 설치 칸을 2레일·1열로 바꾸기(지금 3레일·1열) · 3박 못 연결 작동기를 빨래집게로 바꾸기(지금 턱 부채) — 그러면 8박 턱 교대 성공(다시 계산해 확인)';
/**
 * N-8d (7단계 E2 — 6단계 검토관 T2) — Pixel 7. T2 = T1 에서 1박 빨래집게만 3레일·1열(스크린 쪽, 그림자가 작음)로.
 * 6단계 처방 '3박 못 연결을 맞는 자리의 장치(연결 안 된 빨래집게(3레일·1열))로 옮겨 걸기'는 따라 해도 교대가 실패하므로(검토관),
 * 팀장 결정: probeRelink(그 장치에 다시 걸어 교대를 계산)로 성공할 때만 '맞는 자리의 장치', 실패면
 * '창 안의 연결 안 된 장치(…)도 지금 자리로는 맞지 않음 — 목표 윤곽과 겹치는 칸에 장치를 두고 못·캠 연결'.
 * 검수: (1) 패널 첫 고칠 것 문구·어디에도 '맞는 자리' 없음·[3박 보기] → 막내·3,
 *   (2) 독립 확인 — 3박 못을 빨래집게에 건 계획을 브라우저 엔진으로 다시 계산해 8박 교대 실패와 장치 IoU 가 문구의 수치와 같은지,
 *       대조 T1(집게 2레일·1열)은 같은 다시 걸기로 교대 성공(= N-8c 의 '맞는 자리의 장치' 문구가 사실). 스크린샷 39.
 * 14단계 N2(바뀐 단언): 본 계산이 이 항목에 계산 처방을 내지 못해(첫 고칠 것이 7단계 '…지금 자리로는 맞지 않음 …' 단서) 묶음 몫 Q 로 두 편집 묶음을 찾아
 *   첫 고칠 것 = '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박 빨래집게 설치 칸을 2레일·1열로 바꾸기(지금 3레일·1열) · 3박 못 연결 작동기를 빨래집게로 바꾸기(지금 턱 부채)
 *   — 그러면 8박 턱 교대 성공(다시 계산해 확인)'[1박 보기] → 막내·1(같은 배우 — 함께 고칠 것 줄 없음), 7단계 줄은 그다음 고칠 것 [3박 보기] → 막내·3(전문·'맞는 자리' 없음 그대로).
 *   묶음대로 고친 계획 = T1 의 다시 걸기 계획(집게 2레일·1열 + 3박 못 → 빨래집게) → 8박 턱 교대 성공·끝까지 성공, 하나씩만이면 8박 교대 실패(1박 칸만 = T1, 3박 다시 걸기만 = t2re).
 */
async function scenarioRelink() {
  console.log('\n[E2] T2 옮겨 걸기 문구(probeRelink) — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'relink');
  let stage = '시작';
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    stage = 'T2 실패 패널';
    const info = await editA(page, MAKNAE_SETUP7, wrongLinkItems({ r: 2, c: 0 }, 'jawFan'));
    await stepToPanel(page, 19);
    const fp = await readFailPanel(page);
    const panelText = await g(page, () => document.querySelector('[data-testid=fail-panel]')?.textContent ?? '');
    const eng = await g(page, () => {
      const acts = [1, 2, 3, 5, 6].map((n) => window.__game.report(n)?.actions.find((a) => a.actorId === 'maknae') ?? null);
      return { h8: window.__game.report(8)?.handovers?.[0] ?? null, acts: acts.map((a) => (a ? `${a.action.type}${a.action.tool ? ':' + a.action.tool : ''}:${a.ok ? 'ok' : a.reason}` : '-')) };
    });
    await shot(page, '39-N8d-교대실패-옮겨걸어도안맞음-T2-pixel7', "(7단계 E2, T2 · 14단계 N2) 빨래집게 3레일·1열 + 못을 턱 부채(2레일·2열)에: 첫 고칠 것 = 두 편집 묶음 '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박 빨래집게 설치 칸을 2레일·1열로 바꾸기(지금 3레일·1열) · 3박 못 연결 작동기를 빨래집게로 바꾸기(지금 턱 부채) — 그러면 8박 턱 교대 성공(다시 계산해 확인)' [1박 보기], 그다음 고칠 것 = 7단계 '창 안의 연결 안 된 장치(빨래집게(3레일·1열))도 지금 자리로는 맞지 않음(3박 못을 옮겨 걸어도 장치 IoU 0.52/0.51 < 0.80) — …' [3박 보기], '맞는 자리' 없음");
    const fixes = fp.diag.filter((d) => d.kind === '고칠 것');
    const lead = fixes[0] ?? null;
    // 14단계 N2: 7단계 줄은 그다음 고칠 것(첫 항목 둘째 고칠 것)
    const relinkLine = fixes[1] ?? null;
    const sr = await waitGame(page, () => /고칠 것: /.test(document.getElementById('sr-live')?.textContent ?? ''), null, 2000)
      .catch(() => {})
      .then(() => g(page, () => document.getElementById('sr-live')?.textContent ?? ''));
    stage = '[1박 보기]';
    let go = null;
    const sel = '[data-testid=fail-panel] .diag.fix.lead [data-testid=diag-go-1]';
    if (await page.locator(sel).count()) {
      await page.locator(sel).first().tap();
      await settle(page);
      go = await g(page, () => ({ ...window.__game.ui(), overlay: !!document.querySelector('[data-testid=fail-panel]') }));
    }
    stage = '[3박 보기](둘째 고칠 것)';
    let go3 = null;
    await stepToPanel(page, 19);
    {
      const loc = page.locator('[data-testid=fail-panel] .diag.fix', { hasText: '연결된 장치가 목표와 거의 겹치지 않음' }).locator('[data-testid=diag-go-3]');
      if (await loc.count()) {
        await loc.first().tap();
        await settle(page);
        go3 = await g(page, () => ({ ...window.__game.ui(), overlay: !!document.querySelector('[data-testid=fail-panel]') }));
      }
    }
    // 독립 확인: 3박 못을 빨래집게에 건 계획을 다시 계산(T2 → 실패, T1 → 성공)
    stage = '다시 걸기 계산';
    const h8of = async (clampCell, nailTo) => {
      await editA(page, MAKNAE_SETUP7, wrongLinkItems(clampCell, nailTo));
      return g(page, () => {
        const h = window.__game.report(8)?.handovers?.[0] ?? null;
        const a3 = window.__game.report(3)?.actions.find((a) => a.actorId === 'maknae') ?? null;
        return { ok: h?.ok ?? null, dev: h?.deviceIoU ?? [], a3: a3 ? (a3.ok ? 'ok' : a3.reason) : '-' };
      });
    };
    const t2re = await h8of({ r: 2, c: 0 }, 'clamp');
    const t1re = await h8of({ r: 1, c: 0 }, 'clamp'); // = 14단계 묶음대로 고친 계획(1박 집게 2레일·1열 + 3박 못 → 빨래집게)
    const pairOut = await outcomeUpto(page, 20);
    const t1only = await h8of({ r: 1, c: 0 }, 'jawFan'); // 묶음 하나만(1박 칸만) = T1
    const iouStr = t2re.dev.map(fix2).join('/');
    const T2_TAIL =
      ' · 턱 창 안 장치: 가동 중인 턱 부채(2레일·2열), 연결 안 된 빨래집게(3레일·1열)(장치로 치지 않음) — 바퀴 주기·위상·장치 자리 확인 / 못·캠 연결';
    const WANT =
      `연결된 장치가 목표와 거의 겹치지 않음: 창 안의 연결 안 된 장치(빨래집게(3레일·1열))도 지금 자리로는 맞지 않음(3박 못을 옮겨 걸어도 장치 IoU ${iouStr} < 0.80) — 목표 윤곽과 겹치는 칸에 장치를 두고 못·캠 연결`;
    const ok =
      info.ok && eng.acts.every((a) => /:ok$/.test(a)) &&
      fp.panel && fp.beat === 20 &&
      eng.h8 && !eng.h8.ok && Math.max(...eng.h8.deviceIoU) < 0.05 && (eng.h8.reason ?? '').endsWith(T2_TAIL) &&
      lead?.lead && fp.diag[0] === lead && lead.go === 'diag-go-1' && lead.li === 0 && lead.text === PAIR_T2 &&
      typeof sr === 'string' && sr.includes(`고칠 것: ${PAIR_T2}`) &&
      relinkLine?.li === 0 && relinkLine.go === 'diag-go-3' &&
      relinkLine.text.includes(WANT) &&
      relinkLine.text.includes('또는 교대 전 박에 턱 부채(2레일·2열)의 바퀴 주기·위상(조정)이나 장치 자리를 확인') &&
      !fp.diag.some((d) => d.text.startsWith('함께 고칠 것(')) &&
      !panelText.includes('맞는 자리') &&
      t2re.a3 === 'ok' && t2re.ok === false && t2re.dev.length > 0 && Math.min(...t2re.dev) < 0.8 &&
      t1re.a3 === 'ok' && t1re.ok === true && pairOut.success === true && t1only.ok === false &&
      go?.selectedActor === 'maknae' && go?.planBeat === 1 && go?.overlay === false &&
      go3?.selectedActor === 'maknae' && go3?.planBeat === 3 && go3?.overlay === false;
    record(
      'N-8d',
      "(7단계 E2, T2 — 집게 3레일·1열 · 14단계 N2 바뀐 단언) 첫 고칠 것 = 두 편집 묶음 '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박 빨래집게 설치 칸을 2레일·1열로 바꾸기(지금 3레일·1열) · 3박 못 연결 작동기를 빨래집게로 바꾸기(지금 턱 부채) — 그러면 8박 턱 교대 성공(다시 계산해 확인)' [1박 보기] → 막내·1·낭독, 그다음 고칠 것 = 7단계 '맞는 자리' 단정 없는 '창 안의 연결 안 된 장치(…)도 지금 자리로는 맞지 않음(… 장치 IoU …) — …' [3박 보기] → 막내·3 / 다시 걸기 계산: T2 실패(IoU = 문구 수치)·T1 성공, 묶음대로 = 끝까지 성공·하나씩만은 8박 실패",
      env,
      ok ? 'PASS' : 'FAIL',
      `막내 1·2·3·5·6박 [${eng.acts.join(', ')}], ${fp.beat}박 멈춤, 8박 교대 장치 IoU ${eng.h8 ? eng.h8.deviceIoU.map(fix2).join('/') : '-'}, 엔진 사유 꼬리 ${(eng.h8?.reason ?? '').endsWith(T2_TAIL) ? '= T2 꼬리(3레일·1열)' : `「${eng.h8?.reason}」`}; ${diagStr(fp)}; ` +
        `패널 안 '맞는 자리' ${panelText.includes('맞는 자리') ? '있음 ✕' : '없음'}; 첫 고칠 것(맨 앞 ${lead?.lead && fp.diag[0] === lead ? '예' : '아니오'}·14단계 묶음 전문 ${lead?.text === PAIR_T2 ? '일치' : '불일치 ✕'}) [1박 보기] → ${go ? `${go.selectedActor}·계획 박 ${go.planBeat}·패널 ${go.overlay ? '남음' : '닫힘'}` : '버튼 없음'}; ` +
        `낭독「${(sr ?? '').slice(-60)}」; 둘째 고칠 것(7단계 줄 ${relinkLine?.text.includes(WANT) ? '일치' : '불일치 ✕'}) [3박 보기] → ${go3 ? `${go3.selectedActor}·계획 박 ${go3.planBeat}·패널 ${go3.overlay ? '남음' : '닫힘'}` : '버튼 없음'}; 함께 고칠 것 줄 ${fp.diag.some((d) => d.text.startsWith('함께 고칠 것(')) ? '있음 ✕' : '없음(같은 배우)'}; ` +
        `다시 걸기 계산(3박 못 → 빨래집게): T2 3박 연결 ${t2re.a3}·8박 교대 ${t2re.ok ? '성공' : '실패'}·장치 IoU ${iouStr} / 대조 T1(2레일·1열) 3박 연결 ${t1re.a3}·8박 교대 ${t1re.ok ? '성공' : '실패'}·장치 IoU ${t1re.dev.map(fix2).join('/')}; ` +
        `묶음대로(= T1 다시 걸기 계획) ${pairOut.success ? '끝까지 성공' : `실패(첫 ${pairOut.first}) ✕`}·인사 ${pairOut.bowCount}회, 1박 칸만(= T1) 8박 교대 ${t1only.ok ? '성공 ✕' : '실패'}, 3박 다시 걸기만(= T2 다시 걸기) 8박 교대 ${t2re.ok ? '성공 ✕' : '실패'}`,
    );
  } catch (e) {
    record('N-8d', 'T2 옮겨 걸기 문구 확인 중 예외', env, 'FAIL', `[${stage}] ${String(e.message).split('\n')[0]}`);
  } finally {
    await closePage(ctx, page);
  }
}

/**
 * P-9·P-10·I-3j (9단계 H2 패널 공유 예산 → 10단계 J7 패널 먼저 표시·줄 나중 채움, 팀장 결정 O-39·O-44) — 1280×800(마우스)·Pixel 7(터치) 에뮬레이션.
 *  계획: tests/fixtures/blamePlans.ts LATENCY9_CASES 와 같은 항목 case117(A + 21박 둘째 꼬리 부채 1레일·4열 + 40박 맏이 큰 우산 2레일·2열 → 44박 의심 + 퇴장 뒤 큐)·
 *  case174(B + 8·12박 둘째 턱 바퀴 4·0·4·2 + 21박 맏이 날개 4·0 → 45박 의심 + 막차 놓침)·worst-main-A-7(A 를 14군데 고친 계획 → 45박 의심 + 막차 놓침)·
 *  R211(A + 6박 막내 날개 2·0 + 33박 맏이 날개 4·2 → 45박 막차 놓침 하나 — blameHandover 가 예산을 거의 다 씀) + 10단계: 9단계 검토관 Chromium 최악 15계획
 *  (scratchpad phase9/critic/pwplans9.json) 가운데 진단이 가장 무거운 넷 R237(B + 8박 둘째 꼬리 회전팔 1레일·4열 + 12박 맏이 날개 부채 1레일·2열로 옮기기 + 42박 둘째 꼬리 4·3 → 33박 의심)·
 *  R145(B + 8·14박 둘째 꼬리 부채 옮기기 1레일·5열·3레일·4열 + 16박 맏이 턱 4·2 → 31박 의심)·Y22(B 의 2박 둘째 꼬리 4·1 + 4박 꼬리 부채 1레일·5열 → 29박 의심)·
 *  M-main-81024(B 의 2박 둘째 꼬리 4·1 + 9박 맏이 인사 래치를 턱 바퀴에 → 32박 의심).
 *  + 11단계(K1·O-46): 10단계 검토관 Chromium 최악 12계획(scratchpad phase10/critic/pwworst10.json) 가운데 11단계 Worker 줄 채움이 가장 무거운 다섯(UI 흐름 담당 lat-table.md —
 *  R237·M-main-81024 는 위와 같은 계획) Q105(쉬며 걷기 − 8박 둘째 가동 + 9박 가동 + 5박 맏이 날개 4·3 → 35박 의심 + 막차 놓침)·T1(쉬며 걷기 + 13박 맏이 날개 4·2 + 20박 큰 우산 3레일·1열 +
 *  24박 둘째 꼬리 부채 1레일·3열 → 41박 의심)·R134(날개 펄럭 해법의 6박 둘째 꼬리 못을 턱 바퀴·머리 경첩에 → 31박 의심)·T13(곧바로 달리기 + 24박 맏이 날개 부채 1레일·3열 +
 *  25박 집게 2레일·2열로 + 28박 큰 우산 3레일·2열 → 44박 퇴장 뒤 큐)·R41(곧바로 달리기의 4박 맏이 연결을 인사 래치 → 날개 바퀴·날개 회전팔로 → 45박 막차 놓침).
 *  재는 법: 사례·기기마다 새 문맥 3회(차가운 JIT·빈 진단 캐시) — 실패 박 바로 앞 박으로 가서 '▶ 한 박' 클릭(Pixel 7 은 탭), 페이지 안 performance.now 로
 *   클릭(캡처 단계) → 패널 DOM(MutationObserver — '패널 보임')·→ 대기 목록([aria-busy="true"]·diag-pending)이 모두 채워진 때('줄 채움')·
 *   각각 뒤 rAF 2번('그리기까지', 관측). 앱 훅 __game.diagStats() 의 shellMs·fillMs·deferred·calls·hits 를 함께 적는다.
 *   다시 열기: Esc 로 닫고 같은 박으로 되돌아가 다시 '한 박'(같은 계획·같은 실패 → 캐시: calls 0·미룬 항목 0·껍데기에 바로 줄).
 *  판정(3회 최솟값 — 같은 기계에서 다른 담당의 무거운 명령이 겹칠 수 있어 사례마다 3회의 최솟값, 그중 최댓값으로 판정; 전체 최댓값은 관측으로 함께 적음):
 *   P-9  패널 보임(첫 열기·다시 열기) < 100ms PASS · 100~200 WARN · 그 이상 FAIL. 첫 열기 calls = 그 박 실패 수, 다시 열기 calls 0·hits ≥ 1(어기면 FAIL),
 *        J7 훅이 있으면 첫 열기 미룬 항목 = 실패 수·껍데기 대기 줄 = 실패 수, 다시 열기 미룬 항목 0·대기 줄 0.
 *   P-10 줄 채움(첫 열기) < 300ms PASS · 300~500 WARN · 그 이상 FAIL(11단계 K1·O-46 — 10단계는 200/300). 그리기까지(채움 뒤 rAF 2번)는 관측.
 *        표본마다 __game.diagStats() 의 worker(줄을 Worker 로 채웠나)·syncCalls(주 스레드 진단 수)·workerMs 를 함께 적는다(판정은 P-11 (c)).
 *   I-3j J7 껍데기·채움·취소(1280×800 case174, 실패 2개): 껍데기 = 대기 줄 2·목록 aria-busy="true" 2·초점 = 패널 자체(fail-panel) → 채운 뒤 aria-busy="true" 0·
 *        목록 aria-busy="false"·초점 = 패널 첫 버튼(첫 [N박 보기])·#sr-live 끝에 ' · 고칠 것: {첫 고칠 것}' 한 번 / 클릭과 같은 작업에서 Esc → 패널 닫힘·
 *        diagStats canceled ≥ 1·calls 0(400ms 뒤에도 0 — 낡은 채우기가 돌지 않음).
 */
/** 계획 목록(A8 이 아래에서 정의되므로 함수로 늦게 만든다) */
const lat9Cases = () => [
  { id: 'case117', plan: { sol: 'main-A', remove: [], add: [[21, 'dul', A8.install('tailFan', 0, 3)], [40, 'mat', A8.install('umbrella', 1, 1)]] }, at: 43 },
  { id: 'case174', plan: { sol: 'main-B', remove: [], add: [[8, 'dul', A8.tune('jawWheel', 4, 0)], [12, 'dul', A8.tune('jawWheel', 4, 2)], [21, 'mat', A8.tune('wingWheel', 4, 0)]] }, at: 44 },
  {
    id: 'worst-main-A-7',
    plan: {
      sol: 'main-A',
      remove: [[9, 'mat'], [39, 'mat']],
      add: [
        [6, 'maknae', A8.install('jawFan', 2, 0)],
        [10, 'dul', A8.tune('jawWheel', 4, 0)],
        [12, 'dul', A8.tune('jawWheel', 4, 1)],
        [13, 'mat', A8.install('umbrella', 2, 0)],
        [17, 'mat', A8.tune('wingWheel', 2, 0)],
        [20, 'dul', { type: 'shift', actuator: 'tailFan', cell: { r: 2, c: 4 } }],
        [23, 'dul', A8.install('tailFan', 2, 4)],
        [24, 'mat', A8.tune('jawWheel', 4, 3)],
        [25, 'mat', A8.stop('jawWheel')],
        [29, 'mat', A8.tune('jawWheel', 4, 0)],
        [33, 'mat', A8.stop('wingWheel')],
        [36, 'mat', A8.install('wingFan', 1, 1)],
        [37, 'mat', A8.install('wingFan', 1, 2)],
        [40, 'mat', A8.tune('wingWheel', 4, 2)],
      ],
    },
    at: 44,
  },
  // 9단계 보완(검수 2회차): R211 — 실패 하나(45박 막차 놓침)의 blameHandover 가 예산을 거의 다 씀(엔진 47.8/48, 시험 7회)
  { id: 'R211', plan: { sol: 'main-A', remove: [], add: [[6, 'maknae', A8.tune('wingWheel', 2, 0)], [33, 'mat', A8.tune('wingWheel', 4, 2)]] }, at: 44 },
  // 10단계(J7 목표 — 검토관 9단계 Chromium 최악 pwplans9 의 진단 최대 넷, 해법 B 를 고친 꼴로 옮김)
  { id: 'R237', plan: { sol: 'main-B', remove: [], add: [[8, 'dul', A8.install('tailArm', 0, 3)], [12, 'mat', { type: 'shift', actuator: 'wingFan', cell: { r: 0, c: 1 } }], [42, 'dul', A8.tune('tailWheel', 4, 3)]] }, at: 32 },
  {
    id: 'R145',
    plan: { sol: 'main-B', remove: [], add: [[8, 'dul', { type: 'shift', actuator: 'tailFan', cell: { r: 0, c: 4 } }], [14, 'dul', { type: 'shift', actuator: 'tailFan', cell: { r: 2, c: 3 } }], [16, 'mat', A8.tune('jawWheel', 4, 2)]] },
    at: 30,
  },
  { id: 'Y22', plan: { sol: 'main-B', remove: [[2, 'dul'], [4, 'dul']], add: [[2, 'dul', A8.tune('tailWheel', 4, 1)], [4, 'dul', A8.install('tailFan', 0, 4)]] }, at: 28 },
  {
    id: 'M-main-81024',
    plan: { sol: 'main-B', remove: [[2, 'dul'], [9, 'mat']], add: [[2, 'dul', A8.tune('tailWheel', 4, 1)], [9, 'mat', { type: 'attach', tool: 'bowLatch', source: 'jawWheel', actuator: 'headHinge' }]] },
    at: 31,
  },
  // 11단계(K1·O-46 — 10단계 검토관 Chromium 최악 pwworst10.json 가운데 11단계 Worker 줄 채움이 가장 무거운 다섯, 저장 해법을 고친 꼴로 옮김)
  { id: 'Q105', plan: { sol: 'main-rest-walk', remove: [[8, 'dul'], [5, 'mat']], add: [[5, 'mat', A8.tune('wingWheel', 4, 3)], [9, 'dul', A8.start('tailWheel')]] }, at: 34 },
  { id: 'T1', plan: { sol: 'main-rest-walk', remove: [], add: [[13, 'mat', A8.tune('wingWheel', 4, 2)], [20, 'mat', A8.install('umbrella', 2, 0)], [24, 'dul', A8.install('tailFan', 0, 2)]] }, at: 40 },
  { id: 'R134', plan: { sol: 'main-flap-wing', remove: [[6, 'dul']], add: [[6, 'dul', { type: 'attach', tool: 'tailNail', source: 'jawWheel', actuator: 'headHinge' }]] }, at: 30 },
  {
    id: 'T13',
    plan: { sol: 'main-run-straight', remove: [], add: [[24, 'mat', A8.install('wingFan', 0, 2)], [25, 'mat', { type: 'shift', actuator: 'clamp', cell: { r: 1, c: 1 } }], [28, 'mat', A8.install('umbrella', 2, 1)]] },
    at: 43,
  },
  { id: 'R41', plan: { sol: 'main-run-straight', remove: [[4, 'mat']], add: [[4, 'mat', { type: 'attach', tool: 'bowLatch', source: 'wingWheel', actuator: 'wingArm' }]] }, at: 44 },
];
const LAT9_REPS = 3;
/** '한 박'으로 실패 패널을 띄우며 지연을 잰다(P-9·P-10). touch = 탭, 아니면 마우스 클릭 */
async function openTimed(page, at, touch) {
  await g(
    page,
    (at) => {
      window.__game.select(null);
      window.__game.goto(at);
    },
    at,
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page);
  await g(page, () => {
    const q = (window.__qaLat = { click: null, panel: null, paint: null, fill: null, fillPaint: null, shell: null, sr0: document.getElementById('sr-live')?.textContent ?? '' });
    document.addEventListener(
      'click',
      (e) => {
        if (e.target?.closest?.('[data-testid=btn-step]')) q.click = performance.now();
      },
      { capture: true, once: true },
    );
    const raf2 = (k) => requestAnimationFrame(() => requestAnimationFrame(() => (q[k] = performance.now())));
    const mo = new MutationObserver(() => {
      const p = document.querySelector('[data-testid=fail-panel]');
      if (!p) return;
      if (q.panel === null) {
        q.panel = performance.now();
        raf2('paint');
        // 껍데기(10단계 J7): 대기 줄·대기 목록·초점 — 9단계 이전 빌드는 대기 없음(0)
        q.shell = {
          pending: p.querySelectorAll('[data-testid=diag-pending]').length,
          busy: p.querySelectorAll('[aria-busy="true"]').length,
          items: p.querySelectorAll('.fail-list > li').length,
          focus: document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName ?? null,
        };
      }
      if (q.fill === null && !p.querySelector('[aria-busy="true"]') && !p.querySelector('[data-testid=diag-pending]')) {
        q.fill = performance.now();
        raf2('fillPaint');
        mo.disconnect();
      }
    });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-busy'] });
    window.__game.diagStats?.(true); // 9단계 검수 훅(옛 빌드에는 없음 — 대조 확인용으로 없어도 잰다)
  });
  if (touch) await page.tap('[data-testid=btn-step]');
  else await page.click('[data-testid=btn-step]');
  await page.waitForSelector('[data-testid=fail-panel]', { timeout: 10000 }); // 줄 채움까지(openPage 감쌈)
  await waitGame(page, () => window.__qaLat.fillPaint !== null && window.__qaLat.paint !== null, null, 3000).catch(() => {});
  return g(page, () => {
    const q = window.__qaLat;
    const r = (x) => (x === null || q.click === null ? null : Math.round((x - q.click) * 10) / 10);
    const st = window.__game.diagStats?.() ?? null;
    const p = document.querySelector('[data-testid=fail-panel]');
    const r1 = (x) => (typeof x === 'number' ? Math.round(x * 10) / 10 : null);
    return {
      ms: r(q.panel),
      paint: r(q.paint),
      fill: r(q.fill),
      fillPaint: r(q.fillPaint),
      shell: q.shell,
      calls: st?.calls ?? null,
      hits: st?.hits ?? null,
      openMs: st ? r1(st.openMs) : null,
      shellMs: st ? r1(st.shellMs) : null,
      fillMs: st ? r1(st.fillMs) : null,
      deferred: st?.deferred ?? null,
      diagMs: st ? r1(st.ms) : null,
      // 11단계 K1: 줄을 Worker 로 채웠나·주 스레드 진단 수·Worker 계산 시간(옛 빌드에는 없음 → null)
      worker: st && 'worker' in st ? st.worker : null,
      syncCalls: st && 'syncCalls' in st ? st.syncCalls : null,
      workerCalls: st && 'workerCalls' in st ? st.workerCalls : null,
      workerMs: st && typeof st.workerMs === 'number' ? r1(st.workerMs) : null,
      fails: p?.querySelectorAll('.fail-list > li').length ?? 0,
      lists: [...(p?.querySelectorAll('[data-testid=diag-list]') ?? [])].map((l) => l.getAttribute('aria-busy')),
      focus: document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName ?? null,
      firstBtn: p?.querySelector('button')?.getAttribute('data-testid') ?? null,
      lead: p?.querySelector('.diag.fix.lead .dtext')?.textContent?.trim() ?? null,
      sr: document.getElementById('sr-live')?.textContent ?? '',
      sr0: q.sr0,
      beat: window.__game.beat(),
      // 관측만(판정과 무관): 패널이 떠 있는 동안 세 패널 보이는 비율(10단계 J8 팀장 결정 O-36 — 1280×800 wide 타임라인 67% 는 판정 밖)
      pv: window.__game.panelsVisible?.() ?? null,
    };
  });
}
async function scenarioLatency9() {
  console.log('\n[P-9·I-3j] 실패 패널 보임 지연·껍데기(9단계 H2·10단계 J7 — 미리 진단 끔, K1 경로 줄 채움은 관측) — 1280×800 · Pixel 7, 사례마다 새 문맥 ×3');
  const specs = [KBD_SPECS[0], PIXEL7];
  const LAT9 = lat9Cases();
  const rows = [];
  for (const spec of specs) {
    const touch = !!ctxOptions(spec).hasTouch;
    for (const c of LAT9) {
      for (let rep = 1; rep <= LAT9_REPS; rep++) {
        const { ctx, page } = await openPage(spec, `lat9-${spec.name ?? spec.device}-${c.id}-${rep}`);
        try {
          await fresh(page);
          await g(page, () => window.__game.load('main'));
          await settle(page);
          // 12단계 L7: P-9 는 미리 진단 전의 패널(껍데기 → 줄 채움, 11단계 K1 경로)을 잰다 — 미리 진단을 끔(11단계 이전 빌드에는 훅 없음)
          await g(page, () => window.__game.diagPrefetch?.(false));
          const info = c.plan.sol === 'main-A' ? await editA(page, c.plan.remove, c.plan.add) : await editSol(page, c.plan.sol, c.plan.remove, c.plan.add);
          if (!info.ok) throw new Error('setPlan 실패');
          const first = await openTimed(page, c.at, touch);
          await closePanel(page);
          const again = await openTimed(page, c.at, touch);
          await closePanel(page);
          rows.push({ spec: spec.name ?? spec.device, id: c.id, rep, first, again });
        } catch (e) {
          rows.push({ spec: spec.name ?? spec.device, id: c.id, rep, err: String(e.message).split('\n')[0] });
        } finally {
          await closePage(ctx, page);
        }
      }
    }
  }
  const okRows = rows.filter((r) => !r.err);
  // 사례·기기마다 3회 최솟값 → 그중 최댓값으로 판정(전체 최댓값은 관측)
  const groupsOf = () => {
    const out = [];
    for (const spec of specs) {
      const sn = spec.name ?? spec.device;
      for (const c of LAT9) out.push({ sn, c, rs: rows.filter((r) => r.spec === sn && r.id === c.id), ok: okRows.filter((r) => r.spec === sn && r.id === c.id) });
    }
    return out;
  };
  const G = groupsOf();
  const minOf = (rs, f) => (rs.length ? Math.min(...rs.map((r) => f(r) ?? Infinity)) : Infinity);
  const maxOf = (rs, f) => (rs.length ? Math.max(...rs.map((r) => f(r) ?? Infinity)) : Infinity);
  const worstMin = (f) => Math.max(...G.map((x) => minOf(x.ok, f)));
  const shellJ = Math.max(worstMin((r) => r.first.ms), worstMin((r) => r.again.ms));
  const fillJ = worstMin((r) => r.first.fill);
  const shellMax = Math.max(maxOf(okRows, (r) => r.first.ms), maxOf(okRows, (r) => r.again.ms));
  const fillMax = maxOf(okRows, (r) => r.first.fill);
  const fillOver = okRows.filter((r) => (r.first.fill ?? Infinity) >= 300).length;
  const paintMax = maxOf(okRows, (r) => r.first.fillPaint);
  // 진단 횟수(__game.diagStats)가 있으면: 첫 열기 calls = 그 박 실패 수, 다시 열기 calls 0(캐시). J7 훅(deferred)이 있으면 첫 열기 미룬 항목 = 실패 수·껍데기 대기 줄 = 실패 수
  const hasStats = okRows.every((r) => r.first.calls !== null);
  const hasJ7 = okRows.every((r) => typeof r.first.deferred === 'number');
  const structOk = okRows.every(
    (r) =>
      r.first.fails >= 1 && r.first.beat === r.again.beat &&
      (!hasStats || (r.first.calls === r.first.fails && r.again.calls === 0 && r.again.hits >= 1)) &&
      (!hasJ7 || (r.first.deferred === r.first.fails && r.first.shell?.pending === r.first.fails && r.again.deferred === 0 && r.again.shell?.pending === 0)),
  );
  const shellVerdict = rows.some((r) => r.err) || !structOk || shellJ >= 200 ? 'FAIL' : shellJ >= 100 ? 'WARN' : 'PASS';
  const wkN = okRows.filter((r) => r.first.worker === true).length;
  const syncN = okRows.filter((r) => r.first.syncCalls === 0).length;
  const wkNote = okRows.some((r) => r.first.worker !== null)
    ? `Worker 로 채운 표본 ${wkN}/${okRows.length}·주 스레드 진단 0(syncCalls 0) ${syncN}/${okRows.length}`
    : '(__game.diagStats().worker 없음 — 10단계 이전 빌드: 주 스레드 진단)';
  const list = (rs, f) => rs.map(f).join('/');
  const shellStr = G.map(
    (x) =>
      `${x.sn} ${x.c.id}(${x.c.at + 1}박 실패 ${x.ok[0]?.first.fails ?? '-'}개): 보임 ${list(x.ok, (r) => r.first.ms)}ms(최솟값 ${minOf(x.ok, (r) => r.first.ms)})·그리기까지 최대 ${maxOf(x.ok, (r) => r.first.paint)}ms·` +
      `훅 shellMs ${list(x.ok, (r) => r.first.shellMs)}·calls ${list(x.ok, (r) => r.first.calls)}·미룬 항목 ${list(x.ok, (r) => r.first.deferred)}·껍데기 대기 줄 ${list(x.ok, (r) => r.first.shell?.pending ?? '-')}; ` +
      `다시 열기 ${list(x.ok, (r) => r.again.ms)}ms(calls ${list(x.ok, (r) => r.again.calls)}·hits ${list(x.ok, (r) => r.again.hits)}·대기 줄 ${list(x.ok, (r) => r.again.shell?.pending ?? '-')})` +
      `${x.rs.some((r) => r.err) ? ` · 예외 ${x.rs.filter((r) => r.err).map((r) => r.err).join(' | ')}` : ''}`,
  );
  const fillStr = G.map(
    (x) =>
      `${x.sn} ${x.c.id}: 줄 채움 ${list(x.ok, (r) => r.first.fill)}ms(최솟값 ${minOf(x.ok, (r) => r.first.fill)})·그리기까지 ${list(x.ok, (r) => r.first.fillPaint)}ms·훅 fillMs ${list(x.ok, (r) => r.first.fillMs)}·진단 ${list(x.ok, (r) => r.first.diagMs)}ms` +
      `${x.ok.some((r) => r.first.worker !== null) ? `·worker ${list(x.ok, (r) => (r.first.worker ? 'Y' : 'N'))}·syncCalls ${list(x.ok, (r) => r.first.syncCalls)}·Worker 계산 ${list(x.ok, (r) => r.first.workerMs ?? '-')}ms` : ''}`,
  );
  // 관측(판정 밖): 패널이 떠 있을 때 세 패널 보이는 비율 — 기기마다 첫 열기 중 최솟값(J8 — 1280×800 타임라인 67% 는 팀장 결정 O-36 으로 유지)
  const pvNote = specs
    .map((spec) => {
      const sn = spec.name ?? spec.device;
      const ps = okRows.filter((r) => r.spec === sn && r.first.pv).map((r) => r.first.pv);
      if (!ps.length) return `${sn} -`;
      const m = (k) => Math.min(...ps.map((p) => p[k] ?? 1));
      return `${sn} 스크린 ${pct(m('screen'))}·무대 뒤 ${pct(m('backstage'))}·타임라인 ${pct(m('timeline'))}(${ps[0].mode})`;
    })
    .join(', ');
  record(
    'P-9',
    "(9단계 H2·10단계 J7) 실패 패널 보임 지연: 검토관 최악 case117·case174·worst-main-A-7·R211 + 9단계 Chromium 최악 R237·R145·Y22·M-main-81024 + 10단계 Chromium 최악 Q105·T1·R134·T13·R41 — '한 박' 클릭 → 패널 DOM(껍데기) 사례별 3회 최솟값 < 100ms(100~200 WARN, 그 이상 FAIL), 첫 열기 미룬 항목·대기 줄 = 실패 수, 다시 열기(캐시: calls 0·대기 줄 0)",
    specs.map(envLabel).join(' / '),
    shellVerdict,
    `${shellStr.join(' / ')}; 판정값(사례별 최솟값의 최댓값) ${shellJ}ms·전체 최댓값 ${shellMax}ms${structOk ? '' : ' — 진단 횟수·미룬 항목 불일치 ✕'}${hasStats ? '' : ' (__game.diagStats 없음 — 진단 횟수 확인 못 함)'}${hasJ7 ? '' : ' (J7 훅 deferred 없음 — 9단계 이전 빌드: 패널 = 줄까지 한 번에)'}; ` +
      `(관측만) 패널이 떠 있는 동안 세 패널 보이는 비율 최소: ${pvNote}; ` +
      `(관측만 — 12단계부터 P-10 은 실제 흐름) 미리 진단을 끈 K1 경로(껍데기 → Worker 계산 → 채움) 줄 채움: ${fillStr.join(' / ')}; 사례별 최솟값의 최댓값 ${fillJ}ms·전체 최댓값 ${fillMax}ms(300ms 이상 ${fillOver}/${okRows.length} 표본)·그리기까지 전체 최댓값 ${paintMax}ms; ${wkNote}`,
  );
  await scenarioJ7Shell();
}

/** I-3j (10단계 J7) 껍데기·채움·취소 — 1280×800, case174(45박 실패 2개) */
async function scenarioJ7Shell() {
  const spec = KBD_SPECS[0];
  const env = envLabel(spec);
  const c = lat9Cases().find((x) => x.id === 'case174');
  const { ctx, page } = await openPage(spec, 'j7-shell');
  let stage = '준비';
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    await settle(page);
    await g(page, () => window.__game.diagPrefetch?.(false)); // 12단계 L7: 껍데기·채움·취소는 미리 진단 전의 패널(11단계 K1 경로)
    const info = await editSol(page, c.plan.sol, c.plan.remove, c.plan.add);
    if (!info.ok) throw new Error('setPlan 실패');
    // (c) 먼저(빈 진단 캐시): 클릭과 같은 작업에서 Esc → 채우기 취소(진단 0회), 낡은 채우기가 돌지 않음
    stage = '취소';
    await g(
      page,
      (at) => {
        window.__game.select(null);
        window.__game.goto(at);
      },
      c.at,
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page);
    const cancel = await g(page, () => {
      window.__game.diagStats(true);
      document.querySelector('[data-testid=btn-step]').click();
      const panel = document.querySelector('[data-testid=fail-panel]');
      const pending = panel ? panel.querySelectorAll('[data-testid=diag-pending]').length : -1;
      const t = document.activeElement || document.body;
      t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
      const st = window.__game.diagStats();
      return { panelAtClick: !!panel, pending, panelAfterEsc: !!document.querySelector('[data-testid=fail-panel]'), calls: st.calls, canceled: st.canceled, fillMs: st.fillMs };
    });
    await sleep(400);
    const later = await g(page, () => {
      const st = window.__game.diagStats();
      return { panel: !!document.querySelector('[data-testid=fail-panel]'), calls: st.calls, canceled: st.canceled, fillMs: st.fillMs };
    });
    // (a·b) 껍데기 → 채움(취소된 채우기는 캐시를 채우지 않았으므로 다시 미룬 채우기)
    stage = '껍데기·채움';
    const o = await openTimed(page, c.at, false);
    // #sr-live 는 30ms 뒤에 글을 쓴다(dom.ts announce) — '고칠 것:' 이 들어올 때까지(최대 2초) 기다려 다시 읽는다
    await waitGame(page, () => /고칠 것: /.test(document.getElementById('sr-live')?.textContent ?? ''), null, 2000).catch(() => {});
    o.sr = await g(page, () => document.getElementById('sr-live')?.textContent ?? '');
    const fails = o.fails;
    const shellOk = !!o.shell && o.shell.items === fails && o.shell.pending === fails && o.shell.busy === fails && o.shell.focus === 'fail-panel';
    const fillOk = o.lists.length >= 1 && o.lists.every((b) => b === 'false') && o.focus === o.firstBtn && /^diag-go-\d+$/.test(o.firstBtn ?? '');
    const srAdded = o.sr.startsWith(o.sr0) ? o.sr.slice(o.sr0.length) : o.sr;
    const srOk = !!o.lead && o.sr.endsWith(`고칠 것: ${o.lead}`) && (o.sr.match(/고칠 것: /g) ?? []).length === 1;
    await closePanel(page);
    const cancelOk = cancel.panelAtClick && cancel.pending >= 1 && !cancel.panelAfterEsc && cancel.calls === 0 && cancel.canceled >= 1 && !later.panel && later.calls === 0 && later.fillMs === null;
    record(
      'I-3j',
      "(10단계 J7) 실패 패널 먼저 표시·줄 나중 채움: 껍데기 = 대기 줄 '원인 계산 중…' 실패 수만큼·목록 aria-busy=\"true\"·초점 = 패널 자체 → 채운 뒤 aria-busy=\"false\"·초점 = 첫 [N박 보기]·#sr-live 에 '고칠 것: {첫 고칠 것}' 한 번 / 클릭과 같은 작업에서 Esc → 패널 닫힘·채우기 취소(진단 0회, 400ms 뒤에도)",
      env,
      info.ok && shellOk && fillOk && srOk && cancelOk ? 'PASS' : 'FAIL',
      `case174(${c.at + 1}박 실패 ${fails}개): 껍데기 항목 ${o.shell?.items ?? '-'}·대기 줄 ${o.shell?.pending ?? '-'}·aria-busy=true ${o.shell?.busy ?? '-'}·초점 ${o.shell?.focus ?? '-'}${shellOk ? '' : ' ✕'}; ` +
        `채운 뒤(${o.fill}ms) 목록 aria-busy [${o.lists.join(',')}]·초점 ${o.focus}(첫 버튼 ${o.firstBtn})${fillOk ? '' : ' ✕'}; #sr-live 더해진 글 「${srAdded.trim()}」${srOk ? '' : ' ✕'}; ` +
        `같은 작업 Esc: 클릭 직후 패널 ${cancel.panelAtClick ? '있음' : '없음'}·대기 줄 ${cancel.pending} → Esc 뒤 패널 ${cancel.panelAfterEsc ? '남음' : '닫힘'}·calls ${cancel.calls}·canceled ${cancel.canceled}; 400ms 뒤 패널 ${later.panel ? '있음' : '없음'}·calls ${later.calls}·fillMs ${later.fillMs}${cancelOk ? '' : ' ✕'}`,
    );
  } catch (e) {
    record('I-3j', '(10단계 J7) 실패 패널 껍데기·채움·취소', env, 'FAIL', `[${stage}] ${String(e.message).split('\n')[0]}`);
  } finally {
    await closePage(ctx, page);
  }
}

/**
 * P-11 (11단계 K1 — 팀장 결정 O-46, 10단계 검토관 topGap 3) 진단 Web Worker·패널 버튼 위치 고정 — 1280×800(마우스)·Pixel 7·iPad Pro 11 가로·320×640(터치),
 *  계획 R237(33박 의심 하나)·case174(45박 의심 + 막차 놓침 둘) — lat9Cases 와 같은 항목. 기기·계획마다 새 문맥 하나에서 차례로:
 *  (c) 자연 열기(줄 넣기 늦춤 없음): '한 박' 클릭 → 줄 채움. __game.diagStats() worker = true·syncCalls = 0(주 스레드에서 diagnoseFailure 를 부르지 않음)·
 *      workerCalls = 실패 수, __game.longTasks()(PerformanceObserver longtask > 50ms)에서 클릭 → 채움 구간의 긴 작업은 관측(무대 그리기 프레임 — 진단이 아님의 근거는 syncCalls 0).
 *  (a) 진단 캐시를 비우고(__game.diagBudget(null)) 줄 넣기를 500ms 늦춘 채(__game.diagHold(500)) 다시 '한 박': 껍데기를 그린 뒤(패널 DOM 다음 rAF 2번 — 대기 줄 > 0) '⏮ 직전 박'·
 *      '↺ 리허설 복원…'·'계속 보기'의 화면 사각형과 채운 뒤(rAF 2번) 사각형의 x·y 차 ≤ 2px, 껍데기에서 세 버튼이 화면 안·가운데 점이 그 버튼(덮이지 않음).
 *  (b) 다시 캐시를 비우고 diagHold(600): '한 박' → 껍데기 그린 뒤 '⏮ 직전 박' 가운데를 250ms 뒤 실제 탭(1280 은 마우스 클릭) → 눌린 버튼 = btn-fail-rewind 하나·
 *      누를 때 대기 줄 > 0(채우는 중)·직전 박으로 되감김(박 = 실패 박 − 1)·패널 닫힘.
 *  (c') 동기 경로 대조(관측·같은 줄): __game.diagWorker(false)·캐시 비움 → 같은 '한 박'의 syncCalls·긴 작업(진단이 든 주 스레드 긴 작업이 보이는지)·줄이 (c)와 같은지.
 *  (d) 폴백(1280×800): Worker 를 지운 페이지(addInitScript — window.Worker 없음)에서 같은 두 계획 → 동기 경로(worker false·route sync)로 (c)와 같은 줄.
 *  스크린샷 69(320×640 R237 껍데기 — diagHold 3000)·70(같은 패널 채운 뒤 — 버튼 자리 그대로).
 *  판정: 모든 기기·계획에서 (a)·(b)·(c) 와 (c') 같은 줄, 1280 의 (d) 가 맞으면 PASS(하나라도 어기거나 훅이 없으면 FAIL — 10단계 빌드는 diagHold·worker 가 없어 FAIL).
 */
const K1_320 = { name: '320×640', custom: { viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } };
const K1_IPAD = { name: 'iPad Pro 11 가로', device: 'iPad Pro 11 landscape' };
const K1_BTNS = [
  ['rewind', 'btn-fail-rewind'],
  ['restore', 'btn-fail-restore'],
  ['cont', 'btn-fail-continue'],
];
/** 페이지 안 계측: 클릭·패널·채움 시각, 껍데기 그린 뒤·채운 뒤 버튼 사각형, 눌린 버튼(채우는 중 탭) */
const K1_INSTR = (btns) => {
  const q = (window.__k1 = { click: null, panel: null, fill: null, posPaint: null, pos1: null, busyAtPaint: null, fillBeforePaint: null, filledPaint: false, press: [] });
  const busy = () => {
    const p = document.querySelector('[data-testid=fail-panel]');
    return p ? p.querySelectorAll('[aria-busy="true"]').length : null;
  };
  const rect = (p) => {
    const o = {};
    for (const [k, t] of btns) {
      const e = p.querySelector(`[data-testid=${t}]`);
      if (!e) {
        o[k] = null;
        continue;
      }
      const b = e.getBoundingClientRect();
      const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      o[k] = {
        x: Math.round(b.x * 10) / 10,
        y: Math.round(b.y * 10) / 10,
        w: Math.round(b.width),
        h: Math.round(b.height),
        cx: b.x + b.width / 2,
        cy: b.y + b.height / 2,
        vis: b.top >= 0 && b.bottom <= innerHeight + 0.5 && b.left >= 0 && b.right <= innerWidth + 0.5,
        hit: !!top && (top === e || e.contains(top)),
      };
    }
    return o;
  };
  document.addEventListener('pointerdown', () => q.click === null && (q.click = performance.now()), { capture: true, once: true });
  document.addEventListener('click', () => q.click === null && (q.click = performance.now()), { capture: true, once: true });
  document.addEventListener(
    'click',
    (e) => {
      const b = e.target?.closest?.('button');
      q.press.push({ t: performance.now(), id: b?.getAttribute('data-testid') ?? e.target?.tagName ?? '?', busy: busy() });
    },
    true,
  );
  const mo = new MutationObserver(() => {
    const p = document.querySelector('[data-testid=fail-panel]');
    if (!p) return;
    if (q.panel === null) {
      q.panel = performance.now();
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const pp = document.querySelector('[data-testid=fail-panel]');
          if (!pp) return;
          q.posPaint = rect(pp);
          q.busyAtPaint = busy();
          q.fillBeforePaint = q.fill !== null;
        }),
      );
    }
    if (q.fill === null && !p.querySelector('[aria-busy="true"]') && !p.querySelector('[data-testid=diag-pending]')) {
      q.fill = performance.now();
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const pp = document.querySelector('[data-testid=fail-panel]');
          q.pos1 = pp ? rect(pp) : null;
          q.filledPaint = true;
        }),
      );
      mo.disconnect();
    }
  });
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-busy'] });
};
/** 페이지 안: 패널 줄(종류|버튼|글) — 경로 비교용 */
const K1_LINES = () =>
  [...(document.querySelector('[data-testid=fail-panel]')?.querySelectorAll('.diag') ?? [])].map(
    (d) => `${d.classList.contains('cause') ? '원인' : '고칠 것'}|${d.querySelector('[data-testid^=diag-go-]')?.getAttribute('data-testid') ?? '-'}|${d.querySelector('.dtext')?.textContent?.trim() ?? ''}`,
  );
/** 페이지 안: 자연 열기 뒤 읽기(진단 경로·긴 작업·줄) */
const K1_READ = () => {
  const q = window.__k1;
  const st = window.__game.diagStats();
  const lt = typeof window.__game.longTasks === 'function' ? window.__game.longTasks() : null;
  const p = document.querySelector('[data-testid=fail-panel]');
  const win = lt ? lt.tasks.filter((t) => t.start + t.duration >= q.click - 1 && t.start <= (q.fill ?? q.click) + 1) : null;
  return {
    fill: q.fill !== null && q.click !== null ? Math.round((q.fill - q.click) * 10) / 10 : null,
    worker: 'worker' in st ? st.worker : null,
    syncCalls: 'syncCalls' in st ? st.syncCalls : null,
    workerCalls: 'workerCalls' in st ? st.workerCalls : null,
    calls: st.calls,
    workerMs: typeof st.workerMs === 'number' ? Math.round(st.workerMs) : null,
    diagMs: typeof st.ms === 'number' ? Math.round(st.ms) : null,
    ltSupported: lt ? lt.supported : null,
    long: win ? win.map((t) => [Math.round(t.start - q.click), Math.round(t.duration)]) : null,
    fails: p?.querySelectorAll('.fail-list > li').length ?? 0,
    route: typeof window.__game.diagWorker === 'function' ? window.__game.diagWorker()?.route ?? null : null,
  };
};
async function scenarioK1() {
  console.log('\n[P-11] 진단 Worker·패널 버튼 위치 고정·채우는 중 탭·긴 작업·폴백(11단계 K1) — 1280×800 · Pixel 7 · iPad Pro 11 가로 · 320×640');
  const specs = [KBD_SPECS[0], PIXEL7, K1_IPAD, K1_320];
  const cases = lat9Cases().filter((c) => c.id === 'R237' || c.id === 'case174');
  const sn = (spec) => spec.name ?? spec.device;
  const setPlanK = (page, c) => (c.plan.sol === 'main-A' ? editA(page, c.plan.remove, c.plan.add) : editSol(page, c.plan.sol, c.plan.remove, c.plan.add));
  const gotoAt = async (page, at) => {
    await g(
      page,
      (at) => {
        window.__game.select(null);
        window.__game.goto(at);
      },
      at,
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page);
  };
  const step = (page, touch) => (touch ? page.tap('[data-testid=btn-step]') : page.click('[data-testid=btn-step]'));
  const shiftOf = (a, b) => {
    if (!a || !b) return Infinity;
    let m = 0;
    for (const [k] of K1_BTNS) {
      if (!a[k] || !b[k]) return Infinity;
      m = Math.max(m, Math.abs(a[k].x - b[k].x), Math.abs(a[k].y - b[k].y));
    }
    return Math.round(m * 10) / 10;
  };
  const rows = [];
  for (const spec of specs) {
    const touch = !!ctxOptions(spec).hasTouch;
    for (const c of cases) {
      const { ctx, page } = await openPage(spec, `k1-${sn(spec)}-${c.id}`);
      const r = { spec: sn(spec), id: c.id, at: c.at, errs: [] };
      let stage = '준비';
      try {
        await fresh(page);
        await g(page, () => window.__game.load('main'));
        await settle(page);
        const info = await setPlanK(page, c);
        if (!info.ok) throw new Error('setPlan 실패');
        // (c) 자연 열기
        stage = '(c) 자연 열기';
        await gotoAt(page, c.at);
        await g(page, () => {
          window.__game.diagHold?.(0);
          window.__game.longTasks?.(true);
          window.__game.diagStats(true);
        });
        await g(page, K1_INSTR, K1_BTNS);
        await step(page, touch);
        await waitGame(page, () => window.__k1.filledPaint === true, null, 15000);
        await sleep(250); // 긴 작업 관측기는 작업이 끝난 뒤 알림
        r.nat = await g(page, K1_READ);
        r.nat.lines = await g(page, K1_LINES);
        await closePanel(page);
        // (a) 버튼 위치 — 줄 넣기 500ms 늦춤
        stage = '(a) 버튼 위치';
        await gotoAt(page, c.at);
        r.hooks = await g(page, () => ({ hold: typeof window.__game.diagHold === 'function', budget: typeof window.__game.diagBudget === 'function', worker: typeof window.__game.diagWorker === 'function', lt: typeof window.__game.longTasks === 'function' }));
        await g(page, () => {
          window.__game.diagBudget?.(null);
          window.__game.diagHold?.(500);
          window.__game.diagStats(true);
        });
        await g(page, K1_INSTR, K1_BTNS);
        await step(page, touch);
        await waitGame(page, () => window.__k1.filledPaint === true, null, 15000);
        r.pos = await g(page, () => ({ posPaint: window.__k1.posPaint, pos1: window.__k1.pos1, busyAtPaint: window.__k1.busyAtPaint, fillBeforePaint: window.__k1.fillBeforePaint }));
        r.shift = shiftOf(r.pos.posPaint, r.pos.pos1);
        await closePanel(page);
        // 스크린샷(320×640 R237 만): 껍데기·채운 뒤
        if (spec === K1_320 && c.id === 'R237' && r.hooks.hold) {
          stage = '스크린샷';
          await gotoAt(page, c.at);
          await g(page, () => {
            window.__game.diagBudget(null);
            window.__game.diagHold(3000);
          });
          await step(page, touch);
          await page._wfs('[data-testid=fail-panel]', { timeout: 10000 });
          await sleep(300);
          const pend = await g(page, () => document.querySelectorAll('[data-testid=fail-panel] [data-testid=diag-pending]').length);
          if (pend > 0)
            await shot(page, '69-P11-껍데기-원인계산중-버튼자리-R237-320x640', "(11단계 K1, 320×640) R237 33박 실패 패널 껍데기 — '원인 계산 중…' 대기 줄(진단은 Web Worker) 아래 '⏮ 직전 박'·'↺ 리허설 복원…'·'계속 보기'가 패널 아래 끝에 붙어 한 줄 — 줄 넣기를 3초 늦춘(__game.diagHold) 화면");
          await waitFill(page, 10000);
          await shot(page, '70-P11-채운뒤-버튼자리그대로-R237-320x640', '(11단계 K1, 320×640) 같은 패널 채운 뒤 — 원인·고칠 것 줄이 위로 자라고(패널 아래 끝 고정) 버튼 줄은 껍데기 때와 같은 자리');
          await closePanel(page);
        }
        // (b) 채우는 중 '⏮ 직전 박' 실제 탭
        stage = '(b) 채우는 중 탭';
        await gotoAt(page, c.at);
        await g(page, () => {
          window.__game.diagBudget?.(null);
          window.__game.diagHold?.(600);
          window.__game.diagStats(true);
        });
        await g(page, K1_INSTR, K1_BTNS);
        await step(page, touch);
        await waitGame(page, () => window.__k1.posPaint !== null, null, 10000);
        const at0 = await g(page, () => ({ p: window.__k1.posPaint?.rewind ?? null, busy: window.__k1.busyAtPaint }));
        await sleep(250);
        if (at0.p) {
          if (touch) await page.touchscreen.tap(at0.p.cx, at0.p.cy);
          else await page.mouse.click(at0.p.cx, at0.p.cy);
        }
        await sleep(900);
        r.tap = await g(page, () => ({
          press: window.__k1.press.filter((x) => x.id !== 'btn-step'),
          beat: window.__game.beat(),
          panel: !!document.querySelector('[data-testid=fail-panel]'),
          canceled: window.__game.diagStats().canceled,
        }));
        r.tap.busyAtPaint = at0.busy;
        r.tap.where = at0.p ? [Math.round(at0.p.cx), Math.round(at0.p.cy)] : null;
        await g(page, () => window.__game.diagHold?.(0));
        if (await page.locator('[data-testid=fail-panel]').count()) await closePanel(page);
        // (c') 동기 경로 대조
        if (r.hooks.worker) {
          stage = "(c') 동기 대조";
          await gotoAt(page, c.at);
          await g(page, () => {
            window.__game.diagWorker(false);
            window.__game.diagBudget(null);
            window.__game.longTasks?.(true);
            window.__game.diagStats(true);
          });
          await g(page, K1_INSTR, K1_BTNS);
          await step(page, touch);
          await waitGame(page, () => window.__k1.filledPaint === true, null, 15000);
          await sleep(250);
          r.sync = await g(page, K1_READ);
          r.sync.lines = await g(page, K1_LINES);
          await closePanel(page);
          await g(page, () => window.__game.diagWorker(true));
        }
      } catch (e) {
        r.errs.push(`[${stage}] ${String(e.message).split('\n')[0]}`);
      } finally {
        await closePage(ctx, page);
      }
      rows.push(r);
    }
  }
  // (d) 폴백 — Worker 를 지운 페이지(1280×800)
  const fb = [];
  {
    const spec = KBD_SPECS[0];
    const { ctx, page } = await openPage(spec, 'k1-noworker');
    try {
      await ctx.addInitScript(() => {
        try {
          delete window.Worker;
        } catch {
          /* 무시 */
        }
        try {
          window.Worker = undefined;
        } catch {
          /* 무시 */
        }
      });
      await fresh(page);
      const hasWorker = await g(page, () => typeof window.Worker);
      await g(page, () => window.__game.load('main'));
      await settle(page);
      for (const c of cases) {
        const x = { id: c.id, hasWorker };
        try {
          const info = await setPlanK(page, c);
          if (!info.ok) throw new Error('setPlan 실패');
          await gotoAt(page, c.at);
          await g(page, () => window.__game.diagStats(true));
          await g(page, K1_INSTR, K1_BTNS);
          await step(page, false);
          await waitGame(page, () => window.__k1.filledPaint === true, null, 15000);
          Object.assign(x, await g(page, K1_READ));
          x.lines = await g(page, K1_LINES);
          await closePanel(page);
        } catch (e) {
          x.err = String(e.message).split('\n')[0];
        }
        fb.push(x);
      }
    } finally {
      await closePage(ctx, page);
    }
  }
  const same = (a, b) => !!a && !!b && a.length > 0 && JSON.stringify(a) === JSON.stringify(b);
  for (const r of rows) {
    r.aOk = !!r.pos && r.pos.busyAtPaint > 0 && r.pos.fillBeforePaint === false && r.shift <= 2 && K1_BTNS.every(([k]) => r.pos.posPaint?.[k]?.vis && r.pos.posPaint?.[k]?.hit);
    r.bOk = !!r.tap && r.tap.press.length === 1 && r.tap.press[0].id === 'btn-fail-rewind' && r.tap.press[0].busy > 0 && r.tap.beat === r.at && !r.tap.panel;
    r.cOk = !!r.nat && r.nat.worker === true && r.nat.syncCalls === 0 && r.nat.workerCalls === r.nat.fails && r.nat.fails >= 1 && r.nat.lines.length > 0 && r.nat.ltSupported === true;
    r.sOk = !!r.sync && r.sync.worker === false && r.sync.syncCalls === r.sync.fails && same(r.sync.lines, r.nat?.lines);
    r.ok = !r.errs.length && r.aOk && r.bOk && r.cOk && r.sOk;
  }
  for (const x of fb) {
    const w = rows.find((r) => r.spec === sn(KBD_SPECS[0]) && r.id === x.id);
    x.same = same(x.lines, w?.nat?.lines);
    x.ok = !x.err && x.hasWorker === 'undefined' && x.worker === false && x.route === 'sync' && x.syncCalls === x.fails && x.same;
  }
  const lng = (l) => (l ? (l.length ? l.map(([s, d]) => `${d}ms@${s}`).join(',') : '없음') : '훅 없음');
  const posStr = (r) =>
    r.pos
      ? K1_BTNS.map(([k]) => {
          const a = r.pos.posPaint?.[k];
          const b = r.pos.pos1?.[k];
          return `${k} ${a ? `(${Math.round(a.x)},${Math.round(a.y)})${a.vis && a.hit ? '' : '(가림·밖 ✕)'}` : '없음'}→${b ? `(${Math.round(b.x)},${Math.round(b.y)})` : '없음'}`;
        }).join(' ')
      : '-';
  const str = (r) =>
    `${r.spec} ${r.id}(${r.at + 1}박): (a) 버튼 이동 최대 ${r.shift === Infinity ? '측정 못 함' : `${r.shift}px`}(껍데기 그린 뒤 대기 줄 ${r.pos?.busyAtPaint ?? '-'}${r.pos?.fillBeforePaint ? '·그리기 전에 이미 채움 ✕' : ''}) [${posStr(r)}]${r.aOk ? '' : ' ✕'}; ` +
    `(b) 250ms 뒤 '⏮ 직전 박' 자리 ${r.tap?.where ? `(${r.tap.where.join(',')})` : '없음'} ${KBD_SPECS[0].name === r.spec ? '클릭' : '탭'} → 눌림 ${r.tap?.press.map((x) => `${x.id}(대기 줄 ${x.busy})`).join(' ') || '없음'}·박 ${r.tap?.beat ?? '-'}·패널 ${r.tap?.panel ? '남음' : '닫힘'}${r.bOk ? '' : ' ✕'}; ` +
    `(c) worker ${r.nat?.worker ?? '-'}·syncCalls ${r.nat?.syncCalls ?? '-'}·workerCalls ${r.nat?.workerCalls ?? '-'}/${r.nat?.fails ?? '-'}·줄 채움 ${r.nat?.fill ?? '-'}ms·Worker 계산 ${r.nat?.workerMs ?? '-'}ms·클릭→채움 긴 작업 [${lng(r.nat?.long)}]${r.cOk ? '' : ' ✕'}; ` +
    `(c') 동기 대조 syncCalls ${r.sync?.syncCalls ?? '-'}·진단 ${r.sync?.diagMs ?? '-'}ms·긴 작업 [${lng(r.sync?.long)}]·같은 줄 ${same(r.sync?.lines, r.nat?.lines) ? '예' : '아니오'}${r.sOk ? '' : ' ✕'}` +
    `${r.errs.length ? ` · 예외 ${r.errs.join(' | ')}` : ''}`;
  const fbStr = fb
    .map((x) => `${x.id}: window.Worker ${x.hasWorker}·route ${x.route ?? '-'}·worker ${x.worker ?? '-'}·syncCalls ${x.syncCalls ?? '-'}/${x.fails ?? '-'}·Worker 경로와 같은 줄 ${x.same ? '예' : '아니오'}${x.err ? ` 예외 ${x.err}` : ''}${x.ok ? '' : ' ✕'}`)
    .join(' / ');
  const ok = rows.length === specs.length * cases.length && rows.every((r) => r.ok) && fb.length === cases.length && fb.every((x) => x.ok);
  record(
    'P-11',
    "(11단계 K1 — 팀장 결정 O-46) 진단 Web Worker·버튼 위치 고정: R237·case174 × 1280×800·Pixel 7·iPad Pro 11 가로·320×640 — (a) 껍데기 그린 뒤(대기 줄 > 0)와 채운 뒤 '⏮ 직전 박'·'↺ 리허설 복원…'·'계속 보기' 위치 차 ≤ 2px·껍데기에서 화면 안·가려지지 않음, (b) 줄 넣기를 늦춘 채(diagHold 600) 250ms 뒤 '⏮ 직전 박' 실제 탭(1280 클릭) → 채우는 중 그 버튼이 눌려 직전 박으로 되감김, (c) 클릭 → 줄 채움에 주 스레드 진단 0(worker true·syncCalls 0·workerCalls = 실패 수, 긴 작업은 관측), (c') 동기 경로(diagWorker(false))와 같은 줄, (d) Worker 를 지운 페이지 → 동기 폴백으로 같은 줄(1280×800)",
    specs.map(envLabel).join(' / '),
    ok ? 'PASS' : 'FAIL',
    `${rows.map(str).join(' / ')}; (d) 폴백(1280×800, Worker 없음): ${fbStr}`,
  );
}

/**
 * P-10·P-12·P-13 (12단계 L7 — 팀장 결정 O-52: 미리 진단·Worker 복구·예산 64, 13단계 M3·M8). 계획은 P-9 와 같은 13계획(lat9Cases — 검토관 9·10단계 최악 + case117·case174·worst-main-A-7·R211).
 *  흐름마다 새 문맥(Worker·진단 캐시가 빈 페이지): load('main') → 500ms(무대 들어오기 — Worker 예열) 뒤
 *  P-10 실제 흐름: 계획을 넣고(setPlan = 편집 — 미리 진단 시작) 실패 박 앞(at)으로 간 뒤 1초(≥ 1s) 기다려 '한 박'(1280 클릭·Pixel 7 탭) → 원인·고칠 것 줄이 모두 채워진 때까지
 *        사례별 3회 최솟값의 최댓값 < 300ms PASS · 300~500 WARN · 그 이상 FAIL. 표본마다 diagStats().pf(hit·wait·miss)·syncCalls 를 적음(관측).
 *  P-12 (a-wait) 차가운 흐름: 계획을 넣고 실패 박 앞으로 가자마자(같은 작업 — 기다림·settle 없음, 미리 진단이 끝나기 전) Playwright '한 박'(클릭까지 왕복 — 그 사이 디바운스가 지나
 *       미리 진단을 보낸 뒤라 대개 wait) → 줄 채움 사례별 3회 최솟값의 최댓값 < 500ms PASS · 그 이상 FAIL.
 *       (a-miss, 13단계 M8) 같은 evaluate 안에서 setPlan·goto 뒤 디바운스 전에 element.click() 으로 '한 박'(미리 진단을 보내기 전 — miss, 11단계 K1 경로) → 같은 기준 < 500ms.
 *       (b) 같은 줄: 1280 에서 실제 흐름 첫 표본(미리 진단으로 채운 줄)·차가운 흐름 첫 표본·동기 경로 줄(diagWorker(false)·diagPrefetch(false)·캐시 비움 — 주 스레드 diagnoseFailure)이
 *           글자·버튼까지 같음(13계획).
 *       (c) 낡은 미리 진단: 실패 박이 같은 두 계획 A·B(줄이 다름) 넷 쌍 — A → B → A → B 로 편집을 연타(40·40·220ms)하고 실패 박 앞으로 간 뒤 0·400·1200ms 에 '한 박' → 줄 = B 의 동기 줄,
 *           되감기 — 계획을 넣고 실패 박 앞으로 간 뒤 170ms(미리 진단 계산 중)에 0박으로 되감고 다시 실패 박 앞으로 가 700ms 뒤 '한 박' → 줄 = 그 계획의 동기 줄(13계획 중 앞 여섯).
 *       (d) Worker 복구: Worker 스크립트(diagWorker-*.js)를 답하지 않는 스크립트로 바꾼 페이지(R237) — 첫 패널은 기한(5초) 뒤 동기 경로로 채우고(≥ 4.5초),
 *           다음 두 패널은 5초를 기다리지 않음(각 < 1.5초·worker false), 세 패널 줄 = (b) 의 동기 줄.
 *  판정: (a-wait)·(a-miss)·(b)~(d) 모두 맞으면 PASS(하나라도 어기거나 미리 진단 훅이 없으면 FAIL — 11단계 빌드는 diagPrefetch·pf 가 없고 (d) 첫 패널 뒤에도 패널마다 5초를 기다려 FAIL).
 *  P-13 (13단계 M3 — 미리 진단 기다림 경합) 미리 진단 Worker 만 무응답(diagWorker-*.js 앞에 붙인 코드: 'prefetch' 메시지를 한 번이라도 받은 Worker 는 그 뒤 모든 메시지를 무시 —
 *       Worker 만든 순서와 무관, 복구로 새로 만든 미리 진단 Worker 도 같음, 패널 Worker 는 정상): 새 문맥에서 실제 흐름(편집 → 1초 → 한 박) 세 계획(R237·case174·R145)을 차례로 —
 *       패널마다 줄 채움 < 1.5초 · P-12 (b) 의 동기 줄과 같음 → PASS(경합 시각 diagStats().raceAt·이긴 쪽 raceWin·멈춤 복구 수는 관측). 12단계 빌드는 첫 패널이 5초 기한을 기다려 FAIL.
 *  P-14 (14단계 N3 — 대칭 경합·멈춤 판정 뒤 기한 0) 1280×800·Pixel 7, 새 문맥마다:
 *   (a) 패널 Worker 만 무응답(diagWorker-*.js 앞에 붙인 코드: 'warm' 을 받은 Worker 는 그 뒤 모든 메시지를 무시 — 패널 Worker 만 warm 을 받음, 복구로 새로 만든 패널 Worker 도 ping 에
 *       답한 뒤 warm 을 받아 다시 멈춤, 미리 진단 Worker 는 정상): miss(같은 evaluate 안에서 계획·박·element.click() — 미리 진단을 보내기 전) R237 첫 패널 줄 채움 < 1.5초
 *       (패널 Worker 요청을 보낸 지 1초 뒤 미리 진단 Worker 에도 보냄 — diagStats().raceFrom 'miss'·raceLimit 1000) → 패널 Worker 멈춤 판정(diagWorker().stalls ≥ 1)·복구(ready)까지
 *       기다린 뒤 miss case174·R145 각 < 1.5초(raceLimit 0 — 바로 경합, < 600ms 관측). 줄 = P-12 (b) 동기 줄. 13단계 빌드는 첫 miss 가 5초 기한을 기다려 FAIL.
 *   (b) 미리 진단 Worker 만 무응답(P-13 과 같은 코드): 실제 흐름 R237 패널(경합 → 패널 승) → 미리 진단 Worker 멈춤 판정(diagPrefetch().worker.stalls ≥ 1)·복구(ready)·다시 보낸 미리 진단
 *       (state 'pending')까지 기다린 뒤 case174 를 넣고 200ms 뒤 한 박(다시 보낸 미리 진단 직후 — 검토관 Y1 MM805 꼴) → 경합 기한 0(diagStats().raceLimit 0·raceAt < 100ms)·
 *       줄 채움 < 1.5초(< 600ms 관측)·동기 줄과 같음. 13단계 빌드는 raceLimit 이 없고 경합이 보낸 때부터 1초(raceAt ≈ 0.8~1초)라 FAIL.
 *  판정: (a)·(b) 모두 맞으면 PASS, 줄 채움 600ms 이상이 하나라도 있으면(1.5초 미만) 관측으로 적음. 콘솔 오류는 기존 집계.
 */
async function scenarioL7() {
  console.log('\n[P-10·P-12·P-13] 미리 진단(12단계 L7·13단계 M3·M8) — 실제 흐름·차가운 흐름(wait·miss) 줄 채움, 미리 진단 = 동기 줄, 낡은 미리 진단, Worker 복구, 미리 진단 기다림 경합 — 1280×800 · Pixel 7');
  const specs = [KBD_SPECS[0], PIXEL7];
  const LAT = lat9Cases();
  const sn = (spec) => spec.name ?? spec.device;
  const setPlanL = (page, c) => (c.plan.sol === 'main-A' ? editA(page, c.plan.remove, c.plan.add) : editSol(page, c.plan.sol, c.plan.remove, c.plan.add));
  /** 계획 항목(setPlan 에 넣을 꼴) — 같은 작업 안에서 넣기 위해 미리 만들어 둠 */
  const planOfL = (page, c) =>
    g(
      page,
      ({ sol, remove, add }) => {
        const p = window.__game.solutions().find((s) => s.id === sol).plan;
        p.entries = p.entries.filter((e) => !remove.some(([b, a]) => e.beat === b && e.actor === a));
        p.entries.push(...add.map(([beat, actor, action]) => ({ beat, actor, action })));
        return p;
      },
      c.plan,
    );
  const LINES = () =>
    [...(document.querySelector('[data-testid=fail-panel]')?.querySelectorAll('.fail-list > li') ?? [])].map((li) =>
      [...li.querySelectorAll('.diag')].map((d) => `${d.classList.contains('fix') ? '고칠 것' : '원인'}|${d.querySelector('[data-testid^=diag-go-]')?.getAttribute('data-testid') ?? '-'}|${d.querySelector('.dtext')?.textContent?.trim() ?? ''}`),
    );
  // 클릭 → 패널·줄 채움 시각(openTimed 와 같은 계측 — 클릭 이벤트 capture)
  const INSTR = () => {
    const q = (window.__qaL7 = { click: null, panel: null, fill: null });
    const mark = () => {
      if (q.click === null) q.click = performance.now();
    };
    document.addEventListener('pointerdown', mark, { capture: true, once: true });
    document.addEventListener('click', mark, { capture: true, once: true });
    const mo = new MutationObserver(() => {
      const p = document.querySelector('[data-testid=fail-panel]');
      if (!p) return;
      if (q.panel === null) q.panel = performance.now();
      if (q.fill === null && !p.querySelector('[aria-busy="true"]') && !p.querySelector('[data-testid=diag-pending]')) {
        q.fill = performance.now();
        mo.disconnect();
      }
    });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-busy'] });
    window.__game.diagStats?.(true);
  };
  const readTimed = (page) =>
    g(page, () => {
      const q = window.__qaL7;
      const r = (x) => (x === null || q.click === null ? null : Math.round((x - q.click) * 10) / 10);
      const st = window.__game.diagStats?.() ?? null;
      return { shell: r(q.panel), fill: r(q.fill), pf: st?.pf ?? null, worker: st?.worker ?? null, syncCalls: st?.syncCalls ?? null, beat: window.__game.beat() };
    });
  const step = (page, touch) => (touch ? page.tap('[data-testid=btn-step]') : page.click('[data-testid=btn-step]'));
  const waitTimed = (page) => waitGame(page, () => window.__qaL7?.fill !== null && window.__qaL7?.fill !== undefined, null, 20000).catch(() => {});
  const rows = [];
  let hasPf = true;
  for (const flow of ['real', 'cold', 'miss']) {
    for (const spec of specs) {
      const touch = !!ctxOptions(spec).hasTouch;
      for (const c of LAT) {
        for (let rep = 1; rep <= LAT9_REPS; rep++) {
          const { ctx, page } = await openPage(spec, `l7-${flow}-${sn(spec)}-${c.id}-${rep}`);
          try {
            await fresh(page);
            await g(page, () => window.__game.load('main'));
            await settle(page);
            if (!(await g(page, () => typeof window.__game.diagPrefetch === 'function'))) hasPf = false;
            await sleep(500); // 무대 들어오기(Worker 예열·무대 미리 진단) 끝
            const plan = await planOfL(page, c);
            if (flow === 'real') {
              const ok = await g(
                page,
                ({ plan, at }) => {
                  const ok = window.__game.setPlan(plan);
                  window.__game.select(null);
                  window.__game.goto(at);
                  window.scrollTo(0, 0);
                  return ok;
                },
                { plan, at: c.at },
              );
              if (!ok) throw new Error('setPlan 실패');
              await sleep(1000);
              await g(page, INSTR);
            } else {
              const ok = await g(
                page,
                ({ plan, at, src }) => {
                  const ok = window.__game.setPlan(plan);
                  window.__game.select(null);
                  window.__game.goto(at);
                  window.scrollTo(0, 0);
                  (0, eval)(src)();
                  return ok;
                },
                { plan, at: c.at, src: `(${INSTR.toString()})` },
              );
              if (!ok) throw new Error('setPlan 실패');
            }
            // 13단계 M8 (a-miss): 같은 작업 안에서 계획·박을 넣고 디바운스(150ms) 전에 element.click() — 미리 진단을 보내기 전이라 miss(11단계 K1 경로)
            if (flow === 'miss') {
              const ok = await g(
                page,
                ({ plan, at, src }) => {
                  const ok = window.__game.setPlan(plan);
                  window.__game.select(null);
                  window.__game.goto(at);
                  window.scrollTo(0, 0);
                  (0, eval)(src)();
                  document.querySelector('[data-testid=btn-step]').click();
                  return ok;
                },
                { plan, at: c.at, src: `(${INSTR.toString()})` },
              );
              if (!ok) throw new Error('setPlan 실패');
            } else await step(page, touch);
            await page.waitForSelector('[data-testid=fail-panel]', { timeout: 20000 });
            await waitTimed(page);
            const o = await readTimed(page);
            const lines = rep === 1 && spec === KBD_SPECS[0] ? await g(page, LINES) : null;
            const sx = await g(page, () => window.__game.diagStats?.() ?? null);
            o.raceWin = sx?.raceWin ?? null;
            rows.push({ flow, spec: sn(spec), id: c.id, rep, ...o, lines });
            await closePanel(page);
          } catch (e) {
            rows.push({ flow, spec: sn(spec), id: c.id, rep, err: String(e.message).split('\n')[0] });
          } finally {
            await closePage(ctx, page);
          }
        }
      }
    }
  }
  const judge = (flow, pass, warn) => {
    const rs = rows.filter((r) => r.flow === flow);
    const G = [];
    for (const spec of specs) for (const c of LAT) G.push({ sn: sn(spec), c, rs: rs.filter((r) => r.spec === sn(spec) && r.id === c.id && !r.err) });
    const mins = G.map((x) => ({ ...x, min: x.rs.length === LAT9_REPS ? Math.min(...x.rs.map((r) => r.fill ?? Infinity)) : Infinity }));
    const worst = Math.max(...mins.map((x) => x.min));
    const errs = rs.filter((r) => r.err);
    const pfs = {};
    for (const r of rs.filter((x) => !x.err)) pfs[r.pf ?? 'null'] = (pfs[r.pf ?? 'null'] ?? 0) + 1;
    const syncN = rs.filter((r) => !r.err && r.syncCalls === 0).length;
    const verdict = errs.length || worst >= warn ? 'FAIL' : worst >= pass ? 'WARN' : 'PASS';
    const over = rs.filter((r) => !r.err && (r.fill ?? Infinity) >= pass).length;
    const str = mins.map((x) => `${x.sn} ${x.c.id}: ${x.rs.map((r) => `${r.fill}ms(${r.pf ?? '-'})`).join('/')}`).join(' · ');
    return { verdict, worst, pfs, errs, n: rs.length, syncN, over, str, all: Math.max(...rs.filter((r) => !r.err).map((r) => r.fill ?? Infinity)) };
  };
  const real = judge('real', 300, 500);
  record(
    'P-10',
    "(12단계 L7 — 팀장 결정: 실제 흐름) 실패 패널 줄 채움 지연: 계획을 넣고(편집 — 미리 진단 시작) 실패 박 앞으로 간 뒤 1초 기다려 '한 박' → 원인·고칠 것 줄이 모두 채워진 때 — P-9 와 같은 13계획 × 1280×800·Pixel 7 × 새 문맥 3회, 사례별 3회 최솟값의 최댓값 < 300ms(300~500 WARN, 그 이상 FAIL), 미리 진단 사용(diagStats().pf)·주 스레드 진단(syncCalls)은 관측",
    specs.map(envLabel).join(' / '),
    hasPf ? real.verdict : 'FAIL',
    `${real.str}; 판정값(사례별 최솟값의 최댓값) ${real.worst}ms·전체 최댓값 ${real.all}ms(300ms 이상 ${real.over}/${real.n} 표본)·미리 진단 ${JSON.stringify(real.pfs)}·syncCalls 0 ${real.syncN}/${real.n}${hasPf ? '' : ' · __game.diagPrefetch 없음(12단계 이전 빌드) ✕'}${real.errs.length ? ' · 예외 ' + real.errs.map((r) => `${r.spec} ${r.id}:${r.err}`).join(' | ') : ''}`,
  );
  const cold = judge('cold', 500, 500);
  const miss = judge('miss', 500, 500);
  // (b) 같은 줄 — 동기 경로(1280, 주 스레드 diagnoseFailure)
  const ref = {};
  const same = [];
  {
    const { ctx, page } = await openPage(KBD_SPECS[0], 'l7-sync');
    try {
      await fresh(page);
      await g(page, () => window.__game.load('main'));
      await settle(page);
      await g(page, () => {
        window.__game.diagWorker?.(false);
        window.__game.diagPrefetch?.(false);
      });
      for (const c of LAT) {
        await setPlanL(page, c);
        await g(page, (at) => { window.__game.diagBudget(null); window.__game.select(null); window.__game.goto(at); }, c.at);
        await settle(page);
        await g(page, () => window.__game.diagStats?.(true));
        await page.click('[data-testid=btn-step]');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 20000 });
        const st = await g(page, () => window.__game.diagStats?.() ?? null);
        ref[c.id] = await g(page, LINES);
        const r1 = rows.find((r) => r.flow === 'real' && r.id === c.id && r.lines);
        const c1 = rows.find((r) => r.flow === 'cold' && r.id === c.id && r.lines);
        same.push({ id: c.id, sync: st?.syncCalls ?? null, pf: r1?.pf ?? null, ok: !!r1 && !!c1 && JSON.stringify(r1.lines) === JSON.stringify(ref[c.id]) && JSON.stringify(c1.lines) === JSON.stringify(ref[c.id]) && (st?.syncCalls ?? 0) >= 1 });
        await closePanel(page);
      }
    } catch (e) {
      same.push({ id: 'err', ok: false, err: String(e.message).split('\n')[0] });
    } finally {
      await closePage(ctx, page);
    }
  }
  const sameOk = same.length === LAT.length && same.every((x) => x.ok);
  // (c) 낡은 미리 진단 — 편집 연타·되감기
  const stale = { edits: [], rewinds: [], err: null };
  {
    const byF = {};
    for (const c of LAT) (byF[c.at] ??= []).push(c);
    const pairs = [];
    for (const xs of Object.values(byF)) for (let i = 0; i + 1 < xs.length && pairs.length < 4; i += 2) if (JSON.stringify(ref[xs[i].id]) !== JSON.stringify(ref[xs[i + 1].id])) pairs.push([xs[i], xs[i + 1]]);
    const { ctx, page } = await openPage(KBD_SPECS[0], 'l7-stale');
    try {
      await fresh(page);
      await g(page, () => window.__game.load('main'));
      await settle(page);
      await sleep(500);
      const read = async () => {
        await g(page, () => window.__game.diagStats?.(true));
        await page.click('[data-testid=btn-step]');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 20000 });
        const lines = await g(page, LINES);
        const st = await g(page, () => window.__game.diagStats?.() ?? null);
        await closePanel(page);
        return { lines, pf: st?.pf ?? null };
      };
      for (const [A, B] of pairs) {
        const pa = await planOfL(page, A);
        const pb = await planOfL(page, B);
        for (const d of [0, 400, 1200]) {
          await g(page, () => window.__game.diagBudget(null)); // 진단·미리 진단 캐시 비움(매번 새로 계산)
          await g(
            page,
            async ({ pa, pb, at }) => {
              const z = (ms) => new Promise((r) => setTimeout(r, ms));
              window.__game.setPlan(pa);
              await z(40);
              window.__game.setPlan(pb);
              await z(40);
              window.__game.setPlan(pa);
              await z(220);
              window.__game.setPlan(pb);
              window.__game.select(null);
              window.__game.goto(at);
            },
            { pa, pb, at: B.at },
          );
          await sleep(d);
          const r = await read();
          stale.edits.push({ A: A.id, B: B.id, d, pf: r.pf, ok: JSON.stringify(r.lines) === JSON.stringify(ref[B.id]) });
        }
      }
      for (const c of LAT.slice(0, 6)) {
        const p = await planOfL(page, c);
        await g(page, () => window.__game.diagBudget(null));
        await g(page, ({ p, at }) => { window.__game.setPlan(p); window.__game.select(null); window.__game.goto(at); }, { p, at: c.at });
        await sleep(170);
        await g(page, () => window.__game.goto(0));
        await sleep(60);
        await g(page, (at) => window.__game.goto(at), c.at);
        await sleep(700);
        const r = await read();
        stale.rewinds.push({ id: c.id, pf: r.pf, ok: JSON.stringify(r.lines) === JSON.stringify(ref[c.id]) });
      }
      stale.pf = await g(page, () => window.__game.diagPrefetch?.()?.stats ?? null);
    } catch (e) {
      stale.err = String(e.message).split('\n')[0];
    } finally {
      await closePage(ctx, page);
    }
    stale.pairs = pairs.map(([a, b]) => `${a.id}↔${b.id}`);
  }
  const staleOk = !stale.err && stale.edits.length === stale.pairs.length * 3 && stale.pairs.length >= 3 && stale.edits.every((x) => x.ok) && stale.rewinds.length === 6 && stale.rewinds.every((x) => x.ok);
  // (d) Worker 복구 — 답하지 않는 Worker
  const hang = { fills: [], info: null, err: null };
  {
    const c = LAT.find((x) => x.id === 'R237');
    const { ctx, page } = await openPage(KBD_SPECS[0], 'l7-hang');
    try {
      await page.route('**/diagWorker-*.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: 'self.onmessage = () => {};' }));
      await fresh(page);
      await g(page, () => window.__game.load('main'));
      await settle(page);
      await setPlanL(page, c);
      for (let k = 0; k < 3; k++) {
        await g(page, (at) => { window.__game.diagBudget(null); window.__game.select(null); window.__game.goto(at); }, c.at);
        await settle(page);
        await g(page, () => window.__game.diagStats?.(true));
        const t0 = Date.now();
        await page.click('[data-testid=btn-step]');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 20000 });
        const wall = Date.now() - t0;
        const st = await g(page, () => window.__game.diagStats?.() ?? null);
        hang.fills.push({ wall, worker: st?.worker ?? null, pf: st?.pf ?? null, same: JSON.stringify(await g(page, LINES)) === JSON.stringify(ref[c.id]) });
        await closePanel(page);
      }
      hang.info = await g(page, () => window.__game.diagWorker?.() ?? null);
    } catch (e) {
      hang.err = String(e.message).split('\n')[0];
    } finally {
      await closePage(ctx, page);
    }
  }
  // (e) 13단계 M3 미리 진단 기다림 경합: 미리 진단 Worker 만 무응답(prefetch 메시지를 받은 Worker 는 그 뒤 아무 답도 하지 않는 스크립트 — Worker 만든 순서와 무관,
  //     복구로 새로 만든 미리 진단 Worker 도 같음), 패널 Worker 정상 — 실제 흐름(편집 → 1초 → 한 박) 세 계획을 차례로: 패널마다 줄 채움 < 1.5초·(b) 동기 줄과 같음,
  //     경합(diagStats().raceWin)·Worker 상태 관측
  const race = { rows: [], info: null, err: null };
  for (const spec of specs) {
    const touch = !!ctxOptions(spec).hasTouch;
    const { ctx, page } = await openPage(spec, `l7-race-${sn(spec)}`);
    try {
      const STALL =
        "let __h = null, __stuck = false; Object.defineProperty(self, 'onmessage', { configurable: true, get() { return __h; }, set(fn) { __h = fn; } });" +
        " self.addEventListener('message', (e) => { if (e.data && e.data.type === 'prefetch') __stuck = true; if (!__stuck && __h) __h(e); });\n";
      await page.route('**/diagWorker-*.js', async (r) => {
        const res = await r.fetch();
        await r.fulfill({ status: 200, contentType: 'text/javascript', body: STALL + (await res.text()) });
      });
      await fresh(page);
      await g(page, () => window.__game.load('main'));
      await settle(page);
      await sleep(500);
      for (const id of ['R237', 'case174', 'R145'].filter((x) => LAT.some((c) => c.id === x))) {
        const c = LAT.find((x) => x.id === id);
        const plan = await planOfL(page, c);
        await g(page, ({ plan, at }) => { window.__game.setPlan(plan); window.__game.select(null); window.__game.goto(at); window.scrollTo(0, 0); }, { plan, at: c.at });
        await sleep(1000);
        await g(page, INSTR);
        await step(page, touch);
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 20000 });
        await waitTimed(page);
        const o = await readTimed(page);
        const sx = await g(page, () => window.__game.diagStats?.() ?? null);
        const lines = await g(page, LINES);
        race.rows.push({ spec: sn(spec), id, fill: o.fill, pf: o.pf, worker: o.worker, raceAt: sx?.raceAt == null ? null : Math.round(sx.raceAt), raceWin: sx?.raceWin ?? null, same: !!ref[id] && JSON.stringify(lines) === JSON.stringify(ref[id]) });
        await closePanel(page);
      }
      race.info = await g(page, () => window.__game.diagPrefetch?.() ?? null);
    } catch (e) {
      race.err = String(e.message).split('\n')[0];
    } finally {
      await closePage(ctx, page);
    }
  }
  const raceOk = !race.err && race.rows.length === specs.length * 3 && race.rows.every((x) => typeof x.fill === 'number' && x.fill < 1500 && x.same) && !!ref.R237;
  const hangOk =
    !hang.err && hang.fills.length === 3 && hang.fills[0].wall >= 4500 && hang.fills.slice(1).every((f) => f.wall < 1500 && f.worker === false) && hang.fills.every((f) => f.same) && !!ref.R237;
  const coldOk = cold.verdict === 'PASS' && miss.verdict === 'PASS';
  const wi = hang.info;
  record(
    'P-12',
    "(12단계 L7 — 팀장 결정 O-52, 13단계 M8) 미리 진단·Worker 복구: (a-wait) 차가운 흐름(계획을 넣고 실패 박 앞으로 가자마자 Playwright '한 박' — 왕복 사이 디바운스가 지나 미리 진단 계산 중 = 대개 wait)·(a-miss) 같은 evaluate 안에서 계획·박을 넣고 디바운스(150ms) 전에 element.click() '한 박'(미리 진단을 보내기 전 = miss, 11단계 K1 경로) 줄 채움 각각 사례별 3회 최솟값의 최댓값 < 500ms(그 이상 FAIL) — P-9 13계획 × 1280×800·Pixel 7, (b) 실제 흐름(미리 진단)·차가운 흐름·동기 경로 줄이 같음(13계획, 1280), (c) 편집 연타(A→B→A→B)·되감기 뒤 낡은 미리 진단이 패널을 채우지 않음(줄 = 지금 계획의 동기 줄), (d) 답하지 않는 Worker: 첫 패널만 기한(5초) 뒤 동기, 다음 두 패널은 기다리지 않음(< 1.5초·worker false)·같은 줄",
    specs.map(envLabel).join(' / '),
    hasPf && coldOk && sameOk && staleOk && hangOk ? 'PASS' : 'FAIL',
    `(a-wait) ${cold.str}; 판정값 ${cold.worst}ms·전체 최댓값 ${cold.all}ms(500ms 이상 ${cold.over}/${cold.n} 표본)·미리 진단 ${JSON.stringify(cold.pfs)}${cold.errs.length ? ' · 예외 ' + cold.errs.map((r) => `${r.spec} ${r.id}:${r.err}`).join(' | ') : ''}${cold.verdict === 'PASS' ? '' : ' ✕'}; ` +
      `(a-miss) ${miss.str}; 판정값 ${miss.worst}ms·전체 최댓값 ${miss.all}ms(500ms 이상 ${miss.over}/${miss.n} 표본)·미리 진단 ${JSON.stringify(miss.pfs)}${miss.errs.length ? ' · 예외 ' + miss.errs.map((r) => `${r.spec} ${r.id}:${r.err}`).join(' | ') : ''}${miss.verdict === 'PASS' ? '' : ' ✕'}; ` +
      `(b) 실제·차가운·동기 같은 줄 ${same.filter((x) => x.ok).length}/${LAT.length}(동기 경로 syncCalls ${[...new Set(same.map((x) => x.sync))].join('/')})${sameOk ? '' : ' ✕ ' + same.filter((x) => !x.ok).map((x) => x.id + (x.err ? `:${x.err}` : '')).join(',')}; ` +
      `(c) 편집 연타 ${stale.pairs?.join('·')} × 0/400/1200ms → 지금 계획 줄 ${stale.edits.filter((x) => x.ok).length}/${stale.edits.length}(미리 진단 ${JSON.stringify(stale.edits.reduce((m, x) => ((m[x.pf] = (m[x.pf] ?? 0) + 1), m), {}))}), 되감기(170ms 계산 중 0박 → 실패 박 앞 → 700ms) ${stale.rewinds.filter((x) => x.ok).length}/${stale.rewinds.length}(${stale.rewinds.map((x) => `${x.id} ${x.pf}`).join('·')}), 누적 취소 ${stale.pf?.canceled ?? '-'}·버린 응답 ${stale.pf?.dropped ?? '-'}·키 어긋남 ${stale.pf?.mismatches ?? '-'}${stale.err ? ' · 예외 ' + stale.err : ''}${staleOk ? '' : ' ✕'}; ` +
      `(d) 답하지 않는 Worker R237 패널 ${hang.fills.map((f) => `${f.wall}ms·worker ${f.worker}·pf ${f.pf}${f.same ? '' : '·줄 다름'}`).join(' / ')} · Worker ${wi ? `${wi.health ?? '-'}/${wi.prefetch?.health ?? '-'} timeouts ${wi.timeouts}/${wi.prefetch?.timeouts ?? '-'} probes ${wi.probes ?? '-'}/${wi.prefetch?.probes ?? '-'}` : '-'}${hang.err ? ' · 예외 ' + hang.err : ''}${hangOk ? '' : ' ✕'}` +
      `${hasPf ? '' : ' · __game.diagPrefetch 없음(12단계 이전 빌드) ✕'}`,
  );
  // 13단계 M3: 미리 진단 기다림 경합(미리 진단 Worker 만 무응답 — 패널 Worker 정상)
  const fillMax = race.rows.length ? Math.max(...race.rows.map((x) => (typeof x.fill === 'number' ? x.fill : Infinity))) : null;
  record(
    'P-13',
    "(13단계 M3 — 미리 진단 기다림 경합) 미리 진단 Worker 만 무응답(그 Worker 스크립트 앞에 'prefetch 를 받으면 그 뒤 모든 메시지를 무시' 코드 — 패널 Worker 정상): 새 문맥에서 실제 흐름(편집 → 1초 → 한 박) 세 계획 R237·case174·R145 를 차례로 — 패널마다 줄 채움 < 1.5초·P-12 (b) 동기 줄과 같음(12단계 코드는 첫 패널이 기다림 5초 기한까지). 경합 시각·이긴 쪽·멈춤 복구는 관측",
    specs.map(envLabel).join(' / '),
    raceOk ? 'PASS' : 'FAIL',
    `${race.rows.map((x) => `${x.spec} ${x.id} ${x.fill}ms·pf ${x.pf}·경합 ${x.raceAt ?? '-'}ms→${x.raceWin ?? '-'}${x.same ? '' : '·줄 다름 ✕'}`).join(' / ')} · 최댓값 ${fillMax}ms(기준 < 1500ms) · 누적 경합 ${race.info?.stats?.races ?? '-'}·멈춤 복구 ${race.info?.worker?.stalls ?? '-'}${race.err ? ' · 예외 ' + race.err : ''}${!ref.R237 ? ' · 동기 줄 없음(P-12 (b) 실패) ✕' : ''}${raceOk ? '' : ' ✕'}`,
  );
  // 14단계 N3: P-14 (a) 패널 Worker 만 무응답 + miss(대칭 경합), (b) 미리 진단 Worker 멈춤 판정·복구 직후 경합 기한 0
  const STALL_ON = (type) =>
    "let __h = null, __stuck = false; Object.defineProperty(self, 'onmessage', { configurable: true, get() { return __h; }, set(fn) { __h = fn; } });" +
    ` self.addEventListener('message', (e) => { if (e.data && e.data.type === '${type}') __stuck = true; if (!__stuck && __h) __h(e); });\n`;
  const routeStall = (page, type) =>
    page.route('**/diagWorker-*.js', async (r) => {
      const res = await r.fetch();
      await r.fulfill({ status: 200, contentType: 'text/javascript', body: STALL_ON(type) + (await res.text()) });
    });
  const sym = { a: [], b: [], err: [] };
  const missPanel = async (page, c) => {
    const plan = await planOfL(page, c);
    await g(
      page,
      ({ plan, at, src }) => {
        window.__game.setPlan(plan);
        window.__game.select(null);
        window.__game.goto(at);
        window.scrollTo(0, 0);
        (0, eval)(src)();
        document.querySelector('[data-testid=btn-step]').click();
      },
      { plan, at: c.at, src: `(${INSTR.toString()})` },
    );
  };
  const readSym = async (page, id, extra) => {
    await page.waitForSelector('[data-testid=fail-panel]', { timeout: 20000 });
    await waitTimed(page);
    const o = await readTimed(page);
    const sx = await g(page, () => window.__game.diagStats?.() ?? null);
    const lines = await g(page, LINES);
    await closePanel(page);
    return { id, ...extra, fill: o.fill, pf: o.pf, raceFrom: sx?.raceFrom ?? null, raceLimit: sx?.raceLimit ?? null, raceAt: sx?.raceAt == null ? null : Math.round(sx.raceAt), raceWin: sx?.raceWin ?? null, same: !!ref[id] && JSON.stringify(lines) === JSON.stringify(ref[id]) };
  };
  for (const spec of specs) {
    const touch = !!ctxOptions(spec).hasTouch;
    // (a) 패널 Worker 만 무응답 + miss
    {
      const { ctx, page } = await openPage(spec, `l7-sym-a-${sn(spec)}`);
      try {
        await routeStall(page, 'warm');
        await fresh(page);
        await g(page, () => window.__game.load('main'));
        await settle(page);
        await sleep(500);
        const c0 = LAT.find((x) => x.id === 'R237');
        await missPanel(page, c0);
        sym.a.push(await readSym(page, 'R237', { spec: sn(spec), when: '멈춤 판정 전' }));
        // 패널 Worker 멈춤 판정(보낸 지 5초 — 빚진 답)·복구(ping 에 답함)까지
        await waitGame(page, () => { const w = window.__game.diagWorker?.(); return !!w && w.stalls >= 1 && w.health === 'ready'; }, null, 12000).catch(() => {});
        for (const id of ['case174', 'R145'].filter((x) => LAT.some((c) => c.id === x))) {
          await missPanel(page, LAT.find((x) => x.id === id));
          sym.a.push(await readSym(page, id, { spec: sn(spec), when: '멈춤 판정 뒤' }));
        }
      } catch (e) {
        sym.err.push(`(a) ${sn(spec)}: ${String(e.message).split('\n')[0]}`);
      } finally {
        await closePage(ctx, page);
      }
    }
    // (b) 미리 진단 Worker 멈춤 판정·복구 직후 경합 기한
    {
      const { ctx, page } = await openPage(spec, `l7-sym-b-${sn(spec)}`);
      try {
        await routeStall(page, 'prefetch');
        await fresh(page);
        await g(page, () => window.__game.load('main'));
        await settle(page);
        await sleep(500);
        const c0 = LAT.find((x) => x.id === 'R237');
        const p0 = await planOfL(page, c0);
        await g(page, ({ plan, at }) => { window.__game.setPlan(plan); window.__game.select(null); window.__game.goto(at); window.scrollTo(0, 0); }, { plan: p0, at: c0.at });
        await sleep(1000);
        await g(page, INSTR);
        await step(page, touch);
        sym.b.push(await readSym(page, 'R237', { spec: sn(spec), when: '멈춤 판정 전' }));
        // 미리 진단 Worker 멈춤 판정·복구(pong)·다시 보낸 미리 진단까지
        await waitGame(page, () => { const x = window.__game.diagPrefetch?.(); return !!x && x.worker.stalls >= 1 && x.worker.health === 'ready' && x.state === 'pending'; }, null, 12000).catch(() => {});
        const c1 = LAT.find((x) => x.id === 'case174');
        const p1 = await planOfL(page, c1);
        await g(page, ({ plan, at }) => { window.__game.setPlan(plan); window.__game.select(null); window.__game.goto(at); window.scrollTo(0, 0); }, { plan: p1, at: c1.at });
        await sleep(200);
        await g(page, INSTR);
        await step(page, touch);
        sym.b.push(await readSym(page, 'case174', { spec: sn(spec), when: '멈춤 복구 직후' }));
      } catch (e) {
        sym.err.push(`(b) ${sn(spec)}: ${String(e.message).split('\n')[0]}`);
      } finally {
        await closePage(ctx, page);
      }
    }
  }
  const okFill = (x) => typeof x.fill === 'number' && x.fill < 1500 && x.same;
  const symA = sym.a.length === specs.length * 3 && sym.a.every(okFill) && sym.a.filter((x) => x.when === '멈춤 판정 전').every((x) => x.raceFrom === 'miss');
  const symB = sym.b.length === specs.length * 2 && sym.b.every(okFill) && sym.b.filter((x) => x.when === '멈춤 복구 직후').every((x) => x.raceLimit === 0 && typeof x.raceAt === 'number' && x.raceAt < 100);
  const symOk = !sym.err.length && symA && symB && !!ref.R237;
  const slow = [...sym.a, ...sym.b].filter((x) => typeof x.fill === 'number' && x.fill >= 600 && x.when !== '멈춤 판정 전');
  const fmtSym = (x) => `${x.spec} ${x.id}(${x.when}) ${x.fill}ms·pf ${x.pf}·${x.raceFrom ?? '-'}/기한 ${x.raceLimit ?? '-'}·경합 ${x.raceAt ?? '-'}ms→${x.raceWin ?? '-'}${x.same ? '' : '·줄 다름 ✕'}`;
  record(
    'P-14',
    "(14단계 N3 — 대칭 경합·멈춤 판정 뒤 기한 0) (a) 패널 Worker 만 무응답(그 Worker 스크립트 앞에 'warm 을 받으면 그 뒤 모든 메시지를 무시' 코드 — 미리 진단 Worker 정상)·miss(디바운스 전 element.click()): 첫 패널 줄 채움 < 1.5초(패널 Worker 요청을 보낸 지 1초 뒤 미리 진단 Worker 에도 — raceFrom miss), 패널 Worker 멈춤 판정·복구 뒤 miss 두 패널 각 < 1.5초(기한 0), (b) 미리 진단 Worker 만 무응답(P-13 코드)·멈춤 판정·복구로 다시 보낸 미리 진단 직후(넣고 200ms 뒤 한 박) 패널: 경합 기한 0(raceLimit 0·raceAt < 100ms)·줄 채움 < 1.5초 — 줄은 모두 P-12 (b) 동기 줄과 같음. 600ms 이상(멈춤 판정 뒤)은 관측",
    specs.map(envLabel).join(' / '),
    symOk ? 'PASS' : 'FAIL',
    `(a) ${sym.a.map(fmtSym).join(' / ')}; (b) ${sym.b.map(fmtSym).join(' / ')}` +
      `${slow.length ? ` · 멈춤 판정 뒤 600ms 이상 ${slow.length}(${slow.map((x) => `${x.spec} ${x.id} ${x.fill}ms`).join(', ')})` : ' · 멈춤 판정 뒤 모두 < 600ms'}` +
      `${sym.err.length ? ' · 예외 ' + sym.err.join(' | ') : ''}${!ref.R237 ? ' · 동기 줄 없음(P-12 (b) 실패) ✕' : ''}${symOk ? '' : ' ✕'}`,
  );
}

/**
 * O-16 (7단계 E3-9) — Pixel 7 세로. 실패 패널 줄 순서 = 첫 '고칠 것' → 원인들 → 나머지 고칠 것(DOM·읽기·Tab 순서 같음).
 * 세 계획(빈 계획 20박 MISSED_BUS · T1 20박 · O-12 원 재현 44박)에서 패널을 띄운 직후(스크롤하지 않음):
 *  첫 .diag 가 .fix.lead, 패널(.fail-card, 안에서 스크롤)의 scrollTop 0, 박 번호가 있는 첫 고칠 것의 [N박 보기] 버튼이
 *  패널 사각형·뷰포트 안이고 그 가운데 점의 elementFromPoint 가 그 버튼(덮인 것 없음), 첫 고칠 것 줄 글자도 패널 보이는 칸 안.
 *  빈 계획의 첫 고칠 것은 박이 없는 일반 처방이라 [N박 보기]가 없다 — 박이 있는 첫 고칠 것(20박)의 버튼으로 본다.
 */
async function scenarioPanelFit() {
  console.log('\n[O-16] 실패 패널 첫 고칠 것이 스크롤 없이 보이는가 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'panelfit');
  const rows = [];
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    const CASES = [
      { id: '빈 계획', set: () => g(page, () => window.__game.setPlan({ levelId: 'main', entries: [] })), at: 19, beat: 20, btn: 'diag-go-20' },
      { id: 'T1', set: () => editA(page, MAKNAE_SETUP7, wrongLinkItems({ r: 1, c: 0 }, 'jawFan')), at: 19, beat: 20, btn: 'diag-go-3' },
      {
        id: 'O-12 원 재현',
        set: () => editA(page, LATE_DUL_REMOVE, [[30, 'dul', { type: 'stop', wheel: 'tailWheel' }], [32, 'dul', { type: 'start', wheel: 'tailWheel' }], ...LATE_DUL_ADD]),
        at: 43,
        beat: 44,
        btn: 'diag-go-30',
      },
    ];
    for (const c of CASES) {
      await c.set();
      await stepToPanel(page, c.at);
      const m = await g(page, () => {
        const p = document.querySelector('[data-testid=fail-panel]');
        const pr = p.getBoundingClientRect();
        const vis = { top: Math.max(pr.top, 0), bottom: Math.min(pr.bottom, innerHeight) };
        const list = [...p.querySelectorAll('.diag')];
        const lead = p.querySelector('.diag.fix.lead');
        const btn = p.querySelector('.diag.fix [data-testid^=diag-go-]');
        const br = btn?.getBoundingClientRect();
        const lr = lead?.getBoundingClientRect();
        const hit = br ? document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2) : null;
        const scrolls = [];
        for (let e = btn; e && e !== document.documentElement; e = e.parentElement) if (e.scrollTop) scrolls.push(`${e.getAttribute('data-testid') || e.className}:${e.scrollTop}`);
        return {
          order: list.map((li) => `${li.classList.contains('fix') ? 'F' : 'C'}${li.classList.contains('lead') ? '*' : ''}${li.querySelector('[data-testid^=diag-go-]')?.getAttribute('data-testid')?.replace('diag-go-', '') ?? ''}`).join(' '),
          firstLead: !!lead && list[0] === lead,
          leadHasBtn: !!lead?.querySelector('[data-testid^=diag-go-]'),
          btn: btn?.getAttribute('data-testid') ?? null,
          btnBox: br ? `${Math.round(br.top)}~${Math.round(br.bottom)}` : '-',
          panelBox: `${Math.round(pr.top)}~${Math.round(pr.bottom)}`,
          leadBox: lr ? `${Math.round(lr.top)}~${Math.round(lr.bottom)}` : '-',
          btnIn: !!br && br.top >= vis.top - 0.5 && br.bottom <= vis.bottom + 0.5,
          leadIn: !!lr && lr.top >= vis.top - 0.5 && lr.bottom <= vis.bottom + 0.5,
          hitOk: !!hit && (hit === btn || btn.contains(hit)),
          scrollTop: p.scrollTop,
          scrollH: p.scrollHeight,
          clientH: p.clientHeight,
          scrolls,
          beat: window.__game.beat(),
        };
      });
      await closePanel(page);
      const ok = m.beat === c.beat && m.firstLead && m.btn === c.btn && m.btnIn && m.leadIn && m.hitOk && m.scrollTop === 0 && m.scrolls.length === 0;
      rows.push({ c, m, ok });
    }
  } catch (e) {
    rows.push({ c: { id: '예외' }, ok: false, err: String(e.message).split('\n')[0] });
  } finally {
    await closePage(ctx, page);
  }
  record(
    'O-16',
    '(7단계 E3-9) Pixel 7 실패 패널: 첫 고칠 것이 맨 앞(.fix.lead), 그 줄과 박이 있는 첫 고칠 것의 [N박 보기]가 패널 스크롤 없이 보임(빈 계획 20박·T1·O-12 44박)',
    env,
    rows.length === 3 && rows.every((r) => r.ok) ? 'PASS' : 'FAIL',
    rows
      .map((r) =>
        r.err
          ? `예외 ${r.err}`
          : `${r.c.id}(${r.m.beat}박): 줄 순서 [${r.m.order}](* = lead), 첫 줄 lead ${r.m.firstLead}, 첫 고칠 것 버튼 ${r.m.leadHasBtn ? '있음' : '없음(박 없는 처방)'} → 박 있는 첫 고칠 것 [${(r.m.btn ?? '-').replace('diag-go-', '')}박 보기] y ${r.m.btnBox}(패널 ${r.m.panelBox}, 안 ${r.m.btnIn}, 가운데 점 적중 ${r.m.hitOk}), 첫 고칠 것 줄 y ${r.m.leadBox}(안 ${r.m.leadIn}), 패널 scrollTop ${r.m.scrollTop}(내용 ${r.m.scrollH}/${r.m.clientH}px)${r.m.scrolls.length ? `, 스크롤된 조상 ${r.m.scrolls.join(',')}` : ''}${r.ok ? '' : ' ✕'}`,
      )
      .join(' / '),
  );
}

// ───────────────────────────── 8단계 G1~G7: 침입 장치·사전 설치 역할·잔여 원인·위상 시험·의심 반사실·다른 부위 ─────────────────────────────

/** 엔진 보고서로 그 역할 부위 큐가 from 박 뒤 upto 박까지 처음 실패한 박(사전 설치 역할은 from = 0) — 화면·blame.ts 와 따로 셈 */
const roleCueFrom = (page, roleId, from, upto) =>
  g(
    page,
    ({ roleId, from, upto }) => {
      for (let n = from + 1; n <= upto; n++) {
        const bad = window.__game.report(n)?.cueChecks.find((c) => c.roleId === roleId && !c.ok);
        if (bad) return { H: 0, failAt: n, kind: bad.kind };
      }
      return { H: 0, failAt: null, kind: null };
    },
    { roleId, from, upto },
  );

/** 저장 해법 solId 를 고친 계획을 훅으로 넣는다(editA 와 같은 편집 — 리허설 2 등 다른 레벨에도) */
const editSol = (page, solId, remove, add) =>
  g(
    page,
    ({ solId, remove, add }) => {
      const p = window.__game.solutions().find((s) => s.id === solId).plan;
      p.entries = p.entries.filter((e) => !remove.some(([b, a]) => e.beat === b && e.actor === a));
      p.entries.push(...add.map(([beat, actor, action]) => ({ beat, actor, action })));
      return { ok: window.__game.setPlan(p), n: p.entries.length };
    },
    { solId, remove, add },
  );

/** 지금 계획을 끝까지 판정한 요약 + upto 박까지의 실패 수·upto 박 끝 의심(의심 반사실 '빼면 F박까지 의심 N < 한도' 대조용) */
const outcomeUpto = (page, upto) =>
  g(
    page,
    (upto) => {
      const o = window.__game.outcome();
      let fails = 0;
      for (let n = 1; n <= upto; n++) fails += window.__game.report(n)?.failures.length ?? 0;
      const f0 = o.failures[0];
      return {
        success: o.success,
        susp: o.suspicionFinal,
        first: f0 ? `${f0.beat}박 ${f0.reason}${f0.roleId ? ` ${f0.roleId}` : ''}` : '-',
        failsUpto: fails,
        suspAt: window.__game.report(upto)?.suspicionAfter ?? null,
        // 11단계 K6: 배우별 퇴장 박·탑승
        exitBeats: o.exitBeats,
        boarded: o.boarded,
        // 11단계 보완 K7′: 인사 횟수(R185 — 처방이 살린 장치 행동이 인사를 가림)
        bowCount: o.bowCount,
        earlyBows: o.earlyBows,
      };
    },
    upto,
  );

const A8 = {
  tune: (wheel, period, phase) => ({ type: 'tune', wheel, period, phase }),
  stop: (wheel) => ({ type: 'stop', wheel }),
  start: (wheel) => ({ type: 'start', wheel }),
  install: (tool, r, c) => ({ type: 'install', tool, cell: { r, c } }),
  latch: { type: 'attach', tool: 'bowLatch', source: 'curtainCue', actuator: 'headHinge' },
};
/** 8단계 계획(tests/fixtures/blamePlans.ts 의 I5·U1·O3·U6·X1·T1P1·R2a 와 같은 항목 — .mjs 는 TS 고정물을 읽지 않으므로 여기 다시 적는다. U8 은 diagnose.test.ts 의 G5 (2) 사례) */
const PLANS8 = {
  I5: { sol: 'main-A', remove: [], add: [[10, 'dul', A8.install('tailFan', 2, 4)]] },
  U1: { sol: 'main-A', remove: [], add: [[40, 'mat', A8.install('umbrella', 1, 2)]] },
  O3: { sol: 'main-A', remove: [], add: [[20, 'dul', A8.stop('tailWheel')], [22, 'dul', A8.tune('tailWheel', 4, 1)]] },
  U6: { sol: 'main-A', remove: [[9, 'mat']], add: [[9, 'mat', A8.install('umbrella', 1, 2)], [12, 'mat', A8.latch]] },
  U8: { sol: 'main-A', remove: [[9, 'mat']], add: [[9, 'mat', A8.install('umbrella', 2, 0)], [12, 'mat', A8.latch]] },
  X1: { sol: 'main-A', remove: LATE_DUL_REMOVE, add: [[30, 'dul', A8.stop('tailWheel')], [32, 'dul', A8.start('tailWheel')], ...LATE_DUL_ADD, [40, 'mat', A8.stop('wingWheel')]] },
  T1P1: { sol: 'main-A', remove: MAKNAE_SETUP7, add: wrongLinkItems({ r: 1, c: 0 }, 'jawFan').map((it) => (it[0] === 5 ? [5, 'maknae', A8.tune('jawWheel', 4, 1)] : it)) },
  R2a: { sol: 'reh2-A', remove: [], add: [[2, 'maknae', A8.stop('jawWheel')]] },
  // 8단계 보완(처방 따라하기 검증의 막는 결함 B1·B2, 개선 I-c — tests/fixtures/blamePlans.ts 의 B1_PHASE·B2_NOSTART·B2_REH1·IC 와 같은 항목)
  B1_PHASE: { sol: 'main-B', remove: [[2, 'dul']], add: [[2, 'dul', A8.tune('tailWheel', 4, 3)]] }, // M-main-81068
  B2_NOSTART: { sol: 'main-A', remove: [[8, 'dul']], add: [] }, // M-main-81037
  B2_REH1: { sol: 'reh1-A', remove: [[3, 'maknae']], add: [[3, 'maknae', A8.tune('jawWheel', 4, 3)], [6, 'maknae', A8.stop('jawWheel')]] }, // M-r1-82014
  FZ: { sol: 'main-frozen-jaw', remove: [], add: [] },
  IC: { sol: 'main-B', remove: [], add: [[12, 'dul', { type: 'shift', actuator: 'tailFan', cell: { r: 0, c: 4 } }], [21, 'mat', A8.stop('jawWheel')]] }, // M-main-81012
};
/** 계획 변형: base 의 remove 에 [박, 배우] 를 더 뺌(해법 자체의 항목을 빼는 옛 처방 대조용) */
const dropSol = (base, more) => ({ sol: base.sol, remove: [...base.remove, ...more], add: base.add });
/** 계획 변형: base 의 add 에서 [박, 배우] 를 빼고(drop) 더함(plus) — remove 는 base 그대로 */
const vary = (base, drop = [], plus = []) =>
  base.full
    ? // 12단계: 항목 전체 계획(말뭉치) — drop 과 plus 의 같은 (박, 배우) 항목을 빼고 plus 를 더함
      {
        full: {
          levelId: base.full.levelId,
          entries: [
            ...base.full.entries.filter((e) => !drop.some(([db, da]) => db === e.beat && da === e.actor) && !plus.some(([pb, pa]) => pb === e.beat && pa === e.actor)),
            ...plus.map(([beat, actor, action]) => ({ beat, actor, action })),
          ],
        },
      }
    : {
        sol: base.sol,
        remove: base.remove,
        add: [...base.add.filter(([b, a]) => !drop.some(([db, da]) => db === b && da === a)), ...plus],
      };
/** 9단계 계획(tests/fixtures/blamePlans.ts 의 HANDOVER9 WP_A_WING1·PHASEFIXAT PF_A_WING0·B1_PHASE R144·HOLD_MOVED R1b·LATENCY9 case24(= R24) 와 같은 항목,
 *  wingphase 'B + 7박 막내 날개 4·3'·꼬리 D1 은 src/ui/diagnose.test.ts 9단계 사례와 같은 항목 — .mjs 는 TS 고정물을 읽지 않으므로 여기 다시 적는다) */
const TAIL_NAIL = (actuator) => ({ type: 'attach', tool: 'tailNail', source: 'tailWheel', actuator });
const PLANS9 = {
  WP_A_WING1: { sol: 'main-A', remove: [[5, 'mat']], add: [[5, 'mat', A8.tune('wingWheel', 4, 1)]] },
  WP_B_W7: { sol: 'main-B', remove: [], add: [[7, 'maknae', A8.tune('wingWheel', 4, 3)]] },
  PF_A_WING0: { sol: 'main-A', remove: [[5, 'mat']], add: [[5, 'mat', A8.tune('wingWheel', 4, 0)]] },
  TAIL_D1: {
    sol: 'main-A',
    remove: [[2, 'dul'], [6, 'dul'], [8, 'dul']],
    add: [[6, 'dul', A8.install('tailFan', 1, 2)], [8, 'dul', TAIL_NAIL('tailFan')], [10, 'dul', A8.tune('tailWheel', 4, 0)], [12, 'dul', A8.start('tailWheel')]],
  },
  R144: {
    sol: 'main-B',
    remove: [],
    add: [[6, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'tailFan' }], [7, 'maknae', A8.tune('wingWheel', 4, 3)], [13, 'mat', A8.tune('jawWheel', 4, 1)]],
  },
  R1b: { sol: 'reh1-A', remove: [[9, 'maknae']], add: [[9, 'maknae', A8.tune('jawWheel', 2, 0)], [10, 'maknae', WALK_OUT]] },
  R24: { sol: 'main-B', remove: [], add: [[12, 'mat', A8.tune('wingWheel', 4, 1)], [17, 'dul', A8.install('tailArm', 0, 3)]] },
  // 10단계: (3) 일반 갈래 대표(tests/fixtures/blamePlans.ts R155_ITEMS — 검토관 case155)
  R155: { sol: 'main-B', remove: [], add: [[7, 'maknae', A8.tune('wingWheel', 4, 3)], [29, 'mat', A8.tune('jawWheel', 4, 1)]] },
  // 9단계 보완(처방 따라하기 막는 결함 R211 — tests/fixtures/blamePlans.ts R211_ITEMS 와 같은 항목)
  R211: { sol: 'main-A', remove: [], add: [[6, 'maknae', A8.tune('wingWheel', 2, 0)], [33, 'mat', A8.tune('wingWheel', 4, 2)]] },
};
/** 교대 실패 처방 머리(MISSED_BUS) */
const HO9 = (holder, part) => `${holder}: ${part} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — `;
/** 9단계 H3 이전 교대 실패 일반 문구(계산된 편집이 있으면 없어야 함) */
const GENERAL_HO = /장치 자리를 확인 — 목표 윤곽과 겹치게|장치 레일/;
const INTRUDER_HEAD = (part) => `${part} 창에 다른 장치 그림자가 들면 ${part} 큐가 어긋남 — `;
const RESIDUAL = (r, part) => ` (이것만 고치면 ${r}박(●) ${part} 큐에서 다시 어긋남 — 고친 뒤 다시 진행해 확인)`;
/** 11단계 K3 동반 꼬리 단서(diagnose.ts coChangeText) — 동반 실패의 원래 처방이 이 편집과 함께 성립하는지 예산 안에서 확인하지 못하거나 무너지면 */
const K3_CAVEAT = (F, what) => ` (같은 박(${F}박) ${what}의 처방이 바뀔 수 있음 — 고친 뒤 다시 진행해 확인)`;
/** 동반 꼬리 '따로 고침'(10단계 J4) — 동반 항목의 처방과 이 편집을 함께 적용해 목표가 이뤄진다고 예산 안에서 확인했을 때만(11단계 K3). 12단계 예산 64 에서는 R24·R80 이 이 꼴 */
const K3_SEPARATE = (F, what, eun = '은') => ` (같은 박(${F}박) ${what}${eun} 이 패널의 다른 항목 — 따로 고침)`;
/** 12단계 L8 (a): 다른 부위 줄의 빼기 지목 표지(계산된 줄 — 이 행동을 빼면 그 부위 큐가 통과) */
const L8_MARK = '(이 행동을 빼면 통과 — 다시 계산해 확인)';
/** 13단계 M4 인사 꼬리(계산한 인사 수) — 이른 인사 수가 그대로면 창 안 인사만, 바뀌면 둘 다 */
const M4_BOW = (n, early) => (early === undefined ? ` (그러면 인사가 ${n}회가 됨 — 계산해 봄)` : ` (그러면 인사 ${n}회·이른 인사 ${early}회가 됨 — 계산해 봄)`);
/** 13단계 M2 승격 줄 '제자리' 꼬리 */
const M2_STAYS = (F, what) => ` (이것만 고치면 ${F}박 ${what} 그대로 남음 — 그다음 고칠 것 참고)`;
/** 13단계 M4 인사 꼬리 꼴(어느 줄에 붙었는지 셈) */
const M4_TAIL_RE = /\((그러면 인사[^()]*회가 됨 — 계산해 봄|그러면 \d+박부터 머리 움직임이 달라짐 — 인사는 끝까지 진행해 확인|인사[^()]*확인하지 못함)\)/;

/**
 * N-11·N-12·N-8e·N-13 (8단계 G1~G6 — 7단계 완결성 검토관 결함, 팀장 결정) — Pixel 7.
 *  N-11 G1 침입 장치(D 밖 장치가 부위 창을 가림)·G3 잔여 원인
 *    I5 = A + 둘째 10박 꼬리 부채 설치(3레일·5열, 연결 안 함): 19박 꼬리 교대 성공, 부채 그림자가 꼬리 창에 들어 21박(●)부터 꼬리 큐 실패(F = 21),
 *         첫 실패 45박 POST_EXIT_CUE(잠금 뒤 첫 꼬리 필수 박). 7단계 지목 '8박 둘째 꼬리 바퀴 가동'(틀림) → 8단계 첫 고칠 것 '10박 꼬리 부채 설치를 빼거나 …'
 *    U1 = A + 맏이 40박 큰 우산 설치(통로 2레일·3열): 턱 F = 44(첫 실패 44박), 꼬리 41·날개 42 도 같은 설치로 실패 → 첫 고칠 것 40박 맏이,
 *         '다른 부위도' 줄 없음(G6 같은 행동이면 줄을 넣지 않음 — UI 진단 해석 1)
 *    O3 = A + 둘째 20박 꼬리 바퀴 정지 + 22박 주기 4·위상 1: F = 21 → 20박 정지 지목, 처방 끝 잔여 '(이것만 고치면 23박(●) 꼬리 큐에서 다시 어긋남 …)'
 *         — 20박만 뺀 계획을 다시 계산하면 23박 꼬리 큐 실패(잔여 박과 같음), 20·22박을 함께 빼면 성공
 *  N-12 G5 의심 반사실·G6 다른 부위
 *    U6 = A − 맏이 9박 인사 래치 + 9박 큰 우산(통로) + 12박 래치(SPEC '광원 가리기'의 반대 전략): 32박 SUSPICION.
 *         G5 순서 (1) 교대 뒤 역할 큐 culprit 이 먼저 — 꼬리 큐 culprit = 9박 우산 설치(침입 장치, G1) → 첫 고칠 것 '9박 큰 우산 설치를 빼거나 …'[9박 보기](7단계 [5박 보기])
 *    U8 = U6 에서 우산만 3레일·1열(diagnose.test.ts 의 G5 (2) 사례): 꼬리 큐 실패가 없어 (2) 의심 반사실 culprit — 원인 '9박 맏이: … — 이 행동을 빼면 32박까지 의심 8 < 100(다시 계산해 확인)'
 *         — 9박 설치를 뺀 계획을 다시 계산해 32박까지 실패 0·32박 의심 8 인지 대조
 *    X1 = O-12 원 재현 + 맏이 40박 날개 바퀴 정지: 44박 꼬리 패널(30박 정지 지목 그대로) + '다른 부위도 어긋남: 날개 42박(●)부터 — 40박 맏이: 날개 바퀴 정지'[40박 보기] → 맏이·40
 *         — 꼬리 처방(30·32박 빼기)만 따르면 46박 날개 실패, 40박까지 빼면 성공
 *  N-8e G4 위상 시험: T1P1 = T1 에서 5박 턱 바퀴 위상만 1(집게는 해법 A 자리 2레일·1열). 3박 못을 집게로 옮겨 걸어도 8박 교대 실패(0.13/0.94 — q3 는 맞음 = 박자 문제)
 *         → 첫 고칠 것 '…(빨래집게(2레일·1열))는 자리는 맞음 — 3박 못을 그 장치로 옮겨 걸고 턱 바퀴 위상을 0으로 조정(교대 전 빈 박)', '지금 자리로는 맞지 않음' 없음.
 *         처방대로(3박 못 → 집게, 7박 막내 턱 바퀴 주기 4·위상 0) 고친 계획은 8박 교대 성공·끝까지 성공
 *  N-13 G2 사전 설치 역할: R2a = 리허설 2 해법 + 막내 2박 턱 바퀴 정지. 턱은 교대 없이 처음부터 장치가 맡음(H = 0) → 첫 실패 8박 POST_EXIT_CUE,
 *         4박(●)부터 턱 큐 실패. 첫 고칠 것 [2박 보기] → 막내·2, 원인 '처음부터 장치가 맡은 턱(교대 없음) — 4박(●) 턱 큐부터 어긋남', '0박' 문구 없음
 *  N-14 8단계 보완(처방 따라하기 검증 — 막는 결함 B1·B2 수정, 개선 I-c). 계획은 tests/fixtures/blamePlans.ts 의 B1_PHASE·B2_NOSTART·B2_REH1·IC 와 같은 항목:
 *    B1_PHASE(M-main-81068) = 해법 B 의 둘째 2박 꼬리 바퀴 조정 4·0 → 4·3: 꼬리 캠 c = (n + 3) mod 4 로 매 박 자세가 어긋나 32박 의심 100.
 *         옛 처방 '4박 꼬리 부채 설치를 빼거나 …'는 따르면 32박까지 실패는 없어지지만 15박 꼬리 교대 장치가 없어져 35박 MISSED_BUS(교대 보존 검사에 걸림).
 *         새 첫 고칠 것 '2박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 3) — 15박 꼬리 교대도 성립'[2박 보기] → 둘째·2. 따르면 = 해법 B → 성공, 32박 의심 12(원인 줄 '의심 12 < 100').
 *    B2_NOSTART(M-main-81037) = A − 둘째 8박 꼬리 바퀴 가동: 꼬리 회전팔(toggle, 주기 2·위상 0)이 멈춰 19박 교대 실패. s 박에 가동하면 s+1..19 의 홀수 박마다 발화 —
 *         18박은 한 번(홀수 번)이라 자세가 반대 → 실패, 17박은 꼬리 필수 박이라 거부, 16박은 두 번 → 성공. 첫 고칠 것 '16박에 둘째가 꼬리 바퀴 ‘가동’ …'[16박 보기].
 *    B2_REH1(M-r1-82014) = 리허설 1 해법의 3박 턱 바퀴 4·0 → 4·3 + 6박 정지: 가동만(7박) 넣으면 8박 c = 3 → 발화 없음 → 실패. 첫 고칠 것 '3박 조정을 … 위상 0으로 바꾸고 7박에 … 가동'[3박 보기].
 *    FZ(main-frozen-jaw) 첫 고칠 것 '…어느 빈 박에 가동해도(다음 박부터 효력) 8박 교대가 성립하지 않음(계산해 봄)' — 1~7박 세 배우의 빈 칸마다 턱 바퀴 가동을 넣어
 *         다시 계산: 받아들여진 가동(막내 6·7박)도 모두 8박 교대 실패, 나머지는 필수 박이라 거부 → '성립하지 않음'과 같음.
 *    IC(M-main-81012) = 해법 B + 둘째 12박 꼬리 부채 1레일·5열로 옮기기 + 맏이 21박 턱 바퀴 정지: 34박 SUSPICION. (1) 갈래 역할 큐 culprit(21박 턱 정지)은 빼도 34박 SUSPICION 그대로(I-c)
 *         → 첫 고칠 것 12박 옮기기 빼기[12박 보기], 21박은 '다른 부위도 어긋남: 턱 24박(●)부터 — 21박 맏이: 턱 바퀴 정지'[21박 보기]. 12박만 빼면 34박까지 실패 0·의심 24(첫 실패 36박 턱), 둘 다 빼면 성공.
 * 각 사례: (1) 패널 줄 전문·DOM 순서·[N박 보기] → 그 배우·그 박(패널 닫힘), (2) 반사실을 브라우저 엔진으로 따로 다시 계산(행동을 뺀·처방대로 고친 계획·교대 성공 여부·가동 박 넣기),
 *   (3) 클릭 → 패널 ms(첫 열기·다시 열기). 스크린샷 41(I5)·42(O3)·43(U8)·44(X1)·45(T1P1)·46(R2a)·48(B1_PHASE)·49(B2_NOSTART).
 *  9단계(H1~H6 — 8단계 완결성 검토관 공백, 팀장 결정). 계획은 PLANS9(tests/fixtures/blamePlans.ts·src/ui/diagnose.test.ts 9단계 사례와 같은 항목):
 *  N-15 H3 교대 실패 편집 처방(blameHandover)·H4 위상 처방 실제 편집(phaseFixAt)
 *    WP_A_WING1 = A 의 5박 맏이 날개 바퀴 4·2 → 4·1(wingphase): 쌍못 toggle 이 39박에 교대 자세가 아님 → 45박 MISSED_BUS. 후보 8박 가동 빼기 ✗, 5박 빼기(기본 4·0) ✗,
 *         5박 값 위상 2 ✓ → 첫 고칠 것 '5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 1) — 그러면 39박 날개 교대 성공(다시 계산해 확인)'[5박 보기] → 맏이·5
 *    WP_B_W7 = B + 7박 막내 날개 바퀴 4·3(5박 맏이 4·2 를 덮음): 31박 날개 교대 실패 → 45박 MISSED_BUS. 첫 고칠 것 '7박 조정을 빼기 — 그러면 31박 …'[7박 보기] → 막내·7
 *         (교대하지 못한 배우 맏이가 아니라 덧조정한 막내를 짚음)
 *    PF_A_WING0 = A 의 5박 날개 4·2 → 4·0(검토관 phasefix.log 의 main-A 날개 phaseFix 사례): 31박 SUSPICION 이 먼저 → 첫 고칠 것 '5박 조정을 주기 4·위상 2로 바꾸기
 *         (지금 주기 4·위상 0) — 39박 날개 교대도 성립'[5박 보기] = 실제 조정을 바꿀 박. 8단계 가정 위상 1 을 5박 조정 값에 넣으면 39박 교대 실패(45박 MISSED_BUS)
 *    TAIL_D1 = A − 둘째 2·6·8박 + 6박 꼬리 부채(2레일·3열) + 8박 꼬리 못→꼬리 부채 + 10박 꼬리 4·0 + 12박 가동(토글 역할 D1): 첫 고칠 것 '8박 꼬리 못을 그 장치로 옮겨 걸고
 *         10박 조정을 주기 4·위상 2로 바꾸기 …'[8박 보기], 다음 줄 '함께 고칠 것(8박 옮겨 걸기와 함께) — 10박 둘째: …'[10박 보기]. 옮겨 걸기만 → 19박 실패, 둘 다 → 성공
 *  N-16 H1 교대 보존(위상 무관 교대 장치)·H5 걸쇠 유지 '움직임' 지목·H6 a·b 다른 부위 줄
 *    R144 = B + 6박 막내 못(턱 바퀴→꼬리 부채) + 7박 막내 날개 4·3 + 13박 맏이 턱 4·1: 30박 SUSPICION. 8단계 첫 고칠 것 '4박 연결을 빼거나 …'(날개 캠 — 따르면 31박 날개 교대를
 *         영영 잃음) → 9단계 '6박 연결을 빼거나 못·캠 연결(…)을 바꾸기 — 15박 꼬리 교대도 성립'[6박 보기]. 처방 + 7박을 빼면 31박 날개 교대 성공, 옛 처방 + 7박은 실패
 *    R1b = 리허설 1 해법 − 9박 퇴장 + 9박 막내 턱 2·0 + 10박 퇴장: 14박 POST_EXIT_CUE(hold, moved=true) → 원인 '9박 막내 … 이 행동을 빼면 10박(○) 턱 제자리가 통과함',
 *         첫 고칠 것 '9박 조정을 빼거나 …(그 전 값 주기 4·위상 0)'[9박 보기](8단계 일반 문구 '바퀴 주기·위상·못 확인' 없음)
 *    R24 = 검토관 case24(B + 12박 맏이 날개 4·1 + 17박 둘째 꼬리 회전팔 1레일·4열): 45박 의심 + 막차 놓침. '(원인 하나로 정해지지 않음)' 줄과 그 부위를 짚는 고칠 것 줄의 모순 0,
 *         날개 처방 줄 [12박 보기] → 맏이·12, 주 부위 없는 (3) 갈래 '부위별로 어긋남: 꼬리 19박(●)부터 …'
 *  N-17 9단계 보완 — 처방 따라하기 검증의 막는 결함 R211(blameHandover 고쳐짐 기준 (iv): 편집 반사실을 패널 실패 박까지 이어 간 첫 실패 박에 의심 한도 실패가 있고
 *         그 박 의심이 원래 판정보다 높으면 고쳐짐 아님 — 다음 후보)
 *    R211 = A + 6박 막내 날개 바퀴 2·0 + 33박 맏이 날개 바퀴 4·2: 쌍못 토글 홀짝이 뒤집혀 39박 날개 교대 실패 → 45박 MISSED_BUS(원래 의심 40박 92).
 *         보완 전 첫 고칠 것 '33박 조정을 주기 4·위상 1로 바꾸기 …'(교대는 고치지만 빈 박 36·40·44 에 날개가 움직여 40박 의심 100 → 40박 SUSPICION 으로 앞당겨짐)
 *         → 보완 뒤 '6박 조정을 빼기 — 그러면 39박 날개 교대 성공(다시 계산해 확인)'[6박 보기] → 막내·6, 따르면 = 해법 A
 *  스크린샷 50(WP_A_WING1)·51(TAIL_D1)·52(R144)·53(R1b)·54(R24)·55(R211).
 */
async function scenarioBlame8(items) {
  console.log(`\n[G1~G6·H1~H6] 침입 장치·잔여 원인·의심 반사실·다른 부위·위상 시험·사전 설치·교대 실패 편집·위상 편집·교대 보존·걸쇠 유지 지목 — Pixel 7 (${[...items].join('·')})`);
  const env = envLabel(PIXEL7);
  const TAIL_STOP_FIX = '꼬리 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — ';
  const P = PLANS8;
  const CASES = [
    {
      id: 'I5', item: 'N-11', level: 'main', plan: P.I5, at: 44, failBeat: 45, first: '45박 POST_EXIT_CUE tail',
      roles: [{ role: 'tail', H: 19, F: 21, kind: 'required' }],
      lead: { go: 10, actor: 'dul', text: `${INTRUDER_HEAD('꼬리')}10박 꼬리 부채 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기` },
      causes: [
        { go: 10, text: culpritLine(10, '둘째', '꼬리 부채를 3레일·5열에 설치', 21, '꼬리') },
        { go: 19, text: '19박 둘째 교대는 성공 — 그 뒤 21박(●) 꼬리 큐부터 어긋남' },
      ],
      order: [45, 10, 19], absentGo: [8], absentText: [/^8박 /, /가동 박과 바퀴 위상/, /다른 부위도/],
      cfs: [{ label: '10박 설치만 뺌', plan: vary(P.I5, [[10, 'dul']]), role: 'tail', H: 19, upto: 45, failAt: null }],
      outs: [{ label: '처방대로 10박 설치를 뺀 계획(= 해법 A)', plan: vary(P.I5, [[10, 'dul']]), success: true }],
      shot: ['41-N11-침입장치-10박부채설치-I5-pixel7', "(8단계 G1, I5) A + 둘째 10박 꼬리 부채 설치(연결 안 함, 교대 전 예비 장치): 45박 실패 패널 맨 위 첫 고칠 것 '꼬리 창에 다른 장치 그림자가 들면 꼬리 큐가 어긋남 — 10박 꼬리 부채 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기' [10박 보기], 원인 '10박 둘째: … — 이 행동을 빼면 21박(●) 꼬리 큐가 통과함' — 7단계의 '8박 가동' 오지목 없음"],
    },
    {
      id: 'U1', item: 'N-11', level: 'main', plan: P.U1, at: 43, failBeat: 44, first: '44박 POST_EXIT_CUE jaw',
      roles: [{ role: 'jaw', H: 8, F: 44, kind: 'required' }, { role: 'tail', H: 19, F: 41, kind: 'required' }, { role: 'wing', H: 39, F: 42, kind: 'required' }],
      // 13단계 M4: 40박 큰 우산을 빼면 머리 창을 가리던 그림자가 사라져 인사(창 안)가 0 → 1회 — 계산한 사실을 밝힘(따르면 인사 1회로 확인)
      lead: { go: 40, actor: 'mat', text: `${INTRUDER_HEAD('턱')}40박 큰 우산 설치를 빼거나 턱 창에 그림자가 닿지 않는 칸에 두기${M4_BOW(1)}` },
      causes: [
        { go: 40, text: culpritLine(40, '맏이', '큰 우산을 2레일·3열에 설치', 44, '턱') },
        { go: 8, text: '8박 막내 교대는 성공 — 그 뒤 44박(●) 턱 큐부터 어긋남' },
      ],
      order: [44, 40, 8], absentGo: [5], absentText: [/^5박 /, /다른 부위도/],
      cfs: [{ label: '40박 우산 설치만 뺌', plan: vary(P.U1, [[40, 'mat']]), role: 'jaw', H: 8, upto: 44, failAt: null }],
      outs: [
        { label: '원래 계획 — 인사 0회(큰 우산이 머리 창을 가림)', plan: P.U1, success: false, first: '44박 POST_EXIT_CUE jaw', bow: 0, early: 0 },
        { label: '처방대로 40박 설치를 뺀 계획(턱·꼬리·날개 모두) — 인사 1회(꼬리가 밝힌 대로)', plan: vary(P.U1, [[40, 'mat']]), success: true, bow: 1, early: 0 },
      ],
      shot: null,
    },
    {
      id: 'O3', item: 'N-11', level: 'main', plan: P.O3, at: 44, failBeat: 45, first: '45박 POST_EXIT_CUE tail',
      roles: [{ role: 'tail', H: 19, F: 21, kind: 'required' }],
      lead: { go: 20, actor: 'dul', text: `${TAIL_STOP_FIX}20박 정지를 빼기(21박이 꼬리 필수 박(●)이라 바퀴가 멈추면 그 박 동작이 빠짐)${RESIDUAL(23, '꼬리')}` },
      causes: [
        { go: 20, text: culpritLine(20, '둘째', '꼬리 바퀴 정지', 21, '꼬리') },
        { go: 19, text: '19박 둘째 교대는 성공 — 그 뒤 21박(●) 꼬리 큐부터 어긋남' },
      ],
      order: [45, 20, 19], absentGo: [22], absentText: [],
      cfs: [
        { label: '20박 정지만 뺌(잔여 23박 예상)', plan: vary(P.O3, [[20, 'dul']]), role: 'tail', H: 19, upto: 45, failAt: 23, kind: 'required' },
        { label: '20·22박을 함께 뺌', plan: vary(P.O3, [[20, 'dul'], [22, 'dul']]), role: 'tail', H: 19, upto: 45, failAt: null },
      ],
      outs: [{ label: '20·22박을 함께 뺀 계획(= 해법 A)', plan: vary(P.O3, [[20, 'dul'], [22, 'dul']]), success: true }],
      shot: ['42-N11-잔여원인-20박정지-23박-O3-pixel7', "(8단계 G3, O3) A + 둘째 20박 꼬리 바퀴 정지 + 22박 주기 4·위상 1: 45박 실패 패널 첫 고칠 것 '20박 정지를 빼기(…) (이것만 고치면 23박(●) 꼬리 큐에서 다시 어긋남 — 고친 뒤 다시 진행해 확인)' [20박 보기]"],
    },
    {
      id: 'U6', item: 'N-12', level: 'main', plan: P.U6, at: 31, failBeat: 32, first: '32박 SUSPICION',
      roles: [{ role: 'tail', H: 19, F: 21, kind: 'required' }],
      lead: { go: 9, actor: 'mat', text: `${INTRUDER_HEAD('꼬리')}9박 큰 우산 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기${M4_BOW(1)}` },
      causes: [{ go: 9, text: culpritLine(9, '맏이', '큰 우산을 2레일·3열에 설치', 21, '꼬리') }],
      order: [5, 9], absentGo: [], absentText: [], leadNot: [/^오차 박을 탭해/],
      cfs: [{ label: '9박 우산 설치만 뺌', plan: vary(P.U6, [[9, 'mat']]), role: 'tail', H: 19, upto: 32, failAt: null }],
      outs: [
        { label: '원래 계획 — 인사 0회', plan: P.U6, success: false, first: '32박 SUSPICION', bow: 0, early: 0 },
        { label: '처방대로 9박 설치를 뺀 계획(래치는 12박) — 인사 1회(꼬리가 밝힌 대로)', plan: vary(P.U6, [[9, 'mat']]), success: true, upto: 32, failsUpto: 0, suspAt: 8, bow: 1, early: 0 },
      ],
      shot: null,
    },
    {
      id: 'U8', item: 'N-12', level: 'main', plan: P.U8, at: 31, failBeat: 32, first: '32박 SUSPICION',
      roles: [{ role: 'tail', H: 19, F: null }],
      lead: { go: 9, actor: 'mat', text: `의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 9박 큰 우산 설치를 빼거나 그림자가 목표 윤곽·부위 창을 가리지 않는 칸에 두기${M4_BOW(1)}` },
      causes: [{ go: 9, text: '9박 맏이: 큰 우산을 3레일·1열에 설치 — 이 행동을 빼면 32박까지 의심 8 < 100(다시 계산해 확인)' }],
      order: [5, 9], absentGo: [], absentText: [/다른 부위도/], leadNot: [/^오차 박을 탭해/],
      cfs: [],
      outs: [
        { label: '원래 계획 — 인사 0회', plan: P.U8, success: false, first: '32박 SUSPICION', bow: 0, early: 0 },
        { label: '9박 설치를 뺀 계획 — 32박까지·인사 1회(꼬리가 밝힌 대로)', plan: vary(P.U8, [[9, 'mat']]), success: true, upto: 32, failsUpto: 0, suspAt: 8, bow: 1, early: 0 },
      ],
      shot: ['43-N12-의심반사실-9박우산-U8-pixel7', "(8단계 G5 (2), U8) A − 9박 래치 + 맏이 9박 큰 우산(3레일·1열) + 12박 래치: 32박 의심 한도 실패 패널 첫 고칠 것 '의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 9박 큰 우산 설치를 빼거나 …' [9박 보기], 원인 '9박 맏이: … — 이 행동을 빼면 32박까지 의심 8 < 100(다시 계산해 확인)'"],
    },
    {
      id: 'X1', item: 'N-12', level: 'main', plan: P.X1, at: 43, failBeat: 44, first: '44박 POST_EXIT_CUE tail',
      roles: [{ role: 'tail', H: 19, F: 31, kind: 'required' }, { role: 'wing', H: 39, F: 42, kind: 'required' }],
      lead: { go: 30, actor: 'dul', text: `${TAIL_STOP_FIX}30박 정지·32박 재가동을 빼기(31박이 꼬리 필수 박(●)이라 바퀴가 멈추면 그 박 동작이 빠짐)` },
      causes: [
        { go: 30, text: culpritLine(30, '둘째', '꼬리 바퀴 정지', 31, '꼬리') },
        { go: 32, text: '32박 둘째: 꼬리 바퀴 재가동' },
        { go: 40, text: `다른 부위도 어긋남: 날개 42박(●)부터 — 40박 맏이: 날개 바퀴 정지${L8_MARK}` }, // 12단계 L8 (a) 계산 표지
      ],
      order: [44, 30, 32, 40], absentGo: [], absentText: [],
      others: [{ go: 40, actor: 'mat' }],
      cfs: [
        { label: '꼬리 처방(30·32박)만 따름 — 꼬리', plan: vary(P.X1, [[30, 'dul'], [32, 'dul']]), role: 'tail', H: 19, upto: 44, failAt: null },
        { label: '꼬리 처방(30·32박)만 따름 — 날개', plan: vary(P.X1, [[30, 'dul'], [32, 'dul']]), role: 'wing', H: 39, upto: 44, failAt: 42, kind: 'required' },
      ],
      outs: [
        { label: '30·32박만 뺀 계획', plan: vary(P.X1, [[30, 'dul'], [32, 'dul']]), success: false, first: '46박 POST_EXIT_CUE wing' },
        { label: '30·32·40박을 뺀 계획', plan: vary(P.X1, [[30, 'dul'], [32, 'dul'], [40, 'mat']]), success: true },
      ],
      shot: ['44-N12-다른부위-날개40박-X1-pixel7', "(8단계 G6, X1) O-12 원 재현 + 맏이 40박 날개 바퀴 정지: 44박 꼬리 실패 패널(첫 고칠 것 30박 정지·32박 재가동 빼기) 원인 끝 '다른 부위도 어긋남: 날개 42박(●)부터 — 40박 맏이: 날개 바퀴 정지' [40박 보기]"],
    },
    {
      id: 'T1P1', item: 'N-8e', level: 'main', plan: P.T1P1, at: 19, failBeat: 20, first: '20박 MISSED_BUS',
      roles: [], rej: ['11:maknae:move:STILL_BOUND'],
      // 9단계(H4) 계약 변경: 위상 처방은 실제 계획 편집(phaseFixAt)으로 확인된 것 — '턱 바퀴 위상을 0으로 조정(교대 전 빈 박)'(가정) 대신 '5박 조정을 주기 4·위상 0으로 바꾸기(지금 …)'
      //   + 다음 고칠 것 줄 '함께 고칠 것(3박 옮겨 걸기와 함께) — 5박 막내: …' [5박 보기]. 처방대로(3박 못 → 빨래집게 + 5박 4·0) 고친 계획 = T1 다시 걸기 → 성공
      lead: {
        go: 3, actor: 'maknae',
        text:
          '막내: 턱 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 연결된 장치가 목표와 거의 겹치지 않음: 창 안의 연결 안 된 장치(빨래집게(2레일·1열))는 자리는 맞음 — ' +
          '3박 못을 그 장치로 옮겨 걸고 5박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인) / 또는 교대 전 박에 턱 부채(2레일·2열)의 바퀴 주기·위상(조정)이나 장치 자리를 확인 — 목표 윤곽과 겹치게',
      },
      more: [{ kind: 'fix', go: 5, actor: 'maknae', text: '함께 고칠 것(3박 옮겨 걸기와 함께) — 5박 막내: 턱 바퀴 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1)' }],
      causes: [],
      order: [8, 3, 11], absentGo: [], absentText: [/지금 자리로는 맞지 않음/, /맞는 자리의 장치/, /박자가 맞지 않음/, /턱 바퀴 위상을 0으로 조정\(교대 전 빈 박\)/],
      cfs: [],
      hos: [
        { label: '3박 옮겨 걸기만(5박 위상 1 그대로)', plan: vary(P.T1P1, [[3, 'maknae']], [[3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' }]]), beat: 8, role: 'jaw', ok: false },
        { label: '두 줄 모두(3박 옮겨 걸기 + 5박 4·0)', plan: vary(P.T1P1, [[3, 'maknae'], [5, 'maknae']], [[3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' }], [5, 'maknae', A8.tune('jawWheel', 4, 0)]]), beat: 8, role: 'jaw', ok: true },
      ],
      outs: [
        { label: '처방대로(3박 못 → 빨래집게, 5박 조정 주기 4·위상 0) 고친 계획', plan: vary(P.T1P1, [[3, 'maknae'], [5, 'maknae']], [[3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' }], [5, 'maknae', A8.tune('jawWheel', 4, 0)]]), success: true },
        { label: '(8단계 처방) 3박 못 → 빨래집게 + 7박 위상 0 조정', plan: vary(P.T1P1, [[3, 'maknae']], [[3, 'maknae', { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' }], [7, 'maknae', A8.tune('jawWheel', 4, 0)]]), success: true },
      ],
      relink: true,
      shot: ['45-N8e-교대실패-자리맞음-위상처방-T1P1-pixel7', "(8단계 G4·9단계 H4, T1-위상1) T1 에서 5박 턱 바퀴 위상만 1(집게는 2레일·1열): 20박 실패 패널 첫 고칠 것 '창 안의 연결 안 된 장치(빨래집게(2레일·1열))는 자리는 맞음 — 3박 못을 그 장치로 옮겨 걸고 5박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)' [3박 보기], 다음 줄 '함께 고칠 것(3박 옮겨 걸기와 함께) — 5박 막내: …' [5박 보기]"],
    },
    {
      id: 'R2a', item: 'N-13', level: 'rehearsal2', plan: P.R2a, at: 7, failBeat: 8, first: '8박 POST_EXIT_CUE jaw',
      roles: [{ role: 'jaw', H: 0, F: 4, kind: 'required' }],
      lead: { go: 2, actor: 'maknae', text: '턱 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — 2박 정지를 빼거나 바로 다음 박(3박)에 재가동(멈춘 박이 빈 박(○)뿐이면 필수 박 동작이 빠지지 않음)' },
      causes: [
        { go: 2, text: culpritLine(2, '막내', '턱 바퀴 정지', 4, '턱') },
        { go: 4, text: '처음부터 장치가 맡은 턱(교대 없음) — 4박(●) 턱 큐부터 어긋남' },
      ],
      order: [8, 2, 4], absentGo: [], absentText: [/0박/, /교대는 성공/],
      cfs: [{ label: '2박 정지만 뺌', plan: vary(P.R2a, [[2, 'maknae']]), role: 'jaw', H: 0, upto: 8, failAt: null }],
      outs: [
        { label: '2박 정지를 뺀 계획(= 리허설 2 해법)', plan: vary(P.R2a, [[2, 'maknae']]), success: true },
        { label: '처방 다른 길 — 3박 막내 턱 바퀴 재가동을 더한 계획', plan: vary(P.R2a, [], [[3, 'maknae', A8.start('jawWheel')]]), success: true },
      ],
      shot: ['46-N13-리허설2-사전설치턱-2박정지-R2a-pixel7', "(8단계 G2, R2a) 리허설 2 해법 + 막내 2박 턱 바퀴 정지: 8박 실패 패널 첫 고칠 것 '2박 정지를 빼거나 바로 다음 박(3박)에 재가동' [2박 보기], 원인 '2박 막내: 턱 바퀴 정지 — 이 행동을 빼면 4박(●) 턱 큐가 통과함'·'처음부터 장치가 맡은 턱(교대 없음) — 4박(●) 턱 큐부터 어긋남'"],
    },
    // ── N-14 (8단계 보완: 처방 따라하기 검증의 막는 결함 B1·B2, 개선 I-c) ──
    {
      id: 'B1_PHASE', item: 'N-14', level: 'main', plan: P.B1_PHASE, at: 31, failBeat: 32, first: '32박 SUSPICION',
      roles: [], rej: ['19:dul:move:REQUIRED_BEAT_CONFLICT'],
      lead: { go: 2, actor: 'dul', text: '의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 2박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 3) — 15박 꼬리 교대도 성립' },
      causes: [{ go: 2, text: '2박 둘째: 꼬리 바퀴를 주기 4·위상 3으로 조정 — 조정을 주기 4·위상 0으로 바꾸면 32박까지 의심 12 < 100, 15박 꼬리 교대도 성공(다시 계산해 확인)' }],
      order: [5, 2], absentGo: [4], absentText: [/4박 꼬리 부채 설치를 빼/, /다른 부위도 어긋남: 꼬리/], leadNot: [/^오차 박을 탭해/],
      cfs: [],
      hos: [
        { label: '원래 계획', plan: P.B1_PHASE, beat: 15, role: 'tail', ok: false },
        { label: '옛 처방(4박 꼬리 부채 설치 빼기)', plan: dropSol(P.B1_PHASE, [[4, 'dul']]), beat: 15, role: 'tail', ok: false },
        { label: '처방대로 2박 4·0', plan: vary(P.B1_PHASE, [[2, 'dul']], [[2, 'dul', A8.tune('tailWheel', 4, 0)]]), beat: 15, role: 'tail', ok: true },
      ],
      outs: [
        { label: '옛 처방(4박 설치 빼기)', plan: dropSol(P.B1_PHASE, [[4, 'dul']]), success: false, first: '35박 MISSED_BUS', upto: 32, failsUpto: 0 },
        { label: '처방대로 2박 조정을 4·0 으로(= 해법 B)', plan: vary(P.B1_PHASE, [[2, 'dul']], [[2, 'dul', A8.tune('tailWheel', 4, 0)]]), success: true, upto: 32, failsUpto: 0, suspAt: 12 },
      ],
      shot: ['48-N14-의심처방-2박조정위상0-B1-81068-pixel7', "(8단계 보완 B1, M-main-81068) 해법 B 의 2박 꼬리 바퀴 조정 위상만 3: 32박 의심 한도 실패 패널 첫 고칠 것 '…2박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 3) — 15박 꼬리 교대도 성립' [2박 보기] — 옛 '4박 꼬리 부채 설치를 빼거나…'(따르면 15박 교대가 깨짐) 없음"],
    },
    {
      id: 'B2_NOSTART', item: 'N-14', level: 'main', plan: P.B2_NOSTART, at: 34, failBeat: 35, first: '35박 MISSED_BUS',
      roles: [], rej: ['27:dul:move:REQUIRED_BEAT_CONFLICT'],
      lead: {
        go: 16, actor: 'dul',
        text: '둘째: 꼬리 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 꼬리 회전팔(1레일·5열)의 바퀴가 멈춰 있음: 16박에 둘째가 꼬리 바퀴 ‘가동’(다음 박부터 효력 — 그러면 19박 교대 성공, 다시 계산해 확인)',
      },
      causes: [{ go: 19, text: '19박 둘째 교대 실패 — 꼬리: 장치 그림자 q1 IoU 0.30 < 0.80 · 꼬리 창 안 장치: 바퀴가 멈춘 꼬리 회전팔(1레일·5열) — 바퀴 가동(다음 박부터 효력)' }],
      order: [19, 27], absentGo: [18], absentText: [/교대 전 박에 바퀴 ‘가동’/],
      cfs: [],
      hos: [{ label: '원래 계획', plan: P.B2_NOSTART, beat: 19, role: 'tail', ok: false }],
      starts: { wheel: 'tailWheel', role: 'tail', H: 19, slots: [[18, 'dul'], [17, 'dul'], [16, 'dul']], want: { '18:dul': 'fail', '17:dul': 'rejected', '16:dul': 'ok' } },
      outs: [{ label: '처방대로 16박 둘째 꼬리 바퀴 가동', plan: vary(P.B2_NOSTART, [], [[16, 'dul', A8.start('tailWheel')]]), success: true }],
      shot: ['49-N14-교대실패-16박가동-B2-81037-pixel7', "(8단계 보완 B2, M-main-81037) 해법 A 에서 둘째 8박 꼬리 바퀴 가동을 뺌: 35박 실패 패널 첫 고칠 것 '꼬리 회전팔(1레일·5열)의 바퀴가 멈춰 있음: 16박에 둘째가 꼬리 바퀴 ‘가동’(다음 박부터 효력 — 그러면 19박 교대 성공, 다시 계산해 확인)' [16박 보기] — 옛 [18박 보기](토글 홀짝이 반대라 따라도 실패) 없음"],
    },
    {
      id: 'B2_REH1', item: 'N-14', level: 'rehearsal1', plan: P.B2_REH1, at: 15, failBeat: 16, first: '16박 MISSED_BUS',
      roles: [], rej: ['9:maknae:move:STILL_BOUND'],
      lead: {
        go: 3, actor: 'maknae',
        text: '막내: 턱 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 빨래집게(2레일·1열)의 바퀴가 멈춰 있고 위상도 맞지 않음: 3박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 턱 바퀴 ‘가동’(그러면 8박 교대 성공 — 다시 계산해 확인)',
      },
      causes: [{ go: 8, text: '8박 막내 교대 실패 — 턱: 장치 그림자 q1 IoU 0.13 < 0.80 · 턱 창 안 장치: 바퀴가 멈춘 빨래집게(2레일·1열) — 바퀴 가동(다음 박부터 효력)' }],
      order: [8, 9], absentGo: [7], absentText: [/교대 전 박에 바퀴 ‘가동’/],
      cfs: [],
      hos: [{ label: '처방대로 3박 4·0 + 7박 가동', plan: vary(P.B2_REH1, [[3, 'maknae']], [[3, 'maknae', A8.tune('jawWheel', 4, 0)], [7, 'maknae', A8.start('jawWheel')]]), beat: 8, role: 'jaw', ok: true }],
      starts: { wheel: 'jawWheel', role: 'jaw', H: 8, slots: [[7, 'maknae']], want: { '7:maknae': 'fail' } },
      outs: [{ label: '처방대로 고친 계획(리허설 통과)', plan: vary(P.B2_REH1, [[3, 'maknae']], [[3, 'maknae', A8.tune('jawWheel', 4, 0)], [7, 'maknae', A8.start('jawWheel')]]), success: true }],
      shot: null,
    },
    {
      id: 'FZ', item: 'N-14', level: 'main', plan: P.FZ, at: 19, failBeat: 20, first: '20박 MISSED_BUS',
      roles: [], rej: ['11:maknae:move:STILL_BOUND'],
      lead: {
        go: 7, actor: 'maknae',
        text:
          '막내: 턱 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — 빨래집게(2레일·1열)의 바퀴가 멈춰 있음 — 그러나 교대 전 어느 빈 박에 가동해도(다음 박부터 효력) 8박 교대가 성립하지 않음(계산해 봄): 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인',
      },
      causes: [{ go: 8, text: '8박 막내 교대 실패 — 턱: 장치 그림자 q3 IoU 0.14 < 0.80 · 턱 창 안 장치: 바퀴가 멈춘 빨래집게(2레일·1열) — 바퀴 가동(다음 박부터 효력)' }],
      order: [8, 11], absentGo: [], absentText: [/교대 전 박에 바퀴 ‘가동’/],
      cfs: [],
      hos: [],
      starts: { wheel: 'jawWheel', role: 'jaw', H: 8, actors: ['maknae', 'dul', 'mat'], beats: [1, 2, 3, 4, 5, 6, 7], want: 'none' },
      outs: [],
      shot: null,
    },
    {
      id: 'IC', item: 'N-14', level: 'main', plan: P.IC, at: 33, failBeat: 34, first: '34박 SUSPICION',
      roles: [{ role: 'jaw', H: 8, F: 24, kind: 'required' }], rej: ['19:dul:move:REQUIRED_BEAT_CONFLICT', '34:mat:move:CELL_OCCUPIED'],
      lead: { go: 12, actor: 'dul', text: '의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 12박 꼬리 부채 옮기기를 빼거나 원래 자리(3레일·5열)로 되돌리기 — 15박 꼬리 교대도 성립' },
      causes: [
        { go: 12, text: '12박 둘째: 꼬리 부채를 1레일·5열로 옮기기(원래 3레일·5열) — 이 행동을 빼면 34박까지 의심 24 < 100, 15박 꼬리 교대도 성공(다시 계산해 확인)' },
        { go: 21, text: `다른 부위도 어긋남: 턱 24박(●)부터 — 21박 맏이: 턱 바퀴 정지${L8_MARK}` }, // 12단계 L8 (a) 계산 표지
      ],
      order: [5, 12, 21], absentGo: [], absentText: [/^21박 정지를 빼/], leadNot: [/^오차 박을 탭해/, /21박 정지/],
      others: [{ go: 21, actor: 'mat' }],
      cfs: [{ label: '21박 정지만 뺌 — 턱', plan: vary(P.IC, [[21, 'mat']]), role: 'jaw', H: 8, upto: 34, failAt: null }],
      hos: [
        { label: '원래 계획', plan: P.IC, beat: 15, role: 'tail', ok: false },
        { label: '12박 옮기기를 뺌', plan: vary(P.IC, [[12, 'dul']]), beat: 15, role: 'tail', ok: true },
      ],
      outs: [
        { label: '(1) 갈래 옛 첫 고칠 것(21박 정지만 뺌)', plan: vary(P.IC, [[21, 'mat']]), success: false, first: '34박 SUSPICION' },
        { label: '처방대로 12박 옮기기를 뺌', plan: vary(P.IC, [[12, 'dul']]), success: false, first: '36박 POST_EXIT_CUE jaw', upto: 34, failsUpto: 0, suspAt: 24 },
        { label: '다른 부위 줄까지(12·21박을 뺌 = 해법 B)', plan: vary(P.IC, [[12, 'dul'], [21, 'mat']]), success: true },
      ],
      shot: null,
    },
    // ── N-15 (9단계 H3 교대 실패 편집 처방·H4 위상 처방 실제 편집 확인 — 8단계 검토관 wingphase.log·phasefix.log) ──
    {
      id: 'WP_A_WING1', item: 'N-15', level: 'main', plan: PLANS9.WP_A_WING1, at: 44, failBeat: 45, first: '45박 MISSED_BUS',
      roles: [], rej: ['42:mat:move:REQUIRED_BEAT_CONFLICT', '43:mat:move:REQUIRED_BEAT_CONFLICT'],
      lead: { go: 5, actor: 'mat', text: `${HO9('맏이', '날개')}5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 1) — 그러면 39박 날개 교대 성공(다시 계산해 확인)` },
      causes: [{ go: 39, text: '39박 맏이 교대 실패 — 날개: 장치 그림자 q0 IoU 0.00 < 0.80 · 날개 창 안 장치: 가동 중인 날개 회전팔(1레일·2열) — 바퀴 주기·위상·장치 자리 확인' }],
      order: [39, 42, 43], absentGo: [], absentText: [GENERAL_HO],
      cfs: [],
      hos: [
        { label: '원래 계획', plan: PLANS9.WP_A_WING1, beat: 39, role: 'wing', ok: false },
        { label: '5박 조정을 뺌(기본 4·0 — 빼기는 답이 아님)', plan: vary(PLANS9.WP_A_WING1, [[5, 'mat']]), beat: 39, role: 'wing', ok: false },
        { label: '처방대로 5박 4·2', plan: vary(PLANS9.WP_A_WING1, [[5, 'mat']], [[5, 'mat', A8.tune('wingWheel', 4, 2)]]), beat: 39, role: 'wing', ok: true },
      ],
      outs: [{ label: '처방대로 5박 조정을 주기 4·위상 2로(= 해법 A)', plan: vary(PLANS9.WP_A_WING1, [[5, 'mat']], [[5, 'mat', A8.tune('wingWheel', 4, 2)]]), success: true }],
      shot: ['50-N15-교대실패-5박조정위상2-wingphase-pixel7', "(9단계 H3, wingphase 해법 A 5박 맏이 날개 바퀴 4·1) 45박 막차 놓침 패널 첫 고칠 것 '맏이: 날개 필수 박(●)에 ‘교대’가 … — 5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 1) — 그러면 39박 날개 교대 성공(다시 계산해 확인)' [5박 보기] — 8단계 일반 문구 '교대 전 박에 … 바퀴 주기·위상(조정)이나 장치 자리를 확인' 대신 계산된 편집"],
    },
    {
      id: 'WP_B_W7', item: 'N-15', level: 'main', plan: PLANS9.WP_B_W7, at: 44, failBeat: 45, first: '45박 MISSED_BUS',
      roles: [], rej: ['34:mat:move:REQUIRED_BEAT_CONFLICT', '35:mat:move:REQUIRED_BEAT_CONFLICT'],
      lead: { go: 7, actor: 'maknae', text: `${HO9('맏이', '날개')}7박 조정을 빼기 — 그러면 31박 날개 교대 성공(다시 계산해 확인)` },
      causes: [{ go: 31, text: '31박 맏이 교대 실패 — 날개: 장치 그림자 q0 IoU 0.00 < 0.80, 장치 그림자 q1 IoU 0.00 < 0.80' }],
      order: [31, 34, 35], absentGo: [], absentText: [GENERAL_HO],
      cfs: [],
      hos: [
        { label: '원래 계획', plan: PLANS9.WP_B_W7, beat: 31, role: 'wing', ok: false },
        { label: '처방대로 7박 막내 조정을 뺌', plan: vary(PLANS9.WP_B_W7, [[7, 'maknae']]), beat: 31, role: 'wing', ok: true },
      ],
      outs: [{ label: '처방대로 7박 조정을 뺀 계획(= 해법 B)', plan: vary(PLANS9.WP_B_W7, [[7, 'maknae']]), success: true }],
      shot: null,
    },
    {
      id: 'PF_A_WING0', item: 'N-15', level: 'main', plan: PLANS9.PF_A_WING0, at: 30, failBeat: 31, first: '31박 SUSPICION',
      roles: [], rej: [],
      lead: { go: 5, actor: 'mat', text: '의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 0) — 39박 날개 교대도 성립' },
      causes: [{ go: 5, text: '5박 맏이: 날개 바퀴를 주기 4·위상 0으로 조정 — 조정을 주기 4·위상 2로 바꾸면 31박까지 의심 8 < 100, 39박 날개 교대도 성공(다시 계산해 확인)' }],
      order: [5, 5], absentGo: [], absentText: [/위상 1로/], leadNot: [/^오차 박을 탭해/],
      cfs: [],
      hos: [
        { label: '8단계 가정 위상(39박 시작에서만 1)을 5박 조정 값에 넣음', plan: vary(PLANS9.PF_A_WING0, [[5, 'mat']], [[5, 'mat', A8.tune('wingWheel', 4, 1)]]), beat: 39, role: 'wing', ok: false },
        { label: '처방대로 5박 4·2', plan: vary(PLANS9.PF_A_WING0, [[5, 'mat']], [[5, 'mat', A8.tune('wingWheel', 4, 2)]]), beat: 39, role: 'wing', ok: true },
      ],
      outs: [
        { label: '처방대로 5박 조정을 주기 4·위상 2로(= 해법 A)', plan: vary(PLANS9.PF_A_WING0, [[5, 'mat']], [[5, 'mat', A8.tune('wingWheel', 4, 2)]]), success: true },
        { label: '가정 위상 1 을 5박 조정에', plan: vary(PLANS9.PF_A_WING0, [[5, 'mat']], [[5, 'mat', A8.tune('wingWheel', 4, 1)]]), success: false, first: '45박 MISSED_BUS' },
      ],
      shot: null,
    },
    {
      id: 'TAIL_D1', item: 'N-15', level: 'main', plan: PLANS9.TAIL_D1, at: 34, failBeat: 35, first: '35박 MISSED_BUS',
      roles: [], rej: ['27:dul:move:REQUIRED_BEAT_CONFLICT'],
      lead: {
        go: 8, actor: 'dul',
        text:
          `${HO9('둘째', '꼬리')}연결된 장치가 목표와 거의 겹치지 않음: 창 안의 연결 안 된 장치(꼬리 회전팔(1레일·5열))는 자리는 맞음 — ` +
          '8박 꼬리 못을 그 장치로 옮겨 걸고 10박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 0) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인) / 또는 교대 전 박에 꼬리 부채(2레일·3열)의 바퀴 주기·위상(조정)이나 장치 자리를 확인 — 목표 윤곽과 겹치게',
      },
      more: [{ kind: 'fix', go: 10, actor: 'dul', text: '함께 고칠 것(8박 옮겨 걸기와 함께) — 10박 둘째: 꼬리 바퀴 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 0)' }],
      causes: [
        {
          go: 19,
          text: '19박 둘째 교대 실패 — 꼬리: 장치 그림자 q1 IoU 0.00 < 0.80, 장치 그림자 q3 IoU 0.00 < 0.80 · 꼬리 창 안 장치: 가동 중인 꼬리 부채(2레일·3열), 연결 안 된 꼬리 회전팔(1레일·5열)(장치로 치지 않음) — 바퀴 주기·위상·장치 자리 확인 / 못·캠 연결',
        },
      ],
      order: [19, 8, 27], absentGo: [], absentText: [/박자가 맞지 않음/, /지금 자리로는 맞지 않음/],
      cfs: [],
      hos: [
        { label: '8박 옮겨 걸기만(10박 위상 0 그대로)', plan: vary(PLANS9.TAIL_D1, [[8, 'dul']], [[8, 'dul', TAIL_NAIL('tailArm')]]), beat: 19, role: 'tail', ok: false },
        { label: '두 줄 모두(8박 옮겨 걸기 + 10박 4·2)', plan: vary(PLANS9.TAIL_D1, [[8, 'dul'], [10, 'dul']], [[8, 'dul', TAIL_NAIL('tailArm')], [10, 'dul', A8.tune('tailWheel', 4, 2)]]), beat: 19, role: 'tail', ok: true },
      ],
      outs: [
        {
          label: '두 줄 모두 따른 계획 — 35박까지 실패 0, 첫 실패가 뒤로(처방이 단정하지 않은 잔여: 주기 4 꼬리 못이 잠금 뒤 꼬리 큐를 못 맞춤)',
          plan: vary(PLANS9.TAIL_D1, [[8, 'dul'], [10, 'dul']], [[8, 'dul', TAIL_NAIL('tailArm')], [10, 'dul', A8.tune('tailWheel', 4, 2)]]),
          success: false, first: '45박 POST_EXIT_CUE tail', upto: 35, failsUpto: 0,
        },
      ],
      shot: ['51-N15-위상처방-8박옮겨걸기-10박조정-꼬리D1-pixel7', "(9단계 H4, 꼬리 D1 — 토글 역할) 35박 막차 놓침 패널 첫 고칠 것 '…창 안의 연결 안 된 장치(꼬리 회전팔(1레일·5열))는 자리는 맞음 — 8박 꼬리 못을 그 장치로 옮겨 걸고 10박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 0) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)' [8박 보기](열릴 때 초점), 조정 박 줄 '함께 고칠 것(8박 옮겨 걸기와 함께) — 10박 둘째: …' [10박 보기]는 원인 줄 뒤(패널 안 아래 — 이 화면 밖, O-38)"],
    },
    // ── N-16 (9단계 H1 교대 보존 위상 무관·H5 걸쇠 유지 '움직임' 지목·H6 다른 부위 줄 모순 0) ──
    {
      id: 'R144', item: 'N-16', level: 'main', plan: PLANS9.R144, at: 29, failBeat: 30, first: '30박 SUSPICION',
      roles: [], rej: ['6:dul:attach:ACTUATOR_ALREADY_LINKED', '19:dul:move:REQUIRED_BEAT_CONFLICT'],
      lead: { go: 6, actor: 'maknae', text: '의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 6박 연결을 빼거나 못·캠 연결(어느 바퀴·어느 장치)을 바꾸기 — 15박 꼬리 교대도 성립' },
      // 12단계(L6·L7 c 예산 64·L8 a): 끝의 턱 다른 부위 줄이 '…(다시 계산 한도를 넘어 원인을 확인하지 못함)'[8박] → 계산된 지목 '13박 맏이: … (이 행동을 빼면 통과 — …)'[13박]
      causes: [
        { go: 6, text: '6박 막내: 못을 턱 바퀴에 고정하고 꼬리 부채에 연결 — 이 행동을 빼면 30박까지 의심 88 < 100, 15박 꼬리 교대도 성공(다시 계산해 확인)' },
        { go: 13, text: `다른 부위도 어긋남: 턱 15박(○)부터 — 13박 맏이: 턱 바퀴를 주기 4·위상 1로 조정${L8_MARK}` },
      ],
      others: [{ go: 13, actor: 'mat' }],
      order: [5, 6, 13], absentGo: [4], absentText: [/날개 캠 연결을 빼|4박 (?:날개 캠 )?연결을 빼/, /원인을 확인하지 못함/], leadNot: [/^오차 박을 탭해/], noContra: true,
      cfs: [{ label: '13박 맏이 턱 조정만 뺌(다른 부위 줄의 표지)', plan: vary(PLANS9.R144, [[13, 'mat']]), role: 'jaw', H: 8, upto: 30, failAt: null }],
      hos: [
        { label: '원래 계획 — 꼬리', plan: PLANS9.R144, beat: 15, role: 'tail', ok: false },
        { label: '원래 계획 — 날개', plan: PLANS9.R144, beat: 31, role: 'wing', ok: false },
        { label: '처방대로 6박 연결을 뺌 — 꼬리', plan: vary(PLANS9.R144, [[6, 'maknae']]), beat: 15, role: 'tail', ok: true },
        { label: '처방 + 7박 날개 조정까지 뺌 — 날개(교대를 잃지 않음)', plan: vary(PLANS9.R144, [[6, 'maknae'], [7, 'maknae']]), beat: 31, role: 'wing', ok: true },
        { label: '8단계 처방(4박 맏이 날개 캠 연결 빼기) + 7박을 뺌 — 날개', plan: dropSol(vary(PLANS9.R144, [[7, 'maknae']]), [[4, 'mat']]), beat: 31, role: 'wing', ok: false },
      ],
      outs: [
        { label: '처방대로 6박 연결을 뺀 계획 — 30박까지', plan: vary(PLANS9.R144, [[6, 'maknae']]), success: false, first: '33박 SUSPICION', upto: 30, failsUpto: 0, suspAt: 88 },
        { label: '더한 실수 셋(6·7·13박)을 모두 뺀 계획(= 해법 B)', plan: vary(PLANS9.R144, [[6, 'maknae'], [7, 'maknae'], [13, 'mat']]), success: true },
      ],
      shot: ['52-N16-의심처방-6박연결빼기-교대보존-R144-pixel7', "(9단계 H1, R144) 해법 B + 6박 막내 못→꼬리 부채 + 7박 막내 날개 4·3 + 13박 맏이 턱 4·1: 30박 의심 한도 실패 패널 첫 고칠 것 '6박 연결을 빼거나 못·캠 연결(어느 바퀴·어느 장치)을 바꾸기 — 15박 꼬리 교대도 성립' [6박 보기] — 8단계의 '4박 연결을 빼거나 …'(31박 날개 교대를 영영 잃는 처방) 없음"],
    },
    {
      id: 'R1b', item: 'N-16', level: 'rehearsal1', plan: PLANS9.R1b, at: 13, failBeat: 14, first: '14박 POST_EXIT_CUE jaw',
      roles: [{ role: 'jaw', H: 8, F: 10, kind: 'hold' }], rej: [],
      lead: { go: 9, actor: 'maknae', text: '턱 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — 9박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)' },
      causes: [{ go: 9, text: '9박 막내: 턱 바퀴를 주기 2·위상 0으로 조정 — 이 행동을 빼면 10박(○) 턱 제자리가 통과함(다시 계산해 확인)' }],
      order: [14, 9], absentGo: [], absentText: [/바퀴 주기·위상·못 확인/],
      cfs: [{ label: '9박 조정만 뺌', plan: vary(PLANS9.R1b, [[9, 'maknae']]), role: 'jaw', H: 8, upto: 14, failAt: null }],
      outs: [{ label: '처방대로 9박 조정을 뺀 계획(10박 퇴장)', plan: vary(PLANS9.R1b, [[9, 'maknae']]), success: true }],
      shot: ['53-N16-걸쇠유지-9박조정지목-R1b-pixel7', "(9단계 H5, R1b) 리허설 1 해법 − 9박 퇴장 + 9박 막내 턱 바퀴 2·0 + 10박 퇴장: 14박 퇴장 뒤 부위 큐(제자리 '움직임') 실패 패널 원인 '9박 막내: 턱 바퀴를 주기 2·위상 0으로 조정 — 이 행동을 빼면 10박(○) 턱 제자리가 통과함(다시 계산해 확인)', 첫 고칠 것 '9박 조정을 빼거나 …(그 전 값 주기 4·위상 0)' [9박 보기] — 8단계 일반 문구 '바퀴 주기·위상·못 확인' 대신"],
    },
    {
      id: 'R24', item: 'N-16', level: 'main', plan: PLANS9.R24, at: 44, failBeat: 45, first: '45박 SUSPICION',
      roles: [], rej: ['34:mat:move:REQUIRED_BEAT_CONFLICT', '35:mat:move:REQUIRED_BEAT_CONFLICT'],
      // 10단계 J4(같은 박 동반 실패) 계약 변경: 첫 항목이 (3) 일반 갈래('오차 박을 탭해 …'[19]) → 계산된 꼬리 지목(17박 설치 빼기 — 빼면 45박 실패는 맏이 막차 놓침
      //   = 이 패널의 다른 항목뿐, 45박 의심 100 → 44). 원인 '부위별로 어긋남: 꼬리 19박(●)부터 — …' → '17박 둘째: … — 이 행동을 빼면 19박(●) 꼬리 큐가 통과함'.
      //   J6: 둘째 항목(막차 놓침)에 꼬리 '다른 부위도/부위별로' 줄 없음 — 원인 박 순서 끝의 17 이 빠짐. (3) 갈래 '부위별로 어긋남:'은 R155@48 이 맡는다.
      //   12단계(L6·L7 c 예산 64): 동반 꼬리가 다시 '…따로 고침'(동반 처방 '12박 조정을 빼기'와 함께 적용해 목표 확인 — 12·17박을 뺀 계획이 성공), 날개 다른 부위 줄이 계산된 지목 [12박]으로 원인 줄 순서에 들어옴
      lead: { go: 17, actor: 'dul', text: `${INTRUDER_HEAD('꼬리')}17박 꼬리 회전팔 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기${K3_SEPARATE(45, '맏이 막차 놓침')}` },
      more: [{ kind: 'fix', go: 12, actor: 'mat', text: '날개 장치는 필수 박(●)에만 움직이고 빈 박(○)엔 멈춰 있어야 함 — 12박 맏이가 맞춘 날개 바퀴(주기 4·위상 1)와 날개 캠 확인' }],
      causes: [
        { go: 17, text: culpritLine(17, '둘째', '꼬리 회전팔을 1레일·4열에 설치', 19, '꼬리') },
        { go: 12, text: '다른 부위도 어긋남: 날개 31박(●) 교대 실패부터 — 12박 맏이: 날개 바퀴를 주기 4·위상 1로 조정 — 이 행동을 빼면 31박 날개 교대 성공(다시 계산해 확인)' },
      ],
      order: [5, 17, 12, 31, 34, 35], absentGo: [19], absentText: [/원인 하나로 정해지지 않음/, /^(다른 부위도|부위별로) 어긋남: 꼬리 /, /오차 박을 탭해/], noContra: true,
      cfs: [{ label: '17박 설치만 뺌', plan: vary(PLANS9.R24, [[17, 'dul']]), role: 'tail', H: 15, upto: 45, failAt: null }],
      hos: [{ label: '12박 맏이 날개 조정을 뺌(짚은 줄을 따름)', plan: vary(PLANS9.R24, [[12, 'mat']]), beat: 31, role: 'wing', ok: true }],
      outs: [
        { label: '처방대로 17박 설치를 뺀 계획 — 45박 실패는 맏이 막차 놓침(동반)뿐·45박 의심 100 → 44', plan: vary(PLANS9.R24, [[17, 'dul']]), success: false, first: '45박 MISSED_BUS', upto: 45, suspAt: 44 },
        { label: '12·17박을 뺀 계획(= 해법 B)', plan: vary(PLANS9.R24, [[12, 'mat'], [17, 'dul']]), success: true },
      ],
      shot: ['54-N16-다른부위-모순줄없음-부위별로-R24-pixel7', "(9단계 H6 a·10단계 J4·J6, R24 = 검토관 case24) 해법 B + 12박 맏이 날개 4·1 + 17박 둘째 꼬리 회전팔 1레일·4열: 45박 의심 + 막차 놓침 패널 첫 고칠 것 '꼬리 창에 다른 장치 그림자가 들면 꼬리 큐가 어긋남 — 17박 꼬리 회전팔 설치를 빼거나 … (같은 박(45박) 맏이 막차 놓침은 이 패널의 다른 항목 — 따로 고침)' [17박 보기](9단계 '오차 박을 탭해 …' 대신 계산된 지목, 12단계 예산 64 — 동반 처방과 함께 확인), 날개 다른 부위 줄 [12박 보기], '(원인 하나로 정해지지 않음)' 줄 없음, 날개 처방 줄 [12박 보기], 둘째 항목에 꼬리 줄 되풀이 없음"],
    },
    // 10단계: R24 가 (1) 갈래가 되어 (3) 일반 갈래 '부위별로 어긋남:'(9단계 H6 b)은 R155 가 맡는다(UI 진단 담당 1 요청 — diagnose.test H6 (b) 와 같은 계획)
    // 12단계(L7 c 예산 64): 기본 예산에서는 의심 반사실이 지목을 찾아 (2) 갈래 '29박 조정을 빼거나 …'[29박 보기] — (3) 갈래는 예산 48 을 걸어(R155@48, __game.diagBudget(48)) 본다
    {
      id: 'R155', item: 'N-16', level: 'main', plan: PLANS9.R155, at: 40, failBeat: 41, first: '41박 SUSPICION',
      roles: [], rej: ['34:mat:move:REQUIRED_BEAT_CONFLICT', '35:mat:move:REQUIRED_BEAT_CONFLICT'],
      lead: { go: 29, actor: 'mat', text: '의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 29박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0)' },
      more: [{ kind: 'fix', go: 7, actor: 'maknae', text: '날개 장치는 필수 박(●)에만 움직이고 빈 박(○)엔 멈춰 있어야 함 — 7박 막내가 맞춘 날개 바퀴(주기 4·위상 3)와 날개 캠 확인' }],
      causes: [
        { go: 29, text: '29박 맏이: 턱 바퀴를 주기 4·위상 1로 조정 — 이 행동을 빼면 41박까지 의심 76 < 100(다시 계산해 확인)' },
        { go: 8, text: '다른 부위도 어긋남: 턱 31박(○)부터 (다시 계산 한도를 넘어 원인을 확인하지 못함)' },
      ],
      order: [5, 29, 8], absentGo: [], absentText: [/원인 하나로 정해지지 않음/, /^오차 박을 탭해/], noContra: true, leadNot: [/^오차 박을 탭해/],
      cfs: [],
      hos: [{ label: '7박 막내 날개 조정을 뺌(짚은 줄을 따름)', plan: vary(PLANS9.R155, [[7, 'maknae']]), beat: 31, role: 'wing', ok: true }],
      outs: [
        { label: '처방대로 29박 조정을 뺀 계획 — 41박까지 실패 0·41박 의심 76(원인 줄의 단정)', plan: vary(PLANS9.R155, [[29, 'mat']]), success: false, first: '45박 MISSED_BUS', upto: 41, failsUpto: 0, suspAt: 76 },
        { label: '7·29박을 뺀 계획(= 해법 B)', plan: vary(PLANS9.R155, [[7, 'maknae'], [29, 'mat']]), success: true },
      ],
    },
    {
      id: 'R155@48', item: 'N-16', level: 'main', plan: PLANS9.R155, at: 40, failBeat: 41, first: '41박 SUSPICION', budget: 48,
      roles: [], rej: ['34:mat:move:REQUIRED_BEAT_CONFLICT', '35:mat:move:REQUIRED_BEAT_CONFLICT'],
      lead: { go: 5, actor: null, text: '오차 박을 탭해 누락(파랑 빗금)·돌출(주황 점)을 보고 장치 위치·위상을 고치기' },
      more: [{ kind: 'fix', go: 7, actor: 'maknae', text: '날개 장치는 필수 박(●)에만 움직이고 빈 박(○)엔 멈춰 있어야 함 — 7박 막내가 맞춘 날개 바퀴(주기 4·위상 3)와 날개 캠 확인' }],
      causes: [{ go: 29, text: `부위별로 어긋남: 턱 31박(○)부터 — 29박 맏이: 턱 바퀴를 주기 4·위상 1로 조정${L8_MARK}` }], // 12단계 L8 (a) 계산 표지
      others: [{ go: 29, actor: 'mat' }],
      order: [5, 29], absentGo: [], absentText: [/원인 하나로 정해지지 않음/, /^다른 부위도 어긋남/], noContra: true,
      cfs: [{ label: '29박 맏이 턱 조정만 뺌(표지)', plan: vary(PLANS9.R155, [[29, 'mat']]), role: 'jaw', H: 8, upto: 41, failAt: null }],
      hos: [{ label: '7박 막내 날개 조정을 뺌(짚은 줄을 따름)', plan: vary(PLANS9.R155, [[7, 'maknae']]), beat: 31, role: 'wing', ok: true }],
      outs: [{ label: '7·29박을 뺀 계획(= 해법 B)', plan: vary(PLANS9.R155, [[7, 'maknae'], [29, 'mat']]), success: true }],
    },
    // ── N-17 (9단계 보완 — 처방 따라하기 검증의 막는 결함 R211: 교대 실패 처방이 의심을 늘려 패널 실패 박 전에 새 실패를 만드는 편집을 고르지 않음) ──
    {
      id: 'R211', item: 'N-17', level: 'main', plan: PLANS9.R211, at: 44, failBeat: 45, first: '45박 MISSED_BUS',
      roles: [], rej: ['42:mat:move:REQUIRED_BEAT_CONFLICT', '43:mat:move:REQUIRED_BEAT_CONFLICT'],
      lead: { go: 6, actor: 'maknae', text: `${HO9('맏이', '날개')}6박 조정을 빼기 — 그러면 39박 날개 교대 성공(다시 계산해 확인)` },
      causes: [{ go: 39, text: '39박 맏이 교대 실패 — 날개: 장치 그림자 q0 IoU 0.00 < 0.80 · 날개 창 안 장치: 가동 중인 날개 회전팔(1레일·2열) — 바퀴 주기·위상·장치 자리 확인' }],
      order: [39, 42, 43], absentGo: [33], absentText: [/33박 조정을 주기 4·위상 1/, /40박 의심 한도/, GENERAL_HO],
      cfs: [],
      hos: [
        { label: '원래 계획', plan: PLANS9.R211, beat: 39, role: 'wing', ok: false },
        { label: '처방대로 6박 막내 조정을 뺌', plan: vary(PLANS9.R211, [[6, 'maknae']]), beat: 39, role: 'wing', ok: true },
        { label: '보완 전 처방(33박 4·2 → 4·1) — 교대 자체는 성공', plan: vary(PLANS9.R211, [[33, 'mat']], [[33, 'mat', A8.tune('wingWheel', 4, 1)]]), beat: 39, role: 'wing', ok: true },
      ],
      outs: [
        { label: '원래 계획 — 40박까지', plan: PLANS9.R211, success: false, first: '45박 MISSED_BUS', upto: 40, failsUpto: 0, suspAt: 92 },
        { label: '처방대로 6박 조정을 뺀 계획(= 해법 A)', plan: vary(PLANS9.R211, [[6, 'maknae']]), success: true },
        {
          label: '보완 전 처방(33박 4·1) — 40박 의심 92 → 100, 첫 실패가 45박에서 40박으로 앞당겨짐',
          plan: vary(PLANS9.R211, [[33, 'mat']], [[33, 'mat', A8.tune('wingWheel', 4, 1)]]),
          success: false, first: '40박 SUSPICION', upto: 40, suspAt: 100,
        },
      ],
      shot: ['55-N17-교대실패처방-6박조정빼기-의심안늘림-R211-pixel7', "(9단계 보완, R211 — 처방 따라하기 막는 결함) 해법 A + 6박 막내 날개 2·0 + 33박 맏이 날개 4·2: 45박 막차 놓침 패널 첫 고칠 것 '맏이: 날개 필수 박(●)에 ‘교대’가 … — 6박 조정을 빼기 — 그러면 39박 날개 교대 성공(다시 계산해 확인)' [6박 보기] — 보완 전 처방 '33박 조정을 주기 4·위상 1로 바꾸기 …(이것만 고치면 40박 의심 한도 도달로 다시 멈춤 …)'(따르면 40박 의심 92 → 100 으로 첫 실패가 앞당겨짐) 없음"],
    },
  ].filter((c) => items.has(c.item));
  const setPlan8 = (page, pl) => (pl.sol === 'main-A' ? editA(page, pl.remove, pl.add) : editSol(page, pl.sol, pl.remove, pl.add));
  const roleCheck = (page, role, H, upto) => (H === 0 ? roleCueFrom(page, role, 0, upto) : roleAfterHandover(page, role, upto));
  const clickGo = async (page, sel) => {
    if (!(await page.locator(sel).count())) return null;
    await page.locator(sel).first().tap();
    await settle(page);
    return g(page, () => ({ ...window.__game.ui(), overlay: !!document.querySelector('[data-testid=fail-panel]') }));
  };
  const rows = [];
  const { ctx, page } = await openPage(PIXEL7, 'blame8');
  try {
    await fresh(page);
    let lv = null;
    for (const c of CASES) {
      let stage = `${c.id} 계획`;
      try {
        if (lv !== c.level) {
          await g(page, (id) => window.__game.load(id), c.level);
          await settle(page);
          lv = c.level;
        }
        const info = await setPlan8(page, c.plan);
        // 12단계 L7 (c): 기본 패널 예산 64 — 예산 48 의 갈래를 보는 사례는 검수 훅으로 예산을 걸고(진단·미리 진단 캐시를 비움) 끝나면 되돌린다
        if (c.budget) await g(page, (b) => window.__game.diagBudget(b), c.budget);
        stage = `${c.id} 실패 패널`;
        const ms = await stepToPanel(page, c.at);
        const fp = await readFailPanel(page);
        const panelText = await g(page, () => document.querySelector('[data-testid=fail-panel]')?.textContent ?? '');
        const eng = await g(
          page,
          (failBeat) => {
            const o = window.__game.outcome();
            const f0 = o.failures[0];
            const rej = [];
            for (let n = 1; n <= failBeat; n++) for (const a of window.__game.report(n)?.actions ?? []) if (!a.ok && !a.auto) rej.push(`${n}:${a.actorId}:${a.action.type}:${a.reason}`);
            return { first: f0 ? `${f0.beat}박 ${f0.reason}${f0.roleId ? ` ${f0.roleId}` : ''}` : '-', rej };
          },
          c.failBeat,
        );
        // 역할별 H·F(엔진 보고서, 화면과 따로): H = 성공 교대 박(사전 설치 0), F = H 뒤 그 역할 큐 첫 실패
        const roleF = [];
        for (const r of c.roles) {
          const x = await roleCheck(page, r.role, r.H, c.failBeat);
          roleF.push({ ...r, got: x, ok: x.H === r.H && x.failAt === r.F && (r.F === null || x.kind === r.kind) });
        }
        if (c.shot) await shot(page, c.shot[0], c.shot[1]);
        const lead = fp.diag[0] ?? null;
        const causeGos = fp.diag.filter((d) => d.kind === '원인').map((d) => Number((d.go ?? '').replace('diag-go-', '')) || null);
        const pointed = [...new Set(fp.diag.map((d) => Number((d.go ?? '').replace('diag-go-', ''))).filter((n) => n > 0))];
        // 첫 고칠 것 [N박 보기] → 그 배우·그 박, 패널 닫힘
        stage = `${c.id} [${c.lead.go}박 보기]`;
        const go = await clickGo(page, `[data-testid=fail-panel] .diag.fix.lead [data-testid=diag-go-${c.lead.go}]`);
        // 같은 계획·같은 실패 다시 열기(캐시) — 다른 부위 줄의 [N박 보기]도 여기서 누름
        stage = `${c.id} 다시 열기`;
        const ms2 = await stepToPanel(page, c.at);
        const others = [];
        for (const o of c.others ?? []) {
          others.push({ ...o, ui: await clickGo(page, `[data-testid=fail-panel] .diag.cause [data-testid=diag-go-${o.go}]`) });
          if (o !== c.others[c.others.length - 1]) await stepToPanel(page, c.at);
        }
        // 9단계: 그 밖의 줄(고칠 것·원인) 전문 대조 + [N박 보기] → 그 배우·그 박(H4 '함께 고칠 것' 조정 박 줄, H6 걸쇠 유지 처방 줄 등)
        const mores = [];
        for (const m of c.more ?? []) {
          if (!(await page.locator('[data-testid=fail-panel]').count())) await stepToPanel(page, c.at);
          mores.push({ ...m, ui: await clickGo(page, `[data-testid=fail-panel] .diag.${m.kind} [data-testid=diag-go-${m.go}]`) });
        }
        await closePanel(page);
        // 위상 가정 시험(G4) 독립 확인: 3박 못을 빨래집게로 옮겨 건 계획 — 원래 위상 1 이면 8박 교대 실패(지정 서브포즈 하나는 ≥ 0.80), 7박 위상 0 조정을 더하면 성공
        let relink = null;
        if (c.relink) {
          stage = `${c.id} 다시 걸기 계산`;
          const h8 = async (pl) => {
            await setPlan8(page, pl);
            return g(page, () => {
              const h = window.__game.report(8)?.handovers?.find((x) => x.roleId === 'jaw') ?? null;
              const a3 = window.__game.report(3)?.actions.find((a) => a.actorId === 'maknae') ?? null;
              const a7 = window.__game.report(7)?.actions.find((a) => a.actorId === 'maknae' && a.action.type === 'tune') ?? null;
              return { ok: h?.ok ?? null, dev: h?.deviceIoU ?? [], a3: a3 ? (a3.ok ? 'ok' : a3.reason) : '-', a7: a7 ? (a7.ok ? 'ok' : a7.reason) : '-' };
            });
          };
          const nail = { type: 'attach', tool: 'jawNail', source: 'jawWheel', actuator: 'clamp' };
          const only = await h8(vary(c.plan, [[3, 'maknae']], [[3, 'maknae', nail]]));
          const fixed = await h8(vary(c.plan, [[3, 'maknae']], [[3, 'maknae', nail], [7, 'maknae', A8.tune('jawWheel', 4, 0)]]));
          relink = {
            only,
            fixed,
            ok: only.a3 === 'ok' && only.ok === false && Math.max(...only.dev) >= 0.8 && Math.min(...only.dev) < 0.8 && fixed.a3 === 'ok' && fixed.a7 === 'ok' && fixed.ok === true,
          };
        }
        // 반사실 독립 확인: 행동을 뺀 계획을 브라우저 엔진으로 다시 계산(H·그 역할 큐 첫 실패)
        stage = `${c.id} 반사실`;
        const cf = [];
        for (const x of c.cfs) {
          await setPlan8(page, x.plan);
          const r = await roleCheck(page, x.role, x.H, x.upto);
          cf.push({ ...x, r, ok: r.H === x.H && r.failAt === x.failAt && (x.failAt === null || r.kind === x.kind) });
        }
        // 교대 독립 확인(8단계 보완): 계획마다 그 박 그 역할 교대 성공 여부(엔진 보고서)
        stage = `${c.id} 교대 다시 계산`;
        const hos = [];
        for (const x of c.hos ?? []) {
          await setPlan8(page, x.plan);
          const got = await g(page, ({ beat, role }) => window.__game.report(beat)?.handovers.find((h) => h.roleId === role) ?? null, { beat: x.beat, role: x.role });
          hos.push({ ...x, got: got ? { ok: got.ok, dev: got.deviceIoU } : null, pass: !!got && got.ok === x.ok });
        }
        // 가동 박 독립 확인(8단계 보완 B2): 원래 계획의 빈 칸에 '가동' 하나를 넣어 브라우저 엔진으로 다시 계산 — 받아들여졌는지·교대 박 H 에 교대 성공인지
        let starts = null;
        if (c.starts) {
          stage = `${c.id} 가동 박 다시 계산`;
          await setPlan8(page, c.plan);
          const srows = await g(
            page,
            ({ wheel, role, H, slots, actors, beats }) => {
              const base = window.__game.plan();
              const cand = slots ?? actors.flatMap((a) => beats.map((b) => [b, a]));
              const out = [];
              for (const [b, a] of cand) {
                if (base.entries.some((e) => e.beat === b && e.actor === a)) continue;
                const p = JSON.parse(JSON.stringify(base));
                p.entries.push({ beat: b, actor: a, action: { type: 'start', wheel } });
                window.__game.setPlan(p);
                const act = window.__game.report(b)?.actions.find((x) => x.actorId === a && x.action.type === 'start') ?? null;
                const h = window.__game.report(H)?.handovers.find((x) => x.roleId === role) ?? null;
                const st = !act?.ok ? 'rejected' : h?.ok ? 'ok' : 'fail';
                out.push({ key: `${b}:${a}`, st, reason: act && !act.ok ? act.reason : null, dev: h ? h.deviceIoU : [] });
              }
              window.__game.setPlan(base);
              return out;
            },
            { wheel: c.starts.wheel, role: c.starts.role, H: c.starts.H, slots: c.starts.slots ?? null, actors: c.starts.actors ?? null, beats: c.starts.beats ?? null },
          );
          const w = c.starts.want;
          const pass =
            w === 'none'
              ? srows.length > 0 && srows.some((r) => r.st === 'fail') && !srows.some((r) => r.st === 'ok')
              : Object.entries(w).every(([k, v]) => srows.find((r) => r.key === k)?.st === v);
          starts = { rows: srows, pass };
        }
        const outs = [];
        for (const x of c.outs) {
          await setPlan8(page, x.plan);
          const o = await outcomeUpto(page, x.upto ?? c.failBeat);
          const ok =
            o.success === x.success && (x.first === undefined || o.first === x.first) && (x.failsUpto === undefined || o.failsUpto === x.failsUpto) && (x.suspAt === undefined || o.suspAt === x.suspAt) &&
            // 13단계 M4: 인사(창 안)·이른 인사 횟수
            (x.bow === undefined || o.bowCount === x.bow) && (x.early === undefined || o.earlyBows === x.early);
          outs.push({ ...x, o, ok });
        }
        const leadOk = !!lead && lead.kind === '고칠 것' && lead.lead && lead.go === `diag-go-${c.lead.go}` && lead.text === c.lead.text && !(c.leadNot ?? []).some((re) => re.test(lead.text));
        const causeOk = c.causes.every((x) => fp.diag.some((d) => d.kind === '원인' && d.go === `diag-go-${x.go}` && d.text === x.text));
        const orderOk = JSON.stringify(causeGos) === JSON.stringify(c.order);
        const absentOk = !c.absentGo.some((n) => pointed.includes(n)) && !fp.diag.some((d) => c.absentText.some((re) => re.test(d.text)));
        const othersOk = (c.others ?? []).every((o, i) => others[i]?.ui?.selectedActor === o.actor && others[i]?.ui?.planBeat === o.go && others[i]?.ui?.overlay === false);
        const moreLine = (m) => fp.diag.find((d) => d.kind === (m.kind === 'fix' ? '고칠 것' : '원인') && d.go === `diag-go-${m.go}` && (m.text ? d.text === m.text : d.text.includes(m.has))) ?? null;
        // 9단계 H6 a: '…부터 (원인 하나로 정해지지 않음)' 줄이 있는데 같은 패널의 고칠 것 줄이 그 부위를 [N박 보기]로 짚으면 모순
        const contra = c.noContra
          ? fp.diag.filter((d) => /\(원인 하나로 정해지지 않음\)/.test(d.text) && fp.diag.some((x) => x.kind === '고칠 것' && x.go && x.text.startsWith(`${/어긋남: (\S+) /.exec(d.text)?.[1]} `)))
          : [];
        const moreOk = (c.more ?? []).every((m, i) => !!moreLine(m) && mores[i]?.ui?.selectedActor === m.actor && mores[i]?.ui?.planBeat === m.go && mores[i]?.ui?.overlay === false);
        const ok =
          info.ok && JSON.stringify(eng.rej) === JSON.stringify(c.rej ?? []) && fp.panel && fp.beat === c.failBeat && eng.first === c.first &&
          roleF.every((r) => r.ok) && leadOk && causeOk && orderOk && absentOk &&
          go?.selectedActor === c.lead.actor && go?.planBeat === c.lead.go && go?.overlay === false && othersOk && moreOk && contra.length === 0 &&
          (!c.relink || relink?.ok) && cf.every((x) => x.ok) && hos.every((x) => x.pass) && (!c.starts || starts?.pass) && outs.every((x) => x.ok) && !/undefined|NaN/.test(panelText);
        rows.push({ c, ok, info, ms, ms2, fp, eng, roleF, lead, causeGos, pointed, go, others, mores, moreOk, contra, relink, cf, hos, starts, outs });
      } catch (e) {
        rows.push({ c, ok: false, err: `[${stage}] ${String(e.message).split('\n')[0]}` });
      } finally {
        if (c.budget) await g(page, () => window.__game.diagBudget(null)).catch(() => {});
      }
    }
  } catch (e) {
    rows.push({ c: { id: '준비', item: [...items][0] }, ok: false, err: String(e.message).split('\n')[0] });
  } finally {
    await closePage(ctx, page);
  }
  const rfStr = (r) => `${r.role} 교대 ${r.got.H === 0 ? '없음(사전 설치, H = 0)' : `${r.got.H}박`}·큐 첫 실패 ${r.got.failAt ? `${r.got.failAt}박 ${r.got.kind}` : '없음'}(기대 ${r.F ?? '없음'})${r.ok ? '' : ' ✕'}`;
  const str = (r) =>
    r.err
      ? `${r.c.id}: 예외 ${r.err}`
      : `${r.c.id}: 계획 ${r.info.n}개·거부 ${r.eng.rej.length}건${r.eng.rej.length ? `[${r.eng.rej.join(' ')}]` : ''}, ${r.fp.beat}박 멈춤(첫 실패 ${r.eng.first}); 엔진 보고서 ${r.roleF.map(rfStr).join(', ') || '-'}; ${diagStr(r.fp)}; ` +
        `원인 줄 박 순서 [${r.causeGos.join(',')}](기대 [${r.c.order.join(',')}]), 지목 박 [${r.pointed.join(',')}]${r.c.absentGo.length ? `(없어야 함 [${r.c.absentGo.join(',')}])` : ''}; ` +
        `첫 고칠 것(맨 앞 ${r.lead?.lead ? '예' : '아니오'}·전문 ${r.lead?.text === r.c.lead.text ? '일치' : '불일치 ✕'}) [${r.c.lead.go}박 보기] → ${r.go ? `${r.go.selectedActor}·계획 박 ${r.go.planBeat}·패널 ${r.go.overlay ? '남음' : '닫힘'}` : '버튼 없음'}` +
        `${r.others.length ? `; 다른 부위 줄 ${r.others.map((o) => `[${o.go}박 보기] → ${o.ui ? `${o.ui.selectedActor}·계획 박 ${o.ui.planBeat}·패널 ${o.ui.overlay ? '남음' : '닫힘'}` : '버튼 없음'}`).join(', ')}` : ''}` +
        `${r.c.noContra ? `; '원인 하나로 정해지지 않음' 모순 줄 ${r.contra.length}개${r.contra.length ? ' ✕' : ''}` : ''}` +
        `${r.mores?.length ? `; 그 밖의 줄 ${r.mores.map((m) => `${m.kind === 'fix' ? '고칠 것' : '원인'}「${m.text ?? `…${m.has}…`}」[${m.go}박 보기] → ${m.ui ? `${m.ui.selectedActor}·계획 박 ${m.ui.planBeat}·패널 ${m.ui.overlay ? '남음' : '닫힘'}` : '버튼 없음'}`).join(', ')}${r.moreOk ? '' : ' ✕'}` : ''}` +
        `${r.relink ? `; 다시 걸기 계산(3박 못 → 빨래집게): 위상 1 그대로 8박 교대 ${r.relink.only.ok ? '성공' : '실패'}·장치 IoU ${r.relink.only.dev.map(fix2).join('/')} / + 7박 위상 0 조정(${r.relink.fixed.a7}) 8박 교대 ${r.relink.fixed.ok ? '성공' : '실패'}·${r.relink.fixed.dev.map(fix2).join('/')}${r.relink.ok ? '' : ' ✕'}` : ''}` +
        `${r.cf.length ? `; 반사실 다시 계산 ${r.cf.map((x) => `${x.label} → ${x.r.H === 0 ? '' : `교대 ${x.r.H ?? '없음'}박·`}${x.role} 큐 ${x.r.failAt ? `${x.r.failAt}박 ${x.r.kind} 실패` : `${x.upto}박까지 통과`}${x.ok ? '' : ' ✕'}`).join(', ')}` : ''}` +
        `${r.hos?.length ? `; 교대 다시 계산 ${r.hos.map((x) => `${x.label} → ${x.beat}박 ${x.role} 교대 ${x.got ? `${x.got.ok ? '성공' : '실패'}(장치 IoU ${x.got.dev.map(fix2).join('/')})` : '없음'}${x.pass ? '' : ' ✕'}`).join(', ')}` : ''}` +
        `${r.starts ? `; 가동 하나 넣어 다시 계산(${r.c.starts.H}박 ${r.c.starts.role} 교대) ${r.starts.rows.map((x) => `${x.key.replace(':', '박 ')} ${x.st === 'ok' ? '성공' : x.st === 'fail' ? `실패(${x.dev.map(fix2).join('/')})` : `거부 ${x.reason}`}`).join(', ')}${r.starts.pass ? '' : ' ✕'}` : ''}` +
        `${r.outs.length ? `; ${r.outs.map((x) => `${x.label} → ${x.o.success ? '성공' : `실패(첫 ${x.o.first})`}·의심 ${x.o.susp}${x.failsUpto !== undefined ? `·${x.upto}박까지 실패 ${x.o.failsUpto}건` : ''}${x.suspAt !== undefined ? `·${x.upto}박 의심 ${x.o.suspAt}` : ''}${x.bow !== undefined || x.early !== undefined ? `·인사 ${x.o.bowCount}회·이른 인사 ${x.o.earlyBows}회` : ''}${x.ok ? '' : ' ✕'}`).join(', ')}` : ''}` +
        `; 클릭 → 패널 ${r.ms ?? '-'}ms(다시 열기 ${r.ms2 ?? '-'}ms)${r.ok ? '' : ' ✕'}`;
  const pick = (item) => rows.filter((r) => r.c.item === item);
  const rec = (item, n, title) => {
    if (!items.has(item)) return;
    const rs = pick(item);
    record(item, title, env, rs.length === n && rs.every((r) => r.ok) ? 'PASS' : 'FAIL', rs.map(str).join(' / ') || '사례 없음');
  };
  rec(
    'N-11',
    3,
    "(8단계 G1 침입 장치·G3 잔여 원인) I5(10박 연결 안 한 꼬리 부채) → 첫 고칠 것 '10박 꼬리 부채 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기'[10박 보기] → 둘째·10, 8박 지목 없음 / U1(40박 큰 우산) → 40박 맏이, 다른 부위 줄 없음 / O3(20박 정지 + 22박 4·1) → 20박 정지 + '(이것만 고치면 23박(●) 꼬리 큐에서 다시 어긋남 …)' — 행동을 뺀 계획 다시 계산과 일치(성공 또는 잔여 박에서 실패)",
  );
  rec(
    'N-12',
    3,
    "(8단계 G5 의심 갈래·G6 다른 부위) U6(9박 맏이 큰 우산 통로) 32박 SUSPICION → (1) 역할 큐 지목 '9박 큰 우산 설치를 빼거나 …'[9박 보기] → 맏이·9(오차 박 [5박 보기]가 첫 줄 아님) / U8(우산 3레일·1열) → (2) 의심 반사실 '이 행동을 빼면 32박까지 의심 8 < 100(다시 계산해 확인)' = 다시 계산 / X1 → '다른 부위도 어긋남: 날개 42박(●)부터 — 40박 맏이: 날개 바퀴 정지(이 행동을 빼면 통과 — 다시 계산해 확인)'(12단계 L8 a 표지)[40박 보기] → 맏이·40",
  );
  rec(
    'N-8e',
    1,
    "(8단계 G4 위상 시험·9단계 H4 실제 편집) T1-위상1(집게 2레일·1열, 5박 위상 1) → 첫 고칠 것 '…(빨래집게(2레일·1열))는 자리는 맞음 — 3박 못을 그 장치로 옮겨 걸고 5박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 4·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)'[3박 보기] → 막내·3 + '함께 고칠 것(3박 옮겨 걸기와 함께) — 5박 막내: …'[5박 보기] → 막내·5, '지금 자리로는 맞지 않음'·옛 '턱 바퀴 위상을 0으로 조정(교대 전 빈 박)' 없음 / 다시 걸기 계산: 위상 1 그대로 실패(0.13/0.94)·두 줄 모두(5박 4·0) 성공·7박 위상 0 조정 더하면 성공",
  );
  rec(
    'N-13',
    1,
    "(8단계 G2 사전 설치 역할) 리허설 2 R2a(2박 막내 턱 바퀴 정지) → 첫 고칠 것 [2박 보기] → 막내·2, 원인 '처음부터 장치가 맡은 턱(교대 없음) — 4박(●) 턱 큐부터 어긋남', '0박' 없음 — 2박을 뺀·3박 재가동을 더한 계획 성공",
  );
  rec(
    'N-14',
    5,
    "(8단계 보완 — 처방 따라하기 검증의 막는 결함 B1·B2, 개선 I-c) B1 81068(해법 B 2박 꼬리 위상 3) 32박 SUSPICION → 첫 고칠 것 '2박 조정을 주기 4·위상 0으로 바꾸기 … 15박 꼬리 교대도 성립'[2박 보기] → 둘째·2, 옛 '4박 꼬리 부채 설치를 빼…' 없음(따르면 15박 교대가 깨져 35박 MISSED_BUS) / B2 81037(A − 8박 꼬리 가동) → '16박에 둘째가 꼬리 바퀴 ‘가동’'[16박 보기](18박 가동은 토글 홀짝이 반대라 실패, 17박은 거부) / B2 82014(리허설 1, 위상 3 + 6박 정지) → '3박 조정을 … 위상 0으로 바꾸고 7박에 … 가동'[3박 보기](가동만으로는 실패) / main-frozen-jaw → '어느 빈 박에 가동해도 8박 교대가 성립하지 않음(계산해 봄)' = 빈 칸마다 가동을 넣은 다시 계산 / I-c 81012 → 첫 고칠 것 12박 옮기기, 21박 턱 정지는 '다른 부위도 어긋남' 줄(12단계 L8 a 표지 '(이 행동을 빼면 통과 — 다시 계산해 확인)') — 처방대로 고친 계획을 브라우저 엔진으로 다시 계산해 성공·단정 일치",
  );
  rec(
    'N-15',
    4,
    "(9단계 H3·H4 — 8단계 검토관 wingphase·phasefix) wingphase 대표 2건: 해법 A 5박 맏이 날개 4·1 → 45박 막차 놓침 첫 고칠 것 '5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 1) — 그러면 39박 날개 교대 성공(다시 계산해 확인)'[5박 보기] → 맏이·5, 해법 B + 7박 막내 날개 4·3 → '7박 조정을 빼기 — 그러면 31박 날개 교대 성공'[7박 보기] → 막내·7(일반 문구 '…장치 자리를 확인' 없음) / main-A 날개 4·0(phaseFix 사례) → 31박 의심 첫 고칠 것 '5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 4·위상 0)'[5박 보기] = 실제 조정을 바꿀 박(가정 위상 1 을 5박에 넣으면 39박 교대 실패) / 꼬리 D1(토글) → 첫 고칠 것 '8박 꼬리 못을 그 장치로 옮겨 걸고 10박 조정을 주기 4·위상 2로 바꾸기 …'[8박 보기] + '함께 고칠 것 … 10박 둘째'[10박 보기](옮겨 걸기만은 19박 실패, 둘 다 따르면 성공) — 처방대로 고친 계획을 브라우저 엔진으로 다시 계산해 그 교대 성공",
  );
  rec(
    'N-16',
    5,
    "(9단계 H1·H5·H6, 12단계 예산 64·L8 a) R144(해법 B + 6박 막내 못→꼬리 부채 + 7박 막내 날개 4·3 + 13박 맏이 턱 4·1) 30박 의심 → 첫 고칠 것 '6박 연결을 빼거나 못·캠 연결(…)을 바꾸기 — 15박 꼬리 교대도 성립'[6박 보기] → 막내·6, 4박 날개 캠 연결 빼기 없음 — 처방 + 7박을 빼면 31박 날개 교대 성공(옛 처방 + 7박은 실패 = 교대를 잃음), (12단계) 턱 다른 부위 줄 '…13박 맏이: … (이 행동을 빼면 통과 — 다시 계산해 확인)'[13박 보기] → 맏이·13 — 13박만 빼면 30박까지 턱 큐 통과 / R1b(리허설 1 9박 막내 턱 2·0) 14박 걸쇠 유지 '움직임' → '9박 조정을 빼거나 …(그 전 값 주기 4·위상 0)'[9박 보기] → 막내·9, 빼면 성공 / R24(case24) → '(원인 하나로 정해지지 않음)' 모순 줄 0, 날개 처방 줄 [12박 보기] → 맏이·12, 첫 고칠 것 '17박 꼬리 회전팔 설치를 빼거나 … (같은 박(45박) 맏이 막차 놓침은 이 패널의 다른 항목 — 따로 고침)'(12단계 예산 64 — 동반 처방과 함께 확인)[17박 보기] → 둘째·17 — 빼면 45박 실패는 막차 놓침뿐·의심 44, 12·17박을 빼면 성공 / R155(기본 64: (2) 갈래) '29박 조정을 빼거나 …'[29박 보기], 원인 '…이 행동을 빼면 41박까지 의심 76 < 100' = 다시 계산 / R155@48((3) 갈래 대표 — 예산 48 을 걸어) '오차 박을 탭해 …'[5박] + '부위별로 어긋남: 턱 31박(○)부터 — 29박 맏이 …(이 행동을 빼면 통과 — …)'[29박 보기] → 맏이·29, 모순 줄 0",
  );
  rec(
    'N-17',
    1,
    "(9단계 보완 — 처방 따라하기 막는 결함 R211) 해법 A + 6박 막내 날개 2·0 + 33박 맏이 날개 4·2 → 45박 막차 놓침 첫 고칠 것 '6박 조정을 빼기 — 그러면 39박 날개 교대 성공(다시 계산해 확인)'[6박 보기] → 막내·6, 보완 전 처방 '33박 조정을 주기 4·위상 1로 바꾸기 …'·'40박 의심 한도' 없음 — 브라우저 엔진 다시 계산: 6박을 빼면 39박 교대 성공·끝까지 성공, 33박 4·1 은 교대는 성공하지만 40박 의심 92 → 100 으로 첫 실패가 40박 SUSPICION 으로 앞당겨짐(편집이 만든 실패 = 고쳐짐 아님)",
  );
}

// ───────────────────────────── 10단계(J1~J6) 교대 보존 고쳐짐·후보 확장·신호 거부·줄 정리·값 순서·동반 실패 ─────────────────────────────

const ATT = (tool, source, actuator) => ({ type: 'attach', tool, source, actuator });
/**
 * 10단계 계획(tests/fixtures/blamePlans.ts WHEELSRC10_CASES·VALUE10_CASES·R80_CASE 와 같은 항목, wheelsrc A 꼬리 바퀴·R186 둘째 단계는 src/ui/diagnose.test.ts 10단계 사례,
 * R109·Z119 는 9단계 처방 따라하기·검토관 말뭉치 corpus9.json — .mjs 는 TS 고정물·말뭉치를 읽지 않으므로 여기 다시 적는다)
 */
const PLANS10 = {
  // J1·J2: 연결 바퀴를 잘못 고른 단일 실수(검토관 wheelsrc.ts·wheelsrcB.ts)
  WHEEL_A: { sol: 'main-A', remove: [[2, 'maknae']], add: [[2, 'maknae', ATT('jawNail', 'wingWheel', 'clamp')]] },
  WHEEL_B: { sol: 'main-B', remove: [[3, 'maknae']], add: [[3, 'maknae', ATT('jawCam', 'wingWheel', 'jawFan')]] },
  // J1: 실수 셋(Y210) — 하나로는 고쳐지지 않아 멈춘 바퀴 편집은 단서로만
  Y210: {
    sol: 'main-B',
    remove: [[2, 'maknae'], [3, 'maknae'], [6, 'dul']],
    add: [[2, 'maknae', A8.tune('jawWheel', 4, 3)], [3, 'maknae', ATT('jawNail', 'wingWheel', 'jawFan')], [6, 'dul', ATT('tailCam', 'jawWheel', 'headHinge')]],
  },
  // J5: wheelsrc A 의 동력원을 손이 닿지 않는 꼬리 바퀴로(2박 연결 OUT_OF_REACH 거부)
  WSRC_TAIL: { sol: 'main-A', remove: [[2, 'maknae']], add: [[2, 'maknae', ATT('jawNail', 'tailWheel', 'clamp')]] },
  // J5: 검토관 말뭉치 Z119 — 리허설 1 해법 − 2·3박 + 4박(턱 필수 박) 못 연결(REQUIRED_BEAT_CONFLICT 거부) → I-g
  Z119: { sol: 'reh1-A', remove: [[2, 'maknae'], [3, 'maknae']], add: [[4, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')]] },
  // J5: 9단계 따라하기 R109 — 해법 B + 6박 막내 못을 날개 바퀴로 머리 경첩에 + 20박 맏이 날개 회전팔 3레일·3열 + 21박 맏이 날개 4·2 → 9박 인사 래치 '이미 신호' 거부 → 110박 인사 실패
  R109: { sol: 'main-B', remove: [], add: [[6, 'maknae', ATT('jawNail', 'wingWheel', 'headHinge')], [20, 'mat', A8.install('wingArm', 2, 2)], [21, 'mat', A8.tune('wingWheel', 4, 2)]] },
  // J6: R186 둘째 단계(리허설 2 해법 + 4박 막내 턱 바퀴 4·3 + 4박 맏이 빨래집게 2레일·2열로 옮기기)
  R186_2: { sol: 'reh2-A', remove: [], add: [[4, 'maknae', A8.tune('jawWheel', 4, 3)], [4, 'mat', { type: 'shift', actuator: 'clamp', cell: { r: 1, c: 1 } }]] },
  // J3: X74(리허설 1 해법 + 6박 막내 턱 4·1 + 7박 막내 턱 2·1)
  X74: { sol: 'reh1-A', remove: [], add: [[6, 'maknae', A8.tune('jawWheel', 4, 1)], [7, 'maknae', A8.tune('jawWheel', 2, 1)]] },
  // J4: R80(해법 B + 12박 둘째 꼬리 회전팔 1레일·4열 + 16박 맏이 턱 4·2)
  R80: { sol: 'main-B', remove: [], add: [[12, 'dul', A8.install('tailArm', 0, 3)], [16, 'mat', A8.tune('jawWheel', 4, 2)]] },
};
/** J1 이전(9단계) 멈춘 바퀴 처방 — 5박 맏이 날개 바퀴 4·0 + 7박 막내 날개 바퀴 가동(따르면 8박 턱 교대는 성공하지만 날개 교대를 잃음) */
const OLD_WHEEL_FIX = (base) => vary(dropSol(base, [[5, 'mat']]), [[7, 'maknae']], [[5, 'mat', A8.tune('wingWheel', 4, 0)], [7, 'maknae', A8.start('wingWheel')]]);
const OLD_WHEEL_TEXT = /7박에 막내가 날개 바퀴 ‘가동’\(그러면/;

/**
 * 11단계 계획(tests/fixtures/blamePlans.ts K3_CASES Q8·K4_CASES Q53·K6_CASES S0·S7·S9·S2·K7_O47_ITEMS 와 같은 항목, R57·X10 은 10단계 검토관 corpus10c.json(bowchk.ts·(q) 묶음)
 * — .mjs 는 TS 고정물·말뭉치를 읽지 않으므로 여기 다시 적는다). '…F' = 패널 첫 고칠 것대로 고친 계획
 */
const ARM = (r, c) => A8.install('wingArm', r, c);
const PLANS11 = {
  // K3: 정각 탑승 해법 + 1박 맏이 날개 회전팔 2레일·3열 + 6박 둘째 꼬리 못 연결을 11박(꼬리 필수 박 — 거부)으로 → 35박 의심 + 둘째 막차 놓침
  Q8: { sol: 'main-deadline-exact', remove: [[6, 'dul'], [1, 'mat']], add: [[1, 'mat', ARM(1, 2)], [11, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')]] },
  // K4: 해법 A + 2박 막내 하품 캠을 날개 바퀴에(빨래집게) + 1박 맏이 날개 회전팔 설치 빠뜨림 → 20박 막내 막차 놓침(날개 교대도 원래 실패)
  Q53: { sol: 'main-A', remove: [[2, 'maknae'], [1, 'mat']], add: [[2, 'maknae', ATT('jawCam', 'wingWheel', 'clamp')]] },
  // K5: 곧바로 달리기 해법의 9박 맏이 인사 래치 자리에 날개 캠 → 날개 바퀴 → 머리 경첩(래치 예약 없음) → 110박 인사 실패
  R57: { sol: 'main-run-straight', remove: [[9, 'mat']], add: [[9, 'mat', ATT('wingCam', 'wingWheel', 'headHinge')]] },
  // K6 (s) 퇴장 이동: S7 = B 의 34박 맏이 통로 이동을 36박으로(35박 퇴장 거부), S9 = B 의 35박 맏이 퇴장 빠뜨림,
  //  S2 = 쉬며 걷기의 12박 막내 통로 이동 빠뜨림 + 2박 둘째 꼬리 2·1(13박 퇴장 거부), S0 = 리허설 1 의 9박 막내 퇴장을 6박으로(교대 전 — STILL_BOUND)
  S7: { sol: 'main-B', remove: [[34, 'mat']], add: [[36, 'mat', WALK_PASS]] },
  S9: { sol: 'main-B', remove: [[35, 'mat']], add: [] },
  S2: { sol: 'main-rest-walk', remove: [[2, 'dul'], [12, 'maknae']], add: [[2, 'dul', A8.tune('tailWheel', 2, 1)]] },
  S0: { sol: 'reh1-A', remove: [[9, 'maknae']], add: [[6, 'maknae', WALK_OUT]] },
  // K7: X10 = A + 13박 맏이 큰 우산 3레일·3열 + 17박 맏이 집게 3레일·1열로 + 18박 둘째 큰 우산 3레일·4열로 → 36박 의심, O47 = 리허설 1 + 6박 막내 집게 2레일·2열로(QA O-47)
  X10: {
    sol: 'main-A',
    remove: [],
    add: [[13, 'mat', A8.install('umbrella', 2, 2)], [17, 'mat', { type: 'shift', actuator: 'clamp', cell: { r: 2, c: 0 } }], [18, 'dul', { type: 'shift', actuator: 'umbrella', cell: { r: 2, c: 3 } }]],
  },
  O47: { sol: 'reh1-A', remove: [], add: [[6, 'maknae', { type: 'shift', actuator: 'clamp', cell: { r: 1, c: 1 } }]] },
  // 11단계 보완 K7′(tests/fixtures/blamePlans.ts K7P_CASES R185·T14·K7P_MEANS_ITEMS Q29 와 같은 항목):
  //  R185 = 해법 B + 24박 맏이 날개 부채 3레일·3열로 옮기기 + 33박 맏이 큰 우산 3레일·3열 설치(원래 그 칸에 부채가 있어 CELL_HAS_DEVICE) → 31박 날개 교대 실패 → 45박 맏이 막차 놓침
  R185: { sol: 'main-B', remove: [], add: [[24, 'mat', { type: 'shift', actuator: 'wingFan', cell: { r: 2, c: 2 } }], [33, 'mat', A8.install('umbrella', 2, 2)]] },
  //  T14 = 해법 A − 10·11박 막내 + 7박 막내 날개 2·1 + 9박 막내 달려서 퇴장 + 33박 맏이 큰 우산 2레일·3열 + 41박 맏이 큰 우산 3레일·1열(원래 NO_TOOL) → 35박 의심
  T14: {
    sol: 'main-A',
    remove: [[10, 'maknae'], [11, 'maknae']],
    add: [[7, 'maknae', A8.tune('wingWheel', 2, 1)], [9, 'maknae', { type: 'move', path: [{ r: 1, c: 2 }, { exit: 'trap' }], gait: 'run' }], [33, 'mat', A8.install('umbrella', 1, 2)], [41, 'mat', A8.install('umbrella', 2, 0)]],
  },
  //  Q29(대조) = 해법 B − 1박 막내 턱 부채 설치 + 5박 맏이 날개 4·0 → 3박 막내 하품 캠 연결 NO_SUCH_ACTUATOR·8박 턱 교대 실패 → 20박 막내 막차 놓침
  Q29: { sol: 'main-B', remove: [[1, 'maknae'], [5, 'mat']], add: [[5, 'mat', A8.tune('wingWheel', 4, 0)]] },
};
{
  const P = PLANS11;
  P.Q8F = vary(P.Q8, [[1, 'mat']], [[1, 'mat', ARM(0, 1)]]); // 첫 고칠 것대로(1박 칸 1레일·2열)
  P.Q8F2 = vary(P.Q8F, [[11, 'dul']], [[12, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')]]); // + 둘째 처방(11박 연결 → 12박)
  P.Q8OLD2 = vary(dropSol(P.Q8, [[4, 'dul']]), [[11, 'dul']], [[12, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')]]); // 10단계 처방(4박 빼기) + 같은 둘째 처방
  P.Q53F = vary(P.Q53, [[2, 'maknae']], [[2, 'maknae', ATT('jawCam', 'jawWheel', 'clamp')]]); // 첫 고칠 것대로(2박 동력원 → 턱 바퀴)
  P.Q53F2 = vary(P.Q53F, [], [[1, 'mat', ARM(0, 1)]]); // + 맏이 처방(1박 날개 회전팔 1레일·2열) = 해법 A
  P.Q53OLD = OLD_WHEEL_FIX(P.Q53); // 10단계 retune(5박 4·0 + 7박 막내 날개 바퀴 가동)
  P.Q53OLD2 = vary(P.Q53OLD, [], [[1, 'mat', ARM(0, 1)]]); // + 맏이 실수 되돌림
  P.R57F = vary(P.R57, [[9, 'mat']], [[9, 'mat', A8.latch]]); // 그 연결을 래치로 바꿈(= 곧바로 달리기 해법)
  P.S7F = vary(P.S7, [[36, 'mat']], [[34, 'mat', WALK_PASS]]);
  P.S9F = vary(P.S9, [], [[35, 'mat', WALK_OUT]]);
  const RUN_OUT = { type: 'move', path: [{ r: 1, c: 2 }, { exit: 'trap' }], gait: 'run' };
  P.S2F = vary(dropSol(P.S2, [[13, 'maknae']]), [], [[13, 'maknae', RUN_OUT]]);
  P.S2F2 = { sol: 'main-rest-walk', remove: [[12, 'maknae'], [13, 'maknae']], add: [[13, 'maknae', RUN_OUT]] }; // + 다른 부위 줄(2박 조정 2·0 = 해법 값)
  P.S0F = vary(P.S0, [[6, 'maknae']], [[9, 'maknae', WALK_OUT]]);
  P.X10F = vary(P.X10, [[13, 'mat']]);
  P.O47F = vary(P.O47, [[6, 'maknae']]);
  P.O47OLD = vary(dropSol(P.O47, [[1, 'maknae']]), [], [[7, 'maknae', { type: 'shift', actuator: 'clamp', cell: { r: 1, c: 0 } }]]); // 10단계 우회 처방 '1박 옮기기를 7박으로'
  P.R185F = vary(P.R185, [[24, 'mat']]); // 첫 고칠 것대로(24박 옮기기 빼기)
  P.R185F2 = vary(P.R185F, [[33, 'mat']]); // + 다음 패널 처방(33박 큰 우산 설치 빼기) = 해법 B
  P.T14F = vary(P.T14, [[33, 'mat']]); // 첫 고칠 것대로(33박 큰 우산 설치 빼기)
  P.Q29F = vary(P.Q29, [], [[1, 'maknae', A8.install('jawFan', 2, 0)]]); // 첫 고칠 것대로(1박 턱 부채 3레일·1열 넣기)
}

/**
 * 12단계 계획(L1~L8 — 11단계 완결성 검토관 topGaps 1·2·4·5, QA O-56~O-58). 말뭉치 계획은 항목 전체(FULL)로 다시 적는다(.mjs 는 말뭉치 JSON 을 읽지 않음):
 *  YY42·W6·YY53 = 검토관 11단계 새 적대 말뭉치 corpus11c.json(tests/fixtures/blamePlans.ts L1_YY42_ITEMS·L2_CASES W6 와 같은 계획), R15·Y27·Y33 = 처방 따라하기 850(phase10 follow corpus10.json),
 *  X89 = 처방 따라하기 X89 3단계 계획(L5_X89_ITEMS), main-late-* = 저장 해법(SPEC 반대 전략 — L3_CASES). '…F' = 패널 첫 고칠 것대로 고친 계획.
 */
const HANDOVER = { type: 'handover' };
const SHIFT = (actuator, r, c) => ({ type: 'shift', actuator, cell: { r, c } });
const RUN_EXIT = { type: 'move', path: [{ r: 1, c: 2 }, { exit: 'trap' }], gait: 'run' };
const FULL = (items, levelId = 'main') => ({ full: { levelId, entries: items.map(([beat, actor, action]) => ({ beat, actor, action })) } });
const PLANS12 = {
  // L1 YY42(검토관 topGap 1 — 밝히지 않은 인사 잃음): 2박 막내 하품 캠 → 날개 바퀴·날개 회전팔, 4박 둘째 꼬리 회전팔 1레일·3열, 4박 맏이 래치 → 날개 바퀴·날개 회전팔(거부)
  YY42: FULL([
    [1, 'maknae', A8.install('clamp', 1, 0)], [1, 'mat', A8.install('wingArm', 0, 1)], [2, 'dul', A8.tune('tailWheel', 2, 0)], [2, 'maknae', ATT('jawCam', 'wingWheel', 'wingArm')],
    [3, 'maknae', A8.tune('jawWheel', 4, 0)], [4, 'dul', A8.install('tailArm', 0, 2)], [4, 'mat', ATT('bowLatch', 'wingWheel', 'wingArm')], [5, 'maknae', A8.start('jawWheel')],
    [5, 'mat', A8.tune('wingWheel', 2, 0)], [6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')], [8, 'dul', A8.start('tailWheel')], [8, 'maknae', HANDOVER], [9, 'mat', A8.start('wingWheel')],
    [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT], [12, 'mat', A8.latch], [19, 'dul', HANDOVER], [24, 'dul', WALK_PASS], [25, 'dul', WALK_OUT], [33, 'mat', A8.tune('wingWheel', 4, 2)],
    [39, 'mat', HANDOVER], [42, 'mat', WALK_PASS], [43, 'mat', WALK_OUT],
  ]),
  // L1 (b) R15: 해법 B 계열 + 7박 막내 턱 부채 2레일·1열로 옮기기 + 25박 맏이 날개 부채 3레일·1열로 옮기기 + 26박 둘째 턱 바퀴 4·1 → 8박 턱 교대 실패
  R15: FULL([
    [1, 'maknae', A8.install('jawFan', 2, 0)], [1, 'mat', A8.install('wingFan', 2, 1)], [2, 'dul', A8.tune('tailWheel', 4, 0)], [2, 'maknae', A8.tune('jawWheel', 4, 0)],
    [3, 'maknae', ATT('jawCam', 'jawWheel', 'jawFan')], [4, 'dul', A8.install('tailFan', 2, 4)], [4, 'mat', ATT('wingCam', 'wingWheel', 'wingFan')], [5, 'maknae', A8.start('jawWheel')],
    [5, 'mat', A8.tune('wingWheel', 4, 2)], [6, 'dul', ATT('tailCam', 'tailWheel', 'tailFan')], [7, 'maknae', SHIFT('jawFan', 1, 0)], [8, 'maknae', HANDOVER], [8, 'mat', A8.start('wingWheel')],
    [9, 'mat', A8.latch], [10, 'dul', A8.start('tailWheel')], [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT], [15, 'dul', HANDOVER], [18, 'dul', WALK_PASS], [19, 'dul', WALK_OUT],
    [25, 'mat', SHIFT('wingFan', 2, 0)], [26, 'dul', A8.tune('jawWheel', 4, 1)], [31, 'mat', HANDOVER], [34, 'mat', WALK_PASS], [35, 'mat', WALK_OUT],
  ]),
  // L1 (a) Y27(10단계 J2 고정물): 해법 B 계열 + 3박 막내 하품 캠 작동기를 날개 부채로 → 4박 맏이 날개 캠 연결 거부·8박 턱 교대 실패
  Y27: FULL([
    [1, 'maknae', A8.install('jawFan', 2, 0)], [1, 'mat', A8.install('wingFan', 2, 1)], [2, 'dul', A8.tune('tailWheel', 4, 0)], [2, 'maknae', A8.tune('jawWheel', 4, 0)],
    [3, 'maknae', ATT('jawCam', 'jawWheel', 'wingFan')], [4, 'dul', A8.install('tailFan', 2, 4)], [4, 'mat', ATT('wingCam', 'wingWheel', 'wingFan')], [5, 'maknae', A8.start('jawWheel')],
    [5, 'mat', A8.tune('wingWheel', 4, 2)], [6, 'dul', ATT('tailCam', 'tailWheel', 'tailFan')], [8, 'maknae', HANDOVER], [8, 'mat', A8.start('wingWheel')], [9, 'mat', A8.latch],
    [10, 'dul', A8.start('tailWheel')], [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT], [15, 'dul', HANDOVER], [18, 'dul', WALK_PASS], [19, 'dul', WALK_OUT], [31, 'mat', HANDOVER],
    [34, 'mat', WALK_PASS], [35, 'mat', WALK_OUT],
  ]),
  // L2 W6(검토관 (w) — K4 과차단): 5박 막내 턱 바퀴 가동 빠뜨림 + 6박 둘째 꼬리 못을 턱 바퀴에(19박 꼬리 교대는 원래 실패)
  W6: FULL([
    [1, 'maknae', A8.install('clamp', 1, 0)], [1, 'mat', A8.install('wingArm', 0, 1)], [2, 'dul', A8.tune('tailWheel', 2, 0)], [2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')],
    [3, 'maknae', A8.tune('jawWheel', 4, 0)], [4, 'dul', A8.install('tailArm', 0, 4)], [4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')], [5, 'mat', A8.tune('wingWheel', 2, 0)],
    [6, 'dul', ATT('tailNail', 'jawWheel', 'tailArm')], [8, 'dul', A8.start('tailWheel')], [8, 'maknae', HANDOVER], [9, 'mat', A8.start('wingWheel')], [10, 'maknae', WALK_PASS],
    [11, 'maknae', WALK_OUT], [12, 'mat', A8.latch], [19, 'dul', HANDOVER], [24, 'dul', WALK_PASS], [25, 'dul', WALK_OUT], [33, 'mat', A8.tune('wingWheel', 4, 2)], [39, 'mat', HANDOVER],
    [42, 'mat', WALK_PASS], [43, 'mat', WALK_OUT],
  ]),
  // L2 W26: 잠금 전 엉뚱한 하품 해법의 3박 막내 턱 바퀴 2·0 → 2·1 + 6박 둘째 꼬리 못을 턱 바퀴에
  W26: { sol: 'main-early-double-yawn', remove: [[3, 'maknae'], [6, 'dul']], add: [[3, 'maknae', A8.tune('jawWheel', 2, 1)], [6, 'dul', ATT('tailNail', 'jawWheel', 'tailArm')]] },
  // L3 SPEC 반대 전략: 마감 박에 통로로 한 칸만 걷고 다음 박 퇴장
  LATE_MAKNAE: { sol: 'main-late-maknae', remove: [], add: [] },
  LATE_MAT: { sol: 'main-late-mat', remove: [], add: [] },
  // L5 X89 3단계(QA O-56): 해법 A + 28박 맏이 날개 부채 1레일·3열 설치 + 32박 그 부채를 3레일·3열로 옮기기 → 46박 날개 퇴장 뒤 큐 실패
  X89: { sol: 'main-A', remove: [], add: [[28, 'mat', A8.install('wingFan', 0, 2)], [32, 'mat', SHIFT('wingFan', 2, 2)]] },
  // L4 Y33: 1박 막내 빨래집게 3레일·3열 + 2박 하품 캠 → 날개 회전팔 + 6박 둘째 꼬리 못 → 빨래집게(첫 항목 자신의 처방은 일반 문구뿐)
  Y33: FULL([
    [1, 'maknae', A8.install('clamp', 2, 2)], [1, 'mat', A8.install('wingArm', 0, 1)], [2, 'dul', A8.tune('tailWheel', 2, 0)], [2, 'maknae', ATT('jawCam', 'jawWheel', 'wingArm')],
    [3, 'maknae', A8.tune('jawWheel', 4, 0)], [4, 'dul', A8.install('tailArm', 0, 4)], [4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')], [5, 'maknae', A8.start('jawWheel')],
    [5, 'mat', A8.tune('wingWheel', 4, 2)], [6, 'dul', ATT('tailNail', 'tailWheel', 'clamp')], [8, 'dul', A8.start('tailWheel')], [8, 'maknae', HANDOVER], [8, 'mat', A8.start('wingWheel')],
    [9, 'mat', A8.latch], [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT], [19, 'dul', HANDOVER], [26, 'dul', WALK_PASS], [27, 'dul', WALK_OUT], [39, 'mat', HANDOVER],
    [42, 'mat', WALK_PASS], [43, 'mat', WALK_OUT],
  ]),
  // L8 (a) YY53(검토관 (y)): 다른 부위 줄이 D1 연결 지목(계산하지 않은 지목 — 확인하지 못함 단서)
  YY53: FULL([
    [1, 'maknae', A8.install('jawFan', 2, 1)], [1, 'mat', A8.install('wingFan', 0, 2)], [2, 'dul', A8.tune('tailWheel', 2, 0)], [2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')],
    [3, 'maknae', A8.tune('jawWheel', 4, 0)], [4, 'dul', A8.install('tailArm', 1, 3)], [4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')], [5, 'maknae', A8.start('jawWheel')],
    [5, 'mat', A8.tune('wingWheel', 2, 0)], [6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')], [8, 'dul', A8.start('tailWheel')], [8, 'maknae', HANDOVER], [9, 'mat', A8.start('wingWheel')],
    [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT], [12, 'mat', A8.latch], [19, 'dul', HANDOVER], [24, 'dul', WALK_PASS], [25, 'dul', WALK_OUT], [33, 'mat', A8.tune('wingWheel', 4, 2)],
    [39, 'mat', HANDOVER], [42, 'mat', WALK_PASS], [43, 'mat', WALK_OUT],
  ]),
};
{
  const P = PLANS12;
  P.YY42F = vary(P.YY42, [], [[7, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')]]); // 첫 고칠 것대로(7박 못 연결 넣기)
  P.YY42OLD = vary(P.YY42, [], [[2, 'maknae', ATT('jawCam', 'jawWheel', 'clamp')]]); // 11단계 첫 고칠 것(2박 연결 바퀴·작동기 바꾸기 — 밝히지 않은 부작용)
  P.R15F = vary(P.R15, [[7, 'maknae']]); // 7박 옮기기 빼기
  P.Y27F = vary(P.Y27, [], [[3, 'maknae', ATT('jawCam', 'jawWheel', 'jawFan')]]); // 3박 작동기 → 턱 부채
  P.W6F = vary(P.W6, [], [[7, 'maknae', A8.start('jawWheel')]]); // 7박 막내 턱 바퀴 가동 넣기
  P.W6F2 = vary(P.W6F, [], [[6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')]]); // + 다음 패널 처방(6박 꼬리 못 바퀴 → 꼬리 바퀴)
  P.W26F = { sol: P.W26.sol, remove: P.W26.remove, add: [[3, 'maknae', A8.tune('jawWheel', 4, 0)], [6, 'dul', ATT('tailNail', 'jawWheel', 'tailArm')]] }; // 3박 조정 4·0
  P.W26F2 = { sol: P.W26.sol, remove: P.W26.remove, add: [[3, 'maknae', A8.tune('jawWheel', 4, 0)], [6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')]] }; // + 6박 바퀴 → 꼬리 바퀴
  P.LATE_MAKNAE_F = { sol: 'main-late-maknae', remove: [[20, 'maknae']], add: [[20, 'maknae', RUN_EXIT]] };
  P.LATE_MAT_F = { sol: 'main-late-mat', remove: [[45, 'mat']], add: [[45, 'mat', RUN_EXIT]] };
  P.X89F = vary(P.X89, [[28, 'mat']]); // 28박 설치 빼기
  P.X89OLD = vary(P.X89, [[32, 'mat']], [[32, 'mat', SHIFT('wingFan', 0, 3)]]); // 11단계 첫 고칠 것(32박 옮길 칸 1레일·4열)
  P.Y33F = vary(P.Y33, [], [[6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')]]); // 올린 처방대로(6박 작동기 → 꼬리 회전팔)
}

/**
 * 13단계 계획(M1·M2·M4·M5·M6·M7 대표 — .mjs 는 TS 고정물·말뭉치를 읽지 않으므로 여기 다시 적는다):
 *  MM756·MM4945 = 검토관 12단계 새 적대 (m)(phase12/critic/corpus12c.json), Q107 = 10단계 검토관 말뭉치(phase10/critic/corpus10c.json) — src/ui/diagnose.test.ts M1_PLANS 와 같은 항목,
 *  R145 = 해법 B + 8·14박 둘째 꼬리 부채 옮기기(1레일·5열·3레일·4열) + 16박 맏이 턱 4·2(diagnose.test.ts R145_PLAN),
 *  Y117·YY65 = tests/fixtures/blamePlans.ts M4_CASES, M5 = 해법 B + 6박 막내 못 → 날개 바퀴·머리 경첩(R177) + 8박 둘째 꼬리 못 → 턱 바퀴·머리 경첩(diagnose.test.ts M5_PLAN),
 *  DEP3·DEP4·L2B(BLOCKED)·L2L(LOST)·K5R(REJECT)·K5L(LOST)·FRESH = blamePlans.ts M6_* (손 셈 근거는 그 why·주석).
 */
const PLANS13 = {
  MM756: FULL([
    [1, 'maknae', A8.install('clamp', 1, 0)], [1, 'mat', A8.install('wingArm', 0, 1)], [2, 'dul', A8.tune('tailWheel', 2, 0)],
    [2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')], [3, 'maknae', A8.tune('jawWheel', 4, 0)], [4, 'dul', A8.install('tailArm', 0, 4)],
    [4, 'mat', ATT('wingCam', 'jawWheel', 'wingArm')], [5, 'maknae', A8.start('jawWheel')], [5, 'mat', A8.tune('wingWheel', 4, 2)],
    [6, 'dul', ATT('tailNail', 'jawWheel', 'tailArm')], [8, 'dul', A8.start('tailWheel')], [8, 'maknae', HANDOVER], [8, 'mat', A8.start('wingWheel')], [9, 'mat', A8.latch],
    [19, 'dul', HANDOVER], [19, 'maknae', WALK_PASS], [20, 'maknae', WALK_OUT], [34, 'dul', WALK_PASS], [35, 'dul', WALK_OUT], [39, 'mat', HANDOVER], [44, 'mat', WALK_PASS],
    [45, 'mat', WALK_OUT],
  ]),
  MM4945: FULL([
    [1, 'maknae', A8.install('clamp', 1, 0)], [1, 'mat', A8.install('wingArm', 0, 1)], [2, 'dul', A8.tune('tailWheel', 8, 0)],
    [2, 'maknae', ATT('jawNail', 'wingWheel', 'wingArm')], [3, 'maknae', A8.tune('jawWheel', 4, 0)], [4, 'dul', A8.install('tailArm', 0, 4)],
    [4, 'mat', ATT('wingNail', 'jawWheel', 'clamp')], [5, 'maknae', A8.start('jawWheel')], [5, 'mat', A8.tune('wingWheel', 4, 2)],
    [6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')], [8, 'dul', A8.start('tailWheel')], [8, 'maknae', HANDOVER], [8, 'mat', A8.start('wingWheel')], [9, 'mat', A8.latch],
    [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT], [19, 'dul', HANDOVER], [26, 'dul', WALK_PASS], [27, 'dul', WALK_OUT], [39, 'mat', HANDOVER], [42, 'mat', WALK_PASS],
    [43, 'mat', WALK_OUT],
  ]),
  Q107: FULL([
    [1, 'maknae', A8.install('clamp', 1, 0)], [1, 'mat', A8.install('wingArm', 0, 1)], [2, 'dul', A8.tune('tailWheel', 2, 0)],
    [2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')], [3, 'maknae', A8.tune('jawWheel', 4, 0)], [4, 'dul', A8.install('tailArm', 0, 4)],
    [4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')], [5, 'maknae', A8.start('jawWheel')], [6, 'dul', ATT('tailNail', 'tailWheel', 'headHinge')],
    [8, 'dul', A8.start('tailWheel')], [8, 'maknae', HANDOVER], [8, 'mat', A8.start('wingWheel')], [9, 'maknae', RUN_EXIT], [9, 'mat', A8.latch], [19, 'dul', HANDOVER],
    [26, 'dul', WALK_PASS], [27, 'dul', WALK_OUT], [39, 'mat', HANDOVER], [42, 'mat', WALK_PASS], [43, 'mat', WALK_OUT],
  ]),
  Y117: FULL([
    [1, 'maknae', A8.install('clamp', 1, 0)], [1, 'mat', A8.install('wingArm', 0, 1)], [2, 'dul', A8.tune('tailWheel', 4, 1)],
    [2, 'maknae', ATT('jawNail', 'wingWheel', 'headHinge')], [3, 'maknae', A8.tune('jawWheel', 4, 0)], [4, 'dul', A8.install('tailArm', 0, 4)],
    [4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')], [5, 'maknae', A8.start('jawWheel')], [5, 'mat', A8.tune('wingWheel', 4, 2)],
    [6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')], [8, 'dul', A8.start('tailWheel')], [8, 'maknae', HANDOVER], [8, 'mat', A8.start('wingWheel')],
    [9, 'mat', ATT('wingCam', 'jawWheel', 'clamp')], [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT], [19, 'dul', HANDOVER], [26, 'dul', WALK_PASS], [27, 'dul', WALK_OUT],
    [39, 'mat', HANDOVER], [42, 'mat', WALK_PASS], [43, 'mat', WALK_OUT],
  ]),
  YY65: FULL([
    [1, 'maknae', A8.install('clamp', 1, 0)], [1, 'mat', A8.install('wingArm', 0, 1)], [2, 'dul', A8.tune('tailWheel', 2, 1)],
    [2, 'maknae', ATT('jawCam', 'wingWheel', 'headHinge')], [3, 'maknae', A8.tune('jawWheel', 4, 0)], [4, 'dul', A8.install('tailArm', 0, 4)],
    [4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')], [5, 'maknae', A8.start('jawWheel')], [5, 'mat', A8.tune('wingWheel', 4, 2)],
    [6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')], [8, 'dul', A8.start('tailWheel')], [8, 'maknae', HANDOVER], [8, 'mat', A8.start('wingWheel')],
    [9, 'mat', ATT('wingCam', 'wingWheel', 'clamp')], [19, 'dul', HANDOVER], [19, 'maknae', WALK_PASS], [20, 'maknae', WALK_OUT], [34, 'dul', WALK_PASS],
    [35, 'dul', WALK_OUT], [39, 'mat', HANDOVER], [44, 'mat', WALK_PASS], [45, 'mat', WALK_OUT],
  ]),
  R177: FULL([
    [1, 'maknae', A8.install('jawFan', 2, 0)], [1, 'mat', A8.install('wingFan', 2, 1)], [2, 'dul', A8.tune('tailWheel', 4, 0)], [2, 'maknae', A8.tune('jawWheel', 4, 0)],
    [3, 'maknae', ATT('jawCam', 'jawWheel', 'jawFan')], [4, 'dul', A8.install('tailFan', 2, 4)], [4, 'mat', ATT('wingCam', 'wingWheel', 'wingFan')],
    [5, 'maknae', A8.start('jawWheel')], [5, 'mat', A8.tune('wingWheel', 4, 2)], [6, 'dul', ATT('tailCam', 'tailWheel', 'tailFan')],
    [6, 'maknae', ATT('jawNail', 'wingWheel', 'headHinge')], [8, 'maknae', HANDOVER], [8, 'mat', A8.start('wingWheel')], [9, 'mat', A8.latch],
    [10, 'dul', A8.start('tailWheel')], [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT], [15, 'dul', HANDOVER], [18, 'dul', WALK_PASS], [19, 'dul', WALK_OUT],
    [31, 'mat', HANDOVER], [34, 'mat', WALK_PASS], [35, 'mat', WALK_OUT],
  ]),
  M5: FULL([
    [1, 'maknae', A8.install('jawFan', 2, 0)], [1, 'mat', A8.install('wingFan', 2, 1)], [2, 'dul', A8.tune('tailWheel', 4, 0)], [2, 'maknae', A8.tune('jawWheel', 4, 0)],
    [3, 'maknae', ATT('jawCam', 'jawWheel', 'jawFan')], [4, 'dul', A8.install('tailFan', 2, 4)], [4, 'mat', ATT('wingCam', 'wingWheel', 'wingFan')],
    [5, 'maknae', A8.start('jawWheel')], [5, 'mat', A8.tune('wingWheel', 4, 2)], [6, 'dul', ATT('tailCam', 'tailWheel', 'tailFan')],
    [6, 'maknae', ATT('jawNail', 'wingWheel', 'headHinge')], [8, 'dul', ATT('tailNail', 'jawWheel', 'headHinge')], [8, 'maknae', HANDOVER], [8, 'mat', A8.start('wingWheel')],
    [9, 'mat', A8.latch], [10, 'dul', A8.start('tailWheel')], [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT], [15, 'dul', HANDOVER], [18, 'dul', WALK_PASS],
    [19, 'dul', WALK_OUT], [31, 'mat', HANDOVER], [34, 'mat', WALK_PASS], [35, 'mat', WALK_OUT],
  ]),
  R145: FULL([
    [1, 'maknae', A8.install('jawFan', 2, 0)], [1, 'mat', A8.install('wingFan', 2, 1)], [2, 'dul', A8.tune('tailWheel', 4, 0)], [2, 'maknae', A8.tune('jawWheel', 4, 0)],
    [3, 'maknae', ATT('jawCam', 'jawWheel', 'jawFan')], [4, 'dul', A8.install('tailFan', 2, 4)], [4, 'mat', ATT('wingCam', 'wingWheel', 'wingFan')],
    [5, 'maknae', A8.start('jawWheel')], [5, 'mat', A8.tune('wingWheel', 4, 2)], [6, 'dul', ATT('tailCam', 'tailWheel', 'tailFan')], [8, 'dul', SHIFT('tailFan', 0, 4)],
    [8, 'maknae', HANDOVER], [8, 'mat', A8.start('wingWheel')], [9, 'mat', A8.latch], [10, 'dul', A8.start('tailWheel')], [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT],
    [14, 'dul', SHIFT('tailFan', 2, 3)], [15, 'dul', HANDOVER], [16, 'mat', A8.tune('jawWheel', 4, 2)], [18, 'dul', WALK_PASS], [19, 'dul', WALK_OUT], [31, 'mat', HANDOVER],
    [34, 'mat', WALK_PASS], [35, 'mat', WALK_OUT],
  ]),
  DEP3: FULL([
    [1, 'maknae', A8.install('clamp', 1, 0)], [1, 'mat', A8.install('wingArm', 0, 1)], [2, 'dul', A8.tune('tailWheel', 2, 0)],
    [2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')], [3, 'maknae', A8.tune('jawWheel', 4, 0)], [4, 'dul', A8.install('tailArm', 0, 4)],
    [4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')], [5, 'maknae', A8.start('jawWheel')], [5, 'mat', A8.tune('wingWheel', 4, 2)],
    [6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')], [8, 'dul', A8.start('tailWheel')], [8, 'maknae', HANDOVER], [8, 'mat', A8.start('wingWheel')], [9, 'mat', A8.latch],
    [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT], [19, 'dul', HANDOVER], [26, 'dul', WALK_PASS], [27, 'dul', WALK_OUT], [28, 'mat', A8.install('wingFan', 0, 2)],
    [32, 'mat', SHIFT('wingFan', 2, 2)], [33, 'mat', SHIFT('wingFan', 1, 2)], [36, 'mat', SHIFT('wingFan', 2, 2)], [39, 'mat', HANDOVER], [42, 'mat', WALK_PASS],
    [43, 'mat', WALK_OUT],
  ]),
  DEP4: FULL([
    [1, 'maknae', A8.install('clamp', 1, 0)], [1, 'mat', A8.install('wingArm', 0, 1)], [2, 'dul', A8.tune('tailWheel', 2, 0)],
    [2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')], [3, 'maknae', A8.tune('jawWheel', 4, 0)], [4, 'dul', A8.install('tailArm', 0, 4)],
    [4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')], [5, 'maknae', A8.start('jawWheel')], [5, 'mat', A8.tune('wingWheel', 4, 2)],
    [6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')], [8, 'dul', A8.start('tailWheel')], [8, 'maknae', HANDOVER], [8, 'mat', A8.start('wingWheel')], [9, 'mat', A8.latch],
    [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT], [19, 'dul', HANDOVER], [26, 'dul', WALK_PASS], [27, 'dul', WALK_OUT], [28, 'mat', A8.install('wingFan', 0, 2)],
    [32, 'mat', SHIFT('wingFan', 2, 2)], [33, 'mat', SHIFT('wingFan', 1, 2)], [36, 'mat', SHIFT('wingFan', 2, 2)], [37, 'mat', SHIFT('wingFan', 1, 2)], [39, 'mat', HANDOVER],
    [42, 'mat', WALK_PASS], [43, 'mat', WALK_OUT],
  ]),
  L2B: FULL([
    [1, 'maknae', A8.install('clamp', 1, 0)], [1, 'mat', A8.install('wingArm', 1, 1)], [2, 'dul', A8.tune('tailWheel', 2, 0)],
    [2, 'maknae', ATT('jawNail', 'wingWheel', 'clamp')], [4, 'dul', A8.install('tailArm', 0, 4)], [4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')],
    [5, 'mat', A8.tune('wingWheel', 4, 2)], [6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')], [8, 'dul', A8.start('tailWheel')], [8, 'maknae', HANDOVER],
    [8, 'mat', A8.start('wingWheel')], [9, 'mat', A8.latch], [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT], [19, 'dul', HANDOVER], [26, 'dul', WALK_PASS],
    [27, 'dul', WALK_OUT], [39, 'mat', HANDOVER], [42, 'mat', WALK_PASS], [43, 'mat', WALK_OUT],
  ]),
  L2L: FULL([
    [1, 'maknae', A8.install('clamp', 1, 0)], [1, 'mat', A8.install('wingArm', 0, 1)], [2, 'dul', A8.tune('tailWheel', 2, 0)],
    [2, 'maknae', ATT('jawNail', 'wingWheel', 'clamp')], [4, 'dul', A8.install('tailArm', 0, 4)], [4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')],
    [5, 'mat', A8.tune('wingWheel', 4, 2)], [6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')], [8, 'dul', A8.start('tailWheel')], [8, 'maknae', HANDOVER],
    [8, 'mat', A8.start('wingWheel')], [9, 'mat', A8.latch], [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT], [19, 'dul', HANDOVER], [26, 'dul', WALK_PASS],
    [27, 'dul', WALK_OUT], [39, 'mat', HANDOVER], [42, 'mat', WALK_PASS], [43, 'mat', WALK_OUT],
  ]),
  K5R: FULL([
    [1, 'maknae', A8.install('clamp', 1, 0)], [1, 'mat', A8.install('wingArm', 0, 1)], [2, 'dul', A8.tune('tailWheel', 2, 0)],
    [2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')], [3, 'maknae', A8.tune('jawWheel', 4, 0)], [4, 'dul', A8.install('tailArm', 0, 4)],
    [4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')], [5, 'maknae', A8.start('jawWheel')], [5, 'mat', A8.tune('wingWheel', 4, 2)],
    [6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')], [7, 'maknae', ATT('jawCam', 'wingWheel', 'headHinge')], [8, 'dul', A8.start('tailWheel')], [8, 'maknae', HANDOVER],
    [8, 'mat', A8.start('wingWheel')], [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT], [19, 'dul', HANDOVER], [26, 'dul', WALK_PASS], [27, 'dul', WALK_OUT],
    [39, 'mat', HANDOVER], [42, 'mat', WALK_PASS], [43, 'mat', WALK_OUT],
  ]),
  K5L: FULL([
    [1, 'maknae', A8.install('jawFan', 2, 0)], [1, 'mat', A8.install('wingFan', 2, 1)], [2, 'dul', A8.tune('tailWheel', 4, 0)], [2, 'maknae', A8.tune('jawWheel', 4, 0)],
    [3, 'maknae', ATT('jawCam', 'jawWheel', 'jawFan')], [4, 'dul', A8.install('tailFan', 2, 4)], [4, 'mat', ATT('wingCam', 'wingWheel', 'wingFan')],
    [5, 'maknae', A8.start('jawWheel')], [5, 'mat', A8.tune('wingWheel', 4, 2)], [8, 'maknae', HANDOVER], [8, 'mat', A8.start('wingWheel')],
    [9, 'mat', ATT('wingNail', 'wingWheel', 'headHinge')], [10, 'dul', A8.start('tailWheel')], [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT],
    [12, 'mat', ATT('wingNail', 'wingWheel', 'tailFan')], [14, 'dul', ATT('tailCam', 'tailWheel', 'tailFan')], [17, 'dul', HANDOVER], [18, 'dul', WALK_PASS],
    [19, 'dul', WALK_OUT], [31, 'mat', HANDOVER], [34, 'mat', WALK_PASS], [35, 'mat', WALK_OUT],
  ]),
  FRESH: FULL([
    [1, 'maknae', A8.install('clamp', 1, 0)], [1, 'mat', A8.install('wingArm', 0, 1)], [2, 'dul', A8.tune('tailWheel', 2, 0)],
    [2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')], [3, 'maknae', A8.tune('jawWheel', 4, 0)], [4, 'dul', A8.install('tailArm', 0, 4)],
    [4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')], [5, 'maknae', A8.start('jawWheel')], [5, 'mat', A8.tune('wingWheel', 4, 2)],
    [6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')], [8, 'dul', A8.start('tailWheel')], [8, 'maknae', HANDOVER], [8, 'mat', A8.start('wingWheel')], [9, 'mat', A8.latch],
    [10, 'maknae', WALK_PASS], [11, 'maknae', WALK_OUT], [19, 'dul', HANDOVER], [26, 'dul', WALK_PASS], [27, 'dul', WALK_OUT], [28, 'mat', A8.install('wingFan', 0, 2)],
    [29, 'mat', A8.install('umbrella', 0, 2)], [32, 'mat', SHIFT('wingFan', 2, 2)], [39, 'mat', HANDOVER], [42, 'mat', WALK_PASS], [43, 'mat', WALK_OUT],
  ]),

};
{
  const P = PLANS13;
  P.MM756F = vary(P.MM756, [], [[6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')]]); // 올린 처방대로(6박 바퀴 → 꼬리 바퀴)
  P.Q107F = vary(P.Q107, [], [[6, 'dul', ATT('tailNail', 'tailWheel', 'tailArm')]]); // 올린 처방대로(6박 작동기 → 꼬리 회전팔)
  P.MM4945F = vary(P.MM4945, [], [[2, 'dul', A8.tune('tailWheel', 2, 0)]]); // M7 올린 처방대로(2박 조정 2·0)
  P.R145F = vary(P.R145, [], [[14, 'dul', SHIFT('tailFan', 2, 4)]]); // M7 올린 처방대로(14박 옮길 칸 3레일·5열)
  P.Y117F = vary(P.Y117, [], [[2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')]]); // 첫 고칠 것대로(2박 작동기 → 빨래집게·바퀴 → 턱 바퀴)
  P.YY65F = vary(P.YY65, [], [[2, 'maknae', ATT('jawCam', 'jawWheel', 'clamp')]]);
  P.M5F = vary(P.M5, [[6, 'maknae']]); // M5 '빼도 거부됨'의 편집(6박 연결 빼기 — 처방 아님, 사실 확인용)
  P.M5P = vary(P.M5, [[6, 'maknae'], [8, 'dul']]); // 14단계 N2 인사 래치 묶음대로(6·8박 연결을 함께 빼기 = 해법 B)
  P.DEP3F = vary(P.DEP3, [[28, 'mat']]); // 28박 설치 빼기
  P.DEP4F = vary(P.DEP4, [[28, 'mat']]);
  const RETUNE = [[5, 'mat', A8.tune('wingWheel', 4, 0)], [7, 'maknae', A8.start('wingWheel')]]; // L2 단서의 편집(5박 조정 4·0 + 7박 막내 날개 바퀴 가동)
  P.L2BR = vary(P.L2B, [], RETUNE);
  P.L2LR = vary(P.L2L, [], RETUNE);
  P.K5RF = vary(P.K5R, [], [[7, 'maknae', A8.latch]]); // K5 '바꿔도 거부됨'의 편집(7박 연결을 래치로)
  P.K5LF = vary(P.K5L, [], [[9, 'mat', A8.latch]]); // K5 '바꾸면 … 잃음'의 편집(9박 연결을 래치로)
  P.FRESHF = vary(P.FRESH, [], [[32, 'mat', SHIFT('wingFan', 0, 3)]]); // 첫 고칠 것대로(32박 옮길 칸 1레일·4열)
}
/**
 * 14단계 계획(src/ui/diagnose.test.ts 의 N1_CASES·N2_PLANS, tests/fixtures/blamePlans.ts 의 N2_CASES 와 같은 항목 — .mjs 는 TS 고정물을 읽지 않으므로 여기 다시 적는다)
 *  N1 BB10(검토관 13단계 새 적대 (b) corpus13c) = 해법 A + 2박 막내 하품 캠 → 턱 바퀴·빨래집게 + 9박 맏이 인사 래치 → 커튼콜 큐·빨래집게(작동기가 인사 규칙과 어긋남 — 턱 장치)
 *     + 막내 퇴장 10·11 → 12·13박: 9박 래치가 빨래집게의 '이미 신호'로 거부 → 110박 인사 실패. 13단계는 '2박 막내의 하품 캠 연결이 빨래집게에 … — 그 연결을 다른 작동기로 옮기기(…)'(계산하지 않은 명령)
 *  N1 Y187(처방 따라하기 850 A 단계 계획) = 해법 A + 9박 맏이 인사 래치 → 턱 바퀴·빨래집게(동력원·작동기 둘 다 어긋남)
 *  N2 WW13(검토관 13단계 (w) 같은 배우 두 실수) = 이른 겹하품 해법 − 2·3박 막내 + 2박 못 → 턱 바퀴·날개 회전팔 + 3박 턱 바퀴 주기 2·위상 1
 *  N2 YY42s3(13단계 따라하기 YY42 3단계) = 날개 펄럭임 해법 + 2박 막내 하품 캠 → 날개 바퀴·날개 회전팔 + 4박 맏이 인사 래치 → 날개 바퀴·날개 회전팔 + 7박 막내 못 → 턱 바퀴·빨래집게
 */
const PLANS14 = {
  BB10: {
    sol: 'main-A',
    remove: [[2, 'maknae'], [9, 'mat'], [10, 'maknae'], [11, 'maknae']],
    add: [[2, 'maknae', ATT('jawCam', 'jawWheel', 'clamp')], [9, 'mat', ATT('bowLatch', 'curtainCue', 'clamp')], [12, 'maknae', WALK_PASS], [13, 'maknae', WALK_OUT]],
  },
  Y187: { sol: 'main-A', remove: [[9, 'mat']], add: [[9, 'mat', ATT('bowLatch', 'jawWheel', 'clamp')]] },
  WW13: { sol: 'main-early-double-yawn', remove: [[2, 'maknae'], [3, 'maknae']], add: [[2, 'maknae', ATT('jawNail', 'jawWheel', 'wingArm')], [3, 'maknae', A8.tune('jawWheel', 2, 1)]] },
  YY42S3: {
    sol: 'main-flap-wing',
    remove: [[2, 'maknae'], [4, 'mat']],
    add: [[2, 'maknae', ATT('jawCam', 'wingWheel', 'wingArm')], [4, 'mat', ATT('bowLatch', 'wingWheel', 'wingArm')], [7, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')]],
  },
};
{
  const P = PLANS14;
  P.BB10F = vary(P.BB10, [[9, 'mat']], [[9, 'mat', ATT('bowLatch', 'curtainCue', 'headHinge')]]); // N1 처방대로(9박 래치 작동기 → 머리 경첩)
  P.BB10_ARM = vary(P.BB10, [[2, 'maknae']], [[2, 'maknae', ATT('jawCam', 'jawWheel', 'wingArm')]]); // 13단계 명령대로(2박 하품 캠을 다른 작동기 — 날개 회전팔 — 로 옮기기)
  P.BB10_TAIL = vary(P.BB10, [[2, 'maknae']], [[2, 'maknae', ATT('jawCam', 'jawWheel', 'tailArm')]]); // 13단계 명령대로(꼬리 회전팔 — 2박엔 아직 없음)
  P.Y187F = vary(P.Y187, [[9, 'mat']], [[9, 'mat', A8.latch]]); // N1 처방대로(동력원 → 커튼콜 큐·작동기 → 머리 경첩 = 해법 A)
  P.WW13P = vary(P.WW13, [[2, 'maknae'], [3, 'maknae']], [[2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')], [3, 'maknae', A8.tune('jawWheel', 4, 0)]]); // N2 묶음대로
  P.WW13_1 = vary(P.WW13, [[2, 'maknae']], [[2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')]]); // 묶음 하나만(2박 작동기)
  P.WW13_2 = vary(P.WW13, [[3, 'maknae']], [[3, 'maknae', A8.tune('jawWheel', 4, 0)]]); // 묶음 하나만(3박 조정)
  P.YY42S3P = vary(P.YY42S3, [[2, 'maknae'], [4, 'mat']], [[4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')]]); // N2 묶음대로(2박 빼기 + 4박 도구 → 쌍못)
  P.YY42S3_1 = vary(P.YY42S3, [[2, 'maknae']]); // 묶음 하나만(2박 빼기)
  P.YY42S3_2 = vary(P.YY42S3, [[4, 'mat']], [[4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')]]); // 묶음 하나만(4박 쌍못)
}
/**
 * 15단계 계획(src/ui/diagnose.test.ts 의 15단계 V2·V3·V5 사례, tests/fixtures/blamePlans.ts 의 V3_PAIR_CASES·V4_CASES 와 같은 항목 — .mjs 는 TS 고정물을 읽지 않으므로 여기 다시 적는다)
 *  V2 R177(= PLANS13.R177 — 해법 B + 6박 막내 못 → 날개 바퀴·머리 경첩)은 N-30 의 계획을 그대로 쓴다.
 *  V3 대표(해법 A 기준 — 래치 연결 예약이 있는데 거부 사유가 '이미 신호'가 아닌 꼴, 14단계는 모두 일반 문구 '맏이가 퇴장 전 빈 박에 ‘설치 → 인사 래치’를 …')
 *     RB = 9박 래치 빼고 7박(날개 필수 박)에 커튼콜 큐·머리 경첩 래치(REQUIRED_BEAT_CONFLICT) · NSA = 9박 래치 작동기를 턱 부채(설치 안 됨 — NO_SUCH_ACTUATOR)
 *     EARLY = 9박 래치 동력원을 턱 바퀴(받아들여지지만 카운터 0 박에 발화 — 이른 인사 1회) · NOLEGAL = 9박 래치 빼고 6박 막내가 래치(NO_TOOL — 맏이 작업대 도구)
 *  V3 묶음 V_4(검토관 14단계 새 적대 (v)) = 이른 겹하품 해법 + 7박 막내 하품 캠 → 날개 바퀴·머리 경첩 + 9박 래치 동력원 날개 바퀴
 *  V4 O2_10(검토관 14단계 (o)) = 마감 박 정각 해법 − 1·2박 막내 + 2박 막내 하품 캠 → 턱 바퀴·날개 회전팔(빨래집게 설치 빠뜨림) · O2_4 = 같은 해법 − 1·4박 맏이 + 4박 날개 못 → 턱 바퀴·머리 경첩
 *  V5 OO44S3(처방 따라하기 14단계 D:OO44 3단계) = 해법 A + 4박 맏이 날개 캠 → 턱 바퀴·날개 회전팔 + 5박 날개 바퀴 4·0 + 24박 둘째 턱 바퀴 4·2
 *     W2_2S2(검토관 W2_2 2단계) = 날개 퍼덕 해법 + 2박 막내 하품 캠 → 날개 바퀴·빨래집게 + 3박 턱 바퀴 4·2 + 7박 막내 날개 바퀴 가동
 *  15단계 보완(검수 2회차): OO37(처방 따라하기 D:OO37 — tests/fixtures/blamePlans.ts Q15_LOST_CASES) = 해법 A + 4박 쌍못 동력원 턱 바퀴 + 5박 날개 바퀴 주기 8·위상 5(허용 밖) —
 *     Q 96 묶음. W2_2S2P = 되살리기 묶음대로(33박 조정 빼기 + 4박 쌍못 동력원 → 턱 바퀴 — RESTORE_CASES W2_2s2). O2_4P = O2_4 설치 넣기 묶음대로(Q 96)
 */
const PLANS15 = {
  RB: { sol: 'main-A', remove: [[9, 'mat']], add: [[7, 'mat', A8.latch]] },
  NSA: { sol: 'main-A', remove: [[9, 'mat']], add: [[9, 'mat', ATT('bowLatch', 'curtainCue', 'jawFan')]] },
  EARLY: { sol: 'main-A', remove: [[9, 'mat']], add: [[9, 'mat', ATT('bowLatch', 'jawWheel', 'headHinge')]] },
  NOLEGAL: { sol: 'main-A', remove: [[9, 'mat']], add: [[6, 'maknae', A8.latch]] },
  V_4: {
    sol: 'main-early-double-yawn',
    remove: [[9, 'mat']],
    add: [[7, 'maknae', ATT('jawCam', 'wingWheel', 'headHinge')], [9, 'mat', ATT('bowLatch', 'wingWheel', 'headHinge')]],
  },
  O2_10: { sol: 'main-deadline-exact', remove: [[1, 'maknae'], [2, 'maknae']], add: [[2, 'maknae', ATT('jawCam', 'jawWheel', 'wingArm')]] },
  O2_4: { sol: 'main-deadline-exact', remove: [[1, 'mat'], [4, 'mat']], add: [[4, 'mat', ATT('wingNail', 'jawWheel', 'headHinge')]] },
  OO44S3: {
    sol: 'main-A',
    remove: [[4, 'mat'], [5, 'mat']],
    add: [[4, 'mat', ATT('wingCam', 'jawWheel', 'wingArm')], [5, 'mat', A8.tune('wingWheel', 4, 0)], [24, 'dul', A8.tune('jawWheel', 4, 2)]],
  },
  W2_2S2: {
    sol: 'main-flap-wing',
    remove: [[2, 'maknae'], [3, 'maknae']],
    add: [[2, 'maknae', ATT('jawCam', 'wingWheel', 'clamp')], [3, 'maknae', A8.tune('jawWheel', 4, 2)], [7, 'maknae', A8.start('wingWheel')]],
  },
  OO37: { sol: 'main-A', remove: [[4, 'mat'], [5, 'mat']], add: [[4, 'mat', ATT('wingNail', 'jawWheel', 'wingArm')], [5, 'mat', A8.tune('wingWheel', 8, 5)]] },
};
{
  const P = PLANS15;
  P.R177F = vary(PLANS13.R177, [[6, 'maknae']]); // V2 '빼기'대로(= 해법 B)
  P.R177_TF = vary(PLANS13.R177, [[6, 'maknae']], [[6, 'maknae', ATT('jawNail', 'wingWheel', 'tailFan')]]); // 대조: 14단계 '다른 작동기로'대로(6박 연결을 꼬리 부채로 옮김)
  P.RBF = vary(P.RB, [[7, 'mat']], [[9, 'mat', A8.latch]]); // V3 옮기기대로(7박 래치 → 9박 = 해법 A)
  P.NSAF = vary(P.NSA, [[9, 'mat']], [[9, 'mat', A8.latch]]); // V3 작동기 바꾸기대로(= 해법 A)
  P.EARLYF = vary(P.EARLY, [[9, 'mat']], [[9, 'mat', A8.latch]]); // V3 동력원 바꾸기대로(= 해법 A)
  P.NOLEGAL_AT = (b) => vary(P.NOLEGAL, [[6, 'maknae']], [[b, 'maknae', A8.latch]]); // 사실 확인: 같은 배우(막내)의 다른 빈 박으로 옮김
  P.V_4P = vary(P.V_4, [[7, 'maknae'], [9, 'mat']], [[9, 'mat', A8.latch]]); // V3 묶음대로(7박 빼기 + 9박 동력원 → 커튼콜 큐 = 해법)
  P.V_4_1 = vary(P.V_4, [[7, 'maknae']]); // 묶음 하나만(7박 빼기 — J5 '빼기')
  P.V_4_2 = vary(P.V_4, [[9, 'mat']], [[9, 'mat', A8.latch]]); // 묶음 하나만(9박 값 바꾸기 — 반증 줄의 편집)
  P.O2_10P = vary(P.O2_10, [[2, 'maknae']], [[1, 'maknae', A8.install('clamp', 1, 0)], [2, 'maknae', ATT('jawCam', 'jawWheel', 'clamp')]]); // V4 묶음대로(1박 빨래집게 설치 넣기 + 2박 작동기 → 빨래집게)
  P.O2_10_1 = vary(P.O2_10, [], [[1, 'maknae', A8.install('clamp', 1, 0)]]); // 묶음 하나만(설치만)
  P.O2_10_2 = vary(P.O2_10, [[2, 'maknae']], [[2, 'maknae', ATT('jawCam', 'jawWheel', 'clamp')]]); // 묶음 하나만(연결 작동기만)
  P.OO44S3_NO24 = vary(P.OO44S3, [[24, 'dul']]); // V5 사실의 편집(24박 조정 빼기)
  P.OO44S3_40 = vary(P.OO44S3, [[24, 'dul']], [[24, 'dul', A8.tune('jawWheel', 4, 0)]]); // 14단계 힌트 '그 전 값 주기 4·위상 0'(= 빼기와 같은 박 시작 상태)
  P.W2_2S2_NO33 = dropSol(P.W2_2S2, [[33, 'mat']]); // V5 사실의 편집(33박 조정 빼기 — 해법 항목)
  // 15단계 보완(검수 2회차)
  P.W2_2S2P = vary(dropSol(P.W2_2S2, [[33, 'mat'], [4, 'mat']]), [], [[4, 'mat', ATT('wingNail', 'jawWheel', 'wingArm')]]); // 되살리기 묶음대로(33박 빼기 + 4박 쌍못 동력원 → 턱 바퀴)
  P.W2_2S2_R = vary(dropSol(P.W2_2S2, [[4, 'mat']]), [], [[4, 'mat', ATT('wingNail', 'jawWheel', 'wingArm')]]); // 묶음 하나만(4박 동력원만 — 되살리기 편집)
  P.O2_4P = vary(P.O2_4, [[4, 'mat']], [[1, 'mat', A8.install('wingArm', 0, 1)], [4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')]]); // O2_4 묶음대로(1박 날개 회전팔 설치 넣기 + 4박 작동기·바퀴 바꾸기)
  P.O2_4_1 = vary(P.O2_4, [], [[1, 'mat', A8.install('wingArm', 0, 1)]]); // 묶음 하나만(설치만)
  P.O2_4_2 = vary(P.O2_4, [[4, 'mat']], [[4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')]]); // 묶음 하나만(연결만)
  P.OO37P = vary(P.OO37, [[4, 'mat'], [5, 'mat']], [[4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')], [5, 'mat', A8.tune('wingWheel', 4, 2)]]); // Q 96 묶음대로(= 해법 A)
  P.OO37_1 = vary(P.OO37, [[4, 'mat']], [[4, 'mat', ATT('wingNail', 'wingWheel', 'wingArm')]]); // 묶음 하나만(동력원만)
  P.OO37_2 = vary(P.OO37, [[5, 'mat']], [[5, 'mat', A8.tune('wingWheel', 4, 2)]]); // 묶음 하나만(조정만)
}

/**
 * N-18·N-19·N-20 (10단계 J1~J6 — 9단계 완결성 검토관 topGaps 1·2·3·5·6, 팀장 결정 O-41·O-43). 계획은 PLANS10.
 *  N-18 J1 모든 편집 처방에 같은 '고쳐짐'(교대 보존·새 실패 없음·의심 앞당김 없음)·J2 교대 실패 후보 확장(연결 값 바꾸기)
 *    WHEEL_A(Pixel 7) = 해법 A 의 2박 막내 못 동력원을 날개 바퀴로: 8박 시작에 날개 바퀴가 멈춰 턱 교대 실패 → 20박 막차 놓침. 9단계 첫 고칠 것 '5박 조정을 주기 4·위상 0으로 바꾸고
 *         7박에 막내가 날개 바퀴 ‘가동’(그러면 8박 교대 성공 …)'은 쌍못 발화를 날개 빈 박으로 옮겨 39박 날개 교대를 잃음(브라우저 다시 계산으로 확인) → 10단계 첫 고칠 것
 *         'HO — 2박 못 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인)'[2박 보기] → 막내·2. 처방대로 고친 계획(= 해법 A) = 8박 턱 교대 성공·
 *         19박 꼬리·39박 날개 교대 유지·끝까지 성공. 패널 어디에도 '7박에 막내가 날개 바퀴 ‘가동’(그러면' 없음
 *    WHEEL_B(1280×800, 마우스) = 해법 B 의 3박 막내 하품 캠 동력원을 날개 바퀴로: '3박 하품 캠 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) — …'[3박 보기] → 막내·3,
 *         처방대로 = 해법 B(31박 날개 교대 유지·끝까지 성공), 9단계 처방은 31박 날개 교대를 잃음
 *    Y210(Pixel 7) = 해법 B + 2박 막내 턱 4·3 + 3박 막내 못 → 날개 바퀴 → 턱 부채 + 6박 둘째 꼬리 캠 → 턱 바퀴 → 머리 경첩(실수 셋): 하나로 고쳐지지 않음 →
 *         첫 고칠 것은 단정 없이 '…가동해도 … 성립하지 않음(계산해 봄) — 5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’하면 8박 교대는 되지만 31박 날개 교대를 잃음(계산해 봄): …'
 *         [7박 보기]('다시 계산해 확인' 없음) — 단서의 사실(그 편집이면 8박 턱 교대 성공·31박 날개 교대 실패)을 브라우저로 다시 계산
 *  N-19 J5 신호·연결 거부 처방·J6 줄 정리
 *    WSRC_TAIL = wheelsrc A 의 동력원을 꼬리 바퀴로(2박 연결이 '손이 닿지 않음'으로 거부): 패널 어느 고칠 것도 꼬리 바퀴에 걸라고 하지 않음(닿지 않는 바퀴 없음), 첫 고칠 것 버튼 =
 *         거부된 연결 박 [2박 보기] → 막내·2(9단계 I-g [7박 보기]). 기본 예산에서는 J2 가 계산된 처방 '2박 못 연결 바퀴를 턱 바퀴로 바꾸기(지금 꼬리 바퀴 — 거부됨: …)'을 내고, 따르면 성공
 *    Z119 = 리허설 1 해법 − 2·3박 + 4박(턱 필수 박) 못 연결(거부): I-g 줄 '…에 신호가 없어 장치로 치지 않음(4박 막내의 못 연결이 거부됨 — …): 교대 전 빈 박(○)에 … — 막내 작업대의 못을 턱 바퀴에'
 *         [4박 보기](거부된 연결 박) → 막내·4(9단계 [7박 보기])
 *    R109 = 해법 B + 6박 막내 못 → 날개 바퀴 → 머리 경첩 + 20·21박 맏이: 9박 인사 래치가 '이미 신호'로 거부 → 110박 인사 실패. 첫 고칠 것 '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어
 *         인사 래치를 연결할 수 없음 — 그 연결을 빼거나 다른 작동기로(빼면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)'[6박 보기] → 막내·6, '퇴장 전 빈 박에' 없음 —
 *         6박을 뺀 계획: 9박 래치 받아들여짐·끝까지 성공
 *    R24 = N-16 과 같은 계획: 둘째 항목(맏이 막차 놓침)에 '(다른 부위도|부위별로) 어긋남: 꼬리 …' 줄 없음(첫 항목이 꼬리를 다룸 — 같은 부위 줄 한 번)
 *    R186_2 = 리허설 2 해법 + 4박 막내 턱 4·3 + 4박 맏이 빨래집게 2레일·2열: 첫 고칠 것 '…4박 옮기기를 빼거나 …'[4박 보기] → 맏이·4(9단계는 막내), 다음 줄 '함께 확인할 것 — 막내: 4박 조정을 …'
 *         [4박 보기] → 막내·4 — 하나만 빼면 8박 실패, 둘 다 빼면 성공
 *  N-20 J3 값 바꾸기 선택·J4 같은 박 동반 실패
 *    X74(리허설 1) → 'HO — 7박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)'[7박 보기] → 막내·7('주기 2·위상 0' 없음) —
 *         4·0 이면 끝까지 성공, 9단계 값 2·0 이면 10박 POST_EXIT_CUE
 *    R80 = 36박 의심 + 턱 퇴장 뒤 큐: 첫 항목 첫 고칠 것 '꼬리 창에 … — 12박 꼬리 회전팔 설치를 빼거나 … (같은 박(36박) 턱 퇴장 뒤 부위 큐 실패는 이 패널의 다른 항목 — 따로 고침)'[12박 보기]
 *         → 둘째·12(9단계 '오차 박을 탭해 …'[13]) — 12박을 뺀 계획: 36박 의심 100 → 52·36박 실패는 턱 퇴장 뒤 큐(동반)뿐, 12·16박을 빼면 성공
 * 11단계: N-21(K3·K4)·N-22(K5·K6·K7) — 계획은 PLANS11, 스크린샷 63~68. 11단계 보완: N-23(K7′ newlyAccepted — R185·T14·대조 Q29), 스크린샷 71.
 * 14단계: N-31(N1 래치 값 바꾸기 — BB10·Y187)·N-32(N2 두 편집 묶음 — WW13·YY42 3단계) — 계획은 PLANS14, 스크린샷 85~87. 바뀐 단언: N-19 Z119·N-27 YY53·N-30 M5(묶음 줄이 첫 고칠 것, M5 는 N6 꼬리).
 * 15단계: N-33(V2 J5 '빼기' — R177)·N-34(V3 래치 값·박 — RB·NSA·EARLY·NOLEGAL·V_4 묶음)·N-35(V4 설치 빠뜨림 — O2_10·대조 O2_4)·N-36(V5 잃음 사실 — OO44s3·W2_2s2) — 계획은 PLANS15,
 *   스크린샷 88~93. 새 단언 꼴: fit(V6 — 함께 고칠 것 줄 화면 위치·Tab 순서), bench(V4 — 그 박 시작 작업대·무대·계획), hos.dev0(장치 IoU 모두 0). 바뀐 단언: N-19 R109·N-30 R177@2(V2), N-32·N-30 M5(V6).
 * 15단계 보완(검수 2회차): N-32 에 OO37(묶음 몫 Q 96 으로 되찾은 14단계 묶음), N-35 O2_4 = 설치 넣기 묶음(1회차 사실만 → Q 96 묶음), N-36 W2_2S2 = 되살리기 묶음이 첫 고칠 것·V5 단서는 그다음 — 스크린샷 94.
 * 각 사례: (1) 패널 줄 전문·[N박 보기] → 그 배우·그 박(패널 닫힘), (2) 처방(또는 단서)의 편집을 브라우저 엔진으로 다시 계산(교대·받아들임·결과·인사 횟수). 스크린샷 56~62.
 */
async function scenarioBlame10(items) {
  console.log(`\n[J1~J6] 교대 보존 고쳐짐·후보 확장·신호 거부·줄 정리·값 순서·동반 실패 — Pixel 7 · 1280×800 (${[...items].join('·')})`);
  const P = PLANS10;
  const P11 = PLANS11;
  const P12 = PLANS12;
  const HO_JAW = HO9('막내', '턱');
  const CASES = [
    // ── N-18 (J1·J2) ──
    {
      id: 'WHEEL_A', item: 'N-18', spec: 'pixel7', level: 'main', plan: P.WHEEL_A, at: 19, failBeat: 20, first: '20박 MISSED_BUS',
      lead: { go: 2, actor: 'maknae', text: `${HO_JAW}2박 못 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인)` },
      absent: [OLD_WHEEL_TEXT, /7박에 막내가 날개 바퀴 ‘가동’/, /5박 조정을 주기 4·위상 0으로 바꾸고/],
      hos: [
        { label: '원래 계획 — 8박 턱', plan: P.WHEEL_A, beat: 8, role: 'jaw', ok: false },
        { label: '원래 계획 — 39박 날개(원래 성공)', plan: P.WHEEL_A, beat: 39, role: 'wing', ok: true },
        { label: '처방대로(2박 동력원 → 턱 바퀴) — 8박 턱', plan: vary(P.WHEEL_A, [[2, 'maknae']], [[2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')]]), beat: 8, role: 'jaw', ok: true },
        { label: '처방대로 — 19박 꼬리 유지', plan: vary(P.WHEEL_A, [[2, 'maknae']], [[2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')]]), beat: 19, role: 'tail', ok: true },
        { label: '처방대로 — 39박 날개 유지', plan: vary(P.WHEEL_A, [[2, 'maknae']], [[2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')]]), beat: 39, role: 'wing', ok: true },
        { label: '9단계 처방(5박 4·0 + 7박 날개 가동) — 8박 턱', plan: OLD_WHEEL_FIX(P.WHEEL_A), beat: 8, role: 'jaw', ok: true },
        { label: '9단계 처방 — 39박 날개(잃음)', plan: OLD_WHEEL_FIX(P.WHEEL_A), beat: 39, role: 'wing', ok: false },
      ],
      outs: [{ label: '처방대로 고친 계획(= 해법 A)', plan: vary(P.WHEEL_A, [[2, 'maknae']], [[2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')]]), success: true }],
      shot: ['56-N18-교대실패처방-2박연결바퀴-턱바퀴로-WHEEL_A-pixel7', "(10단계 J1·J2, 검토관 wheelsrc A) 해법 A 의 2박 막내 못 동력원을 날개 바퀴로: 20박 막차 놓침 패널 첫 고칠 것 '…— 2박 못 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인)' [2박 보기] — 9단계의 '5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’'(따르면 39박 날개 교대를 잃음) 없음"],
    },
    {
      id: 'WHEEL_B', item: 'N-18', spec: '1280', level: 'main', plan: P.WHEEL_B, at: 19, failBeat: 20, first: '20박 MISSED_BUS',
      lead: { go: 3, actor: 'maknae', text: `${HO_JAW}3박 하품 캠 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인)` },
      absent: [OLD_WHEEL_TEXT, /7박에 막내가 날개 바퀴 ‘가동’/, /5박 조정을 주기 4·위상 0으로 바꾸고/],
      hos: [
        { label: '원래 계획 — 31박 날개(원래 성공)', plan: P.WHEEL_B, beat: 31, role: 'wing', ok: true },
        { label: '처방대로(3박 동력원 → 턱 바퀴) — 8박 턱', plan: vary(P.WHEEL_B, [[3, 'maknae']], [[3, 'maknae', ATT('jawCam', 'jawWheel', 'jawFan')]]), beat: 8, role: 'jaw', ok: true },
        { label: '처방대로 — 31박 날개 유지', plan: vary(P.WHEEL_B, [[3, 'maknae']], [[3, 'maknae', ATT('jawCam', 'jawWheel', 'jawFan')]]), beat: 31, role: 'wing', ok: true },
        { label: '9단계 처방(5박 4·0 + 7박 날개 가동) — 8박 턱', plan: OLD_WHEEL_FIX(P.WHEEL_B), beat: 8, role: 'jaw', ok: true },
        { label: '9단계 처방 — 31박 날개(잃음)', plan: OLD_WHEEL_FIX(P.WHEEL_B), beat: 31, role: 'wing', ok: false },
      ],
      outs: [{ label: '처방대로 고친 계획(= 해법 B)', plan: vary(P.WHEEL_B, [[3, 'maknae']], [[3, 'maknae', ATT('jawCam', 'jawWheel', 'jawFan')]]), success: true }],
      shot: ['57-N18-교대실패처방-3박연결바퀴-턱바퀴로-WHEEL_B-1280x800', "(10단계 J1·J2, 검토관 wheelsrc B) 해법 B 의 3박 막내 하품 캠 동력원을 날개 바퀴로(1280×800): 20박 막차 놓침 패널 첫 고칠 것 '…— 3박 하품 캠 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인)' [3박 보기] — 패널이 떠 있는 동안 타임라인 67%(10단계 J8 결정 O-36, 판정 밖)"],
    },
    {
      // 12단계 L4(계산 처방 승격): 이 항목 자신의 처방은 단서뿐(멈춘 바퀴 — 단정 없음)이라 다른 부위 줄(꼬리 15박)의 확인된 교대 편집이 첫 고칠 것 [6박 보기] → 둘째·6,
      //   원래 첫 고칠 것(단서)은 바로 다음 고칠 것 줄로 남고 원인 줄 순서는 그대로. L1 (a): 그 편집이 비운 머리 경첩에 9박 맏이 인사 래치 연결이 새로 받아들여짐을 밝힘
      id: 'Y210', item: ['N-18', 'N-27'], spec: 'pixel7', level: 'main', plan: P.Y210, at: 19, failBeat: 20, first: '20박 MISSED_BUS',
      lead: {
        go: 6, actor: 'dul',
        // 13단계 M4 인사 꼬리(따르면 인사 1회·이른 인사 0회 — outs 로 확인)·M2 제자리 꼬리(따라도 20박 막내 막차 놓침이 남음 — outs 로 확인)
        text: `꼬리 15박(●) 교대 실패 — 6박 꼬리 캠 연결 작동기를 꼬리 부채로·바퀴를 꼬리 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — 그러면 15박 꼬리 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)${M4_BOW(1, 0)}${M2_STAYS(20, '막내 막차 놓침은')}`,
      },
      absent: [OLD_WHEEL_TEXT],
      lines: [
        {
          kind: 'cause', go: 6, actor: 'dul',
          text: `다른 부위도 어긋남: 꼬리 15박(●) 교대 실패부터 — 6박 둘째: 꼬리 캠을 턱 바퀴에 고정하고 머리 경첩에 연결 — 작동기를 꼬리 부채로·바퀴를 꼬리 바퀴로 바꾸면 15박 꼬리 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)${M4_BOW(1, 0)}`,
        },
        {
          // 10단계 J1 단서(단정 없음 — '다시 계산해 확인'·'그러면' 없음): 첫 고칠 것 바로 다음 고칠 것 줄
          kind: 'fix', go: 7, actor: 'maknae', next: true, not: [/다시 계산해 확인/, /그러면/],
          text: `${HO_JAW}턱 부채(3레일·1열)의 바퀴가 멈춰 있음 — 그러나 교대 전 어느 빈 박에 가동해도(다음 박부터 효력) 8박 교대가 성립하지 않음(계산해 봄) — 5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’하면 8박 교대는 되지만 31박 날개 교대를 잃음(계산해 봄): 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인`,
        },
      ],
      acts: [
        { label: '원래 계획 — 9박 맏이 인사 래치 연결(머리 경첩에 꼬리 캠이 먼저)', plan: P.Y210, beat: 9, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '첫 고칠 것대로(6박 작동기 → 꼬리 부채·바퀴 → 꼬리 바퀴) — 9박 인사 래치 연결(꼬리가 밝힌 대로 새로 받아들여짐)', plan: vary(P.Y210, [[6, 'dul']], [[6, 'dul', ATT('tailCam', 'tailWheel', 'tailFan')]]), beat: 9, actor: 'mat', want: 'ok' },
      ],
      hos: [
        { label: '원래 계획 — 31박 날개(원래 성공)', plan: P.Y210, beat: 31, role: 'wing', ok: true },
        { label: '단서의 편집(5박 4·0 + 7박 날개 가동) — 8박 턱 교대는 됨', plan: OLD_WHEEL_FIX(P.Y210), beat: 8, role: 'jaw', ok: true },
        { label: '단서의 편집 — 31박 날개 교대를 잃음', plan: OLD_WHEEL_FIX(P.Y210), beat: 31, role: 'wing', ok: false },
        { label: '첫 고칠 것대로(올린 처방) — 15박 꼬리', plan: vary(P.Y210, [[6, 'dul']], [[6, 'dul', ATT('tailCam', 'tailWheel', 'tailFan')]]), beat: 15, role: 'tail', ok: true },
        { label: '첫 고칠 것대로 — 31박 날개 유지(교대 잃음 0)', plan: vary(P.Y210, [[6, 'dul']], [[6, 'dul', ATT('tailCam', 'tailWheel', 'tailFan')]]), beat: 31, role: 'wing', ok: true },
      ],
      outs: [
        // L4 '앞 항목을 악화시키지 않음': 패널 박(20) 앞 새 실패 없음·20박 실패는 원래 것(막내 막차 놓침)뿐
        { label: '첫 고칠 것대로 — 20박까지 실패는 원래 20박 막내 막차 놓침뿐(M2 꼬리대로)·인사 1회·이른 인사 0회(M4 꼬리대로)', plan: vary(P.Y210, [[6, 'dul']], [[6, 'dul', ATT('tailCam', 'tailWheel', 'tailFan')]]), success: false, first: '20박 MISSED_BUS', upto: 20, failsUpto: 1, bow: 1, early: 0 },
      ],
      shot: ['58-N18-멈춘바퀴-단정없는단서-31박날개교대잃음-Y210-pixel7', "(10단계 J1·12단계 L4, 검토관 Y210 — 실수 셋) 20박 막차 놓침 패널: 첫 고칠 것은 다른 부위 줄의 확인된 교대 편집을 올린 '꼬리 15박(●) 교대 실패 — 6박 꼬리 캠 연결 작동기를 꼬리 부채로·바퀴를 꼬리 바퀴로 바꾸기(…) — 그러면 15박 꼬리 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)' [6박 보기], 그다음 줄이 이 항목 자신의 단서 '…가동해도 … 성립하지 않음(계산해 봄) — … 8박 교대는 되지만 31박 날개 교대를 잃음(계산해 봄): …' [7박 보기](단정 없음)"],
    },
    // ── N-19 (J5·J6) ──
    {
      id: 'WSRC_TAIL', item: 'N-19', spec: 'pixel7', level: 'main', plan: P.WSRC_TAIL, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: ['2:maknae:attach:OUT_OF_REACH', '11:maknae:move:STILL_BOUND'],
      lead: { go: 2, actor: 'maknae', text: `${HO_JAW}2박 못 연결 바퀴를 턱 바퀴로 바꾸기(지금 꼬리 바퀴 — 거부됨: 동력원(1레일·4열)에 손이 닿지 않음) — 그러면 8박 턱 교대 성공(다시 계산해 확인)` },
      // 닿지 않는 바퀴(꼬리 바퀴)에 걸라는 고칠 것 없음 — '(지금 꼬리 바퀴 — 거부됨 …)'은 지금 값 표기
      fixAbsent: [/꼬리 바퀴에|꼬리 바퀴·|꼬리 바퀴로/],
      hos: [{ label: '처방대로(2박 동력원 → 턱 바퀴) — 8박 턱', plan: vary(P.WSRC_TAIL, [[2, 'maknae']], [[2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')]]), beat: 8, role: 'jaw', ok: true }],
      outs: [{ label: '처방대로 고친 계획(= 해법 A)', plan: vary(P.WSRC_TAIL, [[2, 'maknae']], [[2, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')]]), success: true }],
    },
    {
      // 14단계 N2(바뀐 단언): 본 계산이 계산 처방을 내지 못한 항목 — 묶음 몫 Q 로 찾은 두 편집 묶음이 첫 고칠 것 [3박 보기](4박 못 연결을 3박으로 옮기기 + 7박 턱 바퀴 4·0 조정 넣기,
      //   같은 배우라 함께 고칠 것 줄 없음 — [7박] 버튼 없음 그대로), 10단계 I-g 줄 '…(4박 막내의 못 연결이 거부됨 — …)'[4박 보기](거부된 연결 박)는 그다음 고칠 것
      id: 'Z119', item: 'N-19', spec: 'pixel7', level: 'rehearsal1', plan: P.Z119, at: 15, failBeat: 16, first: '16박 MISSED_BUS', rej: ['4:maknae:attach:REQUIRED_BEAT_CONFLICT', '9:maknae:move:STILL_BOUND'],
      lead: {
        go: 3, actor: 'maknae',
        text: '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 4박 못 연결을 3박으로 옮기기(지금 4박에서는 거부됨: 4박은 턱 필수 박 — 작업과 연기를 동시에 예약할 수 없음) · 7박에 막내가 턱 바퀴를 주기 4·위상 0으로 조정(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)',
      },
      srLead: true,
      lines: [
        {
          kind: 'fix', go: 4, actor: 'maknae', next: true,
          text: `${HO_JAW}턱 창 안 빨래집게(2레일·1열)에 신호가 없어 장치로 치지 않음(4박 막내의 못 연결이 거부됨 — 4박은 턱 필수 박 — 작업과 연기를 동시에 예약할 수 없음): 교대 전 빈 박(○)에 못·캠으로 바퀴에 연결 — 막내 작업대의 못을 턱 바퀴에`,
        },
      ],
      absentGo: [7],
      absent: [/^함께 고칠 것\(/],
      hos: [
        { label: '원래 계획 — 8박 턱', plan: P.Z119, beat: 8, role: 'jaw', ok: false },
        { label: '묶음대로(4박 못 연결 → 3박 + 7박 턱 바퀴 4·0) — 8박 턱', plan: vary(P.Z119, [[4, 'maknae']], [[3, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')], [7, 'maknae', A8.tune('jawWheel', 4, 0)]]), beat: 8, role: 'jaw', ok: true },
        { label: '하나만(4박 못 연결 → 3박) — 8박 턱', plan: vary(P.Z119, [[4, 'maknae']], [[3, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')]]), beat: 8, role: 'jaw', ok: false },
        { label: '하나만(7박 턱 바퀴 4·0 넣기) — 8박 턱', plan: vary(P.Z119, [], [[7, 'maknae', A8.tune('jawWheel', 4, 0)]]), beat: 8, role: 'jaw', ok: false },
      ],
      outs: [{ label: '묶음대로 고친 계획', plan: vary(P.Z119, [[4, 'maknae']], [[3, 'maknae', ATT('jawNail', 'jawWheel', 'clamp')], [7, 'maknae', A8.tune('jawWheel', 4, 0)]]), success: true }],
    },
    {
      id: 'R109', item: 'N-19', spec: 'pixel7', level: 'main', plan: P.R109, at: 109, failBeat: 110, first: '110박 BOW', rej: ['9:mat:attach:ACTUATOR_ALREADY_LINKED'],
      // 15단계 V2(바뀐 단언 — O-81): 계산하지 않은 '…빼거나 다른 작동기로' 대신 계산한 편집만 '그 연결을 빼기(그러면 …)'
      lead: { go: 6, actor: 'maknae', text: '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)' },
      lines: [{ kind: 'cause', go: 9, actor: 'mat', text: '9박 인사 래치 연결이 거부됨 — 그 작동기에는 이미 신호가 연결돼 있음' }],
      absent: [/퇴장 전 빈 박에/, /다른 작동기로/],
      acts: [
        { label: '원래 계획 — 9박 맏이 인사 래치', plan: P.R109, beat: 9, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '처방대로 6박 연결을 뺀 계획 — 9박 맏이 인사 래치', plan: vary(P.R109, [[6, 'maknae']]), beat: 9, actor: 'mat', want: 'ok' },
      ],
      hos: [],
      outs: [{ label: '처방대로 6박 연결을 뺀 계획', plan: vary(P.R109, [[6, 'maknae']]), success: true }],
      shot: ['59-N19-인사래치-6박연결이먼저신호-R109-pixel7', "(10단계 J5, R109) 해법 B + 6박 막내 못 → 날개 바퀴 → 머리 경첩 + 20·21박 맏이: 110박 인사 실패 패널 첫 고칠 것 '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)' [6박 보기](15단계 V2 — 계산하지 않은 '…다른 작동기로' 없음) — 9단계의 '퇴장 전 빈 박에 …래치를 연결'(어느 박에 넣어도 거부됨) 대신"],
    },
    {
      id: 'R24', item: 'N-19', spec: 'pixel7', level: 'main', plan: PLANS9.R24, at: 44, failBeat: 45, first: '45박 SUSPICION', rej: ['34:mat:move:REQUIRED_BEAT_CONFLICT', '35:mat:move:REQUIRED_BEAT_CONFLICT'],
      // 12단계(예산 64): 동반 꼬리 '…따로 고침'(동반 처방과 함께 확인됨 — N-16 R24 가 12·17박을 뺀 계획 성공으로 확인)
      lead: { go: 17, actor: 'dul', text: `${INTRUDER_HEAD('꼬리')}17박 꼬리 회전팔 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기${K3_SEPARATE(45, '맏이 막차 놓침')}` },
      items2: 2,
      liAbsent: [{ li: 1, re: /^(다른 부위도|부위별로) 어긋남: 꼬리 / }],
      hos: [],
      outs: [],
    },
    {
      id: 'R186_2', item: 'N-19', spec: 'pixel7', level: 'rehearsal2', plan: P.R186_2, at: 7, failBeat: 8, first: '8박 POST_EXIT_CUE jaw',
      lead: {
        go: 4, actor: 'mat',
        text: '턱 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — 4박 옮기기를 빼거나 장치를 원래 자리(2레일·1열)로 되돌리기(옮긴 자리에선 그림자 크기·위치가 목표와 달라짐) (이 행동 하나만 바꿔서는 고쳐지지 않을 수 있음 — 8박 앞 장치 행동들을 함께 확인)',
      },
      lines: [{ kind: 'fix', go: 4, actor: 'maknae', text: '함께 확인할 것 — 막내: 4박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게 · 그 전 값 주기 4·위상 0)' }],
      hos: [],
      outs: [
        { label: '4박 맏이 옮기기만 뺌', plan: vary(P.R186_2, [[4, 'mat']]), success: false, first: '8박 POST_EXIT_CUE jaw' },
        { label: '4박 막내 조정만 뺌', plan: vary(P.R186_2, [[4, 'maknae']]), success: false, first: '8박 POST_EXIT_CUE jaw' },
        { label: '두 줄을 모두 따름(4박 둘 다 뺌 = 해법)', plan: vary(P.R186_2, [[4, 'mat'], [4, 'maknae']]), success: true },
      ],
      shot: ['60-N19-버튼배우-4박맏이옮기기-함께확인-막내-R186-pixel7', "(10단계 J6, R186 둘째 단계) 리허설 2 해법 + 4박 막내 턱 4·3 + 4박 맏이 빨래집게 2레일·2열: 8박 패널 첫 고칠 것 '…4박 옮기기를 빼거나 …' [4박 보기] → 맏이(9단계는 막내), 다음 줄 '함께 확인할 것 — 막내: 4박 조정을 빼거나 …' [4박 보기] → 막내"],
    },
    // ── N-20 (J3·J4) ──
    {
      id: 'X74', item: 'N-20', spec: 'pixel7', level: 'rehearsal1', plan: P.X74, at: 15, failBeat: 16, first: '16박 MISSED_BUS', rej: ['9:maknae:move:STILL_BOUND'],
      lead: { go: 7, actor: 'maknae', text: `${HO_JAW}7박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)` },
      absent: [/주기 2·위상 0으로 바꾸기/, /10박 퇴장 뒤/],
      hos: [{ label: '처방대로(7박 4·0) — 8박 턱', plan: vary(P.X74, [[7, 'maknae']], [[7, 'maknae', A8.tune('jawWheel', 4, 0)]]), beat: 8, role: 'jaw', ok: true }],
      outs: [
        { label: '처방대로(7박 4·0)', plan: vary(P.X74, [[7, 'maknae']], [[7, 'maknae', A8.tune('jawWheel', 4, 0)]]), success: true },
        { label: '9단계 값(7박 2·0) — 교대는 되지만 10박 퇴장 뒤 큐', plan: vary(P.X74, [[7, 'maknae']], [[7, 'maknae', A8.tune('jawWheel', 2, 0)]]), success: false, first: '10박 POST_EXIT_CUE jaw' },
      ],
      shot: ['61-N20-값순서-7박조정-주기4위상0-X74-pixel7', "(10단계 J3, 검토관 X74) 리허설 1 해법 + 6박 막내 턱 4·1 + 7박 막내 턱 2·1: 16박 막차 놓침 패널 첫 고칠 것 '…— 7박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)' [7박 보기] — 9단계 값 '주기 2·위상 0'(따르면 10박 퇴장 뒤 큐 실패) 대신, 따르면 끝까지 성공"],
    },
    {
      id: 'R80', item: 'N-20', spec: 'pixel7', level: 'main', plan: P.R80, at: 35, failBeat: 36, first: '36박 SUSPICION',
      // 12단계(예산 64): 동반 꼬리 '…따로 고침'(동반 처방 '16박 조정을 빼거나 …'와 함께 적용해 확인 — 12·16박을 뺀 계획 성공), 턱 다른 부위 줄은 L8 (a) 계산 표지
      lead: { go: 12, actor: 'dul', text: `${INTRUDER_HEAD('꼬리')}12박 꼬리 회전팔 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기${K3_SEPARATE(36, '턱 퇴장 뒤 부위 큐 실패', '는')}` },
      lines: [
        { kind: 'cause', go: 12, actor: 'dul', text: culpritLine(12, '둘째', '꼬리 회전팔을 1레일·4열에 설치', 17, '꼬리') },
        { kind: 'cause', go: 16, actor: 'mat', text: `다른 부위도 어긋남: 턱 18박(○)부터 — 16박 맏이: 턱 바퀴를 주기 4·위상 2로 조정${L8_MARK}` },
      ],
      items2: 2,
      absent: [/오차 박을 탭해/],
      hos: [],
      outs: [
        { label: '처방대로 12박 설치를 뺀 계획 — 36박 의심 100 → 52, 36박 실패는 턱 퇴장 뒤 큐(동반)뿐', plan: vary(P.R80, [[12, 'dul']]), success: false, first: '36박 POST_EXIT_CUE jaw', upto: 36, suspAt: 52, failsUpto: 1 },
        { label: '12·16박을 뺀 계획(= 해법 B)', plan: vary(P.R80, [[12, 'dul'], [16, 'mat']]), success: true },
      ],
      shot: ['62-N20-동반실패-12박설치지목-R80-pixel7', "(10단계 J4, R80) 해법 B + 12박 둘째 꼬리 회전팔 + 16박 맏이 턱 4·2: 36박 의심 + 턱 퇴장 뒤 큐 패널 첫 고칠 것 '꼬리 창에 … — 12박 꼬리 회전팔 설치를 빼거나 … (같은 박(36박) 턱 퇴장 뒤 부위 큐 실패는 이 패널의 다른 항목 — 따로 고침)' [12박 보기] — 9단계 '오차 박을 탭해 …' 대신 계산된 지목(12단계 예산 64 — 동반 처방과 함께 확인)"],
    },
    // ── N-21 (11단계 K3·K4) ──
    {
      id: 'Q8', item: ['N-21', 'N-27'], spec: 'pixel7', level: 'main', plan: P11.Q8, at: 34, failBeat: 35, first: '35박 SUSPICION', rej: ['11:dul:attach:REQUIRED_BEAT_CONFLICT', '35:dul:move:REQUIRED_BEAT_CONFLICT'],
      lead: {
        go: 1, actor: 'mat',
        text: `의심(오차 +4·노출 +10)이 한도에 닿지 않게 — 1박 날개 회전팔 설치 칸을 1레일·2열로 바꾸기(지금 2레일·3열) — 39박 날개 교대도 성립${K3_CAVEAT(35, '둘째 막차 놓침')}`,
      },
      lines: [
        {
          kind: 'cause', go: 1, actor: 'mat',
          text: `1박 맏이: 날개 회전팔을 2레일·3열에 설치 — 설치 칸을 1레일·2열로 바꾸면 35박까지 의심 74 < 100, 39박 날개 교대도 성공(다시 계산해 확인)${K3_CAVEAT(35, '둘째 막차 놓침')}`,
        },
        {
          // 12단계 L6(예산 순서 — 본 계산 먼저)·L7 c(64): 11단계 '…부터 (다시 계산 한도를 넘어 원인을 확인하지 못함)' 이던 꼬리 원인 줄이 계산된 줄로 돌아옴
          kind: 'cause', go: 12, actor: 'dul',
          text: '다른 부위도 어긋남: 꼬리 19박(●) 교대 실패부터 — 11박 둘째: 꼬리 못을 꼬리 바퀴에 고정하고 꼬리 회전팔에 연결(거부됨: 11박은 꼬리 필수 박 — 작업과 연기를 동시에 예약할 수 없음) — 12박으로 옮기면 19박 꼬리 교대 성공(다시 계산해 확인)',
        },
      ],
      items2: 2,
      // 10단계 첫 고칠 것 '4박 꼬리 회전팔 설치를 빼거나 …'(둘째 꼬리 교대를 고칠 장치를 지움)·'따로 고침' 단정 없음, 4박 버튼 없음
      absent: [/4박 꼬리 회전팔 설치를 빼/, /따로 고침/],
      absentGo: [4],
      acts: [{ label: '첫 고칠 것대로(1박 칸 1레일·2열) — 4박 둘째 꼬리 회전팔 설치(둘째 꼬리 장치) 그대로 받아들여짐', plan: P11.Q8F, beat: 4, actor: 'dul', type: 'install', want: 'ok' }],
      hos: [
        { label: '첫 고칠 것대로 — 39박 날개', plan: P11.Q8F, beat: 39, role: 'wing', ok: true },
        { label: '첫 고칠 것 + 둘째 패널 처방(11박 연결 → 12박) — 19박 꼬리', plan: P11.Q8F2, beat: 19, role: 'tail', ok: true },
        { label: '10단계 첫 고칠 것(4박 꼬리 회전팔 설치 빼기) + 같은 둘째 처방 — 19박 꼬리(막다른 길)', plan: P11.Q8OLD2, beat: 19, role: 'tail', ok: false },
      ],
      outs: [
        { label: '첫 고칠 것대로 — 35박 의심 102 → 74·35박까지 실패는 둘째 막차 놓침(동반)뿐', plan: P11.Q8F, success: false, first: '35박 MISSED_BUS', upto: 35, failsUpto: 1, suspAt: 74 },
        { label: '둘째 처방까지 따름', plan: P11.Q8F2, success: true },
      ],
      shot: ['63-N21-의심처방-1박날개칸-꼬리장치보존-Q8-pixel7', "(11단계 K3, 검토관 Q8) 정각 탑승 해법 + 1박 맏이 날개 회전팔 2레일·3열 + 11박 둘째 꼬리 못 연결(거부): 35박 의심 + 둘째 막차 놓침 패널 첫 고칠 것 '…1박 날개 회전팔 설치 칸을 1레일·2열로 바꾸기(지금 2레일·3열) — 39박 날개 교대도 성립 (같은 박(35박) 둘째 막차 놓침의 처방이 바뀔 수 있음 — 고친 뒤 다시 진행해 확인)' [1박 보기] — 10단계의 '4박 꼬리 회전팔 설치를 빼거나 …'(둘째 꼬리 교대를 고칠 장치를 지움) 없음"],
    },
    {
      id: 'Q8@2', item: 'N-21', spec: 'pixel7', level: 'main', plan: P11.Q8F, at: 34, failBeat: 35, first: '35박 MISSED_BUS', rej: ['11:dul:attach:REQUIRED_BEAT_CONFLICT', '35:dul:move:REQUIRED_BEAT_CONFLICT'],
      lead: {
        go: 12, actor: 'dul',
        text: `${HO9('둘째', '꼬리')}11박 꼬리 못 연결을 12박으로 옮기기(지금 11박에서는 거부됨: 11박은 꼬리 필수 박 — 작업과 연기를 동시에 예약할 수 없음) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)`,
      },
      items2: 1,
      outs: [{ label: '둘째 처방대로(11박 연결 → 12박)', plan: P11.Q8F2, success: true }],
    },
    {
      id: 'Q53', item: ['N-21', 'N-25'], spec: '1280', level: 'main', plan: P11.Q53, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: ['4:mat:attach:NO_SUCH_ACTUATOR', '11:maknae:move:STILL_BOUND'],
      lead: { go: 2, actor: 'maknae', text: `${HO_JAW}2박 하품 캠 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인)` },
      items2: 1,
      absent: [OLD_WHEEL_TEXT, /7박에 막내가 날개 바퀴 ‘가동’/, /5박 조정을 주기 4·위상 0으로 바꾸고/],
      absentGo: [5, 7],
      hos: [
        { label: '원래 계획 — 39박 날개(원래 실패 — 1박 맏이 날개 회전팔 빠뜨림)', plan: P11.Q53, beat: 39, role: 'wing', ok: false },
        { label: '첫 고칠 것대로(2박 동력원 → 턱 바퀴) — 8박 턱', plan: P11.Q53F, beat: 8, role: 'jaw', ok: true },
        { label: '첫 고칠 것 + 맏이 패널 처방(1박 날개 회전팔) — 39박 날개', plan: P11.Q53F2, beat: 39, role: 'wing', ok: true },
        { label: '10단계 retune(5박 4·0 + 7박 막내 날개 바퀴 가동) — 8박 턱', plan: P11.Q53OLD, beat: 8, role: 'jaw', ok: true },
        { label: '10단계 retune + 맏이 실수를 해법대로 되돌림 — 39박 날개(막다른 길)', plan: P11.Q53OLD2, beat: 39, role: 'wing', ok: false },
      ],
      outs: [{ label: '첫 고칠 것 + 맏이 처방(= 해법 A)', plan: P11.Q53F2, success: true }],
      shot: ['64-N21-교대실패처방-2박연결바퀴-턱바퀴로-retune없음-Q53-1280x800', "(11단계 K4, 검토관 Q53 — 1280×800) 해법 A + 2박 막내 하품 캠을 날개 바퀴에 + 1박 맏이 날개 회전팔 빠뜨림: 20박 막차 놓침 패널 첫 고칠 것 '…2박 하품 캠 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인)' [2박 보기] — 10단계의 '5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’'(맏이 날개 교대를 고칠 길의 박자를 바꿈) 없음"],
    },
    {
      id: 'Q53@2', item: 'N-21', spec: '1280', level: 'main', plan: P11.Q53F, at: 44, failBeat: 45, first: '45박 MISSED_BUS', rej: ['4:mat:attach:NO_SUCH_ACTUATOR', '42:mat:move:REQUIRED_BEAT_CONFLICT', '43:mat:move:REQUIRED_BEAT_CONFLICT'],
      lead: { go: 1, actor: 'mat', text: `${HO9('맏이', '날개')}1박에 맏이가 날개 회전팔을 1레일·2열에 설치(그 박 빈 칸에 넣기) — 그러면 39박 날개 교대 성공(다시 계산해 확인)` },
      items2: 1,
      outs: [{ label: '맏이 처방대로(= 해법 A)', plan: P11.Q53F2, success: true }],
    },
    // ── N-22 (11단계 K5·K6·K7) ──
    {
      id: 'R57', item: ['N-22', 'N-27'], spec: 'pixel7', level: 'main', plan: P11.R57, at: 109, failBeat: 110, first: '110박 BOW', rej: [],
      lead: {
        go: 9, actor: 'mat',
        text: '9박 맏이의 날개 캠 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)',
      },
      // 독립 검수 RV3(바뀐 단언): 인사 패널은 래치 유무(계획 — 머리 경첩이 받는 신호의 출처)와 판정 관측(창 안·이른 인사·커튼콜 네 자세)을 따로 말한다.
      // 15단계 단언 '인사 래치 연결 예약이 없음 — 105박 커튼콜에 머리가 숙여지지 않음' 한 줄은 이제 두 줄(엔진: 창 안 1회 106~107·이른 24회 첫 10박·110박 시작 미완·105박 N·N·N·N).
      texts: [
        { kind: '원인', text: '인사 래치 연결 예약이 없음 — 105박 커튼콜에 머리 경첩은 9박 맏이의 날개 캠 연결로 날개 바퀴 신호를 받음' },
        { kind: '원인', text: '인사 판정: 103~110박 창 안 인사 1회(106~107박) · 이른 인사 24회(첫 시작 10박) · 110박에 시작한 인사는 끝나지 않음 — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)' },
      ],
      // 12단계 L8 (b): 계산한 편집은 '래치로 바꾸기'뿐 — 계산하지 않은 '빼기'(따르면 인사는 여전히 실패 — QA O-53, 아래 관측) 없음
      // 독립 검수 RV3: 옛 한 줄(래치 없음 + '숙여지지 않음'을 한 줄에 — 관측 없이 단정)도 없음
      absent: [/퇴장 전 빈 박에/, /빼기/, /^인사 래치 연결 예약이 없음 — 105박 커튼콜에 머리가 숙여지지 않음$/],
      acts: [
        { label: '원래 계획 — 9박 맏이 날개 캠 → 머리 경첩 연결(받아들여져 머리 경첩 자리를 차지)', plan: P11.R57, beat: 9, actor: 'mat', want: 'ok' },
        { label: '처방대로 래치로 바꾼 계획 — 9박 맏이 인사 래치 연결', plan: P11.R57F, beat: 9, actor: 'mat', want: 'ok' },
      ],
      outs: [
        { label: '처방대로 래치로 바꾼 계획(= 곧바로 달리기 해법) — 인사 성공', plan: P11.R57F, success: true },
        { label: '(관측) 빼기만 한 계획 — 래치 예약이 없어 110박 인사 실패(빼기는 자리를 비울 뿐 — 래치는 따로 넣어야 함)', plan: vary(P11.R57, [[9, 'mat']]), success: false, first: '110박 BOW' },
      ],
      shot: ['65-N22-인사래치자리-9박연결을래치로-R57-pixel7', "(11단계 K5, 검토관 R57) 곧바로 달리기 해법의 9박 맏이 인사 래치 자리에 날개 캠 → 머리 경첩: 110박 인사 실패 패널 첫 고칠 것 '9박 맏이의 날개 캠 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)'(12단계 L8 b) [9박 보기] — 10단계 일반 문구 '퇴장 전 빈 박에 ‘설치 → 인사 래치’…' 대신"],
    },
    {
      id: 'S7', item: 'N-22', spec: 'pixel7', level: 'main', plan: P11.S7, at: 44, failBeat: 45, first: '45박 MISSED_BUS', rej: ['35:mat:move:NOT_ADJACENT'],
      lead: { go: 34, actor: 'mat', text: '맏이: 45박(20:56:45)까지 출구에 닿도록 36박 맏이 이동(‘걸어서 2레일·3열로 이동’)을 34박으로 당기기 — 그러면 35박 탑승(다시 계산해 확인)' },
      absent: [/더 일찍 교대하고/],
      outs: [{ label: '처방대로(36박 이동을 34박으로 = 해법 B) — 35박 탑승', plan: P11.S7F, success: true, board: ['mat', 35] }],
      shot: ['66-N22-퇴장이동-36박이동을34박으로당기기-S7-pixel7', "(11단계 K6, 검토관 (s) S7) 해법 B 의 34박 맏이 통로 이동을 36박으로: 45박 막차 놓침 패널 첫 고칠 것 '맏이: 45박(20:56:45)까지 출구에 닿도록 36박 맏이 이동(‘걸어서 2레일·3열로 이동’)을 34박으로 당기기 — 그러면 35박 탑승(다시 계산해 확인)' [34박 보기] — 10단계 일반 문구 '…더 일찍 교대하고 이동' 없음"],
    },
    {
      id: 'S9', item: 'N-22', spec: 'pixel7', level: 'main', plan: P11.S9, at: 44, failBeat: 45, first: '45박 MISSED_BUS', rej: [],
      lead: { go: 35, actor: 'mat', text: '맏이: 45박(20:56:45)까지 출구에 닿도록 35박에 맏이가 ‘걸어서 트랩으로 퇴장’(그 박 빈 칸에 넣기) — 그러면 35박 탑승(다시 계산해 확인)' },
      texts: [{ kind: '원인', text: '맏이의 퇴장(출구로 이동) 예약이 없음' }],
      absent: [/더 일찍 교대하고/],
      outs: [{ label: '처방대로(35박 퇴장 넣기 = 해법 B) — 35박 탑승', plan: P11.S9F, success: true, board: ['mat', 35] }],
    },
    {
      id: 'S2', item: 'N-22', spec: 'pixel7', level: 'main', plan: P11.S2, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: ['13:maknae:move:NOT_ADJACENT'],
      lead: {
        go: 13, actor: 'maknae',
        text: '막내: 20박(20:55:30)까지 출구에 닿도록 13박 막내 퇴장 이동을 ‘달려서 2레일·3열 → 트랩으로 퇴장’으로 바꾸기(지금 ‘걸어서 트랩으로 퇴장’ — 거부됨: 3레일·2열에서는 트랩으로 나갈 수 없음) — 그러면 13박 탑승(다시 계산해 확인)',
      },
      lines: [
        { kind: 'cause', go: 2, actor: 'dul', text: '다른 부위도 어긋남: 꼬리 19박(●) 교대 실패부터 — 2박 둘째: 꼬리 바퀴를 주기 2·위상 1로 조정 — 조정을 주기 2·위상 0으로 바꾸면 19박 꼬리 교대 성공(다시 계산해 확인)' },
      ],
      absent: [/더 일찍 교대하고/],
      outs: [
        { label: '처방대로(13박 경로 바꾸기) — 13박 탑승·첫 실패가 29박 의심으로 뒤로(2박 꼬리 조정은 다른 부위 줄의 몫)', plan: P11.S2F, success: false, first: '29박 SUSPICION', board: ['maknae', 13] },
        { label: '처방 + 다른 부위 줄(2박 조정 2·0)', plan: P11.S2F2, success: true, board: ['maknae', 13] },
      ],
      shot: ['67-N22-퇴장이동-13박경로바꾸기-S2-pixel7', "(11단계 K6, 검토관 (s) S2) 쉬며 걷기 해법의 12박 막내 통로 이동 빠뜨림 + 2박 둘째 꼬리 2·1: 20박 막차 놓침 패널 첫 고칠 것 '…13박 막내 퇴장 이동을 ‘달려서 2레일·3열 → 트랩으로 퇴장’으로 바꾸기(지금 ‘걸어서 트랩으로 퇴장’ — 거부됨: 3레일·2열에서는 트랩으로 나갈 수 없음) — 그러면 13박 탑승(다시 계산해 확인)' [13박 보기], 다른 부위 줄 [2박 보기]"],
    },
    {
      id: 'S0', item: 'N-22', spec: 'pixel7', level: 'rehearsal1', plan: P11.S0, at: 15, failBeat: 16, first: '16박 MISSED_BUS', rej: ['6:maknae:move:STILL_BOUND'],
      lead: {
        go: 9, actor: 'maknae',
        text: '막내: 16박(20:55:18)까지 출구에 닿도록 6박 막내 퇴장 이동을 9박으로 미루기(지금 6박에서는 거부됨: 턱 역할 소품을 쥔 채로는 나갈 수 없음 — 먼저 턱 필수 박에 자리에서 교대해 손을 떼야 함) — 그러면 9박 탑승(다시 계산해 확인)',
      },
      absent: [/더 일찍 교대하고/],
      outs: [{ label: '처방대로(6박 퇴장을 9박으로 = 리허설 1 해법) — 9박 탑승', plan: P11.S0F, success: true, board: ['maknae', 9] }],
    },
    {
      id: 'X10', item: 'N-22', spec: 'pixel7', level: 'main', plan: P11.X10, at: 35, failBeat: 36, first: '36박 SUSPICION', rej: [],
      // 12단계 L5: 18박 옮기기의 대상(큰 우산)을 편집(13박 설치 빼기)이 치움 — 딸린 거부 '…도 대상이 없어 거부됨'
      // 13단계 M4: 13박 큰 우산을 빼면 머리 창을 가리던 그림자가 사라져 인사 0 → 1회(이른 인사 그대로) — outs 로 확인
      lead: { go: 13, actor: 'mat', text: `${INTRUDER_HEAD('꼬리')}13박 큰 우산 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기 (그러면 18박 둘째 큰 우산 옮기기도 대상이 없어 거부됨)${M4_BOW(1)}` },
      lines: [{ kind: 'cause', go: 13, actor: 'mat', text: culpritLine(13, '맏이', '큰 우산을 3레일·3열에 설치', 21, '꼬리') }],
      acts: [
        { label: '원래 계획 — 18박 둘째 큰 우산 옮기기', plan: P11.X10, beat: 18, actor: 'dul', type: 'shift', want: 'ok' },
        { label: '처방대로 13박 설치를 뺀 계획 — 18박 둘째 큰 우산 옮기기(꼬리가 예고한 대로 거부)', plan: P11.X10F, beat: 18, actor: 'dul', type: 'shift', want: 'NO_SUCH_ACTUATOR' },
      ],
      outs: [
        { label: '원래 계획 — 인사 0회', plan: P11.X10, success: false, first: '36박 SUSPICION', bow: 0, early: 0 },
        { label: '처방대로 — 36박까지 실패 0·첫 실패가 44박 턱 퇴장 뒤 큐(17박 집게 옮기기 — 다른 원인)로 뒤로·인사 1회(M4 꼬리대로)', plan: P11.X10F, success: false, first: '44박 POST_EXIT_CUE jaw', upto: 36, failsUpto: 0, bow: 1, early: 0 },
      ],
      shot: ['68-N22-부작용꼬리-18박옮기기거부-X10-pixel7', "(11단계 K7, 검토관 X10) 해법 A + 13박 맏이 큰 우산 3레일·3열 + 17박 집게 옮기기 + 18박 둘째 큰 우산 옮기기: 36박 의심 패널 첫 고칠 것 '꼬리 창에 다른 장치 그림자가 들면 꼬리 큐가 어긋남 — 13박 큰 우산 설치를 빼거나 … (그러면 18박 둘째 큰 우산 옮기기도 대상이 없어 거부됨)' [13박 보기] — 딸린 거부(편집이 치운 장치를 대상으로 한 뒤 행동)를 밝힘(12단계 L5)"],
    },
    {
      id: 'O47', item: 'N-22', spec: 'pixel7', level: 'rehearsal1', plan: P11.O47, at: 15, failBeat: 16, first: '16박 MISSED_BUS', rej: ['9:maknae:move:STILL_BOUND'],
      lead: { go: 6, actor: 'maknae', text: `${HO_JAW}6박 빨래집게 옮기기를 빼기 — 그러면 8박 턱 교대 성공(다시 계산해 확인)` },
      // 10단계 우회 처방 '1박 빨래집게 옮기기를 7박으로 옮기기'(6박 옮기기를 거부되게 만들어 고침) 없음, 부작용 꼬리 없음(부작용 없는 고쳐짐)
      absent: [/7박으로 옮기기/, /\(그러면 \d+박 [^)]*거부됨\)/],
      absentGo: [7],
      acts: [{ label: '10단계 우회 처방(1박 옮기기를 7박으로) — 6박 막내 옮기기가 새로 거부됨(BAD_SHIFT — 부작용)', plan: P11.O47OLD, beat: 6, actor: 'maknae', type: 'shift', want: 'BAD_SHIFT' }],
      outs: [{ label: '처방대로 6박 옮기기를 뺀 계획(= 리허설 1 해법)', plan: P11.O47F, success: true }],
    },
    // ── N-23 (11단계 보완 K7′ — 처방 따라하기 막는 결함 R185) ──
    {
      id: 'R185', item: ['N-23', 'N-24', 'N-29'], spec: 'pixel7', level: 'main', plan: P11.R185, at: 44, failBeat: 45, first: '45박 MISSED_BUS',
      rej: ['33:mat:install:CELL_HAS_DEVICE', '34:mat:move:REQUIRED_BEAT_CONFLICT', '35:mat:move:REQUIRED_BEAT_CONFLICT'],
      lead: {
        go: 24, actor: 'mat',
        // 13단계 M4 (a): 경첩은 그대로지만 새로 받아들여진 33박 큰 우산이 머리 창을 가려 인사 1 → 0(이른 인사 0 그대로) — K7′ 꼬리 뒤·잔여 예고 앞
        text: `${HO9('맏이', '날개')}24박 날개 부채 옮기기를 빼기 — 그러면 31박 날개 교대 성공(다시 계산해 확인) (그러면 33박 맏이 큰 우산 설치가 새로 받아들여짐)${M4_BOW(0)} (이것만 고치면 36박 퇴장 뒤 부위 큐 실패(턱)로 다시 멈춤 — 고친 뒤 다시 진행해 확인)`,
      },
      lines: [{ kind: 'cause', go: 33, actor: 'mat', text: '33박 맏이 행동 거부 — 3레일·3열에 이미 장치가 있음' }],
      items2: 1,
      acts: [
        { label: '원래 계획 — 33박 맏이 큰 우산 설치(그 칸에 날개 부채)', plan: P11.R185, beat: 33, actor: 'mat', type: 'install', want: 'CELL_HAS_DEVICE' },
        { label: '처방대로 24박 옮기기를 뺀 계획 — 33박 맏이 큰 우산 설치(꼬리가 밝힌 대로 새로 받아들여짐)', plan: P11.R185F, beat: 33, actor: 'mat', type: 'install', want: 'ok' },
      ],
      hos: [{ label: '처방대로 — 31박 날개', plan: P11.R185F, beat: 31, role: 'wing', ok: true }],
      outs: [
        { label: '원래 계획 — 인사는 완주(105→106박)', plan: P11.R185, success: false, first: '45박 MISSED_BUS', bow: 1 },
        { label: '처방대로 — 35박 탑승·첫 실패 36박 턱(잔여 예고대로)·큰 우산이 머리 창을 가려 인사 0회', plan: P11.R185F, success: false, first: '36박 POST_EXIT_CUE jaw', board: ['mat', 35], bow: 0 },
        { label: '처방 + 다음 패널 처방(33박 설치도 뺌 = 해법 B) — 인사 1회', plan: P11.R185F2, success: true, bow: 1 },
      ],
      shot: ['71-N23-새로받아들여짐-33박큰우산설치-R185-pixel7', "(11단계 보완 K7′, 처방 따라하기 막는 결함 R185) 해법 B + 24박 맏이 날개 부채 3레일·3열로 옮기기 + 33박 맏이 큰 우산 3레일·3열 설치(원래 거부): 45박 막차 놓침 패널 첫 고칠 것 '…24박 날개 부채 옮기기를 빼기 — 그러면 31박 날개 교대 성공(다시 계산해 확인) (그러면 33박 맏이 큰 우산 설치가 새로 받아들여짐) (이것만 고치면 36박 …)' [24박 보기] — 처방이 살리는 목표 뒤 장치 행동을 밝힘"],
    },
    {
      id: 'R185@2', item: 'N-23', spec: 'pixel7', level: 'main', plan: P11.R185F, at: 35, failBeat: 36, first: '36박 POST_EXIT_CUE jaw', rej: [],
      // 13단계 M4: 33박 설치를 빼면 머리 창이 비어 인사 0 → 1회 — outs 로 확인
      lead: { go: 33, actor: 'mat', text: `${INTRUDER_HEAD('턱')}33박 큰 우산 설치를 빼거나 턱 창에 그림자가 닿지 않는 칸에 두기${M4_BOW(1)}` },
      lines: [{ kind: 'cause', go: 33, actor: 'mat', text: culpritLine(33, '맏이', '큰 우산을 3레일·3열에 설치', 36, '턱') }],
      items2: 1,
      outs: [{ label: '다음 패널 처방대로(33박 설치도 뺌 = 해법 B) — 인사 1회(M4 꼬리대로)', plan: P11.R185F2, success: true, bow: 1, early: 0 }],
    },
    {
      id: 'T14', item: 'N-23', spec: 'pixel7', level: 'main', plan: P11.T14, at: 34, failBeat: 35, first: '35박 SUSPICION', rej: [],
      lead: { go: 33, actor: 'mat', text: `${INTRUDER_HEAD('꼬리')}33박 큰 우산 설치를 빼거나 꼬리 창에 그림자가 닿지 않는 칸에 두기 (그러면 41박 맏이 큰 우산 설치가 새로 받아들여짐)` },
      lines: [{ kind: 'cause', go: 33, actor: 'mat', text: culpritLine(33, '맏이', '큰 우산을 2레일·3열에 설치', 35, '꼬리') }],
      acts: [
        { label: '원래 계획 — 41박 맏이 큰 우산 설치(우산이 이미 무대에)', plan: P11.T14, beat: 41, actor: 'mat', type: 'install', want: 'NO_TOOL' },
        { label: '처방대로 33박 설치를 뺀 계획 — 41박 맏이 큰 우산 설치(새로 받아들여짐)', plan: P11.T14F, beat: 41, actor: 'mat', type: 'install', want: 'ok' },
      ],
    },
    {
      id: 'Q29', item: ['N-23', 'N-24'], spec: '1280', level: 'main', plan: P11.Q29, at: 19, failBeat: 20, first: '20박 MISSED_BUS',
      rej: ['3:maknae:attach:NO_SUCH_ACTUATOR', '11:maknae:move:STILL_BOUND', '18:dul:move:CELL_OCCUPIED', '19:dul:move:NOT_ADJACENT'],
      lead: { go: 1, actor: 'maknae', text: `${HO_JAW}1박에 막내가 턱 부채를 3레일·1열에 설치(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)` },
      // 목표(8박) 이하에서 살아나는 3박 연결은 처방의 수단 — 밝히지 않음
      absent: [/새로 받아들여짐/],
      acts: [
        { label: '원래 계획 — 3박 막내 하품 캠 연결', plan: P11.Q29, beat: 3, actor: 'maknae', want: 'NO_SUCH_ACTUATOR' },
        { label: '처방대로 1박 턱 부채를 넣은 계획 — 3박 막내 하품 캠 연결(목표 8박 이하 — 수단)', plan: P11.Q29F, beat: 3, actor: 'maknae', want: 'ok' },
      ],
      hos: [{ label: '처방대로 — 8박 턱', plan: P11.Q29F, beat: 8, role: 'jaw', ok: true }],
    },
    // ── N-24 (12단계 L1 — 처방 편집의 부작용은 모두 밝히거나 피함. Q29(목표 이하 수단 — 꼬리 없음)·R185(K7′ 꼬리)는 N-23 사례를 함께 셈) ──
    {
      id: 'YY42', item: ['N-24', 'N-29'], spec: 'pixel7', level: 'main', plan: P12.YY42, at: 19, failBeat: 20, first: '20박 MISSED_BUS',
      rej: ['4:mat:attach:ACTUATOR_ALREADY_LINKED', '5:mat:tune:CAM_PERIOD_MISMATCH', '11:maknae:move:STILL_BOUND'],
      // 11단계 첫 고칠 것 '2박 하품 캠 연결 바퀴를 턱 바퀴로·작동기를 빨래집게로 바꾸기 …'(밝힘 없이 4박 래치 받아들여짐·12박 인사 래치 NO_TOOL → 인사 0회) 대신 부작용 없는 다른 고쳐짐
      lead: { go: 7, actor: 'maknae', text: `${HO_JAW}7박에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)` },
      lines: [{ kind: 'cause', go: 4, actor: 'dul', text: '다른 부위도 어긋남: 꼬리 19박(●) 교대 실패부터 — 4박 둘째: 꼬리 회전팔을 1레일·3열에 설치 — 설치 칸을 1레일·5열로 바꾸면 19박 꼬리 교대 성공(다시 계산해 확인)' }],
      // 13단계 M4: 첫 고칠 것(7박 못 연결 넣기)은 빨래집게만 바꿈 — 머리를 움직이는 작동기(경첩)·머리 창 분류가 그대로라 인사 꼬리 없음(소음 없음)
      absent: [/2박 하품 캠 연결/, /\(그러면 [^()]*(거부됨|새로 받아들여짐)\)/, M4_TAIL_RE],
      absentGo: [2],
      acts: [
        { label: '원래 계획 — 4박 맏이 래치 → 날개 회전팔(하품 캠이 먼저)', plan: P12.YY42, beat: 4, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '원래 계획 — 12박 맏이 인사 래치', plan: P12.YY42, beat: 12, actor: 'mat', want: 'ok' },
        { label: '첫 고칠 것대로(7박 못 연결 넣기) — 4박 래치는 그대로 거부(부작용 없음)', plan: P12.YY42F, beat: 4, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '첫 고칠 것대로 — 12박 인사 래치 그대로 받아들여짐', plan: P12.YY42F, beat: 12, actor: 'mat', want: 'ok' },
        { label: '11단계 첫 고칠 것(2박 연결 바꾸기) — 4박 래치가 새로 받아들여짐(밝히지 않던 부작용)', plan: P12.YY42OLD, beat: 4, actor: 'mat', want: 'ok' },
        { label: '11단계 첫 고칠 것 — 12박 인사 래치 NO_TOOL(밝히지 않던 부작용)', plan: P12.YY42OLD, beat: 12, actor: 'mat', want: 'NO_TOOL' },
      ],
      hos: [{ label: '첫 고칠 것대로 — 8박 턱', plan: P12.YY42F, beat: 8, role: 'jaw', ok: true }],
      outs: [
        { label: '원래 계획 — 인사 1회', plan: P12.YY42, success: false, first: '20박 MISSED_BUS', bow: 1 },
        { label: '첫 고칠 것대로 — 막내 11박 탑승·인사 1회 유지·첫 실패는 35박 둘째(원래 실패하던 꼬리 교대)', plan: P12.YY42F, success: false, first: '35박 MISSED_BUS', board: ['maknae', 11], bow: 1 },
        { label: '11단계 첫 고칠 것 — 인사 1 → 0회(밝히지 않은 잃음 — 12단계에서 고름에서 빠짐)', plan: P12.YY42OLD, success: false, first: '35박 MISSED_BUS', bow: 0 },
      ],
      shot: ['72-N24-부작용없는고쳐짐-7박못연결넣기-YY42-pixel7', "(12단계 L1, 검토관 YY42 — 밝히지 않은 인사 잃음) 20박 막차 놓침 패널 첫 고칠 것 '…7박에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)' [7박 보기] — 11단계의 '2박 하품 캠 연결 …바꾸기'(따르면 4박 래치가 새로 받아들여지고 12박 인사 래치가 거부돼 인사 0회 — 밝힘 없음) 대신 부작용 없는 고쳐짐(따르면 인사 1회 유지)"],
    },
    {
      id: 'R15', item: 'N-24', spec: 'pixel7', level: 'main', plan: P12.R15, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: ['11:maknae:move:STILL_BOUND', '18:dul:move:CELL_OCCUPIED', '19:dul:move:NOT_ADJACENT'],
      // L1 (b): 목표(8박) 뒤 편집 밖 장치 행동이 새로 거부됨을 밝힘(고르는 순서는 그대로)
      lead: { go: 7, actor: 'maknae', text: `${HO_JAW}7박 턱 부채 옮기기를 빼기 — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 25박 맏이 날개 부채 옮기기가 거부됨)` },
      acts: [
        { label: '원래 계획 — 25박 맏이 날개 부채 옮기기', plan: P12.R15, beat: 25, actor: 'mat', type: 'shift', want: 'ok' },
        { label: '첫 고칠 것대로(7박 옮기기 빼기) — 25박 옮기기(꼬리가 밝힌 대로 새로 거부)', plan: P12.R15F, beat: 25, actor: 'mat', type: 'shift', want: 'CELL_HAS_DEVICE' },
      ],
      hos: [{ label: '첫 고칠 것대로 — 8박 턱', plan: P12.R15F, beat: 8, role: 'jaw', ok: true }],
      outs: [{ label: '첫 고칠 것대로 — 끝까지 성공(밝힌 거부는 실제로 일어나고 교대·탑승·인사 잃음 없음)', plan: P12.R15F, success: true, bow: 1 }],
      shot: ['73-N24-부작용꼬리-25박옮기기거부됨-R15-pixel7', "(12단계 L1 (b), 처방 따라하기 850 R15) 20박 막차 놓침 패널 첫 고칠 것 '…7박 턱 부채 옮기기를 빼기 — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 25박 맏이 날개 부채 옮기기가 거부됨)' [7박 보기] — 목표 박 뒤 편집 밖 장치 행동의 새 거부를 밝힘(따르면 실제로 25박 CELL_HAS_DEVICE·끝까지 성공)"],
    },
    {
      id: 'Y27', item: 'N-24', spec: '1280', level: 'main', plan: P12.Y27, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: ['4:mat:attach:ACTUATOR_ALREADY_LINKED', '11:maknae:move:STILL_BOUND', '18:dul:move:CELL_OCCUPIED', '19:dul:move:NOT_ADJACENT'],
      // L1 (a): 목표(8박) 이하·목표 길 밖 새 받아들여짐(다른 목표의 제 계획 — 맏이 날개 캠)은 밝힘(강등하지 않음)
      lead: { go: 3, actor: 'maknae', text: `${HO_JAW}3박 하품 캠 연결 작동기를 턱 부채로 바꾸기(지금 날개 부채) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 4박 맏이 날개 캠 연결이 새로 받아들여짐)` },
      acts: [
        { label: '원래 계획 — 4박 맏이 날개 캠 연결(날개 부채에 하품 캠이 먼저)', plan: P12.Y27, beat: 4, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '첫 고칠 것대로(3박 작동기 → 턱 부채) — 4박 날개 캠 연결(꼬리가 밝힌 대로 새로 받아들여짐)', plan: P12.Y27F, beat: 4, actor: 'mat', want: 'ok' },
      ],
      hos: [
        { label: '첫 고칠 것대로 — 8박 턱', plan: P12.Y27F, beat: 8, role: 'jaw', ok: true },
        { label: '첫 고칠 것대로 — 31박 날개(원래 실패 → 성공)', plan: P12.Y27F, beat: 31, role: 'wing', ok: true },
      ],
      outs: [{ label: '첫 고칠 것대로 — 끝까지 성공', plan: P12.Y27F, success: true, bow: 1 }],
    },
    // ── N-25 (12단계 L2 — K4 과차단 바로잡기·거짓 단서. Q53(K4 원래 목표 — 공유 바퀴 retune 없음)은 N-21 사례를 함께 셈) ──
    {
      id: 'W6', item: 'N-25', spec: 'pixel7', level: 'main', plan: P12.W6, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: ['11:maknae:move:STILL_BOUND'],
      // 11단계: 일반 문구 + 단서 '…7박에 막내가 턱 바퀴 ‘가동’하면 8박 교대는 되지만 19박 꼬리 교대를 잃음(계산해 봄)'(19박 꼬리는 원래 실패 — 거짓 단서) →
      //   12단계: 턱 바퀴는 막내가 처음 맞춘 바퀴(R-6.2)라 꼬리 길이 아님 — 계산 처방 [7박 보기]
      lead: { go: 7, actor: 'maknae', text: `${HO_JAW}빨래집게(2레일·1열)의 바퀴가 멈춰 있음: 7박에 막내가 턱 바퀴 ‘가동’(다음 박부터 효력 — 그러면 8박 교대 성공, 다시 계산해 확인)` },
      lines: [{ kind: 'cause', go: 6, actor: 'dul', text: '다른 부위도 어긋남: 꼬리 19박(●) 교대 실패부터 — 6박 둘째: 꼬리 못을 턱 바퀴에 고정하고 꼬리 회전팔에 연결 — 바퀴를 꼬리 바퀴로 바꾸면 19박 꼬리 교대 성공(다시 계산해 확인)' }],
      absent: [/교대를 잃음/, /고칠 길이 막힘/, /더 일찍 교대하고 이동.*더 일찍/],
      hos: [
        { label: '원래 계획 — 19박 꼬리(원래 실패하던 대기 교대)', plan: P12.W6, beat: 19, role: 'tail', ok: false },
        { label: '첫 고칠 것대로(7박 가동) — 8박 턱', plan: P12.W6F, beat: 8, role: 'jaw', ok: true },
        { label: '첫 고칠 것대로 — 39박 날개 유지', plan: P12.W6F, beat: 39, role: 'wing', ok: true },
        { label: '첫 고칠 것 + 다음 패널 처방 — 19박 꼬리', plan: P12.W6F2, beat: 19, role: 'tail', ok: true },
      ],
      outs: [
        { label: '첫 고칠 것대로 — 막내 11박 탑승·첫 실패 35박 둘째(원래 실패하던 꼬리)', plan: P12.W6F, success: false, first: '35박 MISSED_BUS', board: ['maknae', 11] },
        { label: '연쇄 2번(+ 6박 꼬리 못 바퀴 → 꼬리 바퀴)', plan: P12.W6F2, success: true },
      ],
      shot: ['74-N25-K4과차단바로잡기-7박턱바퀴가동-W6-pixel7', "(12단계 L2, 검토관 W6 — K4 과차단·거짓 단서) 20박 막차 놓침 패널 첫 고칠 것 '…빨래집게(2레일·1열)의 바퀴가 멈춰 있음: 7박에 막내가 턱 바퀴 ‘가동’(다음 박부터 효력 — 그러면 8박 교대 성공, 다시 계산해 확인)' [7박 보기] — 11단계의 '…8박 교대는 되지만 19박 꼬리 교대를 잃음(계산해 봄)'(19박 꼬리는 원래 실패) 없음, 따르면 다음 패널 처방까지 2번에 성공"],
    },
    {
      id: 'W6@2', item: 'N-25', spec: 'pixel7', level: 'main', plan: P12.W6F, at: 34, failBeat: 35, first: '35박 MISSED_BUS', rej: ['25:dul:move:REQUIRED_BEAT_CONFLICT'],
      lead: { go: 6, actor: 'dul', text: `${HO9('둘째', '꼬리')}6박 꼬리 못 연결 바퀴를 꼬리 바퀴로 바꾸기(지금 턱 바퀴) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)` },
      outs: [{ label: '다음 패널 처방대로(6박 바퀴 → 꼬리 바퀴)', plan: P12.W6F2, success: true }],
    },
    {
      id: 'W26', item: 'N-25', spec: '1280', level: 'main', plan: P12.W26, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: ['11:maknae:move:STILL_BOUND'],
      lead: { go: 3, actor: 'maknae', text: `${HO_JAW}3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)` },
      absent: [/교대를 잃음/, /고칠 길이 막힘/],
      hos: [
        { label: '원래 계획 — 19박 꼬리(원래 실패)', plan: P12.W26, beat: 19, role: 'tail', ok: false },
        { label: '첫 고칠 것대로(3박 4·0) — 8박 턱', plan: P12.W26F, beat: 8, role: 'jaw', ok: true },
        { label: '첫 고칠 것대로 — 39박 날개 유지', plan: P12.W26F, beat: 39, role: 'wing', ok: true },
      ],
      outs: [{ label: '연쇄 2번(+ 6박 꼬리 못 바퀴 → 꼬리 바퀴)', plan: P12.W26F2, success: true }],
    },
    // ── N-26 (12단계 L3 SPEC 반대 전략 퇴장·L5 딸린 거부) ──
    {
      id: 'late-maknae', item: 'N-26', spec: 'pixel7', level: 'main', plan: P12.LATE_MAKNAE, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: [],
      // 11단계: 일반 문구 '막내: 20박(20:55:30)까지 출구에 닿도록 이동'(QA O-58) → 마감 박 이동을 출구까지 달리는 이동으로 바꾸는 계산 처방. 원인 줄 [21박 보기] 그대로
      lead: { go: 20, actor: 'maknae', text: '막내: 20박(20:55:30)까지 출구에 닿도록 20박 막내 이동을 ‘달려서 2레일·3열 → 트랩으로 퇴장’으로 바꾸기(지금 ‘걸어서 2레일·3열로 이동’) — 그러면 20박 탑승(다시 계산해 확인)' },
      lines: [{ kind: 'cause', go: 21, actor: 'maknae', text: '막내 퇴장 예약이 21박 — 마감 20박(20:55:30)보다 1박 늦음' }],
      absent: [/더 일찍 교대하고/, /까지 출구에 닿도록 이동$/],
      outs: [{ label: '처방대로(20박 이동을 달려서 트랩으로) — 20박 탑승·끝까지 성공', plan: P12.LATE_MAKNAE_F, success: true, board: ['maknae', 20] }],
      shot: ['75-N26-반대전략-20박이동을달려서퇴장으로-late-maknae-pixel7', "(12단계 L3, SPEC 반대 전략 main-late-maknae — QA O-58) 첫 배우를 21박까지 붙든 계획의 20박 막차 놓침 패널 첫 고칠 것 '막내: 20박(20:55:30)까지 출구에 닿도록 20박 막내 이동을 ‘달려서 2레일·3열 → 트랩으로 퇴장’으로 바꾸기(지금 ‘걸어서 2레일·3열로 이동’) — 그러면 20박 탑승(다시 계산해 확인)' [20박 보기], 원인 '막내 퇴장 예약이 21박 — …' [21박 보기] — 11단계 일반 문구 '…까지 출구에 닿도록 이동' 대신"],
    },
    {
      id: 'late-mat', item: 'N-26', spec: '1280', level: 'main', plan: P12.LATE_MAT, at: 44, failBeat: 45, first: '45박 MISSED_BUS', rej: [],
      lead: { go: 45, actor: 'mat', text: '맏이: 45박(20:56:45)까지 출구에 닿도록 45박 맏이 이동을 ‘달려서 2레일·3열 → 트랩으로 퇴장’으로 바꾸기(지금 ‘걸어서 2레일·3열로 이동’) — 그러면 45박 탑승(다시 계산해 확인)' },
      lines: [{ kind: 'cause', go: 46, actor: 'mat', text: '맏이 퇴장 예약이 46박 — 마감 45박(20:56:45)보다 1박 늦음' }],
      absent: [/더 일찍 교대하고/],
      outs: [{ label: '처방대로(45박 이동을 달려서 트랩으로) — 45박 탑승·끝까지 성공', plan: P12.LATE_MAT_F, success: true, board: ['mat', 45] }],
    },
    {
      id: 'X89', item: 'N-26', spec: 'pixel7', level: 'main', plan: P12.X89, at: 45, failBeat: 46, first: '46박 POST_EXIT_CUE wing', rej: [],
      // L5: 32박 옮기기의 대상(날개 부채)을 편집(28박 설치 빼기)이 치움 — 딸린 거부(편집의 직접 결과)는 강등 사유가 아니고 '…도 대상이 없어 거부됨'으로 밝힘.
      //   11단계는 이를 부작용으로 강등해 '32박 옮길 칸을 1레일·4열로'를 골랐고 따르면 예고 없이 45박 꼬리 퇴장 뒤 큐 실패(QA O-56)
      lead: { go: 28, actor: 'mat', text: `${INTRUDER_HEAD('날개')}28박 날개 부채 설치를 빼거나 날개 창에 그림자가 닿지 않는 칸에 두기 (그러면 32박 맏이 날개 부채 옮기기도 대상이 없어 거부됨)` },
      lines: [{ kind: 'cause', go: 28, actor: 'mat', text: culpritLine(28, '맏이', '날개 부채를 1레일·3열에 설치', 42, '날개') }],
      absent: [/옮길 칸/],
      absentGo: [32],
      acts: [
        { label: '원래 계획 — 32박 맏이 날개 부채 옮기기', plan: P12.X89, beat: 32, actor: 'mat', type: 'shift', want: 'ok' },
        { label: '처방대로 28박 설치를 뺀 계획 — 32박 옮기기(꼬리가 밝힌 대로 대상이 없어 거부)', plan: P12.X89F, beat: 32, actor: 'mat', type: 'shift', want: 'NO_SUCH_ACTUATOR' },
      ],
      outs: [
        { label: '처방대로 28박 설치를 뺀 계획 — 끝까지 성공', plan: P12.X89F, success: true },
        { label: '(대조) 11단계 첫 고칠 것(32박 옮길 칸 1레일·4열) — 예고 없이 45박 꼬리 퇴장 뒤 큐 실패', plan: P12.X89OLD, success: false, first: '45박 POST_EXIT_CUE tail' },
      ],
      shot: ['76-N26-딸린거부-28박날개부채설치빼기-X89-pixel7', "(12단계 L5, 처방 따라하기 X89 3단계 — QA O-56) 46박 날개 퇴장 뒤 큐 패널 첫 고칠 것 '날개 창에 다른 장치 그림자가 들면 날개 큐가 어긋남 — 28박 날개 부채 설치를 빼거나 날개 창에 그림자가 닿지 않는 칸에 두기 (그러면 32박 맏이 날개 부채 옮기기도 대상이 없어 거부됨)' [28박 보기] — 11단계 '32박 옮길 칸을 1레일·4열로'(따르면 예고 없는 45박 꼬리 실패) 대신, 따르면 성공"],
    },
    // ── N-27 (12단계 L4 계산 처방 승격·L6 예산 순서·L8 문구. Y210(L4)·Q8(L6)·R57(L8 b)은 N-18·N-21·N-22 사례를 함께 셈) ──
    {
      id: 'Y33', item: 'N-27', spec: 'pixel7', level: 'main', plan: P12.Y33, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: ['4:mat:attach:ACTUATOR_ALREADY_LINKED', '11:maknae:move:STILL_BOUND'],
      // L4: 첫 항목 자신의 처방은 일반 문구뿐 → 다른 부위 줄(꼬리 19박)의 확인된 교대 편집이 첫 고칠 것, 일반 문구는 바로 다음 고칠 것 줄
      // 13단계 M2: 올린 처방을 따라도 20박 막내 막차 놓침은 남음(승격 확인 진행이 계산 — outs 로 확인) — 줄 끝에 밝힘
      lead: { go: 6, actor: 'dul', text: `꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로 바꾸기(지금 빨래집게) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)${M2_STAYS(20, '막내 막차 놓침은')}` },
      lines: [
        { kind: 'cause', go: 6, actor: 'dul', text: '다른 부위도 어긋남: 꼬리 19박(●) 교대 실패부터 — 6박 둘째: 꼬리 못을 꼬리 바퀴에 고정하고 빨래집게에 연결 — 작동기를 꼬리 회전팔로 바꾸면 19박 꼬리 교대 성공(다시 계산해 확인)' },
        {
          kind: 'fix', go: 8, actor: 'maknae', next: true,
          text: `${HO_JAW}장치 레일(조명 쪽일수록 그림자가 큼)·위상·가동을 확인 (8박에 턱 창에 그림자가 닿는 연결된 장치가 바퀴 위상을 바꿔도 없음 — 계산해 봄)`,
        },
      ],
      hos: [{ label: '올린 처방대로(6박 작동기 → 꼬리 회전팔) — 19박 꼬리', plan: P12.Y33F, beat: 19, role: 'tail', ok: true }],
      // 승격 조건(앞 항목을 악화시키지 않음): 패널 박(20) 앞 새 실패 없음·20박 실패는 원래 것(막내 막차 놓침)뿐
      outs: [{ label: '올린 처방대로 — 20박까지 실패는 원래 20박 막내 막차 놓침뿐', plan: P12.Y33F, success: false, first: '20박 MISSED_BUS', upto: 20, failsUpto: 1 }],
      shot: ['77-N27-계산처방승격-6박꼬리못작동기-Y33-pixel7', "(12단계 L4, 처방 따라하기 850 Y33) 20박 막차 놓침 패널: 이 항목 자신의 처방은 일반 문구뿐이라 다른 부위 줄의 확인된 교대 편집 '꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로 바꾸기(지금 빨래집게) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)' [6박 보기]가 첫 고칠 것, 일반 문구 '…장치 레일·위상·가동을 확인 …' [8박 보기]는 그다음 줄"],
    },
    {
      id: 'YY53', item: 'N-27', spec: 'pixel7', level: 'main', plan: P12.YY53, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: ['2:maknae:attach:NO_SUCH_ACTUATOR', '4:mat:attach:NO_SUCH_ACTUATOR', '11:maknae:move:STILL_BOUND'],
      // L8 (a): 다른 부위 줄이 D1 연결 지목(계산하지 않은 지목)이면 '…확인하지 못함' 단서 — 할 일처럼 읽히는 표지 없는 줄 없음. L4: 계산된 처방이 없어 올리지 않음
      // 14단계 N2(바뀐 단언): 이 항목의 첫 고칠 것이 일반 문구라 묶음 몫 Q 로 찾은 두 편집 묶음(1박 턱 부채 칸 + 2박 못 작동기 → 턱 부채, 같은 배우)이 첫 고칠 것 [1박 보기],
      //   12단계 일반 문구는 그다음 고칠 것 [8박 보기], D1 다른 부위 원인 줄은 그대로. 따르면 8박 턱 교대 성공·첫 실패 24박 의심으로 뒤로(진전 — 묶음 줄은 8박 교대만 단정)
      lead: {
        go: 1, actor: 'maknae',
        text: '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박 턱 부채 설치 칸을 3레일·1열로 바꾸기(지금 3레일·2열) · 2박 못 연결 작동기를 턱 부채로 바꾸기(지금 빨래집게 — 거부됨: 설치된 작동기가 없음) — 그러면 8박 턱 교대 성공(다시 계산해 확인)',
      },
      srLead: true,
      lines: [
        {
          kind: 'cause', go: 6, actor: 'dul',
          text: '다른 부위도 어긋남: 꼬리 19박(●) 교대 실패부터 — 6박 둘째: 꼬리 못을 꼬리 바퀴에 고정하고 꼬리 회전팔에 연결(연결된 장치가 꼬리 목표와 거의 겹치지 않음 — 이 연결을 고치면 19박 교대가 되는지는 확인하지 못함)',
        },
        { kind: 'fix', go: 8, actor: 'maknae', next: true, text: `${HO_JAW}장치 레일(조명 쪽일수록 그림자가 큼)·위상·가동을 확인 (8박에 턱 창에 그림자가 닿는 연결된 장치가 바퀴 위상을 바꿔도 없음 — 계산해 봄)` },
      ],
      absent: [/^함께 고칠 것\(/],
      hos: [
        { label: '원래 계획 — 8박 턱', plan: P12.YY53, beat: 8, role: 'jaw', ok: false },
        { label: '묶음대로(1박 턱 부채 3레일·1열 + 2박 못 → 턱 부채) — 8박 턱', plan: vary(P12.YY53, [], [[1, 'maknae', A8.install('jawFan', 2, 0)], [2, 'maknae', ATT('jawNail', 'jawWheel', 'jawFan')]]), beat: 8, role: 'jaw', ok: true },
        { label: '하나만(1박 칸) — 8박 턱', plan: vary(P12.YY53, [], [[1, 'maknae', A8.install('jawFan', 2, 0)]]), beat: 8, role: 'jaw', ok: false },
        { label: '하나만(2박 작동기) — 8박 턱', plan: vary(P12.YY53, [], [[2, 'maknae', ATT('jawNail', 'jawWheel', 'jawFan')]]), beat: 8, role: 'jaw', ok: false },
      ],
      outs: [{ label: '묶음대로 — 20박까지 실패 0·첫 실패 24박 의심(뒤로)', plan: vary(P12.YY53, [], [[1, 'maknae', A8.install('jawFan', 2, 0)], [2, 'maknae', ATT('jawNail', 'jawWheel', 'jawFan')]]), success: false, first: '24박 SUSPICION', upto: 20, failsUpto: 0 }],
    },
    // ── N-28 (13단계 M1 승격 확인 몫·M2 승격 줄 '제자리' 꼬리·M7 반증된 처방 뒤 승격) ──
    {
      // M1: 첫 항목(35박 의심) 본 계산이 예산 64 를 거의 다 써 12단계엔 L4 승격 확인이 끊겨 첫 고칠 것이 일반 문구 '드러난 박에 …'(19박 막내) → 13단계 승격 확인 몫 P 로
      //   둘째 항목(둘째 막차 놓침)과 같은 꼬리 19박 교대 편집을 확인(6..35박 판정 진행 — 앞 박 실패 없음·35박 실패는 원래 것뿐)해 올림. 따르면 35박 실패 둘(의심·둘째 막차 놓침) 다 사라짐 → M2 꼬리 없음
      id: 'MM756', item: 'N-28', spec: 'pixel7', level: 'main', plan: PLANS13.MM756, at: 34, failBeat: 35, first: '35박 SUSPICION', rej: ['35:dul:move:REQUIRED_BEAT_CONFLICT'],
      lead: { go: 6, actor: 'dul', text: '꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 바퀴를 꼬리 바퀴로 바꾸기(지금 턱 바퀴) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)' },
      leadNot: [/이것만 고치면/],
      srLead: true,
      lines: [
        // 12단계 첫 고칠 것(일반 문구)은 바로 다음 고칠 것 줄로 남음
        { kind: 'fix', go: 19, actor: 'maknae', next: true, text: '드러난 박에 그 배우를 날개가 올라가는 박(●)에 걷게 하거나, 서지 말고 수그려 걷기' },
        { kind: 'cause', go: 6, actor: 'dul', text: '부위별로 어긋남: 꼬리 19박(●) 교대 실패부터 — 6박 둘째: 꼬리 못을 턱 바퀴에 고정하고 꼬리 회전팔에 연결 — 바퀴를 꼬리 바퀴로 바꾸면 19박 꼬리 교대 성공(다시 계산해 확인)' },
      ],
      items2: 2,
      hos: [
        { label: '원래 계획 — 19박 꼬리', plan: PLANS13.MM756, beat: 19, role: 'tail', ok: false },
        { label: '올린 처방대로(6박 바퀴 → 꼬리 바퀴) — 19박 꼬리', plan: PLANS13.MM756F, beat: 19, role: 'tail', ok: true },
      ],
      outs: [
        { label: '원래 계획 — 35박 실패 둘(의심·둘째 막차 놓침)', plan: PLANS13.MM756, success: false, first: '35박 SUSPICION', upto: 35, failsUpto: 2 },
        { label: '올린 처방대로 — 35박까지 실패 0(두 실패 해소)·첫 실패 45박 맏이 막차 놓침', plan: PLANS13.MM756F, success: false, first: '45박 MISSED_BUS', upto: 35, failsUpto: 0 },
      ],
      shot: ['78-N28-승격확인몫-6박꼬리못바퀴-MM756-pixel7', "(13단계 M1, 검토관 12단계 새 적대 (m) MM756) 35박 의심 + 둘째 막차 놓침 패널: 12단계는 승격 확인이 예산 64 에 끊겨 첫 고칠 것이 일반 문구 '드러난 박에 …'[19박] — 13단계는 승격 확인 몫(P)으로 확인한 '꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 바퀴를 꼬리 바퀴로 바꾸기(지금 턱 바퀴) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)' [6박 보기], 따르면 35박 실패 둘 다 사라짐"],
    },
    {
      // M1 + M2: 올린 처방을 따라도 패널 박(29)의 의심 한도 도달은 남음(승격 확인 진행이 계산) → 줄 끝 '(이것만 고치면 29박 의심 한도 도달은 그대로 남음 — 그다음 고칠 것 참고)'
      //   M4: 그 편집이 머리 경첩을 비워 9박 래치가 받아들여지고 인사 4회·이른 47회 → 1회·0회(계산)
      id: 'Q107', item: 'N-28', spec: '1280', level: 'main', plan: PLANS13.Q107, at: 28, failBeat: 29, first: '29박 SUSPICION', rej: ['9:mat:attach:ACTUATOR_ALREADY_LINKED', '27:dul:move:REQUIRED_BEAT_CONFLICT'],
      lead: {
        go: 6, actor: 'dul',
        text: `꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로 바꾸기(지금 머리 경첩) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)${M4_BOW(1, 0)}${M2_STAYS(29, '의심 한도 도달은')}`,
      },
      srLead: true,
      lines: [
        {
          kind: 'cause', go: 6, actor: 'dul',
          text: `부위별로 어긋남: 꼬리 19박(●) 교대 실패부터 — 6박 둘째: 꼬리 못을 꼬리 바퀴에 고정하고 머리 경첩에 연결 — 작동기를 꼬리 회전팔로 바꾸면 19박 꼬리 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)${M4_BOW(1, 0)}`,
        },
      ],
      // M2 꼬리는 승격 줄 하나에만
      onlyLead: [/그대로 남음 — 그다음 고칠 것 참고/],
      items2: 1,
      acts: [
        { label: '원래 계획 — 9박 맏이 인사 래치', plan: PLANS13.Q107, beat: 9, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '올린 처방대로 — 9박 맏이 인사 래치(꼬리가 밝힌 대로 새로 받아들여짐)', plan: PLANS13.Q107F, beat: 9, actor: 'mat', want: 'ok' },
      ],
      hos: [{ label: '올린 처방대로 — 19박 꼬리', plan: PLANS13.Q107F, beat: 19, role: 'tail', ok: true }],
      outs: [
        { label: '원래 계획 — 인사 4회·이른 인사 47회', plan: PLANS13.Q107, success: false, first: '29박 SUSPICION', bow: 4, early: 47 },
        { label: '올린 처방대로 — 29박 앞 실패 없음·29박 실패는 원래 의심 한도 도달뿐(M2 꼬리대로)·인사 1회·이른 인사 0회(M4 꼬리대로)', plan: PLANS13.Q107F, success: false, first: '29박 SUSPICION', upto: 29, failsUpto: 1, bow: 1, early: 0 },
      ],
      shot: ['79-N28-승격제자리꼬리-29박의심남음-Q107-1280x800', "(13단계 M1·M2·M4, 10단계 검토관 Q107) 29박 의심 패널(1280×800): 승격 확인 몫으로 올린 '꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로 바꾸기(지금 머리 경첩) — …(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄) (이것만 고치면 29박 의심 한도 도달은 그대로 남음 — 그다음 고칠 것 참고)' [6박 보기] — 따라도 29박 의심이 남는다는 계산한 사실을 밝힘"],
    },
    {
      // M7: 첫 항목(35박 의심)의 계산 처방이 '이것만으로는 … 내려가지 않음 — 계산해 봄'(반증)뿐이면 승격을 막지 않고, 패널 박 실패가 남지 않는다고 확인된 처방만 올림(확인 34박 — P = 36)
      id: 'MM4945', item: 'N-28', spec: 'pixel7', level: 'main', plan: PLANS13.MM4945, at: 34, failBeat: 35, first: '35박 SUSPICION', rej: ['2:dul:tune:BAD_PERIOD', '27:dul:move:REQUIRED_BEAT_CONFLICT'],
      lead: { go: 2, actor: 'dul', text: '꼬리 19박(●) 교대 실패 — 2박 조정을 주기 2·위상 0으로 바꾸기(지금 주기 8·위상 0 — 거부됨: 허용 주기: 2·4) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)' },
      leadNot: [/이것만 고치면/],
      lines: [
        {
          kind: 'fix', go: 3, actor: 'maknae', next: true,
          text: '턱 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — 3박 조정을 주기 4·위상 1로 바꾸기(지금 주기 4·위상 0) (이것만 고치면 11박(○) 턱 제자리에서 다시 어긋남 — 고친 뒤 다시 진행해 확인) (같은 박(35박) 둘째 막차 놓침은 이 패널의 다른 항목 — 따로 고침) (이것만으로는 35박 의심이 한도 밑으로 내려가지 않음 — 계산해 봄)',
        },
      ],
      items2: 2,
      acts: [{ label: '올린 처방대로 — 2박 둘째 조정(원래 BAD_PERIOD)', plan: PLANS13.MM4945F, beat: 2, actor: 'dul', type: 'tune', want: 'ok' }],
      hos: [{ label: '올린 처방대로 — 19박 꼬리', plan: PLANS13.MM4945F, beat: 19, role: 'tail', ok: true }],
      outs: [{ label: '올린 처방대로 — 35박까지 실패 0(의심·둘째 막차 놓침 해소)·첫 실패 45박', plan: PLANS13.MM4945F, success: false, first: '45박 MISSED_BUS', upto: 35, failsUpto: 0 }],
    },
    {
      // M7: R145 — 의심 반사실 후보 밖(거부된 14박 옮기기의 값 바꾸기) → 같은 패널 '부위별로 어긋남' 줄의 꼬리 15박 교대 편집이 31박 의심까지 고친다고 확인돼 올림
      id: 'R145', item: 'N-28', spec: 'pixel7', level: 'main', plan: PLANS13.R145, at: 30, failBeat: 31, first: '31박 SUSPICION', rej: ['14:dul:shift:BAD_SHIFT', '19:dul:move:REQUIRED_BEAT_CONFLICT'],
      lead: {
        go: 14, actor: 'dul',
        text: '꼬리 15박(●) 교대 실패 — 14박 꼬리 부채 옮길 칸을 3레일·5열로 바꾸기(지금 3레일·4열 — 거부됨: 같은 열의 다른 레일이나 같은 레일의 이웃 열로만 옮길 수 있음) — 그러면 15박 꼬리 교대 성공(다시 계산해 확인)',
      },
      leadNot: [/이것만 고치면/],
      lines: [
        {
          kind: 'fix', go: 16, actor: 'mat', next: true,
          text: '턱 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — 16박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 4·위상 0) (이것만으로는 31박 의심이 한도 밑으로 내려가지 않음 — 계산해 봄)',
        },
      ],
      acts: [
        { label: '원래 계획 — 14박 둘째 꼬리 부채 옮기기', plan: PLANS13.R145, beat: 14, actor: 'dul', type: 'shift', want: 'BAD_SHIFT' },
        { label: '올린 처방대로 — 14박 옮기기(3레일·5열)', plan: PLANS13.R145F, beat: 14, actor: 'dul', type: 'shift', want: 'ok' },
      ],
      hos: [{ label: '올린 처방대로 — 15박 꼬리', plan: PLANS13.R145F, beat: 15, role: 'tail', ok: true }],
      outs: [{ label: '올린 처방대로 — 31박까지 실패 0(31박 의심 해소)·첫 실패 36박 턱 퇴장 뒤 큐', plan: PLANS13.R145F, success: false, first: '36박 POST_EXIT_CUE jaw', upto: 31, failsUpto: 0 }],
    },
    // ── N-29 (13단계 M4 계산 처방의 인사 부위 변화 밝힘. R185(경첩 그대로·가림 — (a) 1 → 0)·YY42(꼬리 없음)는 N-23·N-24 사례를 함께 셈) ──
    {
      // 원래 2박 못이 날개 바퀴로 머리 경첩을 10박부터 4박마다 움직여 이른 인사 24·인사 1 → 첫 고칠 것(2박 연결을 턱 바퀴·빨래집게로)은 경첩 신호를 없애 인사 0·이른 0(계산)
      id: 'Y117', item: 'N-29', spec: 'pixel7', level: 'main', plan: PLANS13.Y117, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: ['11:maknae:move:STILL_BOUND'],
      lead: {
        go: 2, actor: 'maknae',
        text: `${HO_JAW}2박 못 연결 작동기를 빨래집게로·바퀴를 턱 바퀴로 바꾸기(지금 머리 경첩·날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 9박 맏이 날개 캠 연결이 거부됨)${M4_BOW(0, 0)}`,
      },
      srLead: true,
      // 인사 꼬리는 그 편집의 줄(첫 고칠 것) 하나에만 — 다른 줄(꼬리 19박 다른 부위 줄 등)엔 없음(소음 없음)
      onlyLead: [M4_TAIL_RE],
      acts: [
        { label: '원래 계획 — 9박 맏이 날개 캠 연결', plan: PLANS13.Y117, beat: 9, actor: 'mat', want: 'ok' },
        { label: '첫 고칠 것대로 — 9박 맏이 날개 캠 연결(K7 꼬리가 밝힌 대로 거부)', plan: PLANS13.Y117F, beat: 9, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
      ],
      hos: [{ label: '첫 고칠 것대로 — 8박 턱', plan: PLANS13.Y117F, beat: 8, role: 'jaw', ok: true }],
      outs: [
        { label: '원래 계획 — 인사 1회·이른 인사 24회', plan: PLANS13.Y117, success: false, first: '20박 MISSED_BUS', bow: 1, early: 24 },
        { label: '첫 고칠 것대로 — 20박까지 실패 0·인사 0회·이른 인사 0회(M4 꼬리대로)', plan: PLANS13.Y117F, success: false, first: '35박 MISSED_BUS', upto: 20, failsUpto: 0, bow: 0, early: 0 },
      ],
      shot: ['80-N29-인사부위밝힘-2박연결-인사0회-Y117-pixel7', "(13단계 M4, 처방 따라하기 850 Y117 — O-59) 20박 막차 놓침 패널 첫 고칠 것 '…2박 못 연결 작동기를 빨래집게로·바퀴를 턱 바퀴로 바꾸기(지금 머리 경첩·날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 9박 맏이 날개 캠 연결이 거부됨) (그러면 인사 0회·이른 인사 0회가 됨 — 계산해 봄)' [2박 보기] — 편집 자신의 효과로 머리 경첩이 멈춰 인사가 1·24 → 0·0 이 되는 것을 계산해 밝힘"],
    },
    {
      id: 'YY65', item: 'N-29', spec: '1280', level: 'main', plan: PLANS13.YY65, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: ['20:maknae:move:REQUIRED_BEAT_CONFLICT'],
      lead: {
        go: 2, actor: 'maknae',
        text: `${HO_JAW}2박 하품 캠 연결 작동기를 빨래집게로·바퀴를 턱 바퀴로 바꾸기(지금 머리 경첩·날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 9박 맏이 날개 캠 연결이 거부됨)${M4_BOW(0, 0)}`,
      },
      onlyLead: [M4_TAIL_RE],
      hos: [{ label: '첫 고칠 것대로 — 8박 턱', plan: PLANS13.YY65F, beat: 8, role: 'jaw', ok: true }],
      outs: [
        { label: '원래 계획 — 인사 2회·이른 인사 24회', plan: PLANS13.YY65, success: false, first: '20박 MISSED_BUS', bow: 2, early: 24 },
        { label: '첫 고칠 것대로 — 20박까지 실패 0·인사 0회·이른 인사 0회(M4 꼬리대로)', plan: PLANS13.YY65F, success: false, first: '29박 SUSPICION', upto: 20, failsUpto: 0, bow: 0, early: 0 },
      ],
    },
    // ── N-30 (13단계 M5 래치 차단 지목 표지·M6 말뭉치에 없던 꼴) ──
    {
      // M5: 6박 연결을 빼면 8박 둘째 꼬리 못 연결이 받아들여져 머리 경첩을 다시 막음 → 9박 래치 여전히 거부(계산이 반증) — 표지 없는 '…빼거나 다른 작동기로' 대신 계산한 사실
      // 14단계 N2·N6(바뀐 단언): 인사 래치를 막는 연결 둘 — 묶음 몫 Q 로 '두 연결을 함께 빼기'를 J5 잣대로 확인해 첫 고칠 것 [6박 보기], 배우가 달라 다음 줄 '함께 고칠 것(…) — 둘째: …'[8박 보기],
      //   13단계 줄은 그다음 그대로 + 끝에 N6 꼬리 '(빼면 8박 둘째의 꼬리 못 연결이 새로 받아들여져 머리 경첩을 다시 막음)'(같은 진행이 계산한 사실). 따르면 9박 래치 ok·끝까지 성공(인사 1·이른 0)
      id: 'M5', item: 'N-30', spec: 'pixel7', level: 'main', plan: PLANS13.M5, at: 109, failBeat: 110, first: '110박 BOW', rej: ['8:dul:attach:ACTUATOR_ALREADY_LINKED', '9:mat:attach:ACTUATOR_ALREADY_LINKED'],
      lead: { go: 6, actor: 'maknae', text: '9박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 6박 못 연결을 빼기 · 8박 꼬리 못 연결을 빼기 — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)' },
      srLead: true,
      lines: [
        { kind: 'cause', go: 9, actor: 'mat', text: '9박 인사 래치 연결이 거부됨 — 그 작동기에는 이미 신호가 연결돼 있음' },
        { kind: 'fix', go: 8, actor: 'dul', next: true, text: '함께 고칠 것(6박 못 연결 빼기와 함께) — 둘째: 8박 꼬리 못 연결을 빼기' },
        { kind: 'fix', go: 6, actor: 'maknae', text: '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼도 9박 인사 래치 연결이 거부됨(계산해 봄) (빼면 8박 둘째의 꼬리 못 연결이 새로 받아들여져 머리 경첩을 다시 막음)' },
      ],
      // 15단계 V6(O-82): 화면에서 '함께 고칠 것' 줄이 첫 고칠 것 바로 다음(둘째 줄, class partner)·창 안(Pixel 7 — 스크롤 없이 보임)
      fit: { go: [6, 8, 9], partner: '함께 고칠 것(6박 못 연결 빼기와 함께) — 둘째: 8박 꼬리 못 연결을 빼기' },
      // 표지 없는 '…다른 작동기로'로 끝나는 줄 없음 · 인사 목표 처방엔 인사 꼬리 없음
      absent: [/다른 작동기로$/, M4_TAIL_RE],
      acts: [
        { label: '원래 계획 — 8박 둘째 꼬리 못 연결', plan: PLANS13.M5, beat: 8, actor: 'dul', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '6박 연결을 뺀 계획 — 8박 둘째 꼬리 못 연결(새로 받아들여짐 — N6 꼬리대로)', plan: PLANS13.M5F, beat: 8, actor: 'dul', want: 'ok' },
        { label: '6박 연결을 뺀 계획 — 9박 맏이 인사 래치(여전히 거부 — 줄이 밝힌 대로)', plan: PLANS13.M5F, beat: 9, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '8박 연결만 뺀 계획 — 9박 맏이 인사 래치(6박 연결이 막음)', plan: vary(PLANS13.M5, [[8, 'dul']]), beat: 9, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '묶음대로(6·8박 연결을 함께 뺀 계획) — 9박 맏이 인사 래치', plan: PLANS13.M5P, beat: 9, actor: 'mat', want: 'ok' },
      ],
      hos: [
        { label: '묶음대로 — 8박 턱 유지', plan: PLANS13.M5P, beat: 8, role: 'jaw', ok: true },
        { label: '묶음대로 — 15박 꼬리 유지', plan: PLANS13.M5P, beat: 15, role: 'tail', ok: true },
        { label: '묶음대로 — 31박 날개 유지', plan: PLANS13.M5P, beat: 31, role: 'wing', ok: true },
      ],
      outs: [{ label: '묶음대로 고친 계획(6·8박 연결 빼기 = 해법 B) — 인사 1·이른 0', plan: PLANS13.M5P, success: true, bow: 1, early: 0 }],
      shot: ['81-N30-래치차단-빼도거부됨-M5-pixel7', "(13단계 M5 · 14단계 N2·N6) 해법 B + 6박 막내 못 → 날개 바퀴·머리 경첩 + 8박 둘째 꼬리 못 → 턱 바퀴·머리 경첩: 110박 인사 실패 패널 첫 고칠 것 = 인사 래치 묶음 '9박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 6박 못 연결을 빼기 · 8박 꼬리 못 연결을 빼기 — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)' [6박 보기] + '함께 고칠 것(6박 못 연결 빼기와 함께) — 둘째: 8박 꼬리 못 연결을 빼기' [8박 보기], 13단계 줄 '…그 연결을 빼도 9박 인사 래치 연결이 거부됨(계산해 봄) (빼면 8박 둘째의 꼬리 못 연결이 새로 받아들여져 머리 경첩을 다시 막음)'(N6 꼬리)은 그다음"],
    },
    {
      // M5 예산 단서 꼴: R177 + __game.diagBudget(2) — K5·J5 '확인하지 못함'은 실제 레벨 기본 예산에선 도달 불가(BOW 패널 단독·진행 비용 ≤ 3.44) → 작은 예산을 걸어서만 나옴
      id: 'R177@2', item: 'N-30', spec: 'pixel7', level: 'main', plan: PLANS13.R177, at: 109, failBeat: 110, first: '110박 BOW', rej: ['9:mat:attach:ACTUATOR_ALREADY_LINKED'], budget: 2,
      // 15단계 V2(바뀐 단언): 예산 부족 갈래도 '다른 작동기로' 없이 명령 없는 단서 '…그 연결을 빼면 {p}박 {래치} 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함'
      lead: { go: 6, actor: 'maknae', text: '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼면 9박 인사 래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함' },
      leadNot: [/빼기\(|다시 계산해 확인/],
      absent: [/다른 작동기로/],
    },
    {
      // M6 '외 N개'·'…도 대상이 없어 거부됨': 28박 설치를 빼면 32·33·36박 옮기기가 대상 없이 거부(딸린 거부 3개 — 둘 + '외 1개')
      id: 'DEP3', item: 'N-30', spec: 'pixel7', level: 'main', plan: PLANS13.DEP3, at: 45, failBeat: 46, first: '46박 POST_EXIT_CUE wing', rej: [],
      lead: { go: 28, actor: 'mat', text: `${INTRUDER_HEAD('날개')}28박 날개 부채 설치를 빼거나 날개 창에 그림자가 닿지 않는 칸에 두기 (그러면 32박 맏이 날개 부채 옮기기·33박 맏이 날개 부채 옮기기 외 1개도 대상이 없어 거부됨)` },
      acts: [{ label: '처방대로 — 36박 맏이 옮기기(외 1개 — 대상 없어 거부)', plan: PLANS13.DEP3F, beat: 36, actor: 'mat', type: 'shift', want: 'NO_SUCH_ACTUATOR' }],
      outs: [{ label: '처방대로 28박 설치를 뺀 계획 — 끝까지 성공', plan: PLANS13.DEP3F, success: true }],
    },
    {
      // M6 '외 N개 이상': 딸린 거부 4개 = 엔진 한도(4)에 닿음 → '외 2개 이상'
      id: 'DEP4', item: 'N-30', spec: '1280', level: 'main', plan: PLANS13.DEP4, at: 45, failBeat: 46, first: '46박 POST_EXIT_CUE wing', rej: [],
      lead: { go: 28, actor: 'mat', text: `${INTRUDER_HEAD('날개')}28박 날개 부채 설치를 빼거나 날개 창에 그림자가 닿지 않는 칸에 두기 (그러면 32박 맏이 날개 부채 옮기기·33박 맏이 날개 부채 옮기기 외 2개 이상도 대상이 없어 거부됨)` },
      acts: [
        { label: '원래 계획 — 37박 맏이 옮기기', plan: PLANS13.DEP4, beat: 37, actor: 'mat', type: 'shift', want: 'ok' },
        { label: '처방대로 — 32박 옮기기', plan: PLANS13.DEP4F, beat: 32, actor: 'mat', type: 'shift', want: 'NO_SUCH_ACTUATOR' },
        { label: '처방대로 — 33박 옮기기', plan: PLANS13.DEP4F, beat: 33, actor: 'mat', type: 'shift', want: 'NO_SUCH_ACTUATOR' },
        { label: '처방대로 — 36박 옮기기', plan: PLANS13.DEP4F, beat: 36, actor: 'mat', type: 'shift', want: 'NO_SUCH_ACTUATOR' },
        { label: '처방대로 — 37박 옮기기', plan: PLANS13.DEP4F, beat: 37, actor: 'mat', type: 'shift', want: 'NO_SUCH_ACTUATOR' },
      ],
      outs: [{ label: '처방대로 28박 설치를 뺀 계획 — 끝까지 성공', plan: PLANS13.DEP4F, success: true }],
      shot: ['82-N30-딸린거부-외2개이상-28박설치빼기-DEP4-1280x800', "(13단계 M6, 손으로 만든 고정물 M6_DEP4) X89 + 33·36·37박 날개 부채 옮기기: 46박 날개 퇴장 뒤 큐 패널(1280×800) 첫 고칠 것 '…28박 날개 부채 설치를 빼거나 … (그러면 32박 맏이 날개 부채 옮기기·33박 맏이 날개 부채 옮기기 외 2개 이상도 대상이 없어 거부됨)' [28박 보기] — 말뭉치에 한 번도 나오지 않던 '외 N개 이상' 꼴, 따르면 넷 다 NO_SUCH_ACTUATOR·성공"],
    },
    {
      // M6 L2 '…교대를 고칠 길이 막힘(계산해 봄)': 멈춘 바퀴 처방의 retune 이 39박 날개 교대의 길을 건드리는데 그 교대가 원래도 실패(origOk = false)
      id: 'L2_BLOCKED', item: 'N-30', spec: 'pixel7', level: 'main', plan: PLANS13.L2B, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: ['11:maknae:move:STILL_BOUND'],
      lead: {
        go: 7, actor: 'maknae',
        text: `${HO_JAW}빨래집게(2레일·1열)의 바퀴가 멈춰 있음 — 그러나 교대 전 어느 빈 박에 가동해도(다음 박부터 효력) 8박 교대가 성립하지 않음(계산해 봄) — 5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’하면 8박 교대는 되지만 39박 날개 교대를 고칠 길이 막힘(계산해 봄): 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인`,
      },
      absent: [/교대를 잃음/],
      hos: [
        { label: '원래 계획 — 39박 날개(원래도 실패)', plan: PLANS13.L2B, beat: 39, role: 'wing', ok: false },
        { label: '단서의 편집(5박 4·0 + 7박 날개 가동) — 8박 턱 교대는 됨', plan: PLANS13.L2BR, beat: 8, role: 'jaw', ok: true },
        { label: '단서의 편집 — 39박 날개 교대 실패(고칠 길이 막힘)', plan: PLANS13.L2BR, beat: 39, role: 'wing', ok: false },
      ],
      shot: ['83-N30-고칠길막힘-5박조정7박가동-L2BLOCKED-pixel7', "(13단계 M6, 손으로 만든 고정물 M6_L2_BLOCKED) 해법 A − 2·3·5박 막내 + 2박 막내 못을 날개 바퀴·빨래집게에 + 1박 날개 회전팔 2레일·2열: 20박 막차 놓침 패널 첫 고칠 것의 단서 '…5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’하면 8박 교대는 되지만 39박 날개 교대를 고칠 길이 막힘(계산해 봄): …' [7박 보기] — 원래도 실패하던 교대는 '잃음'이 아니라 '고칠 길이 막힘'"],
    },
    {
      // 대조: 같은 꼴에서 39박 날개 교대가 원래 성공(origOk = true)이면 '…교대를 잃음(계산해 봄)'
      id: 'L2_LOST', item: 'N-30', spec: '1280', level: 'main', plan: PLANS13.L2L, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: ['11:maknae:move:STILL_BOUND'],
      lead: {
        go: 7, actor: 'maknae',
        text: `${HO_JAW}빨래집게(2레일·1열)의 바퀴가 멈춰 있음 — 그러나 교대 전 어느 빈 박에 가동해도(다음 박부터 효력) 8박 교대가 성립하지 않음(계산해 봄) — 5박 조정을 주기 4·위상 0으로 바꾸고 7박에 막내가 날개 바퀴 ‘가동’하면 8박 교대는 되지만 39박 날개 교대를 잃음(계산해 봄): 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인`,
      },
      absent: [/고칠 길이 막힘/],
      hos: [
        { label: '원래 계획 — 39박 날개(원래 성공)', plan: PLANS13.L2L, beat: 39, role: 'wing', ok: true },
        { label: '단서의 편집 — 39박 날개 교대 실패(잃음)', plan: PLANS13.L2LR, beat: 39, role: 'wing', ok: false },
      ],
    },
    {
      // M6 잔여 예고 freshFailure: 28박 설치 빼기는 29박 큰 우산을 새로 받아들여 강등(L1 a) → 지목 = 32박 옮길 칸 1레일·4열, 그 반사실의 새 실패 = 45박 꼬리 퇴장 뒤 큐(다른 역할)
      id: 'FRESH', item: 'N-30', spec: 'pixel7', level: 'main', plan: PLANS13.FRESH, at: 45, failBeat: 46, first: '46박 POST_EXIT_CUE wing', rej: ['29:mat:install:CELL_HAS_DEVICE'],
      lead: { go: 32, actor: 'mat', text: `${INTRUDER_HEAD('날개')}32박 날개 부채 옮길 칸을 1레일·4열로 바꾸기(지금 3레일·3열) (이것만 고치면 45박 퇴장 뒤 부위 큐 실패(꼬리)로 다시 멈춤 — 고친 뒤 다시 진행해 확인)` },
      lines: [
        {
          kind: 'cause', go: 28, actor: 'mat',
          text: `다른 부위도 어긋남: 꼬리 29박(●)부터 — 28박 맏이: 날개 부채를 1레일·3열에 설치${L8_MARK} (그러면 32박 맏이 날개 부채 옮기기도 대상이 없어 거부됨) (그러면 29박 맏이 큰 우산 설치가 새로 받아들여짐)${M4_BOW(0)}`,
        },
      ],
      outs: [{ label: '첫 고칠 것대로 — 46박까지 실패는 45박 꼬리 퇴장 뒤 큐 하나(예고대로)·46박 날개 통과', plan: PLANS13.FRESHF, success: false, first: '45박 POST_EXIT_CUE tail', upto: 46, failsUpto: 1 }],
      shot: ['84-N30-잔여예고-45박꼬리-32박옮길칸-FRESH-pixel7', "(13단계 M6, 손으로 만든 고정물 M6_FRESH) X89 + 29박 맏이 큰 우산 1레일·3열(원래 거부): 46박 날개 퇴장 뒤 큐 패널 첫 고칠 것 '…32박 날개 부채 옮길 칸을 1레일·4열로 바꾸기(지금 3레일·3열) (이것만 고치면 45박 퇴장 뒤 부위 큐 실패(꼬리)로 다시 멈춤 — 고친 뒤 다시 진행해 확인)' [32박 보기] — 지목 반사실이 다른 역할에 처음 낸 실패(freshFailure)를 예고, 따르면 예고대로 45박 꼬리"],
    },
    {
      // M6 K5 '바꿔도 거부됨': 7박 막내 하품 캠 → 머리 경첩, 그 항목을 래치로 바꾸면 막내 작업대에 인사 래치가 없어 NO_TOOL
      id: 'K5_REJECT', item: 'N-30', spec: 'pixel7', level: 'main', plan: PLANS13.K5R, at: 109, failBeat: 110, first: '110박 BOW', rej: [],
      lead: { go: 7, actor: 'maknae', text: '7박 막내의 하품 캠 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꿔도 7박 인사 래치 연결이 거부됨(계산해 봄)' },
      absent: [M4_TAIL_RE],
      acts: [{ label: '그 항목을 래치로 바꾼 계획 — 7박 막내 인사 래치', plan: PLANS13.K5RF, beat: 7, actor: 'maknae', want: 'NO_TOOL' }],
    },
    {
      // M6 K5 '바꾸면 … 교대를 잃음': 래치는 받아들여지지만 12박 쌍못이 새로 받아들여지고 14박 꼬리 캠이 막혀 17박 꼬리 교대 실패(원래 성공)
      id: 'K5_LOST', item: 'N-30', spec: '1280', level: 'main', plan: PLANS13.K5L, at: 109, failBeat: 110, first: '110박 BOW', rej: ['12:mat:attach:NO_TOOL'],
      lead: { go: 9, actor: 'mat', text: '9박 맏이의 쌍못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸면 9박 인사 래치 연결은 받아들여지지만 17박 꼬리 교대를 잃음(계산해 봄)' },
      absent: [M4_TAIL_RE],
      acts: [
        { label: '래치로 바꾼 계획 — 9박 맏이 인사 래치', plan: PLANS13.K5LF, beat: 9, actor: 'mat', want: 'ok' },
        { label: '래치로 바꾼 계획 — 12박 맏이 쌍못 연결(새로 받아들여짐)', plan: PLANS13.K5LF, beat: 12, actor: 'mat', want: 'ok' },
        { label: '래치로 바꾼 계획 — 14박 둘째 꼬리 캠 연결', plan: PLANS13.K5LF, beat: 14, actor: 'dul', want: 'ACTUATOR_ALREADY_LINKED' },
      ],
      hos: [
        { label: '원래 계획 — 17박 꼬리(원래 성공)', plan: PLANS13.K5L, beat: 17, role: 'tail', ok: true },
        { label: '래치로 바꾼 계획 — 17박 꼬리(잃음)', plan: PLANS13.K5LF, beat: 17, role: 'tail', ok: false },
      ],
    },
    // ── N-31 (14단계 N1 — 인사 래치 연결 자신의 값이 인사 규칙과 맞지 않으면 래치 값 바꾸기를 구조 진행으로 확인한 처방) ──
    {
      // BB10: 래치 작동기가 빨래집게(턱 장치 — bow2·머리 창 밖) → 작동기를 머리 경첩으로(동력원은 이미 커튼콜 큐). 13단계 '…2박 막내의 하품 캠 연결이 빨래집게에 … — 그 연결을 다른 작동기로 옮기기'는
      //   계산하지 않은 명령(어느 작동기로 옮겨도 8박 턱 교대를 잃어 20박 막차 놓침 — 대조 outs) → 없음
      id: 'BB10', item: 'N-31', spec: 'pixel7', level: 'main', plan: PLANS14.BB10, at: 109, failBeat: 110, first: '110박 BOW', rej: ['9:mat:attach:ACTUATOR_ALREADY_LINKED'],
      lead: { go: 9, actor: 'mat', text: '9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(지금 빨래집게 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음) — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)' },
      srLead: true,
      lines: [{ kind: 'cause', go: 9, actor: 'mat', text: '9박 인사 래치 연결이 거부됨 — 그 작동기에는 이미 신호가 연결돼 있음' }],
      items2: 1,
      // 계산하지 않은 '다른 작동기로 (옮기기)'·13단계 앞선 연결 지목·인사 목표 처방의 인사 꼬리 없음
      absent: [/다른 작동기로/, /하품 캠 연결이 빨래집게에 이미 신호를 걸어/, M4_TAIL_RE],
      absentGo: [2],
      acts: [
        { label: '원래 계획 — 9박 맏이 인사 래치(빨래집게)', plan: PLANS14.BB10, beat: 9, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '처방대로(9박 래치 작동기 → 머리 경첩) — 9박 맏이 인사 래치', plan: PLANS14.BB10F, beat: 9, actor: 'mat', want: 'ok' },
        { label: '13단계 명령대로(2박 하품 캠 → 날개 회전팔) — 2박 연결', plan: PLANS14.BB10_ARM, beat: 2, actor: 'maknae', want: 'ok' },
      ],
      hos: [
        { label: '처방대로 — 8박 턱 유지', plan: PLANS14.BB10F, beat: 8, role: 'jaw', ok: true },
        { label: '13단계 명령대로(2박 하품 캠 → 날개 회전팔) — 8박 턱 교대를 잃음', plan: PLANS14.BB10_ARM, beat: 8, role: 'jaw', ok: false },
      ],
      outs: [
        { label: '처방대로 고친 계획 — 인사 1·이른 0', plan: PLANS14.BB10F, success: true, bow: 1, early: 0 },
        { label: '대조: 13단계 명령대로 2박 하품 캠을 날개 회전팔로 옮긴 계획', plan: PLANS14.BB10_ARM, success: false, first: '20박 MISSED_BUS' },
        { label: '대조: 13단계 명령대로 2박 하품 캠을 꼬리 회전팔로 옮긴 계획', plan: PLANS14.BB10_TAIL, success: false, first: '20박 MISSED_BUS' },
      ],
      shot: ['85-N31-인사래치값바꾸기-작동기를머리경첩으로-BB10-pixel7', "(14단계 N1, 검토관 13단계 BB10) 해법 A + 2박 막내 하품 캠 → 턱 바퀴·빨래집게 + 9박 맏이 인사 래치 → 커튼콜 큐·빨래집게: 110박 인사 실패 패널 첫 고칠 것 '9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(지금 빨래집게 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음) — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)' [9박 보기] — 13단계의 계산하지 않은 '…그 연결을 다른 작동기로 옮기기'(어느 작동기로 옮겨도 20박 막차 놓침) 없음, 따르면 끝까지 성공"],
    },
    {
      // Y187: 래치 동력원(턱 바퀴)·작동기(빨래집게) 둘 다 어긋남 → 둘 다 규칙 값으로(= 해법 A)
      id: 'Y187', item: 'N-31', spec: '1280', level: 'main', plan: PLANS14.Y187, at: 109, failBeat: 110, first: '110박 BOW', rej: ['9:mat:attach:ACTUATOR_ALREADY_LINKED'],
      lead: { go: 9, actor: 'mat', text: '9박 인사 래치 연결 동력원을 커튼콜 큐로·작동기를 머리 경첩으로 바꾸기(지금 턱 바퀴·빨래집게 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음) — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)' },
      srLead: true,
      lines: [{ kind: 'cause', go: 9, actor: 'mat', text: '9박 인사 래치 연결이 거부됨 — 그 작동기에는 이미 신호가 연결돼 있음' }],
      items2: 1,
      absent: [/다른 작동기로/, /못 연결이 빨래집게에 이미 신호를 걸어/, M4_TAIL_RE],
      absentGo: [2],
      acts: [
        { label: '원래 계획 — 9박 맏이 인사 래치(턱 바퀴·빨래집게)', plan: PLANS14.Y187, beat: 9, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '처방대로(동력원 → 커튼콜 큐·작동기 → 머리 경첩) — 9박 맏이 인사 래치', plan: PLANS14.Y187F, beat: 9, actor: 'mat', want: 'ok' },
      ],
      hos: [],
      outs: [{ label: '처방대로 고친 계획(= 해법 A) — 인사 1·이른 0', plan: PLANS14.Y187F, success: true, bow: 1, early: 0 }],
    },
    // ── N-32 (14단계 N2 — 본 계산이 계산 처방을 내지 못한 교대 실패에 두 편집 묶음) ──
    {
      // WW13(같은 배우 두 실수): 2박 못이 날개 회전팔에 + 3박 턱 바퀴 2·1. 하나씩은 8박 교대 실패(IoU 0.13·0.94 / 0·0), 둘 다면 성공 — 같은 배우라 함께 고칠 것 줄 없음([3박] 버튼 없음)
      id: 'WW13', item: 'N-32', spec: 'pixel7', level: 'main', plan: PLANS14.WW13, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: ['4:mat:attach:ACTUATOR_ALREADY_LINKED', '11:maknae:move:STILL_BOUND'],
      lead: {
        go: 2, actor: 'maknae',
        text: '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 못 연결 작동기를 빨래집게로 바꾸기(지금 날개 회전팔) · 3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 4박 맏이 쌍못 연결이 새로 받아들여짐)',
      },
      srLead: true,
      lines: [
        // 13단계 첫 고칠 것(I-g 힌트 — 계산 처방 아님)은 그다음 고칠 것
        { kind: 'fix', go: 7, actor: 'maknae', next: true, text: `${HO_JAW}턱 창 안 빨래집게(2레일·1열)에 신호가 없어 장치로 치지 않음(교대 전 빨래집게 연결 예약이 없음): 교대 전 빈 박(○)에 못·캠으로 바퀴에 연결 — 막내 작업대의 하품 캠을 턱 바퀴에` },
      ],
      items2: 1,
      absentGo: [3],
      absent: [/^함께 고칠 것\(/],
      acts: [
        { label: '원래 계획 — 4박 맏이 쌍못 연결', plan: PLANS14.WW13, beat: 4, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '묶음대로 — 4박 맏이 쌍못 연결(꼬리가 밝힌 대로 새로 받아들여짐)', plan: PLANS14.WW13P, beat: 4, actor: 'mat', want: 'ok' },
      ],
      hos: [
        { label: '원래 계획 — 8박 턱', plan: PLANS14.WW13, beat: 8, role: 'jaw', ok: false },
        { label: '묶음대로(2박 작동기 → 빨래집게 + 3박 4·0) — 8박 턱', plan: PLANS14.WW13P, beat: 8, role: 'jaw', ok: true },
        { label: '하나만(2박 작동기 → 빨래집게) — 8박 턱', plan: PLANS14.WW13_1, beat: 8, role: 'jaw', ok: false },
        { label: '하나만(3박 조정 4·0) — 8박 턱', plan: PLANS14.WW13_2, beat: 8, role: 'jaw', ok: false },
        { label: '묶음대로 — 19박 꼬리 유지', plan: PLANS14.WW13P, beat: 19, role: 'tail', ok: true },
        { label: '묶음대로 — 39박 날개 유지', plan: PLANS14.WW13P, beat: 39, role: 'wing', ok: true },
      ],
      outs: [{ label: '묶음대로 고친 계획 — 인사 1·이른 0', plan: PLANS14.WW13P, success: true, bow: 1, early: 0 }],
      shot: ['86-N32-두편집묶음-같은배우-2박작동기-3박조정-WW13-pixel7', "(14단계 N2, 검토관 13단계 (w) WW13 — 같은 배우 두 실수) 이른 겹하품 해법 − 2·3박 막내 + 2박 못 → 턱 바퀴·날개 회전팔 + 3박 턱 바퀴 주기 2·위상 1: 20박 막차 놓침 패널 첫 고칠 것 '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 못 연결 작동기를 빨래집게로 바꾸기(지금 날개 회전팔) · 3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 4박 맏이 쌍못 연결이 새로 받아들여짐)' [2박 보기], 13단계 I-g 힌트는 그다음 [7박 보기] — 하나씩은 8박 실패, 둘 다면 끝까지 성공"],
    },
    {
      // YY42 3단계(배우가 다른 꼴 — 막는 연결 빼기 + 막힌 연결 바꾸기): 첫 고칠 것 [2박·막내] + 다음 줄 '함께 고칠 것(…) — 맏이: …'[4박·맏이]
      id: 'YY42S3', item: 'N-32', spec: '1280', level: 'main', plan: PLANS14.YY42S3, at: 44, failBeat: 45, first: '45박 MISSED_BUS',
      rej: ['4:mat:attach:ACTUATOR_ALREADY_LINKED', '5:mat:tune:CAM_PERIOD_MISMATCH', '42:mat:move:REQUIRED_BEAT_CONFLICT', '43:mat:move:REQUIRED_BEAT_CONFLICT'],
      lead: {
        go: 2, actor: 'maknae',
        text: '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 하품 캠 연결을 빼기 · 4박 인사 래치 연결 도구를 쌍못으로 바꾸기(지금 인사 래치 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음) — 그러면 39박 날개 교대 성공(다시 계산해 확인)',
      },
      srLead: true,
      lines: [
        { kind: 'fix', go: 4, actor: 'mat', next: true, text: '함께 고칠 것(2박 하품 캠 연결 빼기와 함께) — 맏이: 4박 인사 래치 연결 도구를 쌍못으로 바꾸기(지금 인사 래치 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음)' },
      ],
      // 15단계 V6(바뀐 단언 — O-82): 화면에서 '함께 고칠 것' 줄이 첫 고칠 것 바로 다음(둘째 줄, class fix partner, [4박 보기])이고 1280×800 창 안(창·패널 스크롤 0 — 14단계는 원인 줄 넷 뒤라
      //   패널 아래로 밀려 보이지 않음), [N박 보기] 순서·Tab 순서 = 2 → 4 → 39(첫 고칠 것 초점에서 Tab 두 번)
      fit: { go: [2, 4, 39], partner: '함께 고칠 것(2박 하품 캠 연결 빼기와 함께) — 맏이: 4박 인사 래치 연결 도구를 쌍못으로 바꾸기(지금 인사 래치 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음)', tab: true },
      items2: 1,
      acts: [
        { label: '묶음대로 — 4박 맏이 쌍못 연결', plan: PLANS14.YY42S3P, beat: 4, actor: 'mat', want: 'ok' },
        { label: '묶음대로 — 12박 맏이 인사 래치 유지', plan: PLANS14.YY42S3P, beat: 12, actor: 'mat', want: 'ok' },
        { label: '하나만(2박 빼기) — 12박 맏이 인사 래치(래치가 4박에 쓰여 NO_TOOL)', plan: PLANS14.YY42S3_1, beat: 12, actor: 'mat', want: 'NO_TOOL' },
      ],
      hos: [
        { label: '원래 계획 — 39박 날개', plan: PLANS14.YY42S3, beat: 39, role: 'wing', ok: false },
        { label: '묶음대로(2박 빼기 + 4박 도구 → 쌍못) — 39박 날개', plan: PLANS14.YY42S3P, beat: 39, role: 'wing', ok: true },
        { label: '하나만(2박 빼기) — 39박 날개', plan: PLANS14.YY42S3_1, beat: 39, role: 'wing', ok: false },
        { label: '하나만(4박 쌍못) — 39박 날개', plan: PLANS14.YY42S3_2, beat: 39, role: 'wing', ok: false },
        { label: '묶음대로 — 8박 턱 유지', plan: PLANS14.YY42S3P, beat: 8, role: 'jaw', ok: true },
      ],
      outs: [{ label: '묶음대로 고친 계획 — 인사 1·이른 0', plan: PLANS14.YY42S3P, success: true, bow: 1, early: 0 }],
      shot: ['87-N32-두편집묶음-배우다름-함께고칠것-YY42s3-1280x800', "(14단계 N2, 처방 따라하기 YY42 3단계 — 배우가 다른 꼴, 1280×800) 45박 맏이 막차 놓침 패널 첫 고칠 것 '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 하품 캠 연결을 빼기 · 4박 인사 래치 연결 도구를 쌍못으로 바꾸기(지금 인사 래치 — 거부됨: …) — 그러면 39박 날개 교대 성공(다시 계산해 확인)' [2박 보기] → 막내(맨 앞), 둘째 고칠 것 '함께 고칠 것(2박 하품 캠 연결 빼기와 함께) — 맏이: 4박 …' [4박 보기] → 맏이 는 15단계 V6 로 첫 고칠 것 바로 다음 줄(스크롤 없이 보임 — 14단계는 원인 줄 넷 다음, O-82), 13단계 일반 문구는 원인 줄들 다음 — 따르면 끝까지 성공"],
    },
    {
      // 15단계 보완(검수 2회차 — 묶음 몫 Q 96): OO37(처방 따라하기 D:OO37, 필요 Q 91.0 새 눈금) — 1회차 Q 80 에서는 묶음이 서지 않아 연쇄가 멈췄던 계획(V9 막는 결함 1).
      //   같은 배우 두 실수(4박 쌍못 동력원 턱 바퀴 + 5박 조정 주기 8 — 허용 밖 거부): 하나씩은 39박 날개 교대 실패(동력원만 고치면 31박 의심 한도가 먼저), 둘 다면 해법 A(끝까지 성공)
      id: 'OO37', item: 'N-32', spec: 'pixel7', level: 'main', plan: PLANS15.OO37, at: 44, failBeat: 45, first: '45박 MISSED_BUS',
      rej: ['5:mat:tune:BAD_PERIOD', '42:mat:move:REQUIRED_BEAT_CONFLICT', '43:mat:move:REQUIRED_BEAT_CONFLICT'],
      lead: {
        go: 4, actor: 'mat',
        text: '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 4박 쌍못 연결 바퀴를 날개 바퀴로 바꾸기(지금 턱 바퀴) · 5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 8·위상 5 — 거부됨: 허용 주기: 2·4) — 그러면 39박 날개 교대 성공(다시 계산해 확인)',
      },
      srLead: true,
      lines: [
        { kind: 'cause', go: 5, actor: 'mat', text: '5박 맏이 행동 거부 — 허용 주기: 2·4' },
        { kind: 'fix', go: 39, actor: 'mat', next: true, text: `${HO9('맏이', '날개')}장치 레일(조명 쪽일수록 그림자가 큼)·위상·가동을 확인 (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — 여러 행동이 겹쳤을 수 있음)` },
      ],
      items2: 1,
      absent: [/^함께 고칠 것\(/],
      hos: [
        { label: '원래 계획 — 39박 날개', plan: PLANS15.OO37, beat: 39, role: 'wing', ok: false },
        { label: '묶음대로(4박 바퀴 → 날개 바퀴 + 5박 4·2) — 39박 날개', plan: PLANS15.OO37P, beat: 39, role: 'wing', ok: true },
        { label: '하나만(4박 바퀴만) — 39박 날개', plan: PLANS15.OO37_1, beat: 39, role: 'wing', ok: false },
        { label: '하나만(5박 조정만) — 39박 날개', plan: PLANS15.OO37_2, beat: 39, role: 'wing', ok: false },
        { label: '묶음대로 — 8박 턱 유지', plan: PLANS15.OO37P, beat: 8, role: 'jaw', ok: true },
        { label: '묶음대로 — 19박 꼬리 유지', plan: PLANS15.OO37P, beat: 19, role: 'tail', ok: true },
      ],
      acts: [
        { label: '원래 계획 — 5박 맏이 조정(주기 8 — 허용 밖)', plan: PLANS15.OO37, beat: 5, actor: 'mat', type: 'tune', want: 'BAD_PERIOD' },
        { label: '묶음대로 — 5박 맏이 조정', plan: PLANS15.OO37P, beat: 5, actor: 'mat', type: 'tune', want: 'ok' },
      ],
      outs: [
        { label: '묶음대로 고친 계획(= 해법 A) — 인사 1·이른 0', plan: PLANS15.OO37P, success: true, bow: 1, early: 0 },
        { label: '하나만(4박 바퀴만) — 31박 의심 한도가 먼저', plan: PLANS15.OO37_1, success: false, first: '31박 SUSPICION' },
      ],
    },
    // ── N-33 (15단계 V2 — O-81: J5 받아들여지는 갈래는 계산한 편집 '그 연결을 빼기'만 — '다른 작동기로' 없음) ──
    {
      // R177 = 해법 B + 6박 막내 못 → 날개 바퀴·머리 경첩: 9박 인사 래치가 '이미 신호'로 거부 → 110박 BOW. 14단계 '…그 연결을 빼거나 다른 작동기로(빼면 …)'의 '다른 작동기로'는
      //   계산하지 않은 명령(대조: 꼬리 부채로 옮기면 35박 의심 한도) → 15단계 '…그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)', 인사 목표라 인사 꼬리 없음
      id: 'R177', item: 'N-33', spec: 'pixel7', level: 'main', plan: PLANS13.R177, at: 109, failBeat: 110, first: '110박 BOW', rej: ['9:mat:attach:ACTUATOR_ALREADY_LINKED'],
      lead: { go: 6, actor: 'maknae', text: '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)' },
      srLead: true,
      lines: [{ kind: 'cause', go: 9, actor: 'mat', text: '9박 인사 래치 연결이 거부됨 — 그 작동기에는 이미 신호가 연결돼 있음' }],
      items2: 1,
      absent: [/다른 작동기로/, /퇴장 전 빈 박에/, M4_TAIL_RE],
      acts: [
        { label: '원래 계획 — 9박 맏이 인사 래치', plan: PLANS13.R177, beat: 9, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: "'빼기'대로(6박 연결을 뺀 계획) — 9박 맏이 인사 래치", plan: PLANS15.R177F, beat: 9, actor: 'mat', want: 'ok' },
      ],
      hos: [
        { label: "'빼기'대로 — 8박 턱 유지", plan: PLANS15.R177F, beat: 8, role: 'jaw', ok: true },
        { label: "'빼기'대로 — 15박 꼬리 유지", plan: PLANS15.R177F, beat: 15, role: 'tail', ok: true },
        { label: "'빼기'대로 — 31박 날개 유지", plan: PLANS15.R177F, beat: 31, role: 'wing', ok: true },
      ],
      outs: [
        { label: "'빼기'대로 고친 계획(= 해법 B) — 인사 1·이른 0", plan: PLANS15.R177F, success: true, bow: 1, early: 0 },
        { label: "대조: 14단계 '다른 작동기로'대로 6박 연결을 꼬리 부채로 옮긴 계획", plan: PLANS15.R177_TF, success: false, first: '35박 SUSPICION' },
      ],
      shot: ['88-N33-래치차단-그연결을빼기-R177-pixel7', "(15단계 V2 — O-81, R177) 해법 B + 6박 막내 못 → 날개 바퀴·머리 경첩: 110박 인사 실패 패널 첫 고칠 것 '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)' [6박 보기] — 14단계의 계산하지 않은 '…빼거나 다른 작동기로'(꼬리 부채로 옮기면 35박 의심 한도) 없음, 따르면 끝까지 성공(인사 1·이른 0)"],
    },
    // ── N-34 (15단계 V3 — 래치 연결 예약이 있으면 거부 사유와 무관하게 래치 연결 자신의 값·박을 고치는 처방, 일반 문구 '설치 → 인사 래치'는 예약이 없을 때만) ──
    {
      // RB(필수 박 충돌): 7박(날개 필수 박) 래치 → 같은 배우의 가까운 빈 박 9박으로 옮기기(값은 규칙 값 그대로) — 따르면 = 해법 A
      id: 'RB', item: 'N-34', spec: 'pixel7', level: 'main', plan: PLANS15.RB, at: 109, failBeat: 110, first: '110박 BOW', rej: ['7:mat:attach:REQUIRED_BEAT_CONFLICT'],
      lead: { go: 9, actor: 'mat', text: '7박 인사 래치 연결을 9박으로 옮기기(지금 7박에서는 거부됨: 7박은 날개 필수 박 — 작업과 연기를 동시에 예약할 수 없음) — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)' },
      srLead: true,
      lines: [{ kind: 'cause', go: 7, actor: 'mat', text: '7박 인사 래치 연결이 거부됨 — 7박은 날개 필수 박 — 작업과 연기를 동시에 예약할 수 없음' }],
      items2: 1,
      absent: [/‘설치 → 인사 래치’/, /퇴장 전 빈 박에/, M4_TAIL_RE],
      acts: [
        { label: '원래 계획 — 7박 맏이 인사 래치', plan: PLANS15.RB, beat: 7, actor: 'mat', want: 'REQUIRED_BEAT_CONFLICT' },
        { label: '옮기기대로(7박 → 9박) — 9박 맏이 인사 래치', plan: PLANS15.RBF, beat: 9, actor: 'mat', want: 'ok' },
      ],
      hos: [
        { label: '옮기기대로 — 8박 턱 유지', plan: PLANS15.RBF, beat: 8, role: 'jaw', ok: true },
        { label: '옮기기대로 — 39박 날개 유지', plan: PLANS15.RBF, beat: 39, role: 'wing', ok: true },
      ],
      outs: [{ label: '옮기기대로 고친 계획(= 해법 A) — 인사 1·이른 0', plan: PLANS15.RBF, success: true, bow: 1, early: 0 }],
      shot: ['89-N34-래치옮기기-필수박충돌-7박을9박으로-RB-pixel7', "(15단계 V3, 해법 A − 9박 래치 + 7박 맏이 래치(날개 필수 박)) 110박 인사 실패 패널 첫 고칠 것 '7박 인사 래치 연결을 9박으로 옮기기(지금 7박에서는 거부됨: 7박은 날개 필수 박 — 작업과 연기를 동시에 예약할 수 없음) — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)' [9박 보기] — 14단계 일반 문구 '맏이가 퇴장 전 빈 박에 ‘설치 → 인사 래치’를 …'(래치가 이미 있는데 새로 넣으라고 읽힘) 없음, 따르면 끝까지 성공"],
    },
    {
      // NSA(없는 작동기): 9박 래치 작동기 턱 부채(설치 안 됨) → 작동기를 머리 경첩으로(같은 박 값 바꾸기)
      id: 'NSA', item: 'N-34', spec: '1280', level: 'main', plan: PLANS15.NSA, at: 109, failBeat: 110, first: '110박 BOW', rej: ['9:mat:attach:NO_SUCH_ACTUATOR'],
      lead: { go: 9, actor: 'mat', text: '9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(지금 턱 부채 — 거부됨: 설치된 작동기가 없음) — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)' },
      srLead: true,
      lines: [{ kind: 'cause', go: 9, actor: 'mat', text: '9박 인사 래치 연결이 거부됨 — 설치된 작동기가 없음' }],
      items2: 1,
      absent: [/‘설치 → 인사 래치’/, M4_TAIL_RE],
      acts: [
        { label: '원래 계획 — 9박 맏이 인사 래치(턱 부채)', plan: PLANS15.NSA, beat: 9, actor: 'mat', want: 'NO_SUCH_ACTUATOR' },
        { label: '바꾸기대로(작동기 → 머리 경첩) — 9박 맏이 인사 래치', plan: PLANS15.NSAF, beat: 9, actor: 'mat', want: 'ok' },
      ],
      outs: [{ label: '바꾸기대로 고친 계획(= 해법 A) — 인사 1·이른 0', plan: PLANS15.NSAF, success: true, bow: 1, early: 0 }],
    },
    {
      // EARLY(받아들여졌지만 이른 인사): 9박 래치 동력원 턱 바퀴 → 카운터 0 박에 발화(R-6.3) — 동력원을 커튼콜 큐로 바꾸면 인사 1회·이른 0회(엔진 bowChangeOf 로 확인 — 브라우저로 다시 계산)
      id: 'EARLY', item: 'N-34', spec: 'pixel7', level: 'main', plan: PLANS15.EARLY, at: 109, failBeat: 110, first: '110박 BOW', rej: [],
      lead: { go: 9, actor: 'mat', text: '9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 턱 바퀴) — 그러면 인사 1회·이른 인사 0회가 됨(다시 계산해 확인)' },
      srLead: true,
      // 독립 검수 RV3(바뀐 단언): 받아들여진 래치의 엔진 메시지 줄 '103~110박 인사 판정 실패: 이른 인사 1회(103박 이전 시작)' → 판정 관측 줄(창 안 0회·이른 1회 시작 박·커튼콜 네 자세)
      texts: [{ kind: '원인', text: '인사 판정: 103~110박 창 안 인사 0회 · 이른 인사 1회(12박 시작) — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)' }],
      items2: 1,
      absent: [/‘설치 → 인사 래치’/, M4_TAIL_RE, /인사 판정 실패: 이른 인사/, /^인사 래치 연결 예약이 없음/],
      acts: [
        { label: '원래 계획 — 9박 맏이 인사 래치(턱 바퀴 — 받아들여짐)', plan: PLANS15.EARLY, beat: 9, actor: 'mat', want: 'ok' },
        { label: '바꾸기대로(동력원 → 커튼콜 큐) — 9박 맏이 인사 래치', plan: PLANS15.EARLYF, beat: 9, actor: 'mat', want: 'ok' },
      ],
      outs: [
        { label: '원래 계획 — 인사 0·이른 1(원인 줄대로)', plan: PLANS15.EARLY, success: false, first: '110박 BOW', bow: 0, early: 1 },
        { label: '바꾸기대로 고친 계획(= 해법 A) — 인사 1·이른 0(처방이 밝힌 대로)', plan: PLANS15.EARLYF, success: true, bow: 1, early: 0 },
      ],
      shot: ['90-N34-래치값바꾸기-이른인사-동력원을커튼콜큐로-EARLY-pixel7', "(15단계 V3, 해법 A 의 9박 래치 동력원을 턱 바퀴로 — 받아들여졌지만 이른 인사) 110박 인사 실패 패널 첫 고칠 것 '9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 턱 바퀴) — 그러면 인사 1회·이른 인사 0회가 됨(다시 계산해 확인)' [9박 보기], 원인 '인사 판정: 103~110박 창 안 인사 0회 · 이른 인사 1회(12박 시작) — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)' [105박 보기](독립 검수 RV3 — 15단계는 엔진 메시지 '103~110박 인사 판정 실패: 이른 인사 1회(103박 이전 시작)') — 따르면 인사 1회·이른 0회·끝까지 성공"],
    },
    {
      // 합법 후보 없음(사실 단서 — 명령 없음): 6박 막내가 인사 래치(맏이 작업대 도구 — NO_TOOL). 같은 배우의 다른 빈 박으로 옮겨도 모두 거부(브라우저로 4·7·9·12박 다시 계산)
      id: 'NOLEGAL', item: 'N-34', spec: 'pixel7', level: 'main', plan: PLANS15.NOLEGAL, at: 109, failBeat: 110, first: '110박 BOW', rej: ['6:maknae:attach:NO_TOOL'],
      lead: { go: 6, actor: 'maknae', text: '6박 인사 래치 연결은 같은 배우의 다른 빈 박으로 옮겨도 받아들여지지 않음(계산해 봄) (인사 래치는 맏이 작업대 도구)' },
      leadNot: [/다시 계산해 확인/, /옮기기|바꾸기/],
      lines: [{ kind: 'cause', go: 6, actor: 'maknae', text: '6박 인사 래치 연결이 거부됨 — 작업대에 그 도구가 없음' }],
      items2: 1,
      absent: [/‘설치 → 인사 래치’/],
      acts: [
        { label: '사실 확인 — 막내 4박으로 옮김', plan: PLANS15.NOLEGAL_AT(4), beat: 4, actor: 'maknae', want: 'REQUIRED_BEAT_CONFLICT' },
        { label: '사실 확인 — 막내 7박으로 옮김', plan: PLANS15.NOLEGAL_AT(7), beat: 7, actor: 'maknae', want: 'NO_TOOL' },
        { label: '사실 확인 — 막내 9박으로 옮김', plan: PLANS15.NOLEGAL_AT(9), beat: 9, actor: 'maknae', want: 'NO_TOOL' },
        { label: '사실 확인 — 막내 12박으로 옮김(퇴장 뒤)', plan: PLANS15.NOLEGAL_AT(12), beat: 12, actor: 'maknae', want: 'EXITED' },
      ],
    },
    {
      // V3 묶음(UI latchPairStage — 묶음 몫 Q): V_4 = 이른 겹하품 해법 + 7박 막내 하품 캠 → 날개 바퀴·머리 경첩 + 9박 래치 동력원 날개 바퀴.
      //   7박만 빼면(J5 '빼기') 래치는 받아들여지지만 날개 바퀴라 이른 인사 → 110 BOW, 값만 바꾸면 7박 연결이 막아 거부(반증 줄) → 둘 다면 해법 그대로.
      //   배우가 달라 '함께 고칠 것' 줄 [9박·맏이]은 V6 로 첫 고칠 것 바로 다음(1280×800 창 안)
      id: 'V_4', item: 'N-34', spec: '1280', level: 'main', plan: PLANS15.V_4, at: 109, failBeat: 110, first: '110박 BOW', rej: ['9:mat:attach:ACTUATOR_ALREADY_LINKED'],
      lead: {
        go: 7, actor: 'maknae',
        text: '9박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 7박 하품 캠 연결을 빼기 · 9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 날개 바퀴 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음) — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)',
      },
      srLead: true,
      lines: [
        { kind: 'fix', go: 9, actor: 'mat', next: true, text: '함께 고칠 것(7박 하품 캠 연결 빼기와 함께) — 맏이: 9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 날개 바퀴 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음)' },
        { kind: 'fix', go: 7, actor: 'maknae', text: '7박 막내의 하품 캠 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)' },
        { kind: 'fix', go: 9, actor: 'mat', text: '9박 인사 래치 연결 동력원을 커튼콜 큐로 바꿔도 9박 인사 래치 연결이 거부됨(계산해 봄) (7박 막내의 하품 캠 연결이 머리 경첩에 이미 신호를 걸었음)' },
      ],
      fit: { go: [7, 9, 9], partner: '함께 고칠 것(7박 하품 캠 연결 빼기와 함께) — 맏이: 9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 날개 바퀴 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음)', tab: true },
      items2: 1,
      absent: [/다른 작동기로/, /‘설치 → 인사 래치’/, M4_TAIL_RE],
      acts: [
        { label: '원래 계획 — 9박 맏이 인사 래치', plan: PLANS15.V_4, beat: 9, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '하나만(7박 빼기) — 9박 맏이 인사 래치(받아들여짐 — J5 줄대로)', plan: PLANS15.V_4_1, beat: 9, actor: 'mat', want: 'ok' },
        { label: '하나만(9박 동력원 → 커튼콜 큐) — 9박 맏이 인사 래치(반증 줄대로 거부)', plan: PLANS15.V_4_2, beat: 9, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '묶음대로 — 9박 맏이 인사 래치', plan: PLANS15.V_4P, beat: 9, actor: 'mat', want: 'ok' },
      ],
      hos: [
        { label: '묶음대로 — 8박 턱 유지', plan: PLANS15.V_4P, beat: 8, role: 'jaw', ok: true },
        { label: '묶음대로 — 19박 꼬리 유지', plan: PLANS15.V_4P, beat: 19, role: 'tail', ok: true },
        { label: '묶음대로 — 39박 날개 유지', plan: PLANS15.V_4P, beat: 39, role: 'wing', ok: true },
      ],
      outs: [
        { label: "하나만(7박 빼기 — 14단계 첫 고칠 것 '빼거나 다른 작동기로'의 빼기) — 인사 0·이른 1로 여전히 110박 실패", plan: PLANS15.V_4_1, success: false, first: '110박 BOW', bow: 0, early: 1 },
        { label: '묶음대로 고친 계획(= 이른 겹하품 해법) — 인사 1·이른 0', plan: PLANS15.V_4P, success: true, bow: 1, early: 0 },
      ],
      shot: ['91-N34-래치값묶음-막는연결빼기와값바꾸기-함께고칠것-V_4-1280x800', "(15단계 V3 묶음·V6, 검토관 14단계 (v) V_4 — 1280×800) 이른 겹하품 해법 + 7박 막내 하품 캠 → 날개 바퀴·머리 경첩 + 9박 래치 동력원 날개 바퀴: 110박 인사 실패 패널 첫 고칠 것 '9박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 7박 하품 캠 연결을 빼기 · 9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(…) — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)' [7박 보기] + 바로 다음 '함께 고칠 것(7박 하품 캠 연결 빼기와 함께) — 맏이: …' [9박 보기](V6), J5 '빼기' 줄·반증 줄은 그다음 — 7박만 빼면 이른 인사로 110박 실패, 둘 다면 끝까지 성공"],
    },
    // ── N-35 (15단계 V4 — 설치 빠뜨림: 설치 넣기 + 연결 작동기 바꾸기 묶음, 원인 줄 끝 '…창 안에 설치된 장치 없음(…설치 예약 없음)' 계산 사실) ──
    {
      // O2_10(검토관 14단계 (o)): 막내 작업대의 빨래집게를 설치하지 않고 2박 턱 캠을 날개 회전팔(1박 맏이 설치)에 — 8박 턱 창 안에 장치 없음(IoU 0·0) → 20박 막차 놓침.
      //   14단계는 '…8박에 턱 창에 그림자가 닿는 연결된 장치가 바퀴 위상을 바꿔도 없음 — 계산해 봄'뿐(묶음 없음) → 15단계 첫 고칠 것 = 묶음(같은 배우 — 함께 고칠 것 줄 없음), 14단계 줄은 그다음
      id: 'O2_10', item: 'N-35', spec: 'pixel7', level: 'main', plan: PLANS15.O2_10, at: 19, failBeat: 20, first: '20박 MISSED_BUS', rej: ['4:mat:attach:ACTUATOR_ALREADY_LINKED', '20:maknae:move:REQUIRED_BEAT_CONFLICT'],
      lead: {
        go: 1, actor: 'maknae',
        text: '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 막내가 빨래집게를 2레일·1열에 설치(그 박 빈 칸에 넣기) · 2박 하품 캠 연결 작동기를 빨래집게로 바꾸기(지금 날개 회전팔) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 4박 맏이 쌍못 연결이 새로 받아들여짐)',
      },
      srLead: true,
      lines: [
        { kind: 'cause', go: 8, actor: 'maknae', text: '8박 막내 교대 실패 — 턱: 장치 그림자 q1 IoU 0.00 < 0.80, 장치 그림자 q3 IoU 0.00 < 0.80 · 턱 창 안에 설치된 장치 없음(막내 작업대의 빨래집게·턱 부채 설치 예약 없음)' },
        { kind: 'fix', go: 8, actor: 'maknae', next: true, text: `${HO_JAW}장치 레일(조명 쪽일수록 그림자가 큼)·위상·가동을 확인 (8박에 턱 창에 그림자가 닿는 연결된 장치가 바퀴 위상을 바꿔도 없음 — 계산해 봄)` },
      ],
      items2: 1,
      absentGo: [2],
      absent: [/^함께 고칠 것\(/],
      bench: [{ label: '원래 계획', plan: PLANS15.O2_10, beat: 8, actor: 'maknae', tools: ['clamp', 'jawFan'] }],
      acts: [
        { label: '원래 계획 — 4박 맏이 쌍못 연결', plan: PLANS15.O2_10, beat: 4, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '묶음대로 — 1박 막내 빨래집게 설치', plan: PLANS15.O2_10P, beat: 1, actor: 'maknae', type: 'install', want: 'ok' },
        { label: '묶음대로 — 4박 맏이 쌍못 연결(꼬리가 밝힌 대로 새로 받아들여짐)', plan: PLANS15.O2_10P, beat: 4, actor: 'mat', want: 'ok' },
        { label: '하나만(연결 작동기 → 빨래집게) — 2박 막내 연결(빨래집게가 무대에 없음)', plan: PLANS15.O2_10_2, beat: 2, actor: 'maknae', want: 'NO_SUCH_ACTUATOR' },
      ],
      hos: [
        { label: '원래 계획 — 8박 턱(창 안 장치 없음 — 장치 IoU 모두 0)', plan: PLANS15.O2_10, beat: 8, role: 'jaw', ok: false, dev0: true },
        { label: '묶음대로(1박 설치 넣기 + 2박 작동기 → 빨래집게) — 8박 턱', plan: PLANS15.O2_10P, beat: 8, role: 'jaw', ok: true },
        { label: '하나만(1박 설치만 — 신호 없음) — 8박 턱', plan: PLANS15.O2_10_1, beat: 8, role: 'jaw', ok: false },
        { label: '하나만(2박 작동기만) — 8박 턱', plan: PLANS15.O2_10_2, beat: 8, role: 'jaw', ok: false },
        { label: '묶음대로 — 19박 꼬리 유지', plan: PLANS15.O2_10P, beat: 19, role: 'tail', ok: true },
      ],
      outs: [{ label: '묶음대로 고친 계획 — 인사 1·이른 0', plan: PLANS15.O2_10P, success: true, bow: 1, early: 0 }],
      shot: ['92-N35-설치빠뜨림-설치넣기와작동기바꾸기-창안장치없음-O2_10-pixel7', "(15단계 V4, 검토관 14단계 (o) O2_10) 마감 박 정각 해법 − 1박 막내 빨래집게 설치 + 2박 하품 캠 → 턱 바퀴·날개 회전팔: 20박 막차 놓침 패널 첫 고칠 것 '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 막내가 빨래집게를 2레일·1열에 설치(그 박 빈 칸에 넣기) · 2박 하품 캠 연결 작동기를 빨래집게로 바꾸기(지금 날개 회전팔) — …' [1박 보기], 원인 줄 끝 '· 턱 창 안에 설치된 장치 없음(막내 작업대의 빨래집게·턱 부채 설치 예약 없음)' — 하나씩은 8박 실패, 둘 다면 끝까지 성공"],
    },
    {
      // O2_4: 같은 꼴(날개 회전팔 빠뜨림). 1회차(Q 80)에는 묶음이 서지 않아(필요 Q 82.0) 사실만이었고, 15단계 보완 Q 96 에서 설치 넣기 묶음이 첫 고칠 것(같은 배우 — 함께 고칠 것 없음),
      //   14단계 첫 고칠 것은 그다음, 원인 줄 끝 사실은 그대로(39박 시작 상태로 대조)
      id: 'O2_4', item: 'N-35', spec: '1280', level: 'main', plan: PLANS15.O2_4, at: 44, failBeat: 45, first: '45박 MISSED_BUS', rej: ['9:mat:attach:ACTUATOR_ALREADY_LINKED', '45:mat:move:STILL_BOUND'],
      lead: {
        go: 1, actor: 'mat',
        text: '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 맏이가 날개 회전팔을 1레일·2열에 설치(그 박 빈 칸에 넣기) · 4박 쌍못 연결 작동기를 날개 회전팔로·바퀴를 날개 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — 그러면 39박 날개 교대 성공(다시 계산해 확인) (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄)',
      },
      srLead: true,
      lines: [
        { kind: 'cause', go: 39, actor: 'mat', text: '39박 맏이 교대 실패 — 날개: 장치 그림자 q0 IoU 0.00 < 0.80, 장치 그림자 q1 IoU 0.00 < 0.80 · 날개 창 안에 설치된 장치 없음(맏이 작업대의 날개 회전팔·날개 부채·큰 우산 설치 예약 없음)' },
        { kind: 'fix', go: 39, actor: 'mat', next: true, text: `${HO9('맏이', '날개')}장치 레일(조명 쪽일수록 그림자가 큼)·위상·가동을 확인 (39박에 날개 창에 그림자가 닿는 연결된 장치가 바퀴 위상을 바꿔도 없음 — 계산해 봄)` },
      ],
      items2: 1,
      absent: [/^함께 고칠 것\(/],
      bench: [{ label: '원래 계획', plan: PLANS15.O2_4, beat: 39, actor: 'mat', tools: ['wingArm', 'wingFan', 'umbrella'] }],
      acts: [
        { label: '원래 계획 — 9박 맏이 인사 래치', plan: PLANS15.O2_4, beat: 9, actor: 'mat', want: 'ACTUATOR_ALREADY_LINKED' },
        { label: '묶음대로 — 1박 맏이 날개 회전팔 설치', plan: PLANS15.O2_4P, beat: 1, actor: 'mat', type: 'install', want: 'ok' },
        { label: '묶음대로 — 9박 맏이 인사 래치(꼬리가 밝힌 대로 새로 받아들여짐)', plan: PLANS15.O2_4P, beat: 9, actor: 'mat', want: 'ok' },
        { label: '하나만(연결만) — 4박 맏이 쌍못 연결(날개 회전팔이 무대에 없음)', plan: PLANS15.O2_4_2, beat: 4, actor: 'mat', want: 'NO_SUCH_ACTUATOR' },
      ],
      hos: [
        { label: '원래 계획 — 39박 날개(창 안 장치 없음 — 장치 IoU 모두 0)', plan: PLANS15.O2_4, beat: 39, role: 'wing', ok: false, dev0: true },
        { label: '묶음대로(1박 설치 넣기 + 4박 작동기·바퀴 바꾸기) — 39박 날개', plan: PLANS15.O2_4P, beat: 39, role: 'wing', ok: true },
        { label: '하나만(1박 설치만 — 신호 없음) — 39박 날개', plan: PLANS15.O2_4_1, beat: 39, role: 'wing', ok: false },
        { label: '하나만(4박 연결만) — 39박 날개', plan: PLANS15.O2_4_2, beat: 39, role: 'wing', ok: false },
      ],
      outs: [{ label: '묶음대로 고친 계획 — 인사 1·이른 0(꼬리가 밝힌 대로 — 원래 2·24)', plan: PLANS15.O2_4P, success: true, bow: 1, early: 0 }],
    },
    // ── N-36 (15단계 V5 — O-83: G7 한도 표지 힌트가 짚은 빼기가 원래 성공하던 교대를 잃게 하면 명령 없는 사실 단서 '…을 빼면 {H}박 {부위} 교대를 잃음(계산해 봄)') ──
    {
      // OO44 3단계(처방 따라하기 14단계 D 결과 — 2단계 묶음이 바꾼 24박 조정): 14단계 힌트 '24박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(… · 그 전 값 주기 4·위상 0)'는 따르면 39박 날개 교대를 잃음
      //   → 15단계 '…24박 조정을 빼면 39박 날개 교대를 잃음(계산해 봄) — 바퀴 주기·위상을 다시 맞추기(…)'(빼기 명령·'그 전 값' 없음 — tune 은 절대값이라 그 전 값 = 빼기와 같은 박 시작 상태)
      id: 'OO44S3', item: 'N-36', spec: '1280', level: 'main', plan: PLANS15.OO44S3, at: 43, failBeat: 44, first: '44박 POST_EXIT_CUE jaw', rej: [],
      lead: {
        go: 24, actor: 'dul',
        text: '턱 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — 24박 조정을 빼면 39박 날개 교대를 잃음(계산해 봄) — 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게) (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — 26박 앞 장치 행동들을 함께 확인)',
      },
      srLead: true,
      leadNot: [/빼거나/, /그 전 값/, /다시 계산해 확인/],
      lines: [{ kind: 'cause', go: 24, actor: 'dul', text: '24박 둘째: 턱 바퀴를 주기 4·위상 2로 조정 — 그 뒤 26박(○) 턱 제자리부터 어긋남 (이 행동을 빼면 26박(○) 턱 제자리는 통과하지만 39박 날개 교대를 잃음 — 계산해 봄)' }],
      items2: 1,
      absent: [/24박 조정을 빼거나/, /그 전 값/],
      hos: [
        { label: '원래 계획 — 39박 날개(원래 성공)', plan: PLANS15.OO44S3, beat: 39, role: 'wing', ok: true },
        { label: '24박 조정을 뺀 계획 — 39박 날개(잃음 — 단서대로)', plan: PLANS15.OO44S3_NO24, beat: 39, role: 'wing', ok: false },
        { label: "14단계 힌트의 '그 전 값 주기 4·위상 0'대로 — 39박 날개(잃음)", plan: PLANS15.OO44S3_40, beat: 39, role: 'wing', ok: false },
      ],
      outs: [{ label: '24박 조정을 뺀 계획 — 첫 실패가 45박 맏이 막차 놓침으로 바뀜(39박 날개 교대를 잃어서)', plan: PLANS15.OO44S3_NO24, success: false, first: '45박 MISSED_BUS' }],
      shot: ['93-N36-힌트대신잃음사실-24박조정을빼면39박날개교대를잃음-OO44s3-1280x800', "(15단계 V5 — O-83, 처방 따라하기 D:OO44 3단계 — 1280×800) 해법 A + 4박 맏이 날개 캠 → 턱 바퀴·날개 회전팔 + 5박 날개 바퀴 4·0 + 24박 둘째 턱 바퀴 4·2: 44박 턱 퇴장 뒤 큐 패널 첫 고칠 것 '턱 장치는 … — 24박 조정을 빼면 39박 날개 교대를 잃음(계산해 봄) — 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게) (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — …)' [24박 보기] — 14단계의 '24박 조정을 빼거나 …(… · 그 전 값 주기 4·위상 0)'(따르면 39박 날개 교대를 잃음) 없음"],
    },
    {
      // W2_2 2단계(검토관 14단계 corpus14c): 같은 꼴 — 33박 맏이 조정(해법 항목)을 빼면 39박 날개 교대를 잃음. 15단계 보완(되살리기 묶음 blameRestorePair — V9 막는 결함 2):
      //   그 빼기 + 잃은 교대를 되살리는 편집(4박 쌍못 동력원 → 턱 바퀴 — 날개 장치가 날개 바퀴 조정에 기대지 않음)이 패널 박(44)까지 실패 없음으로 확인돼 첫 고칠 것 [4박 보기],
      //   V5 사실 단서는 그다음 고칠 것 [33박 보기](같은 배우 — 함께 고칠 것 없음). 1회차는 V5 단서가 첫 고칠 것이라 연쇄가 멈췄음
      id: 'W2_2S2', item: 'N-36', spec: 'pixel7', level: 'main', plan: PLANS15.W2_2S2, at: 43, failBeat: 44, first: '44박 POST_EXIT_CUE jaw', rej: ['5:mat:tune:CAM_PERIOD_MISMATCH', '9:mat:start:BAD_ACTION'],
      lead: {
        go: 4, actor: 'mat',
        text: '턱 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — 두 곳을 함께 고치기: 4박 쌍못 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) · 33박 조정을 빼기 — 그러면 39박 날개 교대 성공 · 44박까지 실패 없음(다시 계산해 확인)',
      },
      srLead: true,
      leadNot: [/빼거나/, /그 전 값/],
      lines: [
        {
          kind: 'fix', go: 33, actor: 'mat', next: true, not: [/빼거나/, /그 전 값/, /다시 계산해 확인/],
          text: '턱 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — 33박 조정을 빼면 39박 날개 교대를 잃음(계산해 봄) — 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게) (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — 34박 앞 장치 행동들을 함께 확인)',
        },
      ],
      items2: 1,
      absent: [/33박 조정을 빼거나/, /그 전 값/, /^함께 고칠 것\(/],
      hos: [
        { label: '원래 계획 — 39박 날개(원래 성공)', plan: PLANS15.W2_2S2, beat: 39, role: 'wing', ok: true },
        { label: '33박 조정을 뺀 계획 — 39박 날개(잃음 — 단서대로)', plan: PLANS15.W2_2S2_NO33, beat: 39, role: 'wing', ok: false },
        { label: '묶음대로(33박 빼기 + 4박 동력원 → 턱 바퀴) — 39박 날개(되살아남 — 묶음이 단정한 대로)', plan: PLANS15.W2_2S2P, beat: 39, role: 'wing', ok: true },
        { label: '묶음대로 — 8박 턱 유지', plan: PLANS15.W2_2S2P, beat: 8, role: 'jaw', ok: true },
        { label: '묶음대로 — 19박 꼬리 유지', plan: PLANS15.W2_2S2P, beat: 19, role: 'tail', ok: true },
      ],
      outs: [
        { label: '묶음대로 고친 계획 — 44박까지 실패 0(묶음이 단정한 대로)·끝까지 성공·인사 1·이른 0', plan: PLANS15.W2_2S2P, upto: 44, failsUpto: 0, success: true, bow: 1, early: 0 },
        { label: '하나만(33박 조정 빼기) — 첫 실패 45박 맏이 막차 놓침', plan: PLANS15.W2_2S2_NO33, success: false, first: '45박 MISSED_BUS' },
        { label: '하나만(4박 동력원만) — 44박 턱 퇴장 뒤 큐 그대로', plan: PLANS15.W2_2S2_R, success: false, first: '44박 POST_EXIT_CUE jaw' },
      ],
      shot: ['94-N36-되살리기묶음-33박조정빼기와4박쌍못바퀴바꾸기-W2_2s2-pixel7', "(15단계 보완 — 되살리기 묶음, 검토관 W2_2 2단계) 날개 퍼덕 해법 + 2박 막내 하품 캠 → 날개 바퀴·빨래집게 + 3박 턱 바퀴 4·2 + 7박 날개 바퀴 가동: 44박 턱 퇴장 뒤 큐 패널 첫 고칠 것 '턱 장치는 … — 두 곳을 함께 고치기: 4박 쌍못 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) · 33박 조정을 빼기 — 그러면 39박 날개 교대 성공 · 44박까지 실패 없음(다시 계산해 확인)' [4박 보기], 그다음 V5 사실 단서 '…33박 조정을 빼면 39박 날개 교대를 잃음(계산해 봄) — …' [33박 보기] — 하나씩은 실패(45박 막차 놓침·44박 턱 큐), 둘 다면 끝까지 성공"],
    },
  ].filter((c) => [].concat(c.item).some((i) => items.has(i)));
  // 12단계: 말뭉치 계획(검토관 corpus·처방 따라하기 850)은 항목 전체(full)로 넣는다 — 저장 해법을 고친 꼴이 아닌 것
  const setPlan10 = (page, pl) =>
    pl.full
      ? g(page, (p) => ({ ok: window.__game.setPlan(p), n: p.entries.length }), pl.full)
      : pl.sol === 'main-A'
        ? editA(page, pl.remove, pl.add)
        : editSol(page, pl.sol, pl.remove, pl.add);
  const SPECS = { pixel7: PIXEL7, 1280: KBD_SPECS[0] };
  const rows = [];
  for (const sk of ['pixel7', '1280']) {
    const cs = CASES.filter((c) => c.spec === sk);
    if (!cs.length) continue;
    const spec = SPECS[sk];
    const touch = !!ctxOptions(spec).hasTouch;
    const press = async (loc) => (touch ? loc.tap() : loc.click());
    const clickLine = async (page, kind, go, text) => {
      const loc = page.locator(`[data-testid=fail-panel] .diag.${kind === 'fix' ? 'fix' : 'cause'}`, { hasText: text.slice(0, 40) }).locator(`[data-testid=diag-go-${go}]`);
      if (!(await loc.count())) return null;
      await press(loc.first());
      await settle(page);
      return g(page, () => ({ ...window.__game.ui(), overlay: !!document.querySelector('[data-testid=fail-panel]') }));
    };
    const { ctx, page } = await openPage(spec, `blame10-${sk}`);
    try {
      await fresh(page);
      let lv = null;
      for (const c of cs) {
        let stage = `${c.id} 계획`;
        try {
          if (lv !== c.level) {
            await g(page, (id) => window.__game.load(id), c.level);
            await settle(page);
            lv = c.level;
          }
          // 13단계: 예산 단서 꼴(R177@2)은 패널 예산을 걸어 본다(__game.diagBudget — 진단·미리 진단 캐시도 비움). 끝나면 기본값으로
          if (c.budget) await g(page, (b) => window.__game.diagBudget(b), c.budget);
          const info = await setPlan10(page, c.plan);
          stage = `${c.id} 실패 패널`;
          const ms = await stepToPanel(page, c.at, touch);
          const fp = await readFailPanel(page);
          const budgetSeen = c.budget ? await g(page, () => window.__game.diagBudget()) : null;
          // 13단계: 낭독(#sr-live)에 '고칠 것: {첫 고칠 것}'(30ms 뒤에 씀 — 최대 2초 기다림)
          let sr = null;
          if (c.srLead) {
            await waitGame(page, () => /고칠 것: /.test(document.getElementById('sr-live')?.textContent ?? ''), null, 2000).catch(() => {});
            sr = await g(page, () => document.getElementById('sr-live')?.textContent ?? '');
          }
          const eng = await g(
            page,
            (failBeat) => {
              const o = window.__game.outcome();
              const f0 = o.failures[0];
              const rej = [];
              for (let n = 1; n <= failBeat; n++) for (const a of window.__game.report(n)?.actions ?? []) if (!a.ok && !a.auto) rej.push(`${n}:${a.actorId}:${a.action.type}:${a.reason}`);
              return { first: f0 ? `${f0.beat}박 ${f0.reason}${f0.roleId ? ` ${f0.roleId}` : ''}` : '-', rej };
            },
            c.failBeat,
          );
          // 15단계 V6(O-82): '함께 고칠 것' 줄 화면 위치 — 첫 항목의 둘째 줄(class fix partner)·전문·[N박 보기] 순서·줄과 버튼이 창 안·창과 조상 요소 스크롤 0
          let fit = null;
          if (c.fit) {
            fit = await g(page, () => {
              const p = document.querySelector('[data-testid=fail-panel]');
              const rows = [...(p?.querySelectorAll('.fail-list > li:first-child .diag') ?? [])];
              const r1 = rows[1] ?? null;
              const btn = r1?.querySelector('[data-testid^=diag-go-]') ?? null;
              const rr = r1?.getBoundingClientRect();
              const br = btn?.getBoundingClientRect();
              const scrolled = [];
              for (let e = r1; e; e = e.parentElement) if (e.scrollTop > 0) scrolled.push(`${e.tagName.toLowerCase()}.${[...e.classList].join('.')}:${Math.round(e.scrollTop)}`);
              const ae = document.activeElement;
              return {
                cls: r1 ? [...r1.classList].join(' ') : null,
                text: r1?.querySelector('.dtext')?.textContent?.trim() ?? null,
                go: rows
                  .map((li) => li.querySelector('[data-testid^=diag-go-]')?.getAttribute('data-testid') ?? null)
                  .filter(Boolean)
                  .slice(0, 3)
                  .map((t) => Number(t.replace('diag-go-', ''))),
                row: rr ? [Math.round(rr.top), Math.round(rr.bottom)] : null,
                btn: br ? [Math.round(br.top), Math.round(br.bottom)] : null,
                vh: innerHeight,
                winY: Math.round(scrollY),
                scrolled,
                focus: `${ae?.getAttribute('data-testid') ?? ae?.tagName ?? '-'}${ae?.closest?.('.diag.partner') ? '*' : ''}`,
              };
            });
          }
          if (c.shot) await shot(page, c.shot[0], c.shot[1]);
          // V6: Tab 순서(첫 고칠 것 버튼 초점에서 Tab 두 번 — '*' = 함께 고칠 것 줄 안의 버튼)
          if (c.fit?.tab && fit) {
            fit.tabs = [fit.focus];
            for (let i = 0; i < 2; i++) {
              await page.keyboard.press('Tab');
              fit.tabs.push(await g(page, () => `${document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName ?? '-'}${document.activeElement?.closest?.('.diag.partner') ? '*' : ''}`));
            }
          }
          const lead = fp.diag[0] ?? null;
          const pointed = [...new Set(fp.diag.map((d) => Number((d.go ?? '').replace('diag-go-', ''))).filter((n) => n > 0))];
          const nItems = await g(page, () => document.querySelectorAll('[data-testid=fail-panel] .fail-list > li').length);
          // 첫 고칠 것 [N박 보기] → 그 배우·그 박
          stage = `${c.id} [${c.lead.go}박 보기]`;
          const go = await clickLine(page, 'fix', c.lead.go, c.lead.text);
          // 그 밖의 줄: 다시 열어(캐시) 줄마다 [N박 보기]
          const lines = [];
          for (const l of c.lines ?? []) {
            stage = `${c.id} 줄 ${l.kind} ${l.go}`;
            if (!(await page.locator('[data-testid=fail-panel]').count())) await stepToPanel(page, c.at, touch);
            const found = fp.diag.find((d) => d.kind === (l.kind === 'fix' ? '고칠 것' : '원인') && d.go === `diag-go-${l.go}` && d.text === l.text) ?? null;
            // 12단계 L4: next = 첫 항목의 둘째 고칠 것(올린 처방 바로 다음 — 원래 첫 고칠 것), not = 그 줄에 없어야 할 문구(단서 — 단정 없음)
            const fixes0 = fp.diag.filter((d) => d.li === 0 && d.kind === '고칠 것');
            const placed = !l.next || (fixes0[1] === found && !!found);
            const clean = !(l.not ?? []).some((re) => re.test(found?.text ?? ''));
            lines.push({ ...l, found: !!found && placed && clean, ui: await clickLine(page, l.kind, l.go, l.text) });
          }
          await closePanel(page);
          if (c.budget) await g(page, () => window.__game.diagBudget(null));
          // 브라우저 엔진 다시 계산: 교대·행동 받아들임·결과
          stage = `${c.id} 다시 계산`;
          const hos = [];
          for (const x of c.hos ?? []) {
            await setPlan10(page, x.plan);
            const got = await g(page, ({ beat, role }) => window.__game.report(beat)?.handovers.find((h) => h.roleId === role) ?? null, { beat: x.beat, role: x.role });
            // 15단계 V4: dev0 = 그 교대의 장치 IoU 가 모두 0(창에 그림자가 닿는 장치 없음 — '창 안에 설치된 장치 없음' 사실 대조)
            hos.push({ ...x, got: got ? { ok: got.ok, dev: got.deviceIoU } : null, pass: !!got && got.ok === x.ok && (!x.dev0 || got.deviceIoU.every((v) => v === 0)) });
          }
          // 15단계 V4: 원인 줄 사실 '…창 안에 설치된 장치 없음({배우} 작업대의 {장치…} 설치 예약 없음)' — 그 박 시작 상태(goto(T−1))에서 그 장치들이 모두 작업대에 남아 있고(설치되지 않음)
          //   무대에 없으며 계획에 그 장치 설치 항목이 없음(브라우저 엔진 상태·계획으로 대조)
          const benches = [];
          for (const x of c.bench ?? []) {
            await setPlan10(page, x.plan);
            const got = await g(
              page,
              ({ beat, actor, tools }) => {
                window.__game.goto(beat - 1);
                const st = window.__game.state();
                const plan = window.__game.plan();
                return {
                  onBench: tools.filter((t) => (st.workbench[actor] ?? []).includes(t)),
                  onStage: Object.entries(st.actuators)
                    .filter(([, a]) => !a.fixed)
                    .map(([k, a]) => `${k}(${a.cell.r + 1}레일·${a.cell.c + 1}열)`),
                  planned: plan.entries.filter((e) => e.action.type === 'install' && tools.includes(e.action.tool)).length,
                };
              },
              { beat: x.beat, actor: x.actor, tools: x.tools },
            );
            benches.push({ ...x, got, pass: got.onBench.length === x.tools.length && got.planned === 0 && !got.onStage.some((d) => x.tools.some((t) => d.startsWith(`${t}(`))) });
          }
          const acts = [];
          for (const x of c.acts ?? []) {
            await setPlan10(page, x.plan);
            const a = await g(page, ({ beat, actor, type }) => window.__game.report(beat)?.actions.find((y) => y.actorId === actor && y.action.type === type) ?? null, { beat: x.beat, actor: x.actor, type: x.type ?? 'attach' });
            const got = a ? (a.ok ? 'ok' : a.reason) : '-';
            acts.push({ ...x, got, pass: got === x.want });
          }
          const outs = [];
          for (const x of c.outs ?? []) {
            await setPlan10(page, x.plan);
            const o = await outcomeUpto(page, x.upto ?? c.failBeat);
            const ok =
              o.success === x.success && (x.first === undefined || o.first === x.first) && (x.failsUpto === undefined || o.failsUpto === x.failsUpto) && (x.suspAt === undefined || o.suspAt === x.suspAt) &&
              (x.board === undefined || (o.exitBeats?.[x.board[0]] === x.board[1] && o.boarded?.[x.board[0]] === true)) &&
              (x.bow === undefined || o.bowCount === x.bow) && (x.early === undefined || o.earlyBows === x.early);
            outs.push({ ...x, o, ok });
          }
          const leadOk = !!lead && lead.kind === '고칠 것' && lead.lead && lead.li === 0 && lead.go === `diag-go-${c.lead.go}` && lead.text === c.lead.text && !(c.leadNot ?? []).some((re) => re.test(lead.text));
          const goOk = go?.selectedActor === c.lead.actor && go?.planBeat === c.lead.go && go?.overlay === false;
          const absentOk =
            !fp.diag.some((d) => (c.absent ?? []).some((re) => re.test(d.text))) &&
            !fp.diag.some((d) => d.kind === '고칠 것' && (c.fixAbsent ?? []).some((re) => re.test(d.text.replace(/\(지금 [^)]*\)/g, '')))) &&
            !(c.absentGo ?? []).some((n) => pointed.includes(n)) &&
            !(c.liAbsent ?? []).some((x) => fp.diag.some((d) => d.li === x.li && x.re.test(d.text)));
          const linesOk = lines.every((l) => l.found && l.ui?.selectedActor === l.actor && l.ui?.planBeat === l.go && l.ui?.overlay === false);
          // 12단계 L8 (a): 모든 사례 — '다른 부위도/부위별로 어긋남:' 줄은 계산 표지('…다시 계산해 확인)')나 '…확인하지 못함' 단서(또는 '(원인 하나로 정해지지 않음)')를 가짐
          const unmarked = fp.diag.filter((d) => /^(다른 부위도|부위별로) 어긋남:/.test(d.text) && !/다시 계산해 확인\)|확인하지 못함|\(원인 하나로 정해지지 않음\)/.test(d.text));
          // 11단계: 버튼 없는 줄(전문 일치)
          const texts = (c.texts ?? []).map((t) => ({ ...t, found: fp.diag.some((d) => d.kind === t.kind && d.text === t.text) }));
          const textsOk = texts.every((t) => t.found);
          // 13단계: 낭독 = '고칠 것: ' + 첫 고칠 것 전문, onlyLead = 그 꼴의 꼬리가 첫 고칠 것 한 줄에만(M2 승격 꼬리·M4 인사 꼬리 — 다른 줄에 없음)
          const srOk = !c.srLead || (typeof sr === 'string' && sr.includes(`고칠 것: ${c.lead.text}`));
          const onlyLeadOk = (c.onlyLead ?? []).every((re) => {
            const hit = fp.diag.filter((d) => re.test(d.text));
            return hit.length === 1 && hit[0] === lead;
          });
          const m4Lines = fp.diag.filter((d) => M4_TAIL_RE.test(d.text)).length;
          const budgetOk = !c.budget || budgetSeen === c.budget;
          // 15단계 V6: 함께 고칠 것 줄 위치
          const fitOk =
            !c.fit ||
            (!!fit &&
              /(^| )fix( |$)/.test(fit.cls ?? '') &&
              /(^| )partner( |$)/.test(fit.cls ?? '') &&
              fit.text === c.fit.partner &&
              JSON.stringify(fit.go) === JSON.stringify(c.fit.go) &&
              !!fit.row && fit.row[0] >= 0 && fit.row[1] <= fit.vh &&
              !!fit.btn && fit.btn[0] >= 0 && fit.btn[1] <= fit.vh &&
              fit.winY === 0 && fit.scrolled.length === 0 &&
              (!c.fit.tab || JSON.stringify(fit.tabs) === JSON.stringify(c.fit.go.map((n, i) => `diag-go-${n}${i === 1 ? '*' : ''}`))));
          const ok =
            info.ok && fp.panel && fp.beat === c.failBeat && eng.first === c.first && JSON.stringify(eng.rej) === JSON.stringify(c.rej ?? eng.rej) &&
            (c.items2 === undefined || nItems === c.items2) && leadOk && goOk && absentOk && linesOk && textsOk && unmarked.length === 0 && srOk && onlyLeadOk && budgetOk && fitOk &&
            hos.every((x) => x.pass) && benches.every((x) => x.pass) && acts.every((x) => x.pass) && outs.every((x) => x.ok) && !/undefined|NaN/.test(fp.diag.map((d) => d.text).join(' '));
          rows.push({ c, ok, info, ms, fp, eng, lead, leadOk, go, goOk, absentOk, lines, linesOk, texts, textsOk, unmarked, nItems, hos, benches, acts, outs, sr, srOk, onlyLeadOk, m4Lines, budgetSeen, budgetOk, fit, fitOk, env: envLabel(spec) });
        } catch (e) {
          if (c.budget) await g(page, () => window.__game.diagBudget(null)).catch(() => {});
          rows.push({ c, ok: false, err: `[${stage}] ${String(e.message).split('\n')[0]}`, env: envLabel(spec) });
        }
      }
    } catch (e) {
      rows.push({ c: { id: '준비', item: [...items][0] }, ok: false, err: String(e.message).split('\n')[0], env: envLabel(spec) });
    } finally {
      await closePage(ctx, page);
    }
  }
  const uiStr = (u) => (u ? `${u.selectedActor}·계획 박 ${u.planBeat}·패널 ${u.overlay ? '남음' : '닫힘'}` : '버튼 없음');
  const str = (r) =>
    r.err
      ? `${r.c.id}: 예외 ${r.err}`
      : `${r.c.id}(${r.c.spec === '1280' ? '1280×800' : 'Pixel 7'}): 계획 ${r.info.n}개·거부 ${r.eng.rej.length}건${r.eng.rej.length ? `[${r.eng.rej.join(' ')}]` : ''}, ${r.fp.beat}박 멈춤(첫 실패 ${r.eng.first}, 항목 ${r.nItems}개); ` +
        `${diagStr({ diag: r.fp.diag.map((d) => ({ ...d, kind: `${d.li > 0 ? `[${d.li + 1}째 항목] ` : ''}${d.kind}` })) })}; ` +
        `첫 고칠 것(맨 앞 ${r.lead?.lead ? '예' : '아니오'}·전문 ${r.leadOk ? '일치' : '불일치 ✕'}) [${r.c.lead.go}박 보기] → ${uiStr(r.go)}${r.goOk ? '' : ' ✕'}` +
        `${r.lines.length ? `; 그 밖의 줄 ${r.lines.map((l) => `${l.kind === 'fix' ? '고칠 것' : '원인'}「${l.text}」${l.found ? '' : '(없음 ✕)'}[${l.go}박 보기] → ${uiStr(l.ui)}`).join(', ')}${r.linesOk ? '' : ' ✕'}` : ''}` +
        `${r.texts?.length ? `; 버튼 없는 줄 ${r.texts.map((t) => `${t.kind}「${t.text}」${t.found ? '' : '(없음 ✕)'}`).join(', ')}` : ''}` +
        `; 없어야 할 문구·버튼 ${r.absentOk ? '없음' : '있음 ✕'}` +
        `${r.c.budget ? `; 패널 예산 ${r.budgetSeen}${r.budgetOk ? '' : ' ✕'}` : ''}` +
        `${r.c.srLead ? `; 낭독「${(r.sr ?? '').slice(-80)}」${r.srOk ? '' : ' ✕'}` : ''}` +
        `${r.c.onlyLead ? `; 꼬리 꼴이 첫 고칠 것 한 줄에만 ${r.onlyLeadOk ? '예' : '아니오 ✕'}` : ''}` +
        `${r.m4Lines ? `; 인사 꼬리 줄 ${r.m4Lines}개` : ''}` +
        `${r.unmarked?.length ? `; 표지 없는 다른 부위 줄 ${r.unmarked.length}개 ✕` : ''}` +
        `${r.c.fit ? `; 함께 고칠 것 줄 위치(V6) ${r.fit ? `둘째 줄 class「${r.fit.cls}」·[N박 보기] 순서 ${r.fit.go.join('→')}·줄 ${r.fit.row?.join('~')}px·버튼 ${r.fit.btn?.join('~')}px / 창 ${r.fit.vh}px·창 스크롤 ${r.fit.winY}·조상 스크롤 ${r.fit.scrolled.length ? r.fit.scrolled.join(',') : '0'}${r.fit.tabs ? `·Tab 순서 ${r.fit.tabs.join(' → ')}` : `·초점 ${r.fit.focus}`}` : '없음'}${r.fitOk ? '' : ' ✕'}` : ''}` +
        `${r.benches?.length ? `; 작업대 사실(V4) ${r.benches.map((x) => `${x.label} → ${x.beat}박 시작 ${x.actor} 작업대에 ${x.got.onBench.join('·') || '없음'}·무대의 이동 장치 ${x.got.onStage.join('·') || '없음'}·계획의 그 장치 설치 ${x.got.planned}건${x.pass ? '' : ' ✕'}`).join(', ')}` : ''}` +
        `${r.hos.length ? `; 교대 다시 계산 ${r.hos.map((x) => `${x.label} → ${x.beat}박 ${x.role} 교대 ${x.got ? `${x.got.ok ? '성공' : '실패'}(장치 IoU ${x.got.dev.map(fix2).join('/')})` : '없음'}${x.pass ? '' : ' ✕'}`).join(', ')}` : ''}` +
        `${r.acts.length ? `; 행동 다시 계산 ${r.acts.map((x) => `${x.label} → ${x.got}${x.pass ? '' : ' ✕'}`).join(', ')}` : ''}` +
        `${r.outs.length ? `; ${r.outs.map((x) => `${x.label} → ${x.o.success ? '성공' : `실패(첫 ${x.o.first})`}·의심 ${x.o.susp}${x.failsUpto !== undefined ? `·${x.upto}박까지 실패 ${x.o.failsUpto}건` : ''}${x.suspAt !== undefined ? `·${x.upto}박 의심 ${x.o.suspAt}` : ''}${x.board ? `·${x.board[0]} 퇴장 ${x.o.exitBeats?.[x.board[0]] ?? '없음'}박(탑승 ${x.o.boarded?.[x.board[0]]})` : ''}${x.bow !== undefined ? `·인사 ${x.o.bowCount}회` : ''}${x.early !== undefined ? `·이른 인사 ${x.o.earlyBows}회` : ''}${x.ok ? '' : ' ✕'}`).join(', ')}` : ''}` +
        `; 클릭 → 패널 ${r.ms ?? '-'}ms${r.ok ? '' : ' ✕'}`;
  const rec = (item, n, title) => {
    if (!items.has(item)) return;
    const rs = rows.filter((r) => [].concat(r.c.item).includes(item));
    const envs = [...new Set(rs.map((r) => r.env))];
    record(item, title, envs.join(' / ') || envLabel(PIXEL7), rs.length === n && rs.every((r) => r.ok) ? 'PASS' : 'FAIL', rs.map(str).join(' / ') || '사례 없음');
  };
  rec(
    'N-18',
    3,
    "(10단계 J1·J2 — 9단계 검토관 topGap 1·2) 엉뚱한 바퀴 연결 wheelsrc A(Pixel 7)·B(1280×800) → 첫 고칠 것 '2박 못(3박 하품 캠) 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인)'[2(3)박 보기] → 막내, 9단계 '5박 조정 … 7박에 막내가 날개 바퀴 ‘가동’(그러면 …)' 없음 — 처방대로 고친 계획 = 8박 턱 교대 성공·원래 성공하던 날개 교대 유지·끝까지 성공(9단계 처방은 날개 교대를 잃음) / Y210(실수 셋) → 그 편집은 단정 없는 단서 '…하면 8박 교대는 되지만 31박 날개 교대를 잃음(계산해 봄)'[7박 보기](12단계 L4 — 첫 고칠 것은 다른 부위 줄의 확인된 교대 편집 '꼬리 15박(●) 교대 실패 — 6박 …(그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐)'[6박 보기], 단서는 그다음 고칠 것) — 단서 사실·올린 처방·밝힌 꼬리 다시 계산",
  );
  rec(
    'N-19',
    5,
    "(10단계 J5·J6 — topGap 5·6) wheelsrc A 꼬리 바퀴(손이 닿지 않아 거부) → 닿지 않는 바퀴를 처방하지 않음·버튼 = 거부된 연결 박 [2박 보기] → 막내·2(따르면 성공) / Z119 I-g 줄 '(4박 막내의 못 연결이 거부됨 — …)' [4박 보기] → 막내·4(9단계 [7박]) — 14단계 N2 로 그다음 고칠 것(첫 고칠 것 = 묶음 '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 4박 못 연결을 3박으로 옮기기(…) · 7박에 막내가 턱 바퀴를 주기 4·위상 0으로 조정(그 박 빈 칸에 넣기) — …'[3박 보기] → 막내·3, 하나씩은 8박 실패·둘 다면 끝까지 성공) / R109 인사 래치 '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 … — 그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)'(15단계 V2 — '다른 작동기로' 없음)[6박 보기] → 막내·6, 빼면 래치 받아들여짐·끝까지 성공 / R24 둘째 항목에 꼬리 줄 되풀이 없음(첫 고칠 것 꼬리는 12단계 예산 64 에서 '…따로 고침') / R186 둘째 단계 첫 고칠 것 [4박 보기] → 맏이(첫 편집 배우)·'함께 확인할 것 — 막내:' [4박 보기] → 막내",
  );
  rec(
    'N-20',
    2,
    "(10단계 J3·J4 — topGap 3, 팀장 결정 O-41) X74 → '7박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인)'[7박 보기] → 막내·7, 따르면 끝까지 성공(9단계 값 2·0 이면 10박 퇴장 뒤 큐 실패) / R80 → 첫 고칠 것 '12박 꼬리 회전팔 설치를 빼거나 … (같은 박(36박) 턱 퇴장 뒤 부위 큐 실패는 이 패널의 다른 항목 — 따로 고침)'(12단계 예산 64 — 동반 처방과 함께 확인, 11단계 48 은 K3 단서)[12박 보기] → 둘째·12, 턱 다른 부위 줄 '…16박 맏이: …(이 행동을 빼면 통과 — 다시 계산해 확인)'[16박 보기] — 빼면 36박 의심 52·남는 실패는 동반 실패뿐, 12·16박을 빼면 성공",
  );
  rec(
    'N-21',
    4,
    "(11단계 K3·K4 — 10단계 검토관 topGap 1·2) Q8 → 첫 고칠 것 '1박 날개 회전팔 설치 칸을 1레일·2열로 바꾸기(지금 2레일·3열) — 39박 날개 교대도 성립 (같은 박(35박) 둘째 막차 놓침의 처방이 바뀔 수 있음 — 고친 뒤 다시 진행해 확인)'[1박 보기] → 맏이·1, 의심 원인 줄에도 같은 꼬리, 10단계 '4박 꼬리 회전팔 설치를 빼'·'따로 고침' 없음 — 따르면 4박 둘째 꼬리 장치가 남고 35박 실패는 둘째 막차 놓침뿐(의심 74), 둘째 패널 '11박 꼬리 못 연결을 12박으로 옮기기 …'[12박 보기] → 둘째·12 를 따르면 성공(10단계 빼기 + 같은 처방은 19박 꼬리 교대 실패) / Q53(1280×800) → '2박 하품 캠 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) — 그러면 8박 턱 교대 성공'[2박 보기] → 막내·2, retune '…7박에 막내가 날개 바퀴 ‘가동’' 없음 — 따르면 맏이 패널 '1박에 맏이가 날개 회전팔을 …(그 박 빈 칸에 넣기)'[1박 보기], 따르면 성공(10단계 retune + 맏이 실수 되돌림은 39박 날개 교대 실패) / (12단계 L6) Q8 꼬리 원인 줄 '…12박으로 옮기면 19박 꼬리 교대 성공(다시 계산해 확인)'[12박 보기] → 둘째·12",
  );
  rec(
    'N-22',
    7,
    "(11단계 K5·K6·K7 — topGap 4·6·9b) R57 → 첫 고칠 것 '9박 맏이의 날개 캠 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)'(12단계 L8 b — 계산하지 않은 '빼기' 없음)[9박 보기] → 맏이·9, 래치로 바꾸면 인사 성공 / (s) 퇴장 이동 S7(당기기)·S9(넣기)·S2(경로 바꾸기)·S0(리허설 1 미루기) '…— 그러면 N박 탑승(다시 계산해 확인)'[이동 박 보기] → 그 배우·그 박, '더 일찍 교대하고' 없음 — 따르면 그 박에 탑승 / K7 X10 '…13박 큰 우산 설치를 빼거나 … (그러면 18박 둘째 큰 우산 옮기기도 대상이 없어 거부됨)'(12단계 L5 딸린 거부)[13박 보기] — 따르면 18박 옮기기가 실제로 거부되고 36박까지 실패 0, O-47 '6박 빨래집게 옮기기를 빼기 — 그러면 8박 턱 교대 성공'[6박 보기](부작용 꼬리 없음·10단계 우회 '…7박으로 옮기기'는 6박 BAD_SHIFT 에 기댐)",
  );
  rec(
    'N-23',
    4,
    "(11단계 보완 K7′ — 처방 따라하기 막는 결함 R185) R185 → 첫 고칠 것 '…24박 날개 부채 옮기기를 빼기 — 그러면 31박 날개 교대 성공(다시 계산해 확인) (그러면 33박 맏이 큰 우산 설치가 새로 받아들여짐) (이것만 고치면 36박 퇴장 뒤 부위 큐 실패(턱)로 다시 멈춤 — …)'[24박 보기] → 맏이·24 — 따르면 31박 교대 성공·33박 설치가 실제로 받아들여짐(원래 CELL_HAS_DEVICE)·인사 1 → 0회·첫 실패 36박 턱(예고대로), 그 패널 '…33박 큰 우산 설치를 빼거나 …'[33박 보기] → 맏이·33, 따르면 성공(인사 1회) / T14 꼬리 '(그러면 41박 맏이 큰 우산 설치가 새로 받아들여짐)' → 따르면 41박 설치 받아들여짐(원래 NO_TOOL) / 대조 Q29(1280×800) '1박에 막내가 턱 부채를 …(그 박 빈 칸에 넣기)'[1박 보기] — 3박 연결이 살아나지만 목표(8박) 이하라 꼬리 없음",
  );
  rec(
    'N-24',
    5,
    "(12단계 L1 — 11단계 검토관 topGap 1, 밝히지 않은 인사 잃음 YY42) YY42 → 첫 고칠 것 '…7박에 막내가 못을 턱 바퀴에 고정하고 빨래집게에 연결(그 박 빈 칸에 넣기) — 그러면 8박 턱 교대 성공(다시 계산해 확인)'[7박 보기] → 막내·7(부작용 없는 다른 고쳐짐 — 꼬리 없음), 11단계 '2박 하품 캠 연결 …바꾸기' 없음 — 따르면 8박 턱 교대·4박 래치 그대로 거부·12박 인사 래치 그대로·인사 1회 유지(11단계 처방은 4박 래치 받아들여짐·12박 NO_TOOL·인사 0회) / (b) R15 '…7박 턱 부채 옮기기를 빼기 — 그러면 8박 턱 교대 성공(…) (그러면 25박 맏이 날개 부채 옮기기가 거부됨)'[7박 보기] — 따르면 25박 CELL_HAS_DEVICE·끝까지 성공 / (a) Y27(1280×800) '…3박 하품 캠 연결 작동기를 턱 부채로 바꾸기(…) (그러면 4박 맏이 날개 캠 연결이 새로 받아들여짐)'[3박 보기] — 따르면 4박 연결 받아들여짐·끝까지 성공 / Q29 목표 이하 수단 — 꼬리 없음·R185 K7′ 꼬리 유지(N-23 사례)",
  );
  rec(
    'N-25',
    4,
    "(12단계 L2 — topGap 2, K4 과차단·거짓 단서) W6 → 첫 고칠 것 '…빨래집게(2레일·1열)의 바퀴가 멈춰 있음: 7박에 막내가 턱 바퀴 ‘가동’(다음 박부터 효력 — 그러면 8박 교대 성공, 다시 계산해 확인)'[7박 보기] → 막내·7, 패널에 '…교대를 잃음'·'고칠 길이 막힘' 없음(19박 꼬리는 원래 실패하던 대기 교대 — 11단계 거짓 단서) — 따르면 8박 턱 교대·39박 날개 유지, 다음 패널 '6박 꼬리 못 연결 바퀴를 꼬리 바퀴로 바꾸기 …'[6박 보기] → 둘째·6 까지 따르면 성공(연쇄 2번) / W26(1280×800) '3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공'[3박 보기] — 따르면 8박 턱·39박 날개, 연쇄 2번 성공 / Q53 K4 원래 목표 그대로(연결 바퀴 바꾸기·retune 없음 — N-21 사례)",
  );
  rec(
    'N-26',
    3,
    "(12단계 L3·L5 — topGap 4·5b, QA O-58·O-56) SPEC 반대 전략 main-late-maknae → 첫 고칠 것 '막내: 20박(20:55:30)까지 출구에 닿도록 20박 막내 이동을 ‘달려서 2레일·3열 → 트랩으로 퇴장’으로 바꾸기(지금 ‘걸어서 2레일·3열로 이동’) — 그러면 20박 탑승(다시 계산해 확인)'[20박 보기] → 막내·20, 원인 '막내 퇴장 예약이 21박 — …'[21박 보기] 그대로, 11단계 일반 문구 없음 — 따르면 20박 탑승·끝까지 성공 / main-late-mat(1280×800) 같은 꼴 45박 — 따르면 성공 / X89 3단계 → '28박 날개 부채 설치를 빼거나 … (그러면 32박 맏이 날개 부채 옮기기도 대상이 없어 거부됨)'[28박 보기] → 맏이·28, '옮길 칸'·[32박] 없음 — 따르면 32박 NO_SUCH_ACTUATOR(딸린 거부 = 밝힌 대로)·끝까지 성공(11단계 처방 '32박 옮길 칸 1레일·4열'은 예고 없는 45박 꼬리 실패)",
  );
  rec(
    'N-27',
    5,
    "(12단계 L4·L6·L8 — topGap 5a·5c·8, QA O-57·O-53) L4 Y33 → 첫 고칠 것 = 다른 부위 줄의 확인된 교대 편집 '꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 작동기를 꼬리 회전팔로 바꾸기(지금 빨래집게) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)'[6박 보기] → 둘째·6, 일반 문구는 바로 다음 고칠 것 — 따르면 19박 꼬리 교대·20박 앞 새 실패 없음(20박 실패는 원래 것뿐) / Y210(N-18) 같은 승격 [6박 보기]·단서는 다음 줄 / L6 Q8(N-21) 11단계 '(다시 계산 한도를 넘어 원인을 확인하지 못함)' 이던 꼬리 원인 줄이 '…11박 둘째: … — 12박으로 옮기면 19박 꼬리 교대 성공(다시 계산해 확인)'[12박 보기]로 돌아옴 / L8 (a) YY53 다른 부위 줄 '…(연결된 장치가 꼬리 목표와 거의 겹치지 않음 — 이 연결을 고치면 19박 교대가 되는지는 확인하지 못함)'[6박 보기](14단계 N2: 첫 고칠 것 = 묶음 '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박 턱 부채 설치 칸을 3레일·1열로 바꾸기(…) · 2박 못 연결 작동기를 턱 부채로 바꾸기(…) — …'[1박 보기] → 막내·1, 12단계 일반 문구는 그다음 [8박 보기] — 따르면 8박 턱 교대 성공·첫 실패 24박 의심으로 뒤로), 이 묶음 모든 사례의 다른 부위 줄에 계산 표지나 확인하지 못함 단서 / L8 (b) R57(N-22) '…그 연결을 래치로 바꾸기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)', '빼기' 없음",
  );
  rec(
    'N-28',
    4,
    "(13단계 M1·M2·M7 — 12단계 검토관 topGap 1·7, O-60) M1 승격 확인 몫: MM756(새 적대 (m) — 35박 의심 + 둘째 막차 놓침) → 12단계 첫 고칠 것(일반 문구 '드러난 박에 …'[19박]) 대신 승격 확인 몫(P)으로 확인한 둘째 꼬리 19박 교대 편집 '꼬리 19박(●) 교대 실패 — 6박 꼬리 못 연결 바퀴를 꼬리 바퀴로 바꾸기(지금 턱 바퀴) — 그러면 19박 꼬리 교대 성공(다시 계산해 확인)'[6박 보기] → 둘째·6, 일반 문구는 다음 줄, 낭독 '고칠 것: …' — 따르면 35박 실패 둘(의심·둘째 막차 놓침) 다 사라짐(첫 실패 45박), M2 꼬리 없음 / M2 Q107(1280×800) → 승격 줄 끝 '(이것만 고치면 29박 의심 한도 도달은 그대로 남음 — 그다음 고칠 것 참고)'(그 줄 하나에만) — 따르면 29박 앞 실패 없음·29박 실패는 의심 하나(밝힌 대로)·9박 래치 새로 받아들여짐·인사 4·47 → 1·0(M4 꼬리대로) / M7 MM4945 → 첫 항목의 반증된 처방('이것만으로는 35박 의심이 … 내려가지 않음 — 계산해 봄')은 다음 줄, 첫 고칠 것 '꼬리 19박(●) 교대 실패 — 2박 조정을 주기 2·위상 0으로 바꾸기(…)'[2박 보기] — 따르면 35박까지 실패 0 / M7 R145 → '꼬리 15박(●) 교대 실패 — 14박 꼬리 부채 옮길 칸을 3레일·5열로 바꾸기(…)'[14박 보기] — 따르면 31박 의심 해소(첫 실패 36박). 처방은 처음부터 브라우저 엔진으로 다시 계산해 대조",
  );
  rec(
    'N-29',
    4,
    "(13단계 M4 — topGap 4, O-59) 계산 처방의 인사 부위 변화 밝힘: Y117(Pixel 7)·YY65(1280×800) 첫 고칠 것 '…2박 못(하품 캠) 연결 작동기를 빨래집게로·바퀴를 턱 바퀴로 바꾸기(지금 머리 경첩·날개 바퀴) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 9박 맏이 날개 캠 연결이 거부됨) (그러면 인사 0회·이른 인사 0회가 됨 — 계산해 봄)'[2박 보기] → 막내·2, 낭독 '고칠 것: …', 인사 꼬리는 그 줄 하나에만 — 따르면 인사 1·24 → 0·0(YY65 2·24 → 0·0, 밝힌 대로) / R185(N-23 사례) 경첩은 그대로·새로 받아들여진 33박 큰 우산이 머리 창을 가려 '(그러면 인사가 0회가 됨 — 계산해 봄)'(K7′ 꼬리 뒤·잔여 예고 앞, 따르면 인사 0회) / YY42(N-24 사례) 빨래집게만 바꾸는 처방엔 인사 꼬리 없음(소음 없음)",
  );
  rec(
    'N-30',
    9,
    "(13단계 M5·M6 — topGap 8d·6, O-63) M5 해법 B + 6박 막내 못 → 머리 경첩 + 8박 둘째 꼬리 못 → 머리 경첩: 110박 인사 패널 13단계 줄 '6박 막내의 못 연결이 머리 경첩에 … — 그 연결을 빼도 9박 인사 래치 연결이 거부됨(계산해 봄)'[6박 보기](표지 없는 '…다른 작동기로' 없음) — 14단계 N6 로 끝에 '(빼면 8박 둘째의 꼬리 못 연결이 새로 받아들여져 머리 경첩을 다시 막음)', N2 로 첫 고칠 것 = 인사 래치 묶음 '9박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 6박 못 연결을 빼기 · 8박 꼬리 못 연결을 빼기 — …'[6박 보기]·'함께 고칠 것(6박 못 연결 빼기와 함께) — 둘째: 8박 꼬리 못 연결을 빼기'[8박 보기] → 둘째·8 — 6박만 빼면 8박 둘째 연결이 받아들여지고 9박 래치는 여전히 거부, 8박만 빼도 거부, 둘 다 빼면 9박 래치 ok·끝까지 성공(인사 1·이른 0) (15단계 V6 — '함께 고칠 것' 줄이 첫 고칠 것 바로 다음·Pixel 7 창 안) / R177 + __game.diagBudget(2) → 15단계 V2 '…그 연결을 빼면 9박 인사 래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함'(명령·'다른 작동기로' 없음 — 기본 예산에선 도달 불가인 방어 경로) / M6 말뭉치에 없던 꼴 — DEP3 '…32박 맏이 날개 부채 옮기기·33박 맏이 날개 부채 옮기기 외 1개도 대상이 없어 거부됨'·DEP4(1280×800) '외 2개 이상도 …'(따르면 NO_SUCH_ACTUATOR·성공), L2_BLOCKED '…39박 날개 교대를 고칠 길이 막힘(계산해 봄)'(원래도 실패)·대조 L2_LOST(1280×800) '…교대를 잃음(계산해 봄)'(원래 성공), FRESH 잔여 예고 freshFailure '(이것만 고치면 45박 퇴장 뒤 부위 큐 실패(꼬리)로 다시 멈춤 — …)'(따르면 예고대로 45박 꼬리), K5_REJECT '…그 연결을 래치로 바꿔도 7박 인사 래치 연결이 거부됨(계산해 봄)'(NO_TOOL)·K5_LOST(1280×800) '…래치로 바꾸면 9박 인사 래치 연결은 받아들여지지만 17박 꼬리 교대를 잃음(계산해 봄)'(따르면 17박 꼬리 교대 실패). 각 사실을 처음부터 브라우저 엔진으로 다시 계산해 대조",
  );
  rec(
    'N-31',
    2,
    "(14단계 N1 — 13단계 검토관 topGap 2, O-72) 인사 래치 연결 자신의 값(작동기·동력원)이 인사 규칙과 맞지 않음: BB10(Pixel 7) 110박 인사 패널 첫 고칠 것 '9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(지금 빨래집게 — 거부됨: 그 작동기에는 이미 신호가 연결돼 있음) — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)'[9박 보기] → 맏이·9·낭독 '고칠 것: …', 13단계의 계산하지 않은 '…2박 막내의 하품 캠 연결이 빨래집게에 … — 그 연결을 다른 작동기로 옮기기(…)'·[2박] 없음 — 따르면 9박 래치 ok·8박 턱 유지·끝까지 성공(인사 1·이른 0), 대조 13단계 명령대로 2박 하품 캠을 날개 회전팔·꼬리 회전팔로 옮기면 8박 턱 교대를 잃어 20박 막차 놓침 / Y187(1280×800) '…동력원을 커튼콜 큐로·작동기를 머리 경첩으로 바꾸기(지금 턱 바퀴·빨래집게 — …) — …'[9박 보기] → 맏이·9, 따르면(= 해법 A) 끝까지 성공",
  );
  rec(
    'N-32',
    3,
    "(14단계 N2 — 13단계 검토관 topGap 1, O-73) 두 편집 묶음: WW13(Pixel 7, 같은 배우 두 실수) 20박 막차 놓침 패널 첫 고칠 것 '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 못 연결 작동기를 빨래집게로 바꾸기(지금 날개 회전팔) · 3박 조정을 주기 4·위상 0으로 바꾸기(지금 주기 2·위상 1) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 4박 맏이 쌍못 연결이 새로 받아들여짐)'[2박 보기] → 막내·2·낭독 '고칠 것: …'(같은 배우 — 함께 고칠 것 줄·[3박] 없음), 13단계 I-g 힌트는 그다음 [7박 보기] — 하나씩만 고치면 8박 턱 교대 실패·둘 다면 성공·4박 쌍못 새로 받아들여짐(꼬리대로)·끝까지 성공(인사 1·이른 0) / YY42 3단계(1280×800, 배우가 다른 꼴) '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 2박 하품 캠 연결을 빼기 · 4박 인사 래치 연결 도구를 쌍못으로 바꾸기(…) — 그러면 39박 날개 교대 성공(다시 계산해 확인)'[2박 보기] → 막내·2 + 다음 줄 '함께 고칠 것(2박 하품 캠 연결 빼기와 함께) — 맏이: …'[4박 보기] → 맏이·4 — 하나씩은 39박 실패(2박만 빼면 12박 래치 NO_TOOL), 둘 다면 끝까지 성공 / (15단계 V6 — O-82) 화면에서 함께 고칠 것 줄이 첫 고칠 것 바로 다음 둘째 줄(class fix partner)·1280×800 창 안·창과 패널 스크롤 0·[N박 보기]·Tab 순서 2 → 4 → 39 / (15단계 보완 — 묶음 몫 Q 96, 검수 2회차) OO37(Pixel 7, 처방 따라하기 D:OO37 — 1회차 Q 80 에서 잃은 묶음) 45박 맏이 막차 놓침 패널 첫 고칠 것 '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 4박 쌍못 연결 바퀴를 날개 바퀴로 바꾸기(지금 턱 바퀴) · 5박 조정을 주기 4·위상 2로 바꾸기(지금 주기 8·위상 5 — 거부됨: 허용 주기: 2·4) — 그러면 39박 날개 교대 성공(다시 계산해 확인)'[4박 보기] → 맏이·4(같은 배우 — 함께 고칠 것 없음) — 하나씩은 39박 실패(바퀴만 고치면 31박 의심 한도), 둘 다면 해법 A(끝까지 성공·인사 1·이른 0)",
  );
  rec(
    'N-33',
    1,
    "(15단계 V2 — 14단계 O-81, 검토관 j5other) J5 받아들여지는 갈래는 계산한 편집만: R177(Pixel 7) 110박 인사 패널 첫 고칠 것 '6박 막내의 못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 연결할 수 없음 — 그 연결을 빼기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)'[6박 보기] → 막내·6·낭독 '고칠 것: …', 14단계 '…빼거나 다른 작동기로' 없음·인사 꼬리 없음 — 따르면 9박 래치 ok·8·15·31박 교대 유지·끝까지 성공(인사 1·이른 0), 대조 14단계 '다른 작동기로'대로 꼬리 부채로 옮기면 35박 의심 한도",
  );
  rec(
    'N-34',
    5,
    "(15단계 V3 — 검토관 14단계 topGap 3·n1sweep, O-79) 래치 연결 예약이 있으면 거부 사유와 무관하게 래치 자신의 값·박: RB(Pixel 7, 필수 박 충돌) '7박 인사 래치 연결을 9박으로 옮기기(지금 7박에서는 거부됨: 7박은 날개 필수 박 — …) — 그러면 9박 인사 래치 연결이 받아들여짐(다시 계산해 확인)'[9박 보기] → 맏이·9 / NSA(1280×800, 없는 작동기) '9박 인사 래치 연결 작동기를 머리 경첩으로 바꾸기(지금 턱 부채 — 거부됨: 설치된 작동기가 없음) — …' / EARLY(Pixel 7, 받아들여졌지만 이른 인사) '9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(지금 턱 바퀴) — 그러면 인사 1회·이른 인사 0회가 됨(다시 계산해 확인)' — 셋 다 14단계 일반 문구 '맏이가 퇴장 전 빈 박에 ‘설치 → 인사 래치’를 …' 없음, 따르면 래치 받아들여짐·교대 유지·끝까지 성공(인사 1·이른 0) / NOLEGAL(6박 막내가 래치 — NO_TOOL) 명령 없는 사실 '6박 인사 래치 연결은 같은 배우의 다른 빈 박으로 옮겨도 받아들여지지 않음(계산해 봄) (인사 래치는 맏이 작업대 도구)' — 4·7·9·12박으로 옮겨도 거부(사실대로) / V_4 묶음(1280×800) '9박 인사 래치 연결 거부 — 두 곳을 함께 고치기: 7박 하품 캠 연결을 빼기 · 9박 인사 래치 연결 동력원을 커튼콜 큐로 바꾸기(…) — …'[7박 보기] → 막내·7 + 바로 다음 '함께 고칠 것(…) — 맏이: …'[9박 보기](V6 창 안·Tab 순서) — 7박만 빼면 이른 인사로 110박 실패·값만 바꾸면 거부, 둘 다면 끝까지 성공",
  );
  rec(
    'N-35',
    2,
    "(15단계 V4 — 검토관 14단계 topGap 4a, o2probe) 설치 빠뜨림: O2_10(Pixel 7) 20박 막차 놓침 패널 첫 고칠 것 '턱 8박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 막내가 빨래집게를 2레일·1열에 설치(그 박 빈 칸에 넣기) · 2박 하품 캠 연결 작동기를 빨래집게로 바꾸기(지금 날개 회전팔) — 그러면 8박 턱 교대 성공(다시 계산해 확인) (그러면 4박 맏이 쌍못 연결이 새로 받아들여짐)'[1박 보기] → 막내·1(같은 배우 — 함께 고칠 것 줄 없음), 원인 줄 끝 '· 턱 창 안에 설치된 장치 없음(막내 작업대의 빨래집게·턱 부채 설치 예약 없음)'(8박 시작 상태 — 두 장치가 작업대에 남고 무대·계획에 없음·장치 IoU 0/0), 14단계 줄은 그다음 — 설치만·연결만은 8박 실패, 둘 다면 끝까지 성공(4박 쌍못 받아들여짐 — 꼬리대로) / O2_4(1280×800 — 1회차 Q 80 에서는 묶음 없이 사실만, 15단계 보완 Q 96(필요 Q 82)에서 묶음) 첫 고칠 것 '날개 39박(●) 교대 실패 — 두 곳을 함께 고치기: 1박에 맏이가 날개 회전팔을 1레일·2열에 설치(그 박 빈 칸에 넣기) · 4박 쌍못 연결 작동기를 날개 회전팔로·바퀴를 날개 바퀴로 바꾸기(지금 머리 경첩·턱 바퀴) — … (그러면 9박 맏이 인사 래치 연결이 새로 받아들여짐) (그러면 인사 1회·이른 인사 0회가 됨 — 계산해 봄)'[1박 보기] → 맏이·1, 14단계 줄은 그다음, 원인 줄 끝 '· 날개 창 안에 설치된 장치 없음(맏이 작업대의 날개 회전팔·날개 부채·큰 우산 설치 예약 없음)'(39박 시작 상태로 사실대로) — 설치만·연결만은 39박 실패(연결만은 NO_SUCH_ACTUATOR), 둘 다면 9박 래치 받아들여짐·끝까지 성공(인사 1·이른 0 — 원래 2·24)",
  );
  rec(
    'N-36',
    2,
    "(15단계 V5 — O-83, 검토관 14단계 topGap 5) 힌트가 교대를 잃게 하지 않기: OO44 3단계(1280×800) 44박 턱 퇴장 뒤 큐 패널 첫 고칠 것 '턱 장치는 … — 24박 조정을 빼면 39박 날개 교대를 잃음(계산해 봄) — 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게) (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — 26박 앞 장치 행동들을 함께 확인)'[24박 보기] → 둘째·24·낭독, 14단계 '24박 조정을 빼거나 …(… · 그 전 값 주기 4·위상 0)' 없음 — 24박을 빼면(또는 그 전 값 4·0 이면) 39박 날개 교대 실패·원래 성공(사실대로) / W2_2 2단계(Pixel 7) — 15단계 보완(되살리기 묶음, 검수 2회차): 첫 고칠 것 '턱 장치는 … — 두 곳을 함께 고치기: 4박 쌍못 연결 바퀴를 턱 바퀴로 바꾸기(지금 날개 바퀴) · 33박 조정을 빼기 — 그러면 39박 날개 교대 성공 · 44박까지 실패 없음(다시 계산해 확인)'[4박 보기] → 맏이·4·낭독, V5 사실 단서 '…33박 조정을 빼면 39박 날개 교대를 잃음(계산해 봄) — …'는 그다음 고칠 것 [33박 보기] → 맏이·33 — 빼면 39박 실패(사실대로), 묶음대로면 39박 교대·44박까지 실패 0·끝까지 성공(인사 1·이른 0), 빼기만 45박 막차 놓침·바꾸기만 44박 턱 큐",
  );
}

/**
 * 리허설 2 화면판(4단계):
 *  N-7  소개 카드 둘째 문장에 진입 방향(막내 자리 3레일·2열 → 대각선 → 통로 2레일·3열) — Pixel 7·Galaxy S9+ 에서 스크롤 없이 보이는가
 *  D3-UI-3 이동 예약 미리보기의 노출 예상 = 그 박을 실제 진행한 엔진 판정(재감사 R6: 박 끝 자세가 아니라 네 서브포즈 최대값)
 *  L-10 (O-7) 미리보기 꼬리표가 있는 동안 겹침 이름표 '관객 스크린' 숨김(세로·휴대폰 가로)
 *  D6-9 (O-1) reh2-twice 실패 패널 원인 줄 [4박 보기] → 막내 선택
 */
async function scenarioReh2() {
  console.log('\n[리허설 2] 소개 카드 진입 방향·미리보기 노출 예상·O-1·O-7');
  // N-7
  const briefRows = [];
  for (const spec of [PIXEL7, { device: 'Galaxy S9+' }]) {
    const { ctx, page } = await openPage(spec, `brief-${spec.device}`);
    try {
      await fresh(page);
      await page.tap('[data-testid=stage-rehearsal2]');
      await page.waitForSelector('[data-testid=briefing]');
      await settle(page);
      const b = await g(page, () => {
        const card = document.querySelector('[data-testid=briefing]');
        const lis = [...card.querySelectorAll('.briefing-list li')];
        const li = lis[1];
        const r = li?.getBoundingClientRect();
        const de = document.documentElement;
        return {
          h2: card.querySelector('h2')?.textContent ?? '',
          n: lis.length,
          text: li?.textContent ?? '',
          inView: !!r && r.top >= 0 && r.bottom <= innerHeight,
          rect: r ? [Math.round(r.top), Math.round(r.bottom)] : null,
          innerH: innerHeight,
          hscroll: Math.max(de.scrollWidth, document.body.scrollWidth) > innerWidth,
          level: window.__game.levelId(),
        };
      });
      if (spec === PIXEL7) await shot(page, '24-N7-리허설2-소개-진입방향-pixel7', "리허설 2 소개 카드: 둘째 문장 '막내 자리(3레일·2열)에서 곧장 대각선으로 통로(2레일·3열)에 들어가라'");
      const ok = b.level === 'rehearsal2' && /대각선/.test(b.text) && /3레일·2열/.test(b.text) && /2레일·3열/.test(b.text) && b.inView && !b.hscroll;
      briefRows.push({ spec, ok, b });
    } catch (e) {
      briefRows.push({ spec, ok: false, b: null, err: String(e.message).split('\n')[0] });
    } finally {
      await closePage(ctx, page);
    }
  }
  record(
    'N-7',
    "리허설 2 소개 카드에 진입 방향 안내('대각선', '3레일·2열' → '2레일·3열')",
    briefRows.map((r) => envLabel(r.spec)).join(' / '),
    briefRows.every((r) => r.ok) ? 'PASS' : 'FAIL',
    briefRows
      .map((r) =>
        r.b
          ? `${r.spec.device}: 「${r.b.h2}」 ${r.b.n}문장 중 둘째 「${r.b.text}」 — 화면 안 ${r.b.inView}(${r.b.rect?.join('~')}/${r.b.innerH}px, 스크롤 없이), 가로 스크롤 ${r.b.hscroll ? '있음' : '없음'}`
          : `${r.spec.device}: 예외 ${r.err}`,
      )
      .join(' / '),
  );

  // D3-UI-3 · L-10 · D6-9
  const env = envLabel(PIXEL7);
  const ghostRows = [];
  for (const spec of [PIXEL7, { device: 'Pixel 7 landscape' }]) {
    const { ctx, page } = await openPage(spec, `reh2-${spec.device}`);
    try {
      await fresh(page);
      await g(page, () => window.__game.load('rehearsal2'));
      await settle(page);
      const prevRows = [];
      for (const beat of spec === PIXEL7 ? [4, 6] : [4]) {
        await g(
          page,
          (b) => {
            window.__game.setPlan({ levelId: 'rehearsal2', entries: [] });
            window.__game.select('maknae');
            window.__game.planBeat(b);
          },
          beat,
        );
        await settle(page);
        const titleVis = () =>
          g(page, () => {
            const sp = document.querySelector('.screen-panel');
            const t = sp?.querySelector(':scope > .panel-title');
            return { ghost: sp?.getAttribute('data-ghost') ?? null, title: t ? getComputedStyle(t).display !== 'none' : null, mode: window.__game.ui().mode };
          });
        const before = await titleVis();
        await tapTarget(page, { kind: 'cell', cell: { r: 1, c: 2 } });
        await waitGame(page, (b) => (window.__game.plan()?.entries ?? []).some((e) => e.beat === b && e.actor === 'maknae' && e.action.type === 'move'), beat);
        await settle(page);
        const line = await g(page, () => document.querySelector('[data-testid=preview-line]')?.textContent?.trim() ?? '');
        const after = await titleVis();
        if (spec === PIXEL7 && beat === 4) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await shot(page, '26-D3-리허설2-미리보기-노출예상-4박-pixel7', "리허설 2: 4박(날개 쉬는 박)에 막내를 통로로 예약하면 판정 줄 맨 앞 '미리보기 4박 끝: ◉ +10 노출 예상(막내) · … · 노출 최대 37%' — 진행 결과와 같은 값, 경고가 휴대폰 폭 안에 보임(O-8 해결)");
        }
        const eng = await g(page, (b) => {
          window.__game.goto(b);
          const r = window.__game.report(b);
          window.__game.goto(0);
          return { maxExp: r.maxExposure, exp: r.exposureAdded, err: r.errorAdded };
        }, beat);
        const m = line.match(/노출 최대 (\d+)%/);
        const shownPct = m ? Number(m[1]) : null;
        const ok =
          shownPct === Math.round(eng.maxExp * 100) &&
          (eng.exp > 0 ? new RegExp(`◉ \\+${eng.exp} 노출 예상\\(막내\\)`).test(line) : !/◉/.test(line)) &&
          (eng.err > 0 ? /△ \+4 오차 예상/.test(line) : !/오차 예상/.test(line));
        prevRows.push({ beat, line, eng, ok, before, after });
      }
      ghostRows.push({ spec, prevRows });
      if (spec === PIXEL7) {
        record(
          'D3-UI-3',
          '이동 예약 미리보기의 노출 예상 = 그 박을 진행한 엔진 판정(리허설 2 통로 진입 4박·6박)',
          env,
          prevRows.length === 2 && prevRows.every((r) => r.ok) && prevRows[0].eng.exp === 10 && prevRows[1].eng.exp === 0 ? 'PASS' : 'FAIL',
          prevRows.map((r) => `${r.beat}박 막내 → 2레일·3열: 미리보기 「${r.line}」 / 진행 결과 노출 ${r.eng.maxExp.toFixed(3)}·+${r.eng.exp}·오차 +${r.eng.err}`).join(' / '),
        );
        // D6-9 (O-1): reh2-twice 실패 패널 → 원인 줄 [4박 보기] → 막내 선택
        await g(page, () => {
          window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'reh2-twice').plan);
          window.__game.select(null);
        });
        await page.evaluate(() => window.scrollTo(0, 0));
        await settle(page);
        await page.tap('[data-testid=btn-play]');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 30000 });
        await settle(page);
        const fp = await readFailPanel(page);
        const cause4 = fp.diag.find((d) => d.kind === '원인' && d.go === 'diag-go-4');
        let ui = null;
        if (cause4) {
          await page.locator('[data-testid=diag-go-4]').first().tap();
          await settle(page);
          ui = await g(page, () => window.__game.ui());
        }
        record(
          'D6-9',
          '(O-1) 리허설 2 실패 패널 노출 원인 줄 [4박 보기] → 드러난 배우(막내) 선택',
          env,
          cause4 && /막내/.test(cause4.text) && ui?.selectedActor === 'maknae' && ui?.planBeat === 4 ? 'PASS' : 'FAIL',
          `reh2-twice ${fp.beat}박 멈춤; ${diagStr(fp)}; [4박 보기] → 선택 ${ui?.selectedActor ?? '-'} · 계획 박 ${ui?.planBeat ?? '-'}`,
        );
      }
    } catch (e) {
      record(spec === PIXEL7 ? 'D3-UI-3' : 'L-10', `리허설 2 화면판 예외(${spec.device})`, envLabel(spec), 'FAIL', String(e.message).split('\n')[0]);
    } finally {
      await closePage(ctx, page);
    }
  }
  // L-11 (O-8): 미리보기 줄의 핵심 경고('노출 최대 N%'·'◉ +10 노출 예상')가 스크롤 없이 판정 줄의 보이는 칸 안에 있는가.
  //   판정 줄은 가로로 넘치면 스크롤된다(overflow auto) — 글자는 있지만 화면 밖이면 WARN(판정·조작과 무관, 스크린 그림자로는 보임)
  const visRows = [];
  for (const spec of [PIXEL7, { device: 'Galaxy S9+' }, LAYOUTS.find((l) => l.id === 'L-4'), { device: 'Pixel 7 landscape' }, { device: 'iPad (gen 7)' }]) {
    const { ctx, page } = await openPage(spec, `prevvis-${spec.device ?? 'custom'}`);
    try {
      await fresh(page);
      await g(page, () => window.__game.load('rehearsal2'));
      await g(page, () => {
        window.__game.setPlan({ levelId: 'rehearsal2', entries: [] });
        window.__game.select('maknae');
        window.__game.planBeat(4);
      });
      await settle(page);
      await tapTarget(page, { kind: 'cell', cell: { r: 1, c: 2 } });
      await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 4 && e.action.type === 'move'));
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page);
      const m = await g(page, () => {
        const host = document.querySelector('[data-testid=judge-line]');
        const hb = host.getBoundingClientRect();
        const find = (needle) => {
          const w = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
          let n;
          while ((n = w.nextNode())) {
            const i = n.textContent.indexOf(needle);
            if (i < 0) continue;
            const r = document.createRange();
            r.setStart(n, i);
            r.setEnd(n, i + needle.length);
            const b = r.getBoundingClientRect();
            return { l: Math.round(b.left), r: Math.round(b.right), vis: b.left >= hb.left - 1 && b.right <= Math.min(hb.right, innerWidth) + 1 };
          }
          return null;
        };
        const pv = host.querySelector('[data-testid=judge-preview]');
        return {
          exp: find('노출 최대'),
          warn: find('◉ +10 노출 예상(막내)'),
          box: [Math.round(hb.left), Math.round(hb.right)],
          sw: host.scrollWidth,
          cw: host.clientWidth,
          mode: window.__game.ui().mode,
          preview: pv ? pv.textContent.trim().replace(/\s+/g, ' ') : null,
          previewBold: pv ? [...pv.querySelectorAll('.j-warn, strong, b')].map((x) => x.textContent.trim()).join(' | ') : '',
        };
      });
      visRows.push({ spec, m });
    } catch (e) {
      visRows.push({ spec, m: null, err: String(e.message).split('\n')[0] });
    } finally {
      await closePage(ctx, page);
    }
  }
  // 5단계(UX 수정): 경고를 미리보기 항목 맨 앞에 둠 → 휴대폰 4기종에서도 '◉ +10 노출 예상(막내)' 전체가 판정 줄 보이는 칸 안이어야 PASS(밖이면 FAIL).
  //   '노출 최대 37%' 는 좁은 폭에서 밖일 수 있음(UX 가 받아들인 절충 — 관측만 적음)
  const PREVIEW_WANT = /미리보기 4박 끝: ◉ \+10 노출 예상\(막내\) · 윤곽 IoU 최소 0\.99 · 노출 최대 37%/;
  const bad = visRows.filter((r) => !r.m || !r.m.warn?.vis || !r.m.preview || !PREVIEW_WANT.test(r.m.preview));
  record(
    'L-11',
    "(O-8) 미리보기 항목 맨 앞 '◉ +10 노출 예상(막내)' 이 스크롤 없이 판정 줄 안에 보이는가(리허설 2, 4박 통로 예약 직후) — 휴대폰 4기종 + iPad 세로",
    visRows.map((r) => envLabel(r.spec)).join(' / '),
    bad.length ? 'FAIL' : 'PASS',
    visRows
      .map((r) =>
        r.m
          ? `${r.spec.device ?? '360×740'}(${r.m.mode}): 판정 줄 보이는 칸 x ${r.m.box[0]}~${r.m.box[1]}(내용 ${r.m.sw}/${r.m.cw}px), '◉ +10 노출 예상(막내)' x ${r.m.warn?.l}~${r.m.warn?.r} ${r.m.warn?.vis ? '보임' : '밖(가로 스크롤해야 보임)'}, '노출 최대' x ${r.m.exp?.l}~${r.m.exp?.r} ${r.m.exp?.vis ? '보임' : '밖'}`
          : `${r.spec.device ?? '360×740'}: 예외 ${r.err}`,
      )
      .join(' / ') + (visRows[0]?.m ? `; judge-preview 「${visRows[0].m.preview}」(강조 「${visRows[0].m.previewBold}」)` : ''),
  );

  const gAll = ghostRows.flatMap((r) => r.prevRows.map((p) => ({ dev: r.spec.device, ...p })));
  record(
    'L-10',
    "(O-7) 미리보기 꼬리표가 있는 동안 겹침 이름표 '관객 스크린' 숨김 — 세로(narrow)·휴대폰 가로(land)",
    ghostRows.map((r) => envLabel(r.spec)).join(' / '),
    gAll.length >= 2 && gAll.every((p) => p.before.ghost === '0' && p.before.title === true && p.after.ghost === '1' && p.after.title === false) ? 'PASS' : 'FAIL',
    gAll.map((p) => `${p.dev} ${p.beat}박(${p.after.mode}): 예약 전 data-ghost=${p.before.ghost}·이름표 ${p.before.title ? '보임' : '숨김'} → 예약 뒤 data-ghost=${p.after.ghost}·이름표 ${p.after.title ? '보임' : '숨김'}`).join(' / '),
  );
}

/** D3·D4 화면판: 서서 달리기 노출 표시 / 날개 아래 걷기, 브라우저 엔진으로 저장 해법 전부 재판정 */
async function scenarioJudge() {
  console.log('\n[D3·D4] 노출 표시·브라우저 재판정 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'judge');
  try {
    await fresh(page);
    // D4: 각 레벨의 저장 해법(통과·대조군)을 브라우저(V8/Chromium)의 같은 엔진으로 끝까지 판정
    const rows = [];
    for (const lv of ['rehearsal1', 'rehearsal2', 'main']) {
      await g(page, (lv) => window.__game.load(lv), lv);
      const r = await g(page, () =>
        window.__game.solutions().map((s) => {
          window.__game.setPlan(s.plan);
          const o = window.__game.outcome();
          return { id: s.id, expect: s.expect, success: o.success, reasons: [...new Set(o.failures.map((f) => f.reason))].join(','), susp: o.suspicionFinal, bow: o.bowCount, exits: o.exitBeats };
        }),
      );
      rows.push(...r);
    }
    const mism = rows.filter((r) => (r.expect === 'pass') !== r.success);
    const a = rows.find((r) => r.id === 'main-A');
    const b = rows.find((r) => r.id === 'main-B');
    const wp = rows.find((r) => r.id === 'main-wrong-phase');
    const nl = rows.find((r) => r.id === 'main-no-latch');
    // 4단계 규칙(R-7.4b 잠금 전 확장·R-12.6 연결 장치 마스크)이 정한 의심 값 — Node(vitest D4·verify)와 같아야 함
    const SUSP_WANT = { 'main-A': 8, 'main-B': 12, 'main-double-yawn': 116, 'main-wrong-phase': 208, 'main-early-double-yawn': 28, 'main-flap-wing': 56 };
    const suspBad = Object.entries(SUSP_WANT).filter(([id, v]) => rows.find((r) => r.id === id)?.susp !== v);
    const suspStr = Object.keys(SUSP_WANT)
      .map((id) => {
        const r = rows.find((x) => x.id === id);
        return `${id.replace('main-', '')} ${r ? `${r.success ? '성공' : `실패(${r.reasons})`} 의심 ${r.susp}` : '없음'}`;
      })
      .join(' · ');
    record(
      'D4-UI-1',
      '브라우저 엔진으로 저장 해법 전부 재판정(통과/실패 기대, 4단계 의심 값)',
      env,
      mism.length === 0 && rows.length === 22 && suspBad.length === 0 ? 'PASS' : 'FAIL',
      `해법 ${rows.length}개(기대 22) 중 기대 불일치 ${mism.length}${mism.length ? ` [${mism.map((m) => m.id).join(', ')}]` : ''}; 의심 ${suspStr}${suspBad.length ? ` — 기대와 다름: ${suspBad.map(([id, v]) => `${id} 기대 ${v}`).join(', ')}` : ''}; ` +
        `main-A 인사 ${a?.bow} 퇴장 ${Object.values(a?.exits ?? {}).join('/')}; main-B 성공 ${b?.success} 인사 ${b?.bow} 퇴장 ${Object.values(b?.exits ?? {}).join('/')}; 잘못된 위상 ${wp?.success ? '성공' : '실패'}(${wp?.reasons}); 래치 미설치 ${nl?.success ? '성공' : '실패'}(${nl?.reasons}, 인사 ${nl?.bow})`,
    );

    // D3: 같은 배우를 곧바로 세우기(main-run-straight 9박) — 노출 표시
    await g(page, () => window.__game.load('main'));
    await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-run-straight').plan));
    await g(page, () => window.__game.goto(8));
    if ((await page.getAttribute('[data-testid=btn-guides]', 'aria-pressed')) !== 'true') await page.tap('[data-testid=btn-guides]');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.tap('[data-testid=btn-step]');
    await waitGame(page, () => window.__game.beat() === 9);
    await sleep(400); // 한 박 애니메이션(70ms×4) 뒤 정지 장면
    const r9 = await g(page, () => window.__game.report(9));
    const j9 = await g(page, () => document.querySelector('[data-testid=judge-line]')?.textContent ?? '');
    const gauge9 = await g(page, () => document.querySelector('[data-testid=gauge]')?.textContent ?? '');
    const tl9 = await g(page, () => document.querySelector('[data-testid=tl-head-9]')?.textContent ?? '');
    // 노출이 가장 큰 서브포즈를 세부 자세로 보기(타임라인 머리 칸 탭 = 그 박 보기)
    await page.tap('[data-testid=tl-head-9]').catch(() => {});
    await settle(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, '18-D3-곧바로세우기-9박-노출-pixel7', '곧바로 세우기(main-run-straight) 9박: 막내 머리·어깨가 용 밖으로 돌출(노출 51%), 의심 +10 → 18, 실패는 아님');
    const qExp = r9.subposes.map((s) => Math.max(0, ...Object.values(s.exposure ?? {}).map(Number).filter((x) => !Number.isNaN(x))));
    const o9 = await g(page, () => window.__game.outcome());
    record(
      'D3-UI-1',
      '곧바로 세우기: 돌출 표시·의심 증가, 즉사 아님',
      env,
      r9.exposureAdded === 10 && r9.maxExposure > 0.1 && /노출 최대/.test(j9) && /\+10/.test(j9) && o9.success ? 'PASS' : 'FAIL',
      `9박 최대 노출 ${r9.maxExposure.toFixed(3)} (서브포즈별 ${qExp.map((x) => x.toFixed(3)).join('/')}), 의심 +${r9.exposureAdded} → ${r9.suspicionAfter}; 판정 줄 「${j9.replace(/\s+/g, ' ').trim().slice(0, 90)}」; 게이지 "${gauge9.trim()}"; 타임라인 머리 "${tl9.trim()}"; 끝까지 성공 ${o9.success}(의심 ${o9.suspicionFinal})`,
    );
    // 대조: main-A 날개 아래 걷기 10·11박
    await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-A').plan));
    const w = await g(page, () => [10, 11, 26, 27, 42, 43].map((n) => ({ n, e: window.__game.report(n).maxExposure, add: window.__game.report(n).exposureAdded })));
    record(
      'D3-UI-2',
      '날개 아래 걷기(main-A 퇴장 박): 가려짐',
      env,
      w.every((x) => x.e <= 0.1 && x.add === 0) ? 'PASS' : 'FAIL',
      w.map((x) => `${x.n}박 ${x.e.toFixed(3)}`).join(' · ') + ' (기준 0.10 이하, 의심 증가 0)',
    );
  } catch (e) {
    record('D3-UI-x', 'D3·D4 화면판 진행 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

/** D5 화면판: 되감기·새로고침 계속하기·배속·잠금 */
async function scenarioD5() {
  console.log('\n[D5] 되감기·저장·배속·잠금 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'D5');
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-A').plan));
    await settle(page);
    const H = [await stateHash(page)];
    for (let k = 1; k <= 8; k++) {
      await page.tap('[data-testid=btn-step]');
      await waitGame(page, (k) => window.__game.beat() === k, k);
      H.push(await stateHash(page));
    }
    const rep8 = await g(page, () => window.__game.report(8));
    // (1) 직전 박 되감기 → 다시 8박
    await page.tap('[data-testid=btn-rewind]');
    await waitGame(page, () => window.__game.beat() === 7);
    const h7 = await stateHash(page);
    await page.tap('[data-testid=btn-step]');
    await waitGame(page, () => window.__game.beat() === 8);
    const h8 = await stateHash(page);
    const rep8b = await g(page, () => window.__game.report(8));
    record(
      'D5-UI-1',
      "8박 진행 → '되감기' 1박 → 다시 8박",
      env,
      h7 === H[7] && h8 === H[8] && hashOf(rep8) === hashOf(rep8b) ? 'PASS' : 'FAIL',
      `8박 해시 ${H[8]} → 되감은 7박 ${h7 === H[7] ? '같음' : '다름'} → 다시 8박 ${h8} (${h8 === H[8] ? '같음' : '다름'}); 8박 보고서(교대·의심 ${rep8.suspicionAfter}) ${hashOf(rep8) === hashOf(rep8b) ? '같음' : '다름'}`,
    );
    // (2) 0박까지 되감고 다시 8박
    let mism = 0;
    for (let k = 7; k >= 0; k--) {
      await page.tap('[data-testid=btn-rewind]');
      await waitGame(page, (k) => window.__game.beat() === k, k);
      if ((await stateHash(page)) !== H[k]) mism++;
    }
    for (let k = 1; k <= 8; k++) {
      await page.tap('[data-testid=btn-step]');
      await waitGame(page, (k) => window.__game.beat() === k, k);
      if ((await stateHash(page)) !== H[k]) mism++;
    }
    record('D5-UI-2', '0박까지 되감고 다시 8박(상태 해시 17개 비교)', env, mism === 0 ? 'PASS' : 'FAIL', `불일치 ${mism}/17 (0~8박 해시 ${H.slice(0, 3).join(', ')}…)`);

    // (3) 배속 4 저장 → 새로고침 → '계속하기'
    await page.tap('[data-testid=btn-speed-4]');
    await waitGame(page, () => window.__game.ui().speed === 4);
    const planBefore = await planStr(page);
    await sleep(400);
    await page.reload();
    await page.waitForSelector('[data-testid=title]');
    const contText = (await page.locator('[data-testid=btn-continue]').textContent()) ?? '';
    await page.tap('[data-testid=btn-continue]');
    await waitGame(page, () => window.__game.beat() === 8, null, 15000);
    // 훅 load 로 들어온 무대는 소개 카드를 아직 안 본 상태 → 첫 '계속하기'에서 한 번 뜬다(앱 규칙). 닫고 진행.
    const briefing = (await page.locator('[data-testid=briefing]').count()) > 0;
    if (briefing) await page.tap('[data-testid=btn-briefing-start]');
    const hr = await stateHash(page);
    const planAfter = await planStr(page);
    const spAfter = await g(page, () => window.__game.ui().speed);
    record(
      'D5-UI-3',
      "새로고침 → '계속하기' → 같은 상태",
      env,
      hr === H[8] && planAfter === planBefore && spAfter === 4 && /8박/.test(contText) ? 'PASS' : 'FAIL',
      `버튼 "${contText.replace(/\s+/g, ' ').trim()}" → 레벨 ${await g(page, () => window.__game.levelId())} ${await g(page, () => window.__game.beat())}박, 해시 ${hr === H[8] ? '같음' : '다름'}, 계획 ${planAfter === planBefore ? '같음' : '다름'}, 배속 ${spAfter}×${briefing ? ' (첫 정식 진입이라 소개 카드 1회 표시 → 닫음)' : ''}`,
    );

    // (4) 배속 재생과 한 번에 계산한 결과 비교(다른 페이지·다른 세션)
    await g(page, () => window.__game.goto(110));
    const hGoto = await stateHash(page);
    record(
      'D5-UI-4',
      '배속: 4× 연속 재생 최종 상태 = 한 번에 계산한 최종 상태',
      env,
      mainAFinalHash !== null && hGoto === mainAFinalHash ? 'PASS' : mainAFinalHash === null ? 'WARN' : 'FAIL',
      mainAFinalHash === null ? `비교 대상(D1-UI 4× 재생) 없음, goto(110) 해시 ${hGoto}` : `4× 재생(별도 페이지) ${mainAFinalHash} / goto(110) ${hGoto}`,
    );

    // (5) 마지막 퇴장(43박) 뒤 잠금
    await g(page, () => window.__game.goto(42));
    const l42 = await g(page, () => window.__game.state().locked);
    await g(page, () => window.__game.goto(46));
    await settle(page);
    const st = await g(page, () => window.__game.state());
    const p0 = await planStr(page);
    const hintIdle = await g(page, () => document.querySelector('[data-testid=action-panel]')?.textContent ?? '');
    await page.tap('[data-testid=portrait-mat]');
    await settle(page);
    const panelTxt = await g(page, () => document.querySelector('[data-testid=action-panel]')?.textContent ?? '');
    await shot(page, '11-D5-잠금-46박-pixel7', '43박 마지막 퇴장 뒤: 맏이를 골라도 "🔒 무대 입력 잠김", 관람 속도만 바꿀 수 있음');
    await page.tap('[data-testid=btn-ap-close]').catch(() => {});
    await settle(page);
    // 무대 뒤 칸 탭 → 잠김 알림, 계획 그대로
    await tapTarget(page, { kind: 'cell', cell: { r: 1, c: 1 } }).catch(() => {});
    await sleep(150);
    const toastTxt = await g(page, () => document.getElementById('toast')?.textContent ?? '');
    const p1 = await planStr(page);
    // 계획 데이터로 직접 넣어도 엔진이 LOCKED 로 거부(예고)
    const iss = await g(page, () => window.__game.schedule(60, 'mat', { type: 'move', path: [{ r: 1, c: 1 }], gait: 'walk' }));
    await g(page, () => window.__game.schedule(60, 'mat', null));
    const p2 = await planStr(page);
    const lockOk =
      l42 === false && st.locked === true && st.lastExitBeat === 43 && /잠김/.test(hintIdle) && /잠김/.test(panelTxt) && p1 === p0 && p2 === p0 && iss.some((i) => i.reason === 'LOCKED');
    record(
      'D5-UI-5',
      '마지막 퇴장 뒤 계획 조작 불가(잠금 표시)',
      env,
      lockOk ? 'PASS' : 'FAIL',
      `42박 잠김 ${l42} / 46박 잠김 ${st.locked}(lastExitBeat ${st.lastExitBeat}); 행동 칸 "${hintIdle.trim().slice(0, 40)}"; 맏이 선택 시 "${panelTxt.match(/🔒[^]*?잠김[^—]*/)?.[0]?.trim() ?? panelTxt.trim().slice(0, 40)}"; 칸 탭 알림 "${toastTxt}"; 계획 변화 ${p1 === p0 ? '없음' : '있음'}; 훅 예약 60박 → ${iss.map((i) => i.reason).join(',') || '문제 없음'}`,
    );
  } catch (e) {
    record('D5-UI-x', 'D5 화면판 진행 중 예외', env, 'FAIL', String(e.message).split('\n')[0]);
  } finally {
    await closePage(ctx, page);
  }
}

/**
 * N-37 (독립 검수 수정 RV2 — D5 '마지막 퇴장 뒤 조작 불가', 검수 lock.py): 종합 무대 해법 A 를 43박(맏이 퇴장 — 잠김)까지 두고 Pixel 7 실제 터치로
 *  (1) 맏이 초상 → '이전 박 계획'(◀) → 43박: 행동 바가 읽기 전용(🔒 잠금 이유·'예약(읽기 전용)'·삭제 버튼·분류 버튼 없음), 삭제를 눌러 보려 해도 계획·커서 그대로
 *      (15단계 빌드: 삭제 버튼이 떠 누르면 42박으로 되감기고 43박 퇴장 예약이 사라짐 — FAIL),
 *  (2) 같은 잠긴 커서에서 다른 편집 경로: 키보드(Esc·3·→·Enter), 무대 뒤 칸 탭(잠김 알림), 장치(집게) 끌어 놓기, 타임라인 지난 박 칸(맏이 40박) — 계획·커서 그대로·후보 0,
 *  (3) 행동 바의 '↺ 42박으로 복원…' → 복원 창(기본 42박) → 복원 → 잠김 풀림 → 맏이 43박 예약 삭제가 다시 됨(계획 바뀜·커서 42),
 *  (4) 실패 뒤 복원: 대조군 main-double-yawn 45박 → '한 박' → 46박 실패 패널(잠긴 커서) → '↺ 리허설 복원…' → 기본값이 잠기기 전 박(42) → 복원 → 맏이 43박 예약 삭제 가능.
 *  스크린샷 95(잠금 중 지난 43박 읽기 전용 행동 바).
 */
async function scenarioLockN37() {
  console.log('\n[N-37] 마지막 퇴장 뒤 잠금 — 지난 박 읽기 전용·복원 뒤 편집 (Pixel 7)');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'n37');
  const snap = () =>
    g(page, () => ({
      beat: window.__game.beat(),
      planBeat: window.__game.ui().planBeat,
      sel: window.__game.ui().selectedActor,
      locked: window.__game.state().locked,
      exit43: window.__game.plan().entries.some((e) => e.beat === 43 && e.actor === 'mat'),
      plan: JSON.stringify(window.__game.plan()),
      del: document.querySelector('[data-testid=btn-delete-entry]')?.getAttribute('aria-label') ?? null,
      lockReason: document.querySelector('[data-testid=lock-reason]')?.textContent?.trim() ?? null,
      entry: document.querySelector('[data-testid=entry-line]')?.textContent?.trim() ?? '',
      cats: document.querySelectorAll('[data-testid=action-panel] [data-testid^=cat-]').length,
      targets: (window.__game.targets() ?? []).length,
    }));
  const tryTap = async (sel, timeout = 1500) => {
    try {
      await page.locator(sel).first().tap({ timeout });
      return true;
    } catch {
      return false;
    }
  };
  const toastNow = () => g(page, () => document.getElementById('toast')?.textContent ?? '');
  const notes = [];
  let ok = true;
  const check = (cond, msg) => {
    if (!cond) {
      ok = false;
      notes.push(`✕ ${msg}`);
    }
  };
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    await g(page, () => {
      window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-A').plan);
      window.__game.goto(43);
    });
    await settle(page);
    const p0 = await planStr(page);
    // (1) 검수 lock.py 경로
    await page.tap('[data-testid=portrait-mat]');
    await settle(page);
    const s0 = await snap();
    await page.tap('[data-testid=btn-planbeat-prev]');
    await settle(page);
    const s1 = await snap();
    await shot(page, '95-N37-잠금-지난43박-읽기전용-pixel7', "해법 A 43박(맏이 퇴장 — 잠김)에서 맏이 '이전 박 계획' → 43박: 🔒 잠금 이유·'예약(읽기 전용)'·삭제 버튼 없음·'↺ 42박으로 복원…'");
    const delTapped = await tryTap('[data-testid=btn-delete-entry]');
    await settle(page);
    const s2 = await snap();
    notes.push(`(1) 43박 초상 → 계획 박 ${s0.planBeat} → ◀ ${s1.planBeat}: 삭제 버튼 ${s1.del ?? '없음'}, 분류 ${s1.cats}개, 예약 줄 「${s1.entry}」, 잠금 「${s1.lockReason ?? '없음'}」; 삭제 탭 ${delTapped ? '됨' : '못 함'} → ${s2.beat}박·잠김 ${s2.locked}·43박 퇴장 ${s2.exit43 ? '있음' : '없음'}·계획 ${s2.plan === p0 ? '같음' : '바뀜'}`);
    check(s0.locked && s0.exit43 && s0.planBeat === 44, '43박 잠김·퇴장 예약·계획 박 44');
    check(s1.planBeat === 43 && s1.del === null && s1.cats === 0 && s1.targets === 0, '지난 43박 읽기 전용(삭제·분류·후보 없음)');
    check(/43박 마지막 퇴장 뒤/.test(s1.lockReason ?? '') && /읽기만/.test(s1.lockReason ?? '') && /읽기 전용/.test(s1.entry), '잠금 이유·읽기 전용 예약 줄');
    check(!delTapped && s2.beat === 43 && s2.locked && s2.exit43 && s2.plan === p0, '삭제 불가·계획·커서 그대로');

    // (2) 다른 편집 경로(같은 잠긴 커서)
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.keyboard.press('3');
    await settle(page);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await settle(page);
    const k = await snap();
    let cellToast = '';
    try {
      await tapTarget(page, { kind: 'cell', cell: { r: 1, c: 1 } });
      await sleep(150);
      cellToast = await toastNow();
    } catch (e) {
      cellToast = `탭 못 함(${String(e.message).slice(0, 40)})`;
    }
    const kc = await snap();
    // 장치(집게) 끌어 놓기 — CDP 터치
    const cdp = await ctx.newCDPSession(page);
    const touchDrag = async (a, b, steps = 12) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] });
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }] });
        await sleep(16);
      }
      await sleep(80);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(250);
    };
    await page.locator('[data-testid=backstage]').scrollIntoViewIfNeeded();
    await settle(page);
    const a = await g(page, () => window.__game.point({ kind: 'actuator', toolId: 'clamp' }));
    const b = await g(page, () => window.__game.point({ kind: 'cell', cell: { r: 1, c: 0 } }));
    if (a && b) await touchDrag(a, b);
    await settle(page);
    const dr = await snap();
    // 타임라인 지난 박 칸(맏이 40박)
    const tl = await tryTap('[data-testid=tl-mat-40]', 3000);
    await settle(page);
    const t40 = await snap();
    notes.push(
      `(2) 키 Esc·3·→·Enter → 선택 ${k.sel}·후보 ${k.targets}·계획 ${k.plan === p0 ? '같음' : '바뀜'}; 칸 탭 알림 「${cellToast.trim()}」·계획 ${kc.plan === p0 ? '같음' : '바뀜'}; ` +
        `집게 끌기 ${a && b ? '함' : '좌표 없음'} → ${dr.beat}박·계획 ${dr.plan === p0 ? '같음' : '바뀜'}; 타임라인 맏이 40박 ${tl ? '탭' : '못 탭'} → 계획 박 ${t40.planBeat}·삭제 ${t40.del ?? '없음'}·분류 ${t40.cats}·예약 줄 「${t40.entry}」`,
    );
    check(k.sel === 'mat' && k.targets === 0 && k.plan === p0 && k.beat === 43, '키보드 경로로 계획 그대로');
    check(/잠김/.test(cellToast) && kc.plan === p0 && kc.beat === 43, '칸 탭 → 잠김 알림·계획 그대로');
    check(!!(a && b) && dr.plan === p0 && dr.beat === 43 && dr.locked, '끌어 놓기로 계획 그대로');
    check(tl && t40.planBeat === 40 && t40.del === null && t40.cats === 0 && t40.plan === p0 && t40.beat === 43, '타임라인 지난 박도 읽기 전용');

    // (3) 행동 바의 '↺ 42박으로 복원…' → 복원 → 다시 편집
    const chip = await tryTap('[data-testid=btn-lock-restore]', 3000);
    let rv = null;
    if (chip) {
      await page.waitForSelector('[data-testid=restore-panel]', { timeout: 3000 }).catch(() => {});
      rv = await g(page, () => document.querySelector('[data-testid=restore-range]')?.value ?? null);
      await tryTap('[data-testid=btn-restore-ok]', 3000);
      await settle(page);
    }
    const r1 = await snap();
    if (r1.sel !== 'mat') await page.tap('[data-testid=portrait-mat]');
    await settle(page);
    const r2 = await snap();
    const del2 = await tryTap('[data-testid=btn-delete-entry]', 2500);
    await settle(page);
    const r3 = await snap();
    notes.push(
      `(3) '↺ 복원…' ${chip ? '탭' : '없음'} → 창 기본 ${rv ?? '-'}박 → 복원 ${r1.beat}박·잠김 ${r1.locked}; 맏이 계획 박 ${r2.planBeat}·삭제 버튼 ${r2.del ?? '없음'}·분류 ${r2.cats}; 삭제 ${del2 ? '탭' : '못 함'} → ${r3.beat}박·43박 퇴장 ${r3.exit43 ? '있음' : '없음'}`,
    );
    check(chip && rv === '42' && r1.beat === 42 && !r1.locked, "'42박으로 복원…' → 42박·잠김 풀림");
    check(r2.planBeat === 43 && r2.del === '43박 예약 삭제' && r2.cats > 0 && del2 && !r3.exit43 && r3.beat === 42, '복원 뒤 43박 예약 삭제(편집) 됨');

    // (4) 실패 뒤 복원(잠긴 커서의 실패 패널)
    await g(page, () => {
      window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-double-yawn').plan);
      window.__game.goto(45);
    });
    await settle(page);
    await page.tap('[data-testid=btn-step]');
    await page.waitForSelector('[data-testid=fail-panel]', { timeout: 15000 });
    await settle(page);
    const f0 = await snap();
    const fr = await tryTap('[data-testid=btn-fail-restore]', 3000);
    let frv = null;
    if (fr) {
      await page.waitForSelector('[data-testid=restore-panel]', { timeout: 3000 }).catch(() => {});
      frv = await g(page, () => document.querySelector('[data-testid=restore-range]')?.value ?? null);
      await tryTap('[data-testid=btn-restore-ok]', 3000);
      await settle(page);
    }
    const f1 = await snap();
    if (f1.sel !== 'mat') await page.tap('[data-testid=portrait-mat]');
    await settle(page);
    const f2 = await snap();
    const del3 = await tryTap('[data-testid=btn-delete-entry]', 2500);
    await settle(page);
    const f3 = await snap();
    notes.push(
      `(4) main-double-yawn 46박 실패 패널(잠김 ${f0.locked}) → '리허설 복원…' ${fr ? '탭' : '없음'} → 창 기본 ${frv ?? '-'}박 → 복원 ${f1.beat}박·잠김 ${f1.locked}; 맏이 계획 박 ${f2.planBeat}·삭제 ${f2.del ?? '없음'}; 삭제 ${del3 ? '탭' : '못 함'} → 43박 퇴장 ${f3.exit43 ? '있음' : '없음'}`,
    );
    check(f0.beat === 46 && f0.locked && fr && frv === '42' && f1.beat === 42 && !f1.locked, '실패 패널 복원 기본값 = 잠기기 전 42박');
    check(f2.del === '43박 예약 삭제' && del3 && !f3.exit43, '실패 뒤 복원하면 다시 편집');
    record('N-37', '마지막 퇴장 뒤 잠긴 커서: 지난 박 읽기 전용(모든 편집 경로)·명시적 복원 뒤 편집', env, ok ? 'PASS' : 'FAIL', notes.join(' / '));
  } catch (e) {
    record('N-37', '퇴장 뒤 잠금 확인 중 예외', env, 'FAIL', `${notes.join(' / ')} / 예외 ${String(e.message).split('\n')[0]}`);
  } finally {
    await closePage(ctx, page);
  }
}

/**
 * N-38 (독립 검수 수정 RV4 — D6 첫 드래그 뒤 안내, 검수 mobile.md): 새 게임 '첫 리허설' → '다음'(2/7) → 집게를 3레일에서 2레일·1열로
 *  (드래그 = CDP 터치 끌기 | 탭 = 집게 탭 → 칸 탭) → 3/7 → '▶ 한 박' → 4/7 안내('막내를 고른 채 ‘설치’…')가 가리키는 '설치' 버튼이 화면 안에 있음 →
 *  '설치' 탭 → 턱 바퀴 탭 → 2박 못 연결 예약·5/7. Pixel 7 가로 863×360·iPad Pro 11 가로 1194×834 × (드래그·탭).
 *  15단계 빌드: 드래그 경로는 막내 선택이 남지 않아 4/7 에서 '설치' 버튼이 없음(FAIL). 스크린샷 96(Pixel 7 가로 드래그 뒤 4/7).
 */
async function scenarioDragTutN38() {
  console.log('\n[N-38] 첫 리허설 드래그 뒤 다음 안내의 조작 — Pixel 7 가로·iPad Pro 11 가로');
  const specs = [
    { name: 'Pixel 7 가로', device: 'Pixel 7 landscape', shot: '96-N38-드래그뒤-4of7-설치버튼-pixel7가로' },
    { name: 'iPad Pro 11 가로', device: 'iPad Pro 11 landscape' },
  ];
  const rows = [];
  for (const spec of specs) {
    for (const how of ['drag', 'tap']) {
      const { ctx, page } = await openPage(spec, `n38-${how}`);
      const row = { spec: spec.name, how, env: envLabel(spec) };
      try {
        const tutCount = () => g(page, () => document.querySelector('[data-testid=tutorial] .tut-count')?.textContent?.replace(/\s/g, '') ?? null);
        await fresh(page);
        await page.tap('[data-testid=btn-first]');
        await page.waitForSelector('[data-testid=tutorial]');
        await page.tap('[data-testid=btn-tut-next]');
        await waitGame(page, () => /2\s*\/\s*7/.test(document.querySelector('[data-testid=tutorial] .tut-count')?.textContent ?? ''));
        await page.locator('[data-testid=backstage]').scrollIntoViewIfNeeded();
        await settle(page);
        if (how === 'drag') {
          const cdp = await ctx.newCDPSession(page);
          const a = await g(page, () => window.__game.point({ kind: 'actuator', toolId: 'clamp' }));
          const b = await g(page, () => window.__game.point({ kind: 'cell', cell: { r: 1, c: 0 } }));
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] });
          for (let i = 1; i <= 12; i++) {
            const t = i / 12;
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }] });
            await sleep(16);
          }
          await sleep(80);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          await sleep(250);
        } else {
          await tapTarget(page, { kind: 'actuator', toolId: 'clamp' });
          await waitGame(page, () => (window.__game.targets() ?? []).length > 0);
          await tapTarget(page, { kind: 'cell', cell: { r: 1, c: 0 } });
        }
        await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 1 && e.action.type === 'shift' && e.action.cell.r === 1 && e.action.cell.c === 0));
        await settle(page);
        row.t3 = await tutCount();
        row.sel3 = await g(page, () => window.__game.ui().selectedActor);
        await page.tap('[data-testid=btn-step]');
        await waitGame(page, () => window.__game.beat() === 1);
        await settle(page);
        await sleep(350);
        row.t4 = await tutCount();
        Object.assign(
          row,
          await g(page, () => {
            const b = document.querySelector('[data-testid=cat-install]');
            const r = b?.getBoundingClientRect();
            const top = r ? document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) : null;
            return {
              sel4: window.__game.ui().selectedActor,
              install: !!b,
              inView: !!r && r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
              onTop: !!b && !!top && (top === b || b.contains(top)),
            };
          }),
        );
        if (how === 'drag' && spec.shot) await shot(page, spec.shot, "첫 리허설: 집게를 2레일로 끌어 놓고 '한 박' → 4/7 안내('막내를 고른 채 ‘설치’…') — 막내가 고른 채라 '설치' 버튼이 행동 바에 보임");
        if (row.install) {
          await page.tap('[data-testid=cat-install]');
          await waitGame(page, () => window.__game.ui().pick.category === 'install');
          await tapTarget(page, { kind: 'source', id: 'jawWheel' });
          await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 2 && e.action.type === 'attach'), null, 4000).catch(() => {});
          await settle(page);
        }
        row.attach2 = await g(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 2 && e.action.type === 'attach'));
        row.t5 = await tutCount();
      } catch (e) {
        row.err = String(e.message).split('\n')[0];
      } finally {
        await closePage(ctx, page);
      }
      row.ok = !row.err && row.t3 === '3/7' && row.sel3 === 'maknae' && row.t4 === '4/7' && row.sel4 === 'maknae' && row.install && row.inView && row.onTop && row.attach2 && row.t5 === '5/7';
      rows.push(row);
    }
  }
  const line = (r) =>
    `${r.spec} ${r.how === 'drag' ? '드래그' : '탭'}: 예약 뒤 ${r.t3 ?? '-'}·선택 ${r.sel3 ?? '없음'} → 한 박 ${r.t4 ?? '-'}·선택 ${r.sel4 ?? '없음'}·'설치' 버튼 ${r.install ? (r.inView && r.onTop ? '화면 안' : '가려짐/밖') : '없음'} → 2박 못 연결 ${r.attach2 ? '예약' : '없음'}·안내 ${r.t5 ?? '-'}${r.err ? ` · 예외 ${r.err}` : ''}`;
  record('N-38', "첫 리허설 4/7 안내('막내를 고른 채 ‘설치’')의 조작이 드래그·탭 설치 뒤 모두 화면에 있음", rows.map((r) => r.env.split(' ')[0]).filter((x, i, a) => a.indexOf(x) === i).join('·'), rows.every((r) => r.ok) ? 'PASS' : 'FAIL', rows.map(line).join(' / '));
}

/**
 * N-39 (독립 검수 수정 RV5 — 검수 replay.py): 마지막 박에 어느 길로 닿아도 결과 창과 '다음 무대'(다음 무대가 있을 때)가 보인다.
 *  리허설 1: '첫 리허설' → 안내 건너뛰기 → 메뉴의 참조 해법 → 4× 재생 → 22박 결과·'다음 무대' → '⏵ 처음부터 관람' → 22박 결과·'다음 무대'
 *   → 새로고침 → '계속하기' → 22박 결과·'다음 무대' → '다음 무대' 탭으로 리허설 2. 리허설 2(16박, 다음 = 종합 무대)·종합 무대(110박, 다음 없음 —
 *   결과 창만)도 같은 경로. 15단계 빌드: 처음부터 관람·계속하기 뒤 결과 창이 다시 뜨지 않음(FAIL). 스크린샷 97(리허설 1 계속하기 뒤 22박).
 */
async function scenarioResultN39() {
  console.log("\n[N-39] 마지막 박의 결과 창·'다음 무대' — 첫 완주·처음부터 관람·계속하기 (Pixel 7)");
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'n39');
  const LEVELS = [
    { id: 'rehearsal1', rec: 'N-39', name: '리허설 1', total: 22, next: 'rehearsal2' },
    { id: 'rehearsal2', rec: 'N-39b', name: '리허설 2', total: 16, next: 'main' },
    { id: 'main', rec: 'N-39c', name: '종합 무대', total: 110, next: null },
  ];
  const snap = () =>
    g(page, () => ({
      level: window.__game.levelId(),
      beat: window.__game.beat(),
      result: document.querySelectorAll('[data-testid=result]').length,
      head: document.querySelector('[data-testid=result] h2')?.textContent?.trim() ?? null,
      next: !!document.querySelector('[data-testid=btn-result-next]'),
    }));
  // 결과 창이 뜨기를 잠깐 기다린다(수정 전 빌드는 뜨지 않으므로 시간 초과를 삼키고 그때 모습을 잰다)
  const settleResult = async (ms) => {
    await page.waitForSelector('[data-testid=result]', { timeout: ms }).catch(() => {});
    await settle(page);
    return snap();
  };
  try {
    await fresh(page);
    for (const L of LEVELS) {
      const row = { first: null, replay: null, cont: null, err: null };
      try {
        const total = await (async () => {
          if (L.id === 'rehearsal1') {
            await page.tap('[data-testid=btn-first]');
            await page.waitForSelector('[data-testid=tutorial]');
            await page.tap('[data-testid=btn-tut-skip]');
          }
          // 리허설 2·종합 무대는 앞 무대 결과 창의 '다음 무대'로 들어와 소개 카드가 뜬다
          const brief = await page.waitForSelector('[data-testid=btn-briefing-start]', { timeout: 1500 }).catch(() => null);
          if (brief) await page.tap('[data-testid=btn-briefing-start]');
          await waitGame(page, (id) => window.__game.levelId() === id, L.id);
          return L.total;
        })();
        await page.tap('[data-testid=btn-menu]');
        await page.waitForSelector('[data-testid^="menu-sol-"]');
        await page.locator('[data-testid^="menu-sol-"]').first().tap();
        await waitGame(page, () => (window.__game.plan()?.entries ?? []).length > 0);
        await page.tap('[data-testid=btn-speed-4]');
        await page.tap('[data-testid=btn-play]');
        await page.waitForSelector('[data-testid=result]', { timeout: 90000 });
        row.first = await settleResult(500);
        // '⏵ 처음부터 관람' — 0박부터 다시 재생해 마지막 박까지
        await page.tap('[data-testid=btn-result-replay]');
        await waitGame(page, () => window.__game.playing() || window.__game.beat() < 3, null, 4000);
        await waitGame(page, (t) => window.__game.beat() === t && !window.__game.playing(), total, 90000);
        row.replay = await settleResult(1500);
        // 새로고침 → '계속하기'(저장 커서 = 마지막 박)
        await page.reload();
        await page.waitForSelector('[data-testid=title]');
        await page.tap('[data-testid=btn-continue]');
        await waitGame(page, (a) => window.__game.levelId() === a.id && window.__game.beat() === a.t, { id: L.id, t: total }, 30000);
        row.cont = await settleResult(1500);
        if (L.id === 'rehearsal1') await shot(page, '97-N39-계속하기22박-결과창-다음무대-pixel7', "리허설 1 완주 뒤 새로고침·'계속하기' — 22박에서 결과 창과 '다음 무대 ▶'가 다시 보임");
        if (L.next) {
          if (row.cont.next) await page.tap('[data-testid=btn-result-next]');
          else {
            // 수정 전 빌드: '다음 무대'가 없으므로 다음 무대를 직접 연다(다음 무대 검사는 계속한다)
            await page.evaluate(() => window.scrollTo(0, 0));
            await g(page, (id) => window.__game.load(id), L.next);
          }
          await waitGame(page, (id) => window.__game.levelId() === id, L.next, 8000);
        }
      } catch (e) {
        row.err = String(e.message).split('\n')[0];
      }
      const ok = (x) => !!x && x.result === 1 && x.next === !!L.next;
      const desc = (x) => (x ? `${x.beat}박 결과 창 ${x.result ? `있음(${x.head})` : '없음'}·'다음 무대' ${x.next ? '있음' : '없음'}` : '-');
      const pass = !row.err && ok(row.first) && ok(row.replay) && ok(row.cont);
      record(
        L.rec,
        `${L.name}: 마지막 박에 첫 완주·처음부터 관람·계속하기 어느 길로 닿아도 결과 창${L.next ? "·'다음 무대'" : '(다음 무대 없음)'}`,
        env,
        pass ? 'PASS' : 'FAIL',
        `첫 완주 ${desc(row.first)} / 처음부터 관람 ${desc(row.replay)} / 새로고침·계속하기 ${desc(row.cont)}${row.err ? ` · 예외 ${row.err}` : ''}`,
      );
      if (row.err) break;
    }
  } finally {
    await closePage(ctx, page);
  }
}

/**
 * N-40 (독립 검수 수정 RV3 — D6 인사 원인 오진, 검수 bow.mjs): 110박 인사 실패(BOW) 패널은 인사 래치의 유무(계획 사실)와 판정된 인사 수(엔진 기록)를
 *  서로 독립된 줄로 말하고, 그 글이 같은 페이지의 엔진 기록(window.__game outcome·state(110박).bowTrack·report(커튼콜 박).subposes bowClass·plan)과 같다.
 *  기대 글은 하드코딩하지 않는다: 엔진 bowTrack 에서 R-8.2 대로 다시 센다(창 시작 전 시작 = 이른 인사, 창 안 시작·끝 = 창 안 인사) — 그 수가
 *  outcome.bowCount·earlyBows 와도 같아야 하고, '머리가 숙여지지 않음'은 커튼콜 박 네 세부 자세에 숙임(B)이 없을 때만, 래치 예약 없음 줄은 계획에
 *  인사 래치 연결이 없을 때만, 그 줄의 신호 출처(N박 배우의 도구 연결 / 걸린 신호가 없음)는 계획의 머리 경첩 연결과 같아야 한다.
 *  NAIL(Pixel 7 — bow.mjs 계획: 해법 B 의 9박 맏이 인사 래치를 쌍못 연결(턱 바퀴 → 머리 경첩)로, 12박 맏이 턱 바퀴 주기 4·위상 3 — 중복 인사·이른 인사 24회),
 *  NOLATCH(main-no-latch — 0회), EARLY(해법 A 9박 래치 동력원 턱 바퀴 — 이른 인사 1회·창 안 0회). NAIL 은 관측 줄의 [105박 보기]를 눌러 105박으로 간다.
 *  15단계 빌드: NAIL 패널 '인사 래치 연결 예약이 없음 — 105박 커튼콜에 머리가 숙여지지 않음'(105박 X·X·B·B 인데)·인사 판정 줄 없음 → FAIL.
 *  스크린샷 98(NAIL 110박 패널).
 *  재검수 RV8(56e668a): 래치 줄 신호 출처 정규식('…연결로 {동력원} 신호를 받음$' 하나)을 갈래 여섯(받음·멈춤·가동 안 됨·가동 중 발화 없음·큐 발화 없음·이어져 있음, rv8CheckLatch —
 *  각 전문 일치·정확히 하나)으로 넓히고 갈래마다 엔진 기록(bowSignalRecord — 105박 시작 상태의 머리 경첩 신호 연결·동력원 바퀴 running·0..104박 가동 이력·멈춘 박·그 박 정지 배우,
 *  발화는 R-6.2·R-6.3 다시 셈)과 대조한다. NAIL 은 받음(턱 바퀴 4·3 가동, 105박 c=0 — 쌍못 자리), NOLATCH 는 신호 없음, EARLY 는 래치 예약이 있어 래치 줄 없음 — 세 사례 모두 갈래가
 *  1864b0b 와 같다(새 갈래 사례는 N-43).
 */
const RV3_BOW_CASES = [
  {
    id: 'NAIL',
    what: 'bow.mjs — 해법 B 9박 맏이 쌍못(턱 바퀴→머리 경첩)·12박 턱 바퀴 주기 4·위상 3',
    sol: 'main-B',
    remove: [[9, 'mat']],
    add: [
      [9, 'mat', ATT('wingNail', 'jawWheel', 'headHinge')],
      [12, 'mat', A8.tune('jawWheel', 4, 3)],
    ],
    shot: [
      '98-N40-인사관측-래치없음-창안2회-이른24회-NAIL-pixel7',
      "(독립 검수 RV3, bow.mjs 계획) 110박 인사 실패 패널: '인사 래치 연결 예약이 없음 — 105박 커튼콜에 머리 경첩은 9박 맏이의 쌍못 연결로 턱 바퀴 신호를 받음' · '인사 판정: 103~110박 창 안 인사 2회(105~106박·109~110박) · 이른 인사 24회(첫 시작 12박) — 105박 커튼콜 세부 자세 1~4 머리: 어긋남·어긋남·숙임·숙임'[105박 보기] — 15단계 '…머리가 숙여지지 않음' 없음",
    ],
    go: true,
  },
  { id: 'NOLATCH', what: 'main-no-latch(래치 누락 대조군 — 인사 0회)', sol: 'main-no-latch', remove: [], add: [] },
  { id: 'EARLY', what: '해법 A 9박 래치 동력원 턱 바퀴(이른 인사 1회)', sol: 'main-A', remove: [[9, 'mat']], add: [[9, 'mat', ATT('bowLatch', 'jawWheel', 'headHinge')]] },
];
const BOW_WORD = { N: '안 숙임', B: '숙임', X: '어긋남' };

/**
 * 재검수 RV8(1864b0b 외부 재검수 '진단에서 연결과 신호 수신을 혼동') — 래치 줄('인사 래치 연결 예약이 없음 — …') 신호 갈래를 엔진 기록과 대조하는 공용 검사(N-40·N-43).
 * 이름은 레벨 데이터(src/levels/main.ts·stage.ts)와 같게 여기 다시 적는다(.mjs 는 TS 를 읽지 않음). 못 자리(pins)·커튼콜 큐 박도 같다.
 */
const RV8_NAMES = {
  actor: { maknae: '막내', dul: '둘째', mat: '맏이' },
  tool: { jawNail: '못', jawCam: '하품 캠', tailNail: '꼬리 못', tailCam: '꼬리 캠', wingNail: '쌍못', wingCam: '날개 캠', bowLatch: '인사 래치' },
  src: { jawWheel: '턱 바퀴', tailWheel: '꼬리 바퀴', wingWheel: '날개 바퀴', curtainCue: '커튼콜 큐' },
};
const RV8_PINS = { jawNail: [0], tailNail: [1], wingNail: [0, 1] };
const RV8_CUE_BEATS = { curtainCue: [105] };
const RV8_KIND_WORD = { fires: '받음', stopped: '멈춤', idle: '가동 안 됨', 'quiet-wheel': '가동 중 발화 없음', 'quiet-cue': '큐 발화 없음', unknown: '이어져 있음', none: '신호 없음' };
/** 래치 줄 꼬리 갈래 — RV3 '…신호를 받음' 하나만 받던 N-40 정규식을 RV8 갈래 다섯으로 넓힘(각 갈래 전문 일치, 정확히 하나만 맞아야 함) */
const RV8_TAILS = [
  ['fires', /^(.+) 신호를 받음$/],
  ['stopped', /^(.+?)에 이어져 있지만 (.+?)[이가] (?:(\d+)박 (\S+)의 정지로 )?멈춰 있어 신호가 오지 않음$/],
  ['idle', /^(.+?)에 이어져 있지만 (.+?)[이가] 가동되지 않아 신호가 오지 않음$/],
  ['quiet-wheel', /^(.+?)에 이어져 있고 (.+?)[은는] 가동 중이지만 (\d+)박에는 (.+?)[이가] (발화|구동)하지 않아 신호가 오지 않음$/],
  ['quiet-cue', /^(.+?)에 이어져 있지만 (\d+)박에는 (.+?)[이가] (발화|구동)하지 않아 신호가 오지 않음$/],
  ['unknown', /^(.+?)에 이어져 있음$/],
];

/**
 * 엔진 기록(같은 페이지 엔진 — 훅은 읽기만): 0..C−1 박 끝 상태(goto(n)·state())의 바퀴 가동 열, C 박 시작 상태(states[C−1])의 머리 경첩 신호 연결·그 동력원 바퀴,
 * 마지막 가동 → 멈춤 박 s(states[s−1] 가동·states[s] 멈춤)와 그 박 보고서에서 받아들여진 그 바퀴 '정지'의 배우, C 박 보고서의 이벤트·세부 자세 인사 분류.
 * 커서를 옮기므로(goto) 패널을 다 읽은 뒤 부르고, 끝나면 원래 박으로 돌린다.
 */
async function bowSignalRecord(page, C) {
  return g(
    page,
    (C) => {
      const G = window.__game;
      const back = G.beat();
      const run = {};
      let prev = null;
      for (let n = 0; n <= C - 1; n++) {
        G.goto(n);
        const s = G.state();
        for (const [id, w] of Object.entries(s.wheels)) run[id] = (run[id] ?? '') + (w.running ? '1' : '0');
        if (n === C - 1) prev = s;
      }
      const sig = prev ? (Object.values(prev.signals).find((x) => x.actuatorId === 'headHinge') ?? null) : null;
      const wheel = sig ? (prev.wheels[sig.sourceId] ?? null) : null;
      let stop = null;
      if (sig && wheel && !wheel.running) {
        const r = run[sig.sourceId];
        let s = 0;
        for (let b = C - 1; b >= 1 && !s; b--) if (r[b - 1] === '1' && r[b] === '0') s = b;
        if (s) {
          const by = (G.report(s)?.actions ?? []).find((a) => a.ok && !a.auto && a.action.type === 'stop' && a.action.wheel === sig.sourceId);
          stop = { beat: s, actor: by?.actorId ?? null };
        }
      }
      const rep = G.report(C);
      G.goto(back);
      return { C, sig, wheel, run: sig && wheel ? run[sig.sourceId] : null, stop, events: rep?.events ?? [], poses: (rep?.subposes ?? []).map((x) => x.bowClass) };
    },
    C,
  );
}

/** 기록에서 기대 갈래 — 발화는 R-6.2·R-6.3 대로 다시 셈(카운터 c = (C+위상) mod 주기, 못 자리·캠 구동·래치 c=0/큐 박 — core/resolve.ts 신호 단계와 같은 식, 진단 코드와 무관) */
function rv8Expect(rec) {
  const { sig, wheel, C } = rec;
  if (!sig) return { kind: 'none' };
  const mod = (a, m) => ((a % m) + m) % m;
  const running = !!wheel && wheel.running && wheel.period >= 1;
  const c = running ? mod(C + wheel.phase, wheel.period) : -1;
  let fires = false;
  if (sig.type === 'nail') fires = running && (RV8_PINS[sig.toolId] ?? []).some((p) => mod(p, wheel.period) === c);
  else if (sig.type === 'cam') fires = running && c >= 0 && c < 4;
  else if (sig.type === 'latch') fires = !sig.spent && (wheel ? running && c === 0 : (RV8_CUE_BEATS[sig.sourceId] ?? []).includes(C));
  if (fires) return { kind: 'fires', c };
  if (wheel) {
    if (running) return { kind: 'quiet-wheel', c };
    if ((rec.run ?? '').includes('1')) return { kind: 'stopped', beat: rec.stop?.actor ? rec.stop.beat : null, actor: rec.stop?.actor ?? null };
    return { kind: 'idle' };
  }
  if (RV8_CUE_BEATS[sig.sourceId]) return { kind: 'quiet-cue' };
  return { kind: 'unknown' };
}
const rv8RecStr = (rec, exp) => {
  if (!rec.sig) return `${rec.C - 1}박 끝 머리 경첩 신호 연결 없음`;
  const w = rec.wheel;
  return (
    `${rec.C - 1}박 끝 머리 경첩 ← ${RV8_NAMES.tool[rec.sig.toolId] ?? rec.sig.toolId}(${rec.sig.type}·${rec.sig.attachedAtBeat}박)·${RV8_NAMES.src[rec.sig.sourceId] ?? rec.sig.sourceId}` +
    (w ? ` ${w.running ? '가동' : '멈춤'}(주기 ${w.period}·위상 ${w.phase}${exp.c !== undefined && exp.c >= 0 ? `·${rec.C}박 c=${exp.c}` : ''})·가동 이력 ${rec.run.includes('1') ? `있음(${rec.run.indexOf('1')}~${rec.run.lastIndexOf('1')}박 끝)` : '없음'}` : '') +
    (rec.stop ? `·멈춘 박 ${rec.stop.beat}(${rec.stop.actor ? RV8_NAMES.actor[rec.stop.actor] : '정지 기록 없음'})` : '') +
    ` → 기대 갈래 ${RV8_KIND_WORD[exp.kind]}`
  );
};

/**
 * 래치 줄 글 t 를 엔진 기록 rec 와 대조: 머리('{C}박 커튼콜에 머리 경첩은 {b}박 {배우}의 {도구} 연결로') = C 박 시작 상태의 머리 경첩 신호 연결(도구·연결 박)과 계획의 머리 경첩 연결(박·배우·도구·동력원),
 * 꼬리 갈래 = rv8Expect(받음 / 멈춤 {s}박 {배우} / 가동 안 됨 / 가동 중 발화 없음 {C}박·도구·동사 / 큐 / 이어져 있음), 꼬리의 동력원 이름 = 신호 연결의 동력원.
 * 반환 { kind(글의 갈래), want(기대 갈래), bad[] }.
 */
function rv8CheckLatch(t, rec, hinge) {
  const bad = [];
  const exp = rv8Expect(rec);
  const C = rec.C;
  if (!rec.sig) {
    if (t !== `인사 래치 연결 예약이 없음 — ${C}박 커튼콜에 머리 경첩에 걸린 신호가 없음`) bad.push(`신호 연결이 없는데 '걸린 신호가 없음' 꼴 아님 「${t}」`);
    return { kind: /걸린 신호가 없음$/.test(t) ? 'none' : '?', want: 'none', bad };
  }
  const m = /^인사 래치 연결 예약이 없음 — (\d+)박 커튼콜에 머리 경첩은 (?:(\d+)박 (\S+)의 (.+?) 연결로|(\d+)박에 걸린 (.+?) 연결로|처음부터 걸린 (.+?)(?:으로|로)) (.+)$/.exec(t);
  if (!m) {
    bad.push(`래치 줄 머리 꼴이 다름 「${t}」`);
    return { kind: '?', want: exp.kind, bad };
  }
  const [, cb, lb, lactor, ltool, lb2, ltool2, ptool, tail] = m;
  const toolName = RV8_NAMES.tool[rec.sig.toolId] ?? rec.sig.toolId;
  const srcName = RV8_NAMES.src[rec.sig.sourceId] ?? rec.sig.sourceId;
  if (Number(cb) !== C) bad.push(`커튼콜 박 ${cb} ≠ 엔진 ${C}`);
  if (ptool !== undefined) bad.push(`'처음부터 걸린' 꼴인데 종합 무대에 사전 연결 없음 「${t}」`);
  else {
    const b = Number(lb ?? lb2);
    const tn = ltool ?? ltool2;
    const h = hinge.find((x) => x.beat === b && x.tool === rec.sig.toolId && x.source === rec.sig.sourceId);
    if (b !== rec.sig.attachedAtBeat || tn !== toolName) bad.push(`연결 ${b}박 ${tn} ≠ 엔진 ${C - 1}박 끝 신호 ${rec.sig.attachedAtBeat}박 ${toolName}`);
    if (!h) bad.push(`계획에 ${b}박 ${toolName}(${srcName} → 머리 경첩) 연결 없음 — 계획 ${hinge.map((x) => `${x.beat}박 ${x.actor} ${x.tool}←${x.source}`).join(', ') || '없음'}`);
    else if (lactor !== undefined && lactor !== RV8_NAMES.actor[h.actor]) bad.push(`연결 배우 ${lactor} ≠ 계획 ${RV8_NAMES.actor[h.actor]}`);
  }
  const hits = RV8_TAILS.map(([k, re]) => [k, re.exec(tail)]).filter(([, x]) => x);
  if (hits.length !== 1) {
    bad.push(`꼬리 갈래 ${hits.length}개 맞음(기대 1) 「${tail}」`);
    return { kind: hits.map(([k]) => k).join('+') || '?', want: exp.kind, bad };
  }
  const [kind, x] = hits[0];
  if (kind !== exp.kind) bad.push(`갈래 '${RV8_KIND_WORD[kind]}' ≠ 엔진 '${RV8_KIND_WORD[exp.kind]}'`);
  if (x[1] !== srcName) bad.push(`동력원 ${x[1]} ≠ 엔진 ${srcName}`);
  if (kind === 'stopped' || kind === 'idle') {
    if (x[2] !== srcName) bad.push(`멈춘 바퀴 ${x[2]} ≠ 엔진 ${srcName}`);
  }
  if (kind === 'stopped' && exp.kind === 'stopped') {
    const wb = x[3] !== undefined ? Number(x[3]) : null;
    const wa = x[4] ?? null;
    const eb = exp.beat;
    const ea = exp.actor ? RV8_NAMES.actor[exp.actor] : null;
    if (wb !== eb || wa !== ea) bad.push(`멈춘 박·배우 ${wb ?? '-'}박 ${wa ?? '-'} ≠ 엔진 ${eb ?? '-'}박 ${ea ?? '-'}`);
  }
  if (kind === 'quiet-wheel' || kind === 'quiet-cue') {
    const [qb, qt, qv] = kind === 'quiet-wheel' ? [x[3], x[4], x[5]] : [x[2], x[3], x[4]];
    if (kind === 'quiet-wheel' && x[2] !== srcName) bad.push(`가동 중 바퀴 ${x[2]} ≠ 엔진 ${srcName}`);
    if (Number(qb) !== C) bad.push(`'${qb}박에는' ≠ 커튼콜 ${C}박`);
    if (qt !== toolName) bad.push(`도구 ${qt} ≠ 엔진 ${toolName}`);
    if (qv !== (rec.sig.type === 'cam' ? '구동' : '발화')) bad.push(`동사 '${qv}' ≠ ${rec.sig.type === 'cam' ? '구동(캠)' : '발화'}`);
  }
  return { kind, want: exp.kind, bad };
}

async function scenarioBowN40() {
  console.log('\n[N-40] 인사 실패 패널의 인사 관측 = 엔진 기록(래치 유무·창 안·이른 인사·커튼콜 자세) — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'n40');
  const rows = [];
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    await settle(page);
    for (const c of RV3_BOW_CASES) {
      const row = { id: c.id, what: c.what, bad: [], obs: '' };
      const bad = (m) => row.bad.push(m);
      try {
        await closePanel(page);
        await g(
          page,
          (c) => {
            const p = window.__game.solutions().find((s) => s.id === c.sol).plan;
            p.entries = p.entries.filter((e) => !c.remove.some(([b, a]) => e.beat === b && e.actor === a));
            p.entries.push(...c.add.map(([beat, actor, action]) => ({ beat, actor, action })));
            window.__game.setPlan(p);
            window.__game.select(null);
            window.__game.goto(109);
          },
          { sol: c.sol, remove: c.remove, add: c.add },
        );
        await page.evaluate(() => window.scrollTo(0, 0));
        await settle(page);
        await page.tap('[data-testid=btn-step]');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 30000 });
        await settle(page);
        // 엔진 기록(같은 페이지 엔진 — 훅은 읽기만)
        const rec = await g(page, () => {
          const st = window.__game.state();
          const o = window.__game.outcome();
          const r = window.__game.report(110);
          const bowF = (r?.failures ?? []).find((f) => f.reason === 'BOW') ?? null;
          const plan = window.__game.plan();
          return {
            beat: window.__game.beat(),
            completed: st.bowTrack.completed,
            pending: st.bowTrack.pendingStartBeat,
            msg: bowF?.message ?? null,
            bowCount: o.bowCount,
            earlyBows: o.earlyBows,
            success: o.success,
            first: o.failures[0] ? `${o.failures[0].beat}박 ${o.failures[0].reason}` : '없음',
            boarded: Object.values(o.boarded).filter(Boolean).length,
            latch: plan.entries.filter((e) => e.action.type === 'attach' && e.action.tool === 'bowLatch').map((e) => e.beat),
            hinge: plan.entries.filter((e) => e.action.type === 'attach' && e.action.actuator === 'headHinge').map((e) => ({ beat: e.beat, actor: e.actor, tool: e.action.tool, source: e.action.source })),
          };
        });
        const panel = await g(page, () => {
          const p = document.querySelector('[data-testid=fail-panel]');
          const lines = [...(p?.querySelectorAll('.diag') ?? [])].map((d) => ({
            kind: d.classList.contains('fix') ? 'fix' : 'cause',
            go: d.querySelector('[data-testid^=diag-go-]')?.getAttribute('data-testid') ?? null,
            text: d.querySelector('.dtext')?.textContent?.trim() ?? '',
          }));
          return { head: p?.querySelector('h2')?.textContent?.trim() ?? null, msgs: [...(p?.querySelectorAll('.msg') ?? [])].map((m) => m.textContent.trim()), lines };
        });
        const wm = /^(\d+)~(\d+)박 인사 판정 실패/.exec(rec.msg ?? '');
        if (!wm) bad(`110박 BOW 실패 기록 없음(${rec.msg})`);
        const ws = wm ? Number(wm[1]) : 0;
        const we = wm ? Number(wm[2]) : 0;
        // R-8.2 다시 세기(엔진 bowTrack 그대로 — 진단 코드와 무관)
        const inWin = rec.completed.filter((b) => b.startBeat >= ws && b.startBeat <= we && b.endBeat <= we);
        const early = rec.completed.filter((b) => b.startBeat < ws).map((b) => b.startBeat);
        if (rec.pending !== null && rec.pending < ws) early.push(rec.pending);
        if (inWin.length !== rec.bowCount) bad(`다시 센 창 안 ${inWin.length} ≠ outcome.bowCount ${rec.bowCount}`);
        if (early.length !== rec.earlyBows) bad(`다시 센 이른 ${early.length} ≠ outcome.earlyBows ${rec.earlyBows}`);
        const judged = panel.lines.filter((l) => l.text.startsWith('인사 판정:'));
        const latchNone = panel.lines.filter((l) => l.text.startsWith('인사 래치 연결 예약이 없음'));
        let C = null;
        let cls = [];
        if (judged.length !== 1) bad(`'인사 판정:' 줄 ${judged.length}개(기대 1)`);
        else {
          const t = judged[0].text;
          const m = /^인사 판정: (\d+)~(\d+)박 창 안 인사 (\d+)회(?:\(([^)]*)\))? · 이른 인사 (\d+)회(?:\((?:첫 시작 (\d+)박|(\d+)박 시작)\))?(.*?) — (\d+)박 커튼콜(.*)$/.exec(t);
          if (!m) bad(`'인사 판정:' 줄 꼴이 다름 「${t}」`);
          else {
            const [, w1, w2, nIn, spans, nEarly, firstA, firstB, , cb, tail] = m;
            C = Number(cb);
            cls = (await g(page, (n) => window.__game.report(n)?.subposes.map((s) => s.bowClass) ?? [], C)) ?? [];
            const spanWant = inWin.map((b) => (b.startBeat === b.endBeat ? `${b.startBeat}박` : `${b.startBeat}~${b.endBeat}박`)).join('·');
            if (Number(w1) !== ws || Number(w2) !== we) bad(`창 ${w1}~${w2} ≠ 엔진 ${ws}~${we}`);
            if (Number(nIn) !== inWin.length) bad(`창 안 ${nIn}회 ≠ 엔진 ${inWin.length}회`);
            if ((spans ?? '') !== (inWin.length ? spanWant : '')) bad(`창 안 구간 「${spans ?? ''}」 ≠ 엔진 「${spanWant}」`);
            if (Number(nEarly) !== early.length) bad(`이른 ${nEarly}회 ≠ 엔진 ${early.length}회`);
            const firstWant = early.length ? Math.min(...early) : null;
            const firstGot = firstA ? Number(firstA) : firstB ? Number(firstB) : null;
            if (firstGot !== firstWant) bad(`이른 인사 시작 박 ${firstGot} ≠ 엔진 ${firstWant}`);
            if (early.length === 1 && !firstB) bad("이른 인사 1회인데 '(N박 시작)' 꼴 아님");
            if (early.length > 1 && !firstA) bad("이른 인사 여러 회인데 '(첫 시작 N박)' 꼴 아님");
            const hasB = cls.includes('B');
            const words = cls.map((x) => BOW_WORD[x] ?? '판정 없음');
            const poseWant = words.length === 4 && words.every((w) => w === words[0]) ? `세부 자세 1~4 머리 모두 ${words[0]}` : `세부 자세 1~4 머리: ${words.join('·')}`;
            if (cls.length !== 4) bad(`${C}박 세부 자세 분류 ${cls.length}개`);
            if (hasB && tail !== ` ${poseWant}`) bad(`꼬리 「${tail}」 ≠ 「 ${poseWant}」(B 있음)`);
            if (!hasB && tail !== `에 머리가 숙여지지 않음(${poseWant})`) bad(`꼬리 「${tail}」 ≠ 「에 머리가 숙여지지 않음(${poseWant})」(B 없음)`);
            if (judged[0].go !== `diag-go-${C}`) bad(`관측 줄 버튼 ${judged[0].go} ≠ diag-go-${C}`);
          }
        }
        if (C === null) {
          // 관측 줄이 없으면(15단계 빌드) 다른 줄이 말한 커튼콜 박으로 엔진 기록을 읽는다 — 그 줄의 단정을 기록과 대조하려고
          const cm = panel.lines.map((l) => /(\d+)박 커튼콜/.exec(l.text)).find(Boolean);
          if (cm) {
            C = Number(cm[1]);
            cls = (await g(page, (n) => window.__game.report(n)?.subposes.map((s) => s.bowClass) ?? [], C)) ?? [];
          }
        }
        const hasB = cls.includes('B');
        // '머리가 숙여지지 않음'은 커튼콜 자세에 B 가 없을 때만(어느 줄이든 — 15단계 래치 줄 꼬리 포함)
        const noBowClaims = panel.lines.filter((l) => /머리가 숙여지지 않음/.test(l.text));
        if (hasB && noBowClaims.length) bad(`B 가 있는데 '머리가 숙여지지 않음' 줄 ${noBowClaims.length}개: 「${noBowClaims[0].text}」`);
        // 래치 유무(계획 사실) — 래치 연결이 없을 때만 '예약이 없음' 줄, 그 줄의 신호 출처 = 계획의 머리 경첩 연결
        if (rec.latch.length && latchNone.length) bad(`계획에 래치 연결(${rec.latch.join('·')}박)이 있는데 '예약이 없음' 줄`);
        if (!rec.latch.length && latchNone.length !== 1) bad(`계획에 래치 연결이 없는데 '예약이 없음' 줄 ${latchNone.length}개`);
        // 래치 줄 신호 출처·갈래(재검수 RV8 — '…신호를 받음'만 받던 정규식을 갈래 다섯으로 넓히고 갈래마다 엔진 기록과 대조): 엔진 기록을 읽으려면 커서를 옮기므로
        // 패널·[105박 보기]를 다 본 뒤(아래) rv8CheckLatch 로 본다
        const latchT = !rec.latch.length && latchNone.length === 1 && C !== null ? latchNone[0].text : null;
        row.obs =
          `${rec.beat}박 「${panel.head}」 엔진: 창 ${ws}~${we} 안 ${inWin.length}회(${inWin.map((b) => `${b.startBeat}~${b.endBeat}`).join('·') || '-'})·이른 ${early.length}회${early.length ? `(첫 ${Math.min(...early)}박)` : ''}·` +
          `outcome 인사 ${rec.bowCount}·이른 ${rec.earlyBows}·${C ?? '?'}박 자세 ${cls.join(',') || '-'}·래치 연결 ${rec.latch.length ? `${rec.latch.join('·')}박` : '없음'}·첫 실패 ${rec.first}·탑승 ${rec.boarded}/3 → ` +
          `패널 ${panel.lines.map((l) => `${l.kind === 'fix' ? '고칠 것' : '원인'}${l.go ? `[${l.go.replace('diag-go-', '')}박]` : ''} 「${l.text}」`).join(' ')}`;
        if (c.shot) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await shot(page, c.shot[0], c.shot[1]);
        }
        if (c.go && C !== null && judged[0]?.go) {
          await page.locator(`[data-testid=fail-panel] .diag [data-testid=${judged[0].go}]`).first().tap();
          await settle(page);
          const after = await g(page, () => ({ ...window.__game.ui(), overlay: !!document.querySelector('[data-testid=fail-panel]') }));
          row.obs += ` → [${C}박 보기] 탭 → 계획 박 ${after.planBeat}·커서 ${after.cursor}·패널 ${after.overlay ? '남음' : '닫힘'}`;
          if (after.planBeat !== C || after.overlay) bad(`[${C}박 보기] → 계획 박 ${after.planBeat}·패널 ${after.overlay ? '남음' : '닫힘'}`);
        }
        if (latchT !== null) {
          const sr = await bowSignalRecord(page, C);
          const v = rv8CheckLatch(latchT, sr, rec.hinge);
          for (const m of v.bad) bad(`래치 줄 ${m}`);
          row.obs += ` · 래치 줄 갈래 '${RV8_KIND_WORD[v.kind] ?? v.kind}' / 엔진 ${rv8RecStr(sr, rv8Expect(sr))}`;
        }
      } catch (e) {
        bad(`예외 ${String(e.message).split('\n')[0]}`);
      }
      rows.push(row);
    }
  } finally {
    await closePage(ctx, page);
  }
  record(
    'N-40',
    "(독립 검수 RV3) 인사 실패 패널: 래치 유무(계획)와 판정된 인사 수(창 안·이른·커튼콜 네 자세)를 따로 말하고 엔진 기록과 같음 — 중복·0회·이른 인사, '머리가 숙여지지 않음'은 숙임이 없을 때만",
    env,
    rows.length === RV3_BOW_CASES.length && rows.every((r) => !r.bad.length) ? 'PASS' : 'FAIL',
    rows.map((r) => `${r.id}(${r.what}): ${r.obs}${r.bad.length ? ` ✕ ${r.bad.join(' ✕ ')}` : ''}`).join(' / '),
  );
}

/**
 * D3-UI-4 (독립 검수 수정 RV1 — D3 실제 날개 엄폐, 검수 cover.mjs): 노출(R-3.4) = 그 배우 몸 중 다른 실제 그림자 밖 비율(목표 윤곽 T 는 엄폐물이 아님).
 *  같은 자리 '움직이는 날개 / 멈춘 날개' 대조를 화면에서 '▶ 한 박'으로 진행해 판정 줄·타임라인 머리·보고서로 본다(Pixel 7, 목표 윤곽 켬):
 *  STOP(해법 A + 40박 맏이 날개 바퀴 정지) 42박: 판정 줄 '◉ 노출 최대 37% (맏이)'·노출 +10, 4번째 세부 자세 맏이 노출 = 141/383(36.8% — Node 독립 계산:
 *  tests/acceptance.D3 RV1·검수 cover.mjs 의 castersMask 래스터) / 대조 해법 A 42박 '✓ 노출 최대 …'·+0(≤ 0.10).
 *  DELAY(맏이 자리 비우고 날개 가동 13박 — cover.mjs) 10박 막내 141/383·+10 / 해법 A 10박 +0.
 *  15단계 빌드: STOP·DELAY 노출 0.52%(T 를 엄폐물로 셈)·+0 → FAIL. 스크린샷 99(STOP 42박 — 맏이 머리·어깨가 멈춘 날개 그림자 밖).
 */
const RV1_COVER = {
  STOP: { label: '40박 날개 정지', base: 'main-A', remove: [], add: [[40, 'mat', A8.stop('wingWheel')]], beat: 42, actor: 'mat', name: '맏이' },
  DELAY: {
    label: '맏이 자리 비우고 날개 가동 지연',
    base: 'main-A',
    remove: [
      [8, 'mat'],
      [9, 'mat'],
    ],
    add: [
      [9, 'mat', { type: 'move', path: [{ r: 0, c: 1 }], gait: 'walk' }], // CELLS.wingArm
      [12, 'mat', { type: 'move', path: [{ r: 1, c: 1 }], gait: 'walk' }], // CELLS.matPost
      [13, 'mat', A8.start('wingWheel')],
      [16, 'mat', A8.latch],
    ],
    beat: 10,
    actor: 'maknae',
    name: '막내',
  },
};
const RV1_BARE = 141 / 383; // Node 독립 계산(castersMask — 몸 383픽셀 중 다른 실제 그림자 밖 141픽셀)
async function scenarioCoverD3UI4() {
  console.log('\n[D3-UI-4] 실제 날개 엄폐 — 날개 정지·가동 지연 대조의 노출 표시·의심 +10 / 해법 A 같은 박 +0 (Pixel 7)');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'd3ui4');
  const rows = [];
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    await settle(page);
    if ((await page.getAttribute('[data-testid=btn-guides]', 'aria-pressed')) !== 'true') await page.tap('[data-testid=btn-guides]');
    for (const key of ['STOP', 'DELAY']) {
      const c = RV1_COVER[key];
      for (const which of ['대조', '해법 A']) {
        const row = { key, which, beat: c.beat };
        try {
          const ok = await g(
            page,
            ({ c, ctl }) => {
              const p = window.__game.solutions().find((s) => s.id === c.base).plan;
              if (ctl) {
                p.entries = p.entries.filter((e) => !c.remove.some(([b, a]) => e.beat === b && e.actor === a));
                p.entries.push(...c.add.map(([beat, actor, action]) => ({ beat, actor, action })));
              }
              const r = window.__game.setPlan(p);
              window.__game.select(null);
              window.__game.goto(c.beat - 1);
              return r;
            },
            { c, ctl: which === '대조' },
          );
          if (!ok) throw new Error('setPlan 실패');
          await page.evaluate(() => window.scrollTo(0, 0));
          await settle(page);
          await page.tap('[data-testid=btn-step]');
          await waitGame(page, (n) => window.__game.beat() === n, c.beat);
          await sleep(400); // 한 박 애니메이션 뒤 정지 장면
          Object.assign(
            row,
            await g(
              page,
              ({ n, actor }) => {
                const r = window.__game.report(n);
                const o = window.__game.outcome();
                return {
                  added: r.exposureAdded,
                  max: r.maxExposure,
                  q4: r.subposes[3]?.exposure?.[actor] ?? null,
                  rejected: r.actions.filter((a) => !a.ok).length,
                  after: r.suspicionAfter,
                  judge: (document.querySelector('[data-testid=judge-line]')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
                  gauge: (document.querySelector('[data-testid=gauge]')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
                  head: (document.querySelector(`[data-testid=tl-head-${n}]`)?.textContent ?? '').replace(/\s+/g, ' ').trim(),
                  panel: !!document.querySelector('[data-testid=fail-panel]'),
                  success: o.success,
                  susp: o.suspicionFinal,
                };
              },
              { n: c.beat, actor: c.actor },
            ),
          );
          if (key === 'STOP' && which === '대조') {
            await page.tap(`[data-testid=tl-head-${c.beat}]`).catch(() => {});
            await settle(page);
            await page.evaluate(() => window.scrollTo(0, 0));
            await shot(
              page,
              '99-D3UI4-날개정지-42박-맏이노출37-의심10-pixel7',
              "(독립 검수 RV1) 해법 A + 40박 맏이 날개 바퀴 정지 → 42박: 멈춘 날개 그림자가 맏이를 가리지 못해 '◉ 노출 최대 37% (맏이)'·의심 +10(목표 윤곽은 엄폐물이 아님 — 15단계는 1%·+0)",
            );
          }
        } catch (e) {
          row.err = String(e.message).split('\n')[0];
        }
        const pctTxt = row.max !== undefined ? Math.round(row.max * 100) : null;
        row.ok =
          !row.err &&
          !row.panel &&
          row.rejected === 0 &&
          (which === '대조'
            ? row.added === 10 && Math.abs(row.q4 - RV1_BARE) < 1e-6 && row.max > 0.1 && row.judge.includes(`◉ 노출 최대 ${pctTxt}% (${c.name})`) && /\+10/.test(row.head)
            : row.added === 0 && row.max <= 0.1 && row.judge.includes(`✓ 노출 최대 ${pctTxt}%`) && !row.judge.includes('◉'));
        rows.push(row);
      }
    }
  } catch (e) {
    rows.push({ key: '-', which: '-', err: String(e.message).split('\n')[0], ok: false });
  } finally {
    await closePage(ctx, page);
  }
  const f3 = (x) => (typeof x === 'number' ? (x * 100).toFixed(2) + '%' : '-');
  record(
    'D3-UI-4',
    '(독립 검수 RV1) 실제 날개 엄폐: 날개 정지(42박 맏이)·가동 지연(10박 막내) 대조는 노출 141/383·의심 +10, 해법 A 같은 박은 +0 — 목표 윤곽은 몸을 가려 주지 않음',
    env,
    rows.length === 4 && rows.every((r) => r.ok) ? 'PASS' : 'FAIL',
    rows
      .map(
        (r) =>
          `${r.key === '-' ? '' : RV1_COVER[r.key].label} ${r.which} ${r.beat ?? '-'}박: 노출 +${r.added ?? '-'}·최대 ${f3(r.max)}·4번째 자세 ${r.key === '-' ? '' : RV1_COVER[r.key].name} ${f3(r.q4)}(기대 ${r.which === '대조' ? `${f3(RV1_BARE)} = 141/383` : '≤ 10%'})·의심 → ${r.after ?? '-'}; ` +
          `판정 줄 「${(r.judge ?? '').slice(0, 110)}」; 머리 「${r.head ?? ''}」; 게이지 「${r.gauge ?? ''}」; 끝까지 ${r.success === undefined ? '-' : r.success ? '성공' : '실패'}(의심 ${r.susp ?? '-'})${r.err ? ` · 예외 ${r.err}` : ''}${r.ok ? '' : ' ✕'}`,
      )
      .join(' / '),
  );
}

// ───────────────────────────── 재검수(1864b0b) RV6~RV10·RV6 보강: N-41~N-46 ─────────────────────────────

/** 1280×800 터치(재검수 재현 스크립트 restore.cjs·failpanel.cjs·result-reopen.cjs 의 '1280×800 터치' — 데스크톱 UA·터치 켬) */
const W1280_TOUCH = {
  name: '1280×800 터치',
  custom: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, isMobile: false, hasTouch: true, userAgent: devices['Desktop Chrome'].userAgent },
};
const IPADPRO11 = { name: 'iPad Pro 11(Chromium)', device: 'iPad Pro 11' };
const PIXEL7_LAND = { name: 'Pixel 7 가로', device: 'Pixel 7 landscape' };
const devName = (spec) => spec.name ?? spec.device;

/**
 * 재검수 항목 공통 틀: 기기마다 새 문맥·새 저장(fresh)에서 body 를 돌려 단언(check)을 모으고 끝에 '페이지 오류 없음'(pageerror)을 더한다.
 * 단언 문구·조건은 재현 스크립트(review16 ui-a/restore.cjs·ui-b/failpanel.cjs·ui-c/result-reopen.cjs)와 같다 — 시작 박·계획은 검수 훅으로 준비하고 그 뒤 조작은 화면 터치·키.
 * 기준 빌드(1864b0b)에서 없는 버튼을 기다리다 30초씩 서지 않게 문맥 기본 시한 8초.
 */
async function rvRun(specs, tag, body) {
  const all = [];
  for (const spec of specs) {
    const { ctx, page } = await openPage(spec, `${tag}-${devName(spec)}`);
    page.setDefaultTimeout(8000);
    const perrs = [];
    page.on('pageerror', (e) => perrs.push(String(e.message || e).split('\n')[0]));
    const check = (id, ok, obs) => all.push({ dev: devName(spec), id, ok: !!ok, obs });
    try {
      await fresh(page);
      await body({ page, ctx, spec, check, first: spec === specs[0] });
    } catch (e) {
      check('예외', false, String(e.message).split('\n')[0]);
    } finally {
      check('페이지 오류 없음', perrs.length === 0, perrs.length ? perrs.slice(0, 3).join(' | ') : '없음');
      await closePage(ctx, page);
    }
  }
  return all;
}
const rvVerdict = (all) => (all.length && all.every((c) => c.ok) ? 'PASS' : 'FAIL');
const rvObs = (all) => {
  const bad = all.filter((c) => !c.ok);
  return `${all.length - bad.length}/${all.length} 단언 통과${bad.length ? ` · 실패: ${bad.map((c) => `${c.dev} ${c.id}`).join(', ')}` : ''} — ${all.map((c) => `${c.dev} ${c.ok ? '✓' : '✕'} ${c.id}: ${c.obs}`).join(' / ')}`;
};
/** 무대·계획·커서 준비(검수 훅) — edit 가 있으면 해법에서 빼고 더한 계획 */
async function rvPrep(page, level, sol, k, edit = null) {
  await g(
    page,
    ({ level, sol, k, edit }) => {
      const G = window.__game;
      G.load(level);
      if (sol) {
        const p = G.solutions().find((s) => s.id === sol).plan;
        if (edit) {
          p.entries = p.entries.filter((e) => !edit.remove.some(([b, a]) => e.beat === b && e.actor === a));
          p.entries.push(...edit.add.map(([beat, actor, action]) => ({ beat, actor, action })));
        }
        G.setPlan(p);
      }
      G.goto(k);
    },
    { level, sol, k, edit },
  );
  await page.waitForFunction((k) => window.__game.beat() === k, k, { timeout: 20000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(200);
}
/** 검수 stopped-signal 계획(재검수 RV8·RV9 — 해법 B 9박 맏이 래치 → 쌍못(턱 바퀴 → 머리 경첩), 12박 맏이 턱 바퀴 정지; tests/fixtures RV8_STOPPED_SIGNAL_ITEMS) */
const RV8_STOPPED_EDIT = {
  remove: [[9, 'mat']],
  add: [
    [9, 'mat', ATT('wingNail', 'jawWheel', 'headHinge')],
    [12, 'mat', A8.stop('jawWheel')],
  ],
};

/** restore.cjs SNAP — 박·잠김·재생·복원 창·결과 창 제목·'다음 무대'·메뉴·내보내기·실패 패널(제목·줄·대기)·한 박/재생 활성·초점·열린 창·inert */
const RV6_SNAP = () => {
  const q = (s) => document.querySelector(`[data-testid="${s}"]`);
  const G = window.__game;
  const ui = G.ui();
  const fp = q('fail-panel');
  const ae = document.activeElement;
  return {
    beat: G.beat(),
    lv: G.levelId(),
    locked: G.state()?.locked ?? null,
    playing: ui ? ui.playing : null,
    restore: !!q('restore-panel'),
    restoreValue: q('restore-range')?.value ?? null,
    result: q('result')?.querySelector('h2')?.innerText ?? null,
    next: !!q('btn-result-next'),
    menu: !!q('menu'),
    exportPanel: !!q('export-panel'),
    failPanel: fp ? (fp.querySelector('h2')?.innerText ?? '') : null,
    failLines: fp ? [...fp.querySelectorAll('[data-testid=diag-list] li')].map((li) => li.textContent) : null,
    failPending: !!fp?.querySelector('[data-testid=diag-pending]'),
    stepEnabled: !q('btn-step')?.disabled,
    playEnabled: !q('btn-play')?.disabled,
    focus: ae && ae !== document.body ? (ae.dataset?.testid ?? ae.tagName) : 'BODY',
    modals: [...document.querySelectorAll('[role=dialog]')].map((x) => x.dataset.testid),
    inert: G.inertCount(),
  };
};
const RV6_STATS = () => {
  const st = window.__game.diagStats();
  return st ? { calls: st.calls, hits: st.hits, syncCalls: st.syncCalls, workerCalls: st.workerCalls, deferred: st.deferred, pf: st.pf } : null;
};
/** 복원 창 공통 조작(restore.cjs) — '취소'는 이름으로 찾는다(1864b0b 에는 btn-restore-cancel testid 가 없음) */
function rv6Tools(page) {
  const tap = (id) => page.locator(`[data-testid="${id}"]`).first().tap();
  const tapIf = async (loc) => {
    if ((await loc.count()) === 0) return false;
    await loc.first().tap({ timeout: 2000 }).catch(() => false);
    return true;
  };
  const cancelBtn = () => page.locator('[data-testid=restore-panel]').getByRole('button', { name: '취소', exact: true });
  const waitResult = () => page.waitForSelector('[data-testid=result]', { timeout: 8000 }).catch(() => null);
  const waitPanelFilled = (ms) =>
    page.waitForFunction(
      () => {
        const fp = document.querySelector('[data-testid=fail-panel]');
        return !!fp && !fp.querySelector('[data-testid=diag-pending]');
      },
      null,
      { timeout: ms },
    );
  const snap = () => g(page, RV6_SNAP);
  const sameResult = (a, b) => a.result !== null && a.result === b.result && a.next === b.next;
  return { tap, tapIf, cancelBtn, waitResult, waitPanelFilled, snap, sameResult };
}

/**
 * N-41 (재검수 RV6 — 검수 dragon-rv-cancel.py·dragon-rv-boundary.py restore_at_end, 담당 재현 ui-a/restore.cjs S1·S2·S3·S6 단언 그대로) — Pixel 7·1280×800 터치:
 *  S1 리허설 1 reh1-A 21박 → '한 박' → 22박 성공 결과 → '↺ 리허설 복원…' → '취소' / Esc / 바깥 탭 = 같은 결과 창('다음 무대'·처음 초점)·창 [result];
 *     reh1-small-clamp 22박 '✕ 실패' 결과 → 복원 → '취소' = 같은 결과 창
 *  S2 결과 창 → 복원 → End(22박) 확정 = 22박 그 결과 창·'다음 무대'·초점 btn-result-next / 21박 확정 = 결과 없이 21박(한 박·재생 활성) → 한 박 → 22박 결과
 *  S3 reh1-small-clamp 15박 → 한 박 → 16박 실패 패널 → 복원 → '취소' / Esc = 그 박 패널(같은 줄·대기 없음·진단 계측 calls·sync·worker 그대로·deferred 0·처음 초점);
 *     main-double-yawn 45 → 46박(잠김) 패널 → 복원(기본 42) → '취소' = 그 패널
 *  S6 해법 A 43박(잠김) 맏이 ◀ → '↺ 42박으로 복원…' → '취소' = 닫기만(초점 그 버튼·inert 0) — 1864b0b 와 같아야 함.
 *  1864b0b: 취소·확정 뒤 결과 창·실패 패널이 사라지고 한 박·재생 비활성(갇힘) → FAIL. 스크린샷 100(Pixel 7 — 결과 창 복원 '취소' 뒤 같은 결과 창).
 */
async function scenarioRestoreN41() {
  console.log("\n[N-41] (재검수 RV6) 복원 창 '취소'·Esc·바깥 탭은 연 화면으로·마지막 박 확정은 결과 창 — Pixel 7·1280×800 터치");
  const specs = [PIXEL7, W1280_TOUCH];
  const all = await rvRun(specs, 'n41', async ({ page, check, first }) => {
    const { tap, cancelBtn, waitResult, waitPanelFilled, snap, sameResult } = rv6Tools(page);
    // ── S1 결과 창 → 복원 → '취소' / Esc / 바깥 탭 = 같은 결과 창 ──
    try {
      await rvPrep(page, 'rehearsal1', 'reh1-A', 21);
      await tap('btn-step');
      await waitResult();
      const r0 = await snap();
      await tap('btn-result-fix');
      const r1 = await snap();
      await cancelBtn().tap();
      await sleep(330);
      const r2 = await snap();
      if (first) await shot(page, '100-N41-결과창-복원취소-같은결과창-pixel7', "(재검수 RV6) 리허설 1 22박 성공 결과 → '↺ 리허설 복원…' → '취소': 같은 결과 창·'다음 무대 ▶'(1864b0b 는 결과 창이 사라지고 한 박·재생 비활성)");
      check(
        "RV6 결과 창에서 연 복원 '취소' → 같은 결과 창",
        r1.restore && sameResult(r2, r0) && r2.next && !r2.restore && r2.focus === r0.focus && r2.modals.join() === 'result',
        `처음 「${r0.result}」 다음무대 ${r0.next} 초점 ${r0.focus} → 복원 창 ${r1.restore} → 취소 뒤 결과 「${r2.result}」 다음무대 ${r2.next} 초점 ${r2.focus} 창 [${r2.modals}] 한 박 ${r2.stepEnabled}·재생 ${r2.playEnabled}`,
      );
      if (r2.result) {
        await tap('btn-result-fix');
        await page.locator('[data-testid=restore-range]').focus();
        await page.keyboard.press('Escape');
        await sleep(250);
        const r3 = await snap();
        check('RV6 결과 창에서 연 복원 Esc → 같은 결과 창', sameResult(r3, r0) && !r3.restore && r3.focus === r0.focus, `Esc 뒤 결과 「${r3.result}」 다음무대 ${r3.next} 초점 ${r3.focus} 창 [${r3.modals}]`);
      } else check('RV6 결과 창에서 연 복원 Esc → 같은 결과 창', false, '취소 뒤 결과 창이 없어 Esc 단계를 못 함');
      const r3b = await snap();
      if (r3b.result) {
        await tap('btn-result-fix');
        await page.waitForSelector('[data-testid=restore-panel]');
        await page.touchscreen.tap(4, 4);
        await sleep(250);
        const r4 = await snap();
        check('RV6 결과 창에서 연 복원 바깥 탭 → 같은 결과 창', sameResult(r4, r0) && !r4.restore && r4.focus === r0.focus, `바깥 탭 뒤 결과 「${r4.result}」 다음무대 ${r4.next} 초점 ${r4.focus} 창 [${r4.modals}]`);
      } else check('RV6 결과 창에서 연 복원 바깥 탭 → 같은 결과 창', false, 'Esc 뒤 결과 창이 없어 바깥 탭 단계를 못 함');
      await rvPrep(page, 'rehearsal1', 'reh1-small-clamp', 21);
      await tap('btn-step');
      await waitResult();
      const x0 = await snap();
      await tap('btn-result-fix');
      await cancelBtn().tap();
      await sleep(330);
      const x1 = await snap();
      check("RV6 실패 결과 창에서 연 복원 '취소' → 같은 결과 창", x0.result === '✕ 실패' && sameResult(x1, x0) && !x1.restore && x1.focus === x0.focus, `처음 「${x0.result}」 초점 ${x0.focus} → 취소 뒤 「${x1.result}」 초점 ${x1.focus} 창 [${x1.modals}]`);
    } catch (e) {
      check('S1 예외', false, String(e.message).split('\n')[0]);
    }
    // ── S2 결과 창 → 복원 → 마지막 22박 확정 = 결과 창, 21박 확정 = 결과 없이 21박 ──
    try {
      await rvPrep(page, 'rehearsal1', 'reh1-A', 21);
      await tap('btn-step');
      await waitResult();
      const r0 = await snap();
      await tap('btn-result-fix');
      await page.locator('[data-testid=restore-range]').focus();
      await page.keyboard.press('End');
      const r1 = await snap();
      await tap('btn-restore-ok');
      await sleep(400);
      const r2 = await snap();
      check(
        'RV6 마지막 박(22)으로 복원 확정 → 그 결과 창',
        r1.restoreValue === '22' && r2.beat === 22 && sameResult(r2, r0) && r2.next && !r2.restore && r2.focus === 'btn-result-next',
        `고른 값 ${r1.restoreValue} → 확정 뒤 ${r2.beat}박 결과 「${r2.result}」 다음무대 ${r2.next} 초점 ${r2.focus} 창 [${r2.modals}] 한 박 ${r2.stepEnabled}·재생 ${r2.playEnabled}`,
      );
      await rvPrep(page, 'rehearsal1', 'reh1-A', 21);
      await tap('btn-step');
      await waitResult();
      await tap('btn-result-fix');
      await page.locator('[data-testid=restore-range]').focus();
      await page.keyboard.press('End');
      await page.keyboard.press('ArrowLeft');
      await tap('btn-restore-ok');
      await sleep(400);
      const r3 = await snap();
      check('RV6 마지막 박이 아닌 21박으로 확정 → 결과 창 없이 21박', r3.beat === 21 && r3.result === null && !r3.restore && r3.stepEnabled && r3.playEnabled, `${r3.beat}박, 결과 ${r3.result}, 창 [${r3.modals}], 한 박 ${r3.stepEnabled}·재생 ${r3.playEnabled}`);
      await tap('btn-step');
      await waitResult();
      const r4 = await snap();
      check('RV6 그 뒤 한 박으로 22박 → 결과 창(다음 무대)', r4.beat === 22 && r4.result !== null && r4.next, `${r4.beat}박 결과 「${r4.result}」 다음무대 ${r4.next}`);
    } catch (e) {
      check('S2 예외', false, String(e.message).split('\n')[0]);
    }
    // ── S3 실패 패널 → 복원 → '취소' / Esc = 그 박 실패 패널(진단 캐시 재사용) ──
    try {
      await rvPrep(page, 'rehearsal1', 'reh1-small-clamp', 15);
      await tap('btn-step');
      await waitPanelFilled(15000);
      await sleep(150);
      const f0 = await snap();
      const st0 = await g(page, RV6_STATS);
      await tap('btn-fail-restore');
      const f1 = await snap();
      await cancelBtn().tap();
      await sleep(300);
      const f2 = await snap();
      const st1 = await g(page, RV6_STATS);
      const sameLines = JSON.stringify(f2.failLines) === JSON.stringify(f0.failLines);
      const noRecalc = !!st0 && !!st1 && st1.calls === st0.calls && st1.syncCalls === st0.syncCalls && st1.workerCalls === st0.workerCalls && st1.deferred === 0;
      check(
        "RV6 실패 패널에서 연 복원 '취소' → 그 박 실패 패널(같은 줄·캐시)",
        f1.restore && f2.failPanel === f0.failPanel && f0.failPanel !== null && sameLines && !f2.failPending && noRecalc && !f2.restore && f2.focus === f0.focus && f2.beat === 16,
        `처음 「${f0.failPanel}」 줄 ${f0.failLines?.length} 초점 ${f0.focus} → 취소 뒤 「${f2.failPanel}」 줄 ${f2.failLines?.length ?? '-'}(같음 ${sameLines}) 대기 ${f2.failPending} 초점 ${f2.focus} ${f2.beat}박; 진단 계측 전 ${JSON.stringify(st0)} 뒤 ${JSON.stringify(st1)}`,
      );
      if (f2.failPanel) {
        await tap('btn-fail-restore');
        await page.locator('[data-testid=restore-range]').focus();
        await page.keyboard.press('Escape');
        await sleep(250);
        const f3 = await snap();
        check('RV6 실패 패널에서 연 복원 Esc → 그 박 실패 패널', f3.failPanel === f0.failPanel && JSON.stringify(f3.failLines) === JSON.stringify(f0.failLines) && !f3.restore && f3.focus === f0.focus, `Esc 뒤 「${f3.failPanel}」 초점 ${f3.focus} 창 [${f3.modals}]`);
      } else check('RV6 실패 패널에서 연 복원 Esc → 그 박 실패 패널', false, '취소 뒤 실패 패널이 없어 Esc 단계를 못 함');
      await rvPrep(page, 'main', 'main-double-yawn', 45);
      await tap('btn-step');
      await waitPanelFilled(20000);
      await sleep(150);
      const y0 = await snap();
      const sy0 = await g(page, RV6_STATS);
      await tap('btn-fail-restore');
      const y1 = await snap();
      await cancelBtn().tap();
      await sleep(300);
      const y2 = await snap();
      const sy1 = await g(page, RV6_STATS);
      const ySame = JSON.stringify(y2.failLines) === JSON.stringify(y0.failLines);
      const yNo = !!sy0 && !!sy1 && sy1.calls === sy0.calls && sy1.syncCalls === sy0.syncCalls && sy1.workerCalls === sy0.workerCalls && sy1.deferred === 0;
      check(
        "RV6 잠긴 커서의 46박 실패 패널에서 연 복원 '취소' → 그 박 실패 패널(같은 줄·캐시)",
        y0.failPanel !== null && y0.locked && y1.restoreValue === '42' && y2.failPanel === y0.failPanel && ySame && yNo && !y2.restore && y2.focus === y0.focus && y2.beat === 46,
        `처음 「${y0.failPanel}」 잠김 ${y0.locked} 줄 ${y0.failLines?.length} 초점 ${y0.focus} → 복원 창 기본값 ${y1.restoreValue} → 취소 뒤 「${y2.failPanel}」 줄 같음 ${ySame} 초점 ${y2.focus} ${y2.beat}박; 진단 계측 전 ${JSON.stringify(sy0)} 뒤 ${JSON.stringify(sy1)}`,
      );
    } catch (e) {
      check('S3 예외', false, String(e.message).split('\n')[0]);
    }
    // ── S6 잠금 이유 '↺ 42박으로 복원…' → '취소' = 닫기만(초점 그 버튼) — 수정 전후 같아야 함 ──
    try {
      await rvPrep(page, 'main', 'main-A', 42);
      await tap('btn-step');
      await page.waitForFunction(() => window.__game.beat() === 43);
      await tap('portrait-mat');
      await tap('btn-planbeat-prev');
      const l0 = await snap();
      await tap('btn-lock-restore');
      const l1 = await snap();
      await cancelBtn().tap();
      await sleep(250);
      const l2 = await snap();
      check(
        "잠금 이유에서 연 복원 '취소' → 닫기만(초점 연 버튼)",
        l0.locked && l1.restore && l1.restoreValue === '42' && !l2.restore && l2.modals.length === 0 && l2.focus === 'btn-lock-restore' && l2.beat === 43 && l2.inert === 0,
        `복원 창 기본값 ${l1.restoreValue} → 취소 뒤 창 [${l2.modals}] 초점 ${l2.focus} ${l2.beat}박 inert ${l2.inert}`,
      );
    } catch (e) {
      check('S6 예외', false, String(e.message).split('\n')[0]);
    }
  });
  record(
    'N-41',
    "(재검수 RV6) 리허설 복원 창은 연 화면으로: 결과 창(성공·실패)에서 연 '취소'·Esc·바깥 탭 → 같은 결과 창·'다음 무대', 마지막 박으로 확정 → 결과 창, 실패 패널(잠김 포함)에서 연 '취소'·Esc → 그 박 패널(같은 줄·진단 캐시), 잠금 이유에서 연 '취소' → 닫기만",
    specs.map(envLabel).join(' · '),
    rvVerdict(all),
    rvObs(all),
  );
}

/**
 * N-42 (재검수 RV7 — 검수 dragon-rv-boundary.py runmenu, 담당 재현 ui-a/restore.cjs S4·S5 단언 그대로) — Pixel 7·1280×800 터치:
 *  S4 종합 무대 main-A 108박 '재생' → 메뉴 → '↺ 리허설 복원…' → 3.8초: 메뉴를 연 순간 재생 멈춤, 복원 창 그대로·박 그대로·결과 창이 덮지 않음 →
 *     '취소' = 닫기만(초점 메뉴 버튼·inert 0), 1.5초 뒤에도 재생 다시 시작 안 함 → 다시 '재생' → 110박 결과 창
 *  S5 재생 중 메뉴만 열어도 3.8초 동안 박 그대로(결과 창이 메뉴를 덮지 않음), 메뉴를 닫아도 재생 다시 시작 안 함 / 재생 중 메뉴 → 내보내기 창도 연 동안 멈춤.
 *  1864b0b: 복원 창·메뉴·내보내기를 연 채 시계가 진행해 110박 결과 창이 덮음 → FAIL. (박 진행 시간 판정이 아니라 창을 연 동안 박이 그대로인지만 본다.)
 *  스크린샷 101(Pixel 7 — 재생 중 메뉴 → 복원 창, 3.8초 뒤에도 108박·복원 창 그대로).
 */
async function scenarioPlayModalN42() {
  console.log('\n[N-42] (재검수 RV7) 재생 중 모달 창(메뉴·복원·내보내기)은 재생을 멈춘다 — Pixel 7·1280×800 터치');
  const specs = [PIXEL7, W1280_TOUCH];
  const all = await rvRun(specs, 'n42', async ({ page, check, first }) => {
    const { tap, tapIf, cancelBtn, waitResult, snap } = rv6Tools(page);
    // ── S4 main-A 108박 재생 → 메뉴 → 복원: 고르는 동안 시계 멈춤, 취소해도 다시 재생 안 함 ──
    try {
      await rvPrep(page, 'main', 'main-A', 108);
      const b0 = 108;
      await tap('btn-play');
      await page.waitForFunction(() => window.__game.playing() === true, null, { timeout: 3000 });
      await tap('btn-menu');
      const m1 = await snap();
      await tapIf(page.locator('[data-testid=menu-restore]'));
      const m2 = await snap();
      await sleep(3800);
      const m3 = await snap();
      if (first) await shot(page, '101-N42-재생중-메뉴-복원창-멈춤-pixel7', "(재검수 RV7) main-A 108박 '재생' → 메뉴 → '↺ 리허설 복원…' → 3.8초 뒤에도 같은 박·재생 멈춤·복원 창 그대로(1864b0b 는 110박 결과 창이 복원 창을 덮음)");
      check(
        'RV7 재생 중 메뉴 → 복원: 고르는 동안 시계 멈춤·결과 창이 덮지 않음',
        m1.menu && !m1.playing && m2.restore && !m2.playing && m3.restore && !m3.playing && m3.result === null && m3.beat === m2.beat && m2.beat >= b0 && m2.beat < 110,
        `메뉴 열림 ${m1.beat}박 재생 ${m1.playing} → 복원 창 ${m2.restore} ${m2.beat}박 재생 ${m2.playing} 기본값 ${m2.restoreValue} → 3.8초 뒤 ${m3.beat}박 재생 ${m3.playing} 복원 창 ${m3.restore} 결과 ${m3.result} 창 [${m3.modals}]`,
      );
      const hadCancel = await tapIf(cancelBtn());
      await sleep(300);
      const m4 = await snap();
      await sleep(1500);
      const m5 = await snap();
      check(
        "RV7 메뉴에서 연 복원 '취소' → 닫기만(재생 다시 시작 안 함, 초점 메뉴 버튼)",
        hadCancel && !m4.restore && m4.modals.length === 0 && !m5.playing && m5.beat === m2.beat && m5.result === null && m4.focus === 'btn-menu' && m4.inert === 0,
        `취소 버튼 ${hadCancel ? '있음' : '없음(창이 이미 바뀜)'} → 창 [${m4.modals}] 초점 ${m4.focus} inert ${m4.inert} → 1.5초 뒤 ${m5.beat}박 재생 ${m5.playing} 결과 ${m5.result}`,
      );
      if (m5.result === null && m5.beat < 110) {
        await tap('btn-play');
        await waitResult();
        const m6 = await snap();
        check("RV7 다시 '재생'을 누르면 이어서 110박 결과 창", m6.beat === 110 && m6.result !== null, `${m6.beat}박 결과 「${m6.result}」`);
      }
    } catch (e) {
      check('S4 예외', false, String(e.message).split('\n')[0]);
    }
    // ── S5 재생 중 메뉴만 / 메뉴 → 내보내기 창도 연 동안 멈춤 ──
    try {
      await rvPrep(page, 'main', 'main-A', 108);
      await tap('btn-play');
      await page.waitForFunction(() => window.__game.playing() === true, null, { timeout: 3000 });
      await tap('btn-menu');
      const n1 = await snap();
      await sleep(3800);
      const n2 = await snap();
      check('RV7 재생 중 메뉴만 열어도 멈춤(결과 창이 메뉴를 덮지 않음)', n1.menu && !n1.playing && n2.menu && n2.result === null && n2.beat === n1.beat, `메뉴 ${n1.beat}박 재생 ${n1.playing} → 3.8초 뒤 ${n2.beat}박 메뉴 ${n2.menu} 결과 ${n2.result} 창 [${n2.modals}]`);
      if (n2.menu) {
        await tap('menu-close');
        await sleep(250);
        const n3 = await snap();
        check('RV7 메뉴를 닫아도 재생을 다시 시작하지 않음(초점 메뉴 버튼)', !n3.playing && n3.modals.length === 0 && n3.focus === 'btn-menu' && n3.beat === n1.beat, `닫은 뒤 ${n3.beat}박 재생 ${n3.playing} 초점 ${n3.focus}`);
      }
      await rvPrep(page, 'main', 'main-A', 108);
      await tap('btn-play');
      await page.waitForFunction(() => window.__game.playing() === true, null, { timeout: 3000 });
      await tap('btn-menu');
      await tapIf(page.locator('[data-testid=menu-export]'));
      const e1 = await snap();
      await sleep(3800);
      const e2 = await snap();
      check('RV7 재생 중 메뉴 → 내보내기 창도 연 동안 멈춤', e1.exportPanel && e2.exportPanel && e2.result === null && !e2.playing && e2.beat === e1.beat, `내보내기 ${e1.exportPanel} ${e1.beat}박 재생 ${e1.playing} → 3.8초 뒤 ${e2.beat}박 내보내기 ${e2.exportPanel} 결과 ${e2.result}`);
    } catch (e) {
      check('S5 예외', false, String(e.message).split('\n')[0]);
    }
  });
  record(
    'N-42',
    "(재검수 RV7) 재생 중 모달 창은 재생을 멈춤: 재생 중 메뉴 → '↺ 리허설 복원…' 3.8초 동안 박·복원 창 그대로(결과 창이 덮지 않음)·취소해도 다시 재생 안 함, 메뉴만·내보내기만 열어도 멈춤",
    specs.map(envLabel).join(' · '),
    rvVerdict(all),
    rvObs(all),
  );
}

/**
 * N-43 (재검수 RV8 — 검수 stopped-signal.mjs, 56e668a bowSignalFlow) — Pixel 7, 109박 → '한 박' → 110박 인사 실패 패널:
 *  STOPPED(검수 계획 — 해법 B 9박 맏이 쌍못 턱 바퀴→머리 경첩·12박 맏이 턱 바퀴 정지): 래치 줄 전문 '인사 래치 연결 예약이 없음 — 105박 커튼콜에 머리 경첩은 9박 맏이의
 *    쌍못 연결로 턱 바퀴에 이어져 있지만 턱 바퀴가 12박 맏이의 정지로 멈춰 있어 신호가 오지 않음', 패널 어느 줄에도 '신호를 받음' 없음, 판정 관측 줄·처방 줄은 1864b0b 그대로
 *    ('인사 판정: 103~110박 창 안 인사 0회 · 이른 인사 1회(12박 시작) — …(세부 자세 1~4 머리 모두 안 숙임)' · '9박 맏이의 쌍못 연결이 머리 경첩에 이미 신호를 걸어 …'),
 *    엔진 기록: 105박 시작 턱 바퀴 멈춤·가동 이력 5~11박 끝·멈춘 박 12(맏이 정지 받아들여짐)·105박 이벤트 0·머리 N·N·N·N·outcome 인사 0·이른 1.
 *  갈래 대조(같은 검사 rv8CheckLatch — 각 갈래 = 엔진 기록): IDLE(RV8_IDLE_SIGNAL_ITEMS — 해법 B 5박 막내 턱 바퀴 가동·9박 래치 빼고 9박 쌍못 턱 바퀴→머리 경첩:
 *    '…턱 바퀴가 가동되지 않아 신호가 오지 않음', 0..104박 끝 가동 이력 없음) · QUIET(M6 K5 LOST: '…날개 바퀴에 이어져 있고 날개 바퀴는 가동 중이지만 105박에는 쌍못이
 *    발화하지 않아 신호가 오지 않음', 날개 바퀴 가동·105박 c = 3 ∉ 쌍못 자리 {0,1}).
 *  1864b0b: 세 계획 모두 '…신호를 받음'(엔진은 발화 없음) → FAIL. 스크린샷 102(STOPPED 110박 패널).
 */
const RV8_LATCH_STOPPED = '인사 래치 연결 예약이 없음 — 105박 커튼콜에 머리 경첩은 9박 맏이의 쌍못 연결로 턱 바퀴에 이어져 있지만 턱 바퀴가 12박 맏이의 정지로 멈춰 있어 신호가 오지 않음';
const RV8_JUDGED_STOPPED = '인사 판정: 103~110박 창 안 인사 0회 · 이른 인사 1회(12박 시작) — 105박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 모두 안 숙임)';
const RV8_FIX_STOPPED = '9박 맏이의 쌍못 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸기(그러면 9박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)';
const RV8_CASES = [
  {
    id: 'STOPPED',
    what: '검수 stopped-signal — 해법 B 9박 맏이 쌍못(턱 바퀴→머리 경첩)·12박 맏이 턱 바퀴 정지',
    sol: 'main-B',
    ...RV8_STOPPED_EDIT,
    want: 'stopped',
    exact: { latch: RV8_LATCH_STOPPED, judged: RV8_JUDGED_STOPPED, fix: RV8_FIX_STOPPED },
    shot: ['102-N43-멈춘바퀴-래치줄-신호안옴-110박-pixel7', "(재검수 RV8, 검수 stopped-signal 계획) 110박 인사 실패 패널 래치 줄 '…쌍못 연결로 턱 바퀴에 이어져 있지만 턱 바퀴가 12박 맏이의 정지로 멈춰 있어 신호가 오지 않음'(1864b0b '…턱 바퀴 신호를 받음')"],
  },
  {
    id: 'IDLE',
    what: '해법 B 5박 막내 턱 바퀴 가동·9박 래치 빼고 9박 맏이 쌍못(턱 바퀴→머리 경첩) — 가동된 적 없는 바퀴(B:Q113 꼴)',
    sol: 'main-B',
    remove: [
      [5, 'maknae'],
      [9, 'mat'],
    ],
    add: [[9, 'mat', ATT('wingNail', 'jawWheel', 'headHinge')]],
    want: 'idle',
  },
  {
    id: 'QUIET',
    what: 'M6 K5 LOST — 9박 맏이 쌍못(날개 바퀴→머리 경첩)·12박 쌍못 꼬리 부채·14박 둘째 꼬리 캠·17박 교대',
    sol: 'main-B',
    remove: [
      [9, 'mat'],
      [6, 'dul'],
      [15, 'dul'],
    ],
    add: [
      [9, 'mat', ATT('wingNail', 'wingWheel', 'headHinge')],
      [12, 'mat', ATT('wingNail', 'wingWheel', 'tailFan')],
      [14, 'dul', ATT('tailCam', 'tailWheel', 'tailFan')],
      [17, 'dul', { type: 'handover' }],
    ],
    want: 'quiet-wheel',
  },
];
async function scenarioStoppedSignalN43() {
  console.log('\n[N-43] (재검수 RV8) 인사 래치 줄: 연결과 커튼콜 박 신호 수신을 가름(멈춘 바퀴·가동 안 된 바퀴·가동 중 발화 없음) = 엔진 기록 — Pixel 7');
  const env = envLabel(PIXEL7);
  const { ctx, page } = await openPage(PIXEL7, 'n43');
  const rows = [];
  try {
    await fresh(page);
    await g(page, () => window.__game.load('main'));
    await settle(page);
    for (const c of RV8_CASES) {
      const row = { id: c.id, what: c.what, bad: [], obs: '' };
      const bad = (m) => row.bad.push(m);
      try {
        await closePanel(page);
        await g(
          page,
          (c) => {
            const p = window.__game.solutions().find((s) => s.id === c.sol).plan;
            p.entries = p.entries.filter((e) => !c.remove.some(([b, a]) => e.beat === b && e.actor === a));
            p.entries.push(...c.add.map(([beat, actor, action]) => ({ beat, actor, action })));
            window.__game.setPlan(p);
            window.__game.select(null);
            window.__game.goto(109);
          },
          { sol: c.sol, remove: c.remove, add: c.add },
        );
        await page.evaluate(() => window.scrollTo(0, 0));
        await settle(page);
        await page.tap('[data-testid=btn-step]');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 30000 });
        await settle(page);
        const panel = await g(page, () => {
          const p = document.querySelector('[data-testid=fail-panel]');
          return {
            head: p?.querySelector('h2')?.textContent?.trim() ?? null,
            lines: [...(p?.querySelectorAll('.diag') ?? [])].map((d) => ({
              kind: d.classList.contains('fix') ? 'fix' : 'cause',
              go: d.querySelector('[data-testid^=diag-go-]')?.getAttribute('data-testid') ?? null,
              text: d.querySelector('.dtext')?.textContent?.trim() ?? '',
            })),
            all: p?.textContent ?? '',
          };
        });
        const eng = await g(page, () => {
          const o = window.__game.outcome();
          const plan = window.__game.plan();
          return {
            beat: window.__game.beat(),
            bowCount: o.bowCount,
            earlyBows: o.earlyBows,
            bowFail: o.failures.some((f) => f.beat === 110 && f.reason === 'BOW'),
            latch: plan.entries.filter((e) => e.action.type === 'attach' && e.action.tool === 'bowLatch').map((e) => e.beat),
            hinge: plan.entries.filter((e) => e.action.type === 'attach' && e.action.actuator === 'headHinge').map((e) => ({ beat: e.beat, actor: e.actor, tool: e.action.tool, source: e.action.source })),
          };
        });
        if (c.shot) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await shot(page, c.shot[0], c.shot[1]);
        }
        const latchLines = panel.lines.filter((l) => l.text.startsWith('인사 래치 연결 예약이 없음'));
        const judged = panel.lines.filter((l) => l.text.startsWith('인사 판정:'));
        if (eng.beat !== 110 || !eng.bowFail) bad(`110박 BOW 실패 아님(${eng.beat}박)`);
        if (eng.latch.length) bad(`계획에 래치 연결(${eng.latch.join('·')}박)`);
        if (latchLines.length !== 1) bad(`래치 줄 ${latchLines.length}개(기대 1)`);
        const received = panel.lines.filter((l) => /신호를 받음/.test(l.text));
        if (c.want !== 'fires' && received.length) bad(`'신호를 받음' 줄 ${received.length}개 「${received[0].text}」`);
        if (c.exact) {
          const fixes = panel.lines.filter((l) => l.kind === 'fix');
          if (latchLines[0]?.text !== c.exact.latch) bad(`래치 줄 전문 다름 「${latchLines[0]?.text ?? ''}」`);
          if (judged.length !== 1 || judged[0].text !== c.exact.judged) bad(`판정 관측 줄 다름 「${judged.map((l) => l.text).join(' | ')}」`);
          if (!fixes.some((l) => l.text === c.exact.fix)) bad(`처방 줄 다름 「${fixes.map((l) => l.text).join(' | ')}」`);
        }
        const sr = await bowSignalRecord(page, 105);
        const exp = rv8Expect(sr);
        if (exp.kind !== c.want) bad(`엔진 기록 갈래 '${RV8_KIND_WORD[exp.kind]}' ≠ 이 사례 기대 '${RV8_KIND_WORD[c.want]}'(계획 준비 확인)`);
        let v = { kind: '?', bad: [] };
        if (latchLines.length === 1) v = rv8CheckLatch(latchLines[0].text, sr, eng.hinge);
        for (const m of v.bad) bad(`래치 줄 ${m}`);
        // '신호가 오지 않음'이면 105박 머리 경첩 이벤트 0·네 세부 자세 인사 분류가 하나(이 세 계획 — 일반 성질은 아님, follow 재집계 Y81)
        if (c.id === 'STOPPED') {
          if (sr.events.some((e) => /머리 경첩/.test(e))) bad(`105박 머리 경첩 이벤트 「${sr.events.join(' | ')}」`);
          if (sr.poses.join('') !== 'NNNN') bad(`105박 머리 ${sr.poses.join('·')} ≠ N·N·N·N`);
          if (eng.bowCount !== 0 || eng.earlyBows !== 1) bad(`outcome 인사 ${eng.bowCount}·이른 ${eng.earlyBows} ≠ 0·1`);
        }
        row.obs =
          `${eng.beat}박 「${panel.head}」 래치 줄 갈래 '${RV8_KIND_WORD[v.kind] ?? v.kind}'(기대 '${RV8_KIND_WORD[c.want]}') / 엔진 ${rv8RecStr(sr, exp)}·105박 이벤트 ${sr.events.length}·머리 ${sr.poses.join('') || '-'}·outcome 인사 ${eng.bowCount}·이른 ${eng.earlyBows} → ` +
          `패널 ${panel.lines.map((l) => `${l.kind === 'fix' ? '고칠 것' : '원인'}${l.go ? `[${l.go.replace('diag-go-', '')}박]` : ''} 「${l.text}」`).join(' ')}`;
      } catch (e) {
        bad(`예외 ${String(e.message).split('\n')[0]}`);
      }
      rows.push(row);
    }
  } finally {
    await closePage(ctx, page);
  }
  record(
    'N-43',
    "(재검수 RV8) 인사 실패 래치 줄은 연결과 커튼콜 박 신호 수신을 가름: 검수 stopped-signal 계획 '…턱 바퀴에 이어져 있지만 턱 바퀴가 12박 맏이의 정지로 멈춰 있어 신호가 오지 않음'·'신호를 받음' 없음·판정 관측 줄·처방 줄 그대로, 가동 안 된 바퀴·가동 중 발화 없음 갈래도 엔진 기록과 같음",
    env,
    rows.length === RV8_CASES.length && rows.every((r) => !r.bad.length) ? 'PASS' : 'FAIL',
    rows.map((r) => `${r.id}(${r.what}): ${r.obs}${r.bad.length ? ` ✕ ${r.bad.join(' ✕ ')}` : ''}`).join(' / '),
  );
}

/**
 * N-44 (재검수 RV9 — 검수 webkit-cue.py·webkit-view.json, 담당 재현 ui-b/failpanel.cjs rv9 단언 그대로 + 꼬리 전문) — iPad Pro 11 프로필(Chromium — WebKit 은 이 환경에서
 *  실행 불가, QA W-1)·Pixel 7: N-43 STOPPED 계획 109박 → '한 박' → 110박(35박 마지막 퇴장 뒤 — 잠김) 실패 패널의 꼬리(fail-tail) =
 *  '🔒 {L}박 마지막 퇴장 뒤라 무대 입력이 잠겨 있습니다. ‘N박 보기’로 원인을 확인한 뒤 ‘↺ 리허설 복원…’(기본 {L−1}박)으로 돌아가 그 박 계획을 고치세요.'(L = 엔진 lastExitBeat 35,
 *  '바로 고칠 수 있습니다' 없음), 그 '기본 N박' = 패널 '↺ 리허설 복원…' 창 기본값 = L−1(34), '9박 보기' 뒤 잠금 이유 '…35박 마지막 퇴장 …'·행동 바 '…34박으로 복원…'·
 *  잠금 칩 '↺ 34박으로 복원…' 창 기본값 34.
 *  1864b0b: 꼬리 '‘N박 보기’를 누르면 … 바로 고칠 수 있습니다.'(잠긴 화면과 어긋남) → FAIL. 스크린샷 103(iPad Pro 11 — 110박 잠긴 실패 패널 꼬리).
 */
async function scenarioLockTailN44() {
  console.log('\n[N-44] (재검수 RV9) 잠긴 실패 패널 꼬리 = 원인 확인 → 복원 → 수정(기본 L−1박) — iPad Pro 11(Chromium)·Pixel 7');
  const specs = [IPADPRO11, PIXEL7];
  const all = await rvRun(specs, 'n44', async ({ page, check, first }) => {
    const tid = (id) => page.locator(`[data-testid="${id}"]`).first();
    const rd = () =>
      g(page, () => {
        const q = (s) => document.querySelector(`[data-testid="${s}"]`);
        const fp = q('fail-panel');
        const st = window.__game.state();
        return {
          beat: window.__game.beat(),
          locked: st?.locked ?? null,
          lastExit: st?.lastExitBeat ?? null,
          panel: fp ? (fp.querySelector('h2')?.innerText ?? '') : null,
          tail: fp ? ((fp.querySelector('[data-testid=fail-tail]') ?? [...fp.children].find((x) => x.tagName === 'P'))?.innerText ?? null) : null,
          diagGo: fp ? [...fp.querySelectorAll('[data-testid^="diag-go-"]')].map((b) => b.dataset.testid) : [],
          lockReason: q('lock-reason')?.innerText ?? null,
          entryLine: q('entry-line')?.innerText ?? null,
          restoreValue: q('restore-range')?.value ?? null,
        };
      });
    const closeRestore = async () => {
      const c = page.locator('[data-testid="restore-panel"] button', { hasText: '취소' }).first();
      if (await c.count()) await c.tap().catch(() => {});
      await sleep(150);
    };
    const o = {};
    try {
      await rvPrep(page, 'main', 'main-B', 109, RV8_STOPPED_EDIT);
      await tid('btn-step').tap();
      await page.waitForSelector('[data-testid=fail-panel]', { timeout: 30000 });
      await sleep(150);
      const s110 = await rd();
      Object.assign(o, { beat: s110.beat, locked: s110.locked, lastExit: s110.lastExit, panel: s110.panel, tail: s110.tail, diagGo: s110.diagGo });
      if (first) await shot(page, '103-N44-잠긴110박-실패패널-꼬리-복원순서-ipadpro11', "(재검수 RV9) 35박 마지막 퇴장 뒤 잠긴 110박 실패 패널 꼬리 '🔒 35박 마지막 퇴장 뒤라 무대 입력이 잠겨 있습니다. ‘N박 보기’로 원인을 확인한 뒤 ‘↺ 리허설 복원…’(기본 34박)으로 …'(1864b0b '…바로 고칠 수 있습니다')");
      if (!s110.diagGo.includes('diag-go-9')) throw new Error('110박 패널에 diag-go-9 없음');
      await tid('diag-go-9').tap();
      await page.waitForSelector('[data-testid="lock-reason"]', { timeout: 8000 });
      const s9 = await rd();
      o.afterView9 = { lockReason: s9.lockReason, entryLine: s9.entryLine, panel: s9.panel };
      const chip = tid('btn-lock-restore');
      o.lockChip = (await chip.count()) ? await chip.innerText() : null;
      if (o.lockChip) {
        await chip.tap();
        await page.waitForSelector('[data-testid="restore-panel"]');
        o.restoreFromLockChip = Number((await rd()).restoreValue);
        await closeRestore();
      }
      await rvPrep(page, 'main', 'main-B', 109, RV8_STOPPED_EDIT);
      await tid('btn-step').tap();
      await page.waitForSelector('[data-testid="fail-panel"]');
      await tid('btn-fail-restore').tap();
      await page.waitForSelector('[data-testid="restore-panel"]');
      o.restoreFromPanel = Number((await rd()).restoreValue);
      await closeRestore();
    } catch (e) {
      o.err = String(e.message).split('\n')[0];
    }
    const L = o.lastExit;
    const tail = o.tail ?? '';
    const want = `🔒 ${L}박 마지막 퇴장 뒤라 무대 입력이 잠겨 있습니다. ‘N박 보기’로 원인을 확인한 뒤 ‘↺ 리허설 복원…’(기본 ${L - 1}박)으로 돌아가 그 박 계획을 고치세요.`;
    const base = `${o.beat}박 「${o.panel}」 잠김 ${o.locked}·L ${L} — 꼬리 「${tail}」`;
    check('locked110 (110박 잠김·L 35)', o.locked === true && L === 35, base);
    check('tailLocked (🔒·L박 마지막 퇴장·바로 고칠 수 있습니다 없음)', tail.startsWith('🔒') && tail.includes(`${L}박 마지막 퇴장`) && !tail.includes('바로 고칠 수 있습니다'), `꼬리 「${tail}」`);
    check("tailOrder ('N박 보기' → 원인 → '↺ 리허설 복원…' → 고치세요)", /‘N박 보기’.*원인.*‘↺ 리허설 복원…’.*고치세요/.test(tail), `꼬리 「${tail}」`);
    check('tailExact (꼬리 전문 = 계약 문장, L = 엔진 lastExitBeat)', tail === want, `기대 「${want}」`);
    check("tailDefaultMatchesPanelRestore (꼬리 '기본 N박' = 패널 복원 창 기본값 = L−1)", o.restoreFromPanel === L - 1 && tail.includes(`기본 ${o.restoreFromPanel}박`), `패널 '↺ 리허설 복원…' 창 기본값 ${o.restoreFromPanel}`);
    check("lockChipDefaultSame ('9박 보기' 뒤 잠금 칩 '↺ L−1박으로 복원…' 창 기본값 L−1)", o.restoreFromLockChip === L - 1 && (o.lockChip ?? '').includes(`${L - 1}박으로 복원`), `칩 「${o.lockChip}」 창 기본값 ${o.restoreFromLockChip}`);
    check(
      "view9FlashConsistent ('9박 보기' 뒤 행동 바 '…L−1박으로 복원…'·잠금 이유 'L박 마지막 퇴장')",
      (o.afterView9?.entryLine ?? '').includes(`${L - 1}박으로 복원`) && (o.afterView9?.lockReason ?? '').includes(`${L}박 마지막 퇴장`),
      `잠금 이유 「${(o.afterView9?.lockReason ?? '').replace(/\n/g, ' ')}」 행동 바 「${o.afterView9?.entryLine ?? ''}」`,
    );
    if (o.err) check('흐름 예외', false, o.err);
  });
  record(
    'N-44',
    "(재검수 RV9) 잠긴 커서(35박 마지막 퇴장 뒤)의 110박 실패 패널 꼬리 fail-tail = '🔒 … ‘N박 보기’로 원인을 확인한 뒤 ‘↺ 리허설 복원…’(기본 34박)으로 돌아가 …' — 패널·잠금 칩 복원 창 기본값 34·'9박 보기' 뒤 잠금 안내와 일치",
    specs.map(envLabel).join(' · '),
    rvVerdict(all),
    rvObs(all),
  );
}

/**
 * N-45 (재검수 RV10 — 검수 dragon-rv-boundary.py partialfail·failed_end, 담당 재현 ui-b/failpanel.cjs rv10 단언 그대로) — 1280×800 터치:
 *  partial 리허설 1 reh1-small-clamp 15박 → '한 박' → 16박 실패 패널 → 새로고침 → '계속하기' → 같은 16박 패널(같은 diag-go 줄·채움)·잠기지 않은 꼬리 문구 그대로 →
 *    Esc → 타임라인 16박 → '16박 실패 원인 다시 보기'(btn-fail-reopen) → 16박 패널; 진단 Worker 스크립트를 3초 늦춘 새로고침 → 계속하기도 같은 줄로 채움
 *  end 21박 → '한 박' → 22박 '✕ 실패' 결과 창의 '✕ 16박 실패 원인 보기'(btn-result-failpanel) → 16박 패널 → '계속 보기' → 결과 창; 새로고침 → 계속하기 뒤 결과 창에도 같은 버튼 →
 *    16박 패널; 결과 창 Esc → 타임라인 16박 → '16박 실패 원인 다시 보기'.
 *  1864b0b: 새로고침 뒤 패널·다시 보기 버튼이 사라지고 결과 창에 패널 버튼이 없음 → FAIL. 스크린샷 104(이어하기 뒤 다시 뜬 16박 패널).
 */
async function scenarioResumeFailN45() {
  console.log("\n[N-45] (재검수 RV10) 실패 중 이어하기 — 저장 박 실패 패널 다시·'다시 보기'·결과 창 '✕ 16박 실패 원인 보기' — 1280×800 터치");
  const UNLOCKED_TAIL = '‘N박 보기’를 누르면 그 박의 세부 자세(누락·돌출·노출 표시)를 보고 그 배우의 그 박 계획을 바로 고칠 수 있습니다.';
  const specs = [W1280_TOUCH];
  const all = await rvRun(specs, 'n45', async ({ page, check, first }) => {
    const tid = (id) => page.locator(`[data-testid="${id}"]`).first();
    const rd = () =>
      g(page, () => {
        const q = (s) => document.querySelector(`[data-testid="${s}"]`);
        const fp = q('fail-panel');
        const res = q('result');
        return {
          beat: window.__game.beat(),
          failPanel: fp ? (fp.querySelector('h2')?.innerText ?? '') : null,
          failTail: fp ? ([...fp.children].find((x) => x.tagName === 'P')?.innerText ?? null) : null,
          failDiagGo: fp ? [...fp.querySelectorAll('[data-testid^="diag-go-"]')].map((b) => b.dataset.testid) : [],
          failReopen: q('btn-fail-reopen')?.getAttribute('aria-label') ?? null,
          result: res ? (res.querySelector('h2')?.innerText ?? '') : null,
          resultFailPanelBtn: q('btn-result-failpanel')?.innerText ?? null,
          resultDiagGo: res ? [...res.querySelectorAll('[data-testid^="diag-go-"]')].map((b) => b.dataset.testid) : [],
        };
      });
    const waitFilled = (ms = 30000) =>
      page
        .waitForFunction(
          () => {
            const fp = document.querySelector('[data-testid="fail-panel"]');
            return !!fp && !fp.querySelector('[data-testid="diag-pending"]');
          },
          null,
          { timeout: ms },
        )
        .then(
          () => true,
          () => false,
        );
    const resume = async (n) => {
      await sleep(400); // 저장(persist) 여유
      await page.reload();
      await page.waitForSelector('[data-testid="btn-continue"]', { timeout: 15000 });
      await tid('btn-continue').tap();
      await page.waitForFunction((n) => window.__game && window.__game.beat() === n, n, { timeout: 20000 });
      await sleep(600);
    };
    const p = {};
    try {
      await rvPrep(page, 'rehearsal1', 'reh1-small-clamp', 15);
      await tid('btn-step').tap();
      await waitFilled();
      p.inSession = await rd();
      await resume(16);
      p.filled = await waitFilled(20000);
      p.resumed = await rd();
      if (first) await shot(page, '104-N45-새로고침-계속하기-16박-실패패널-1280x800', "(재검수 RV10) 리허설 1 작은 집게 16박 실패 직후 새로고침 → '계속하기': 그 박 실패 원인 패널이 다시 뜸(1864b0b 는 패널·다시 보기 버튼이 사라짐)");
      if (p.resumed.failPanel !== null) await page.keyboard.press('Escape');
      await sleep(200);
      await tid('tl-head-16')
        .tap({ timeout: 5000 })
        .catch((e) => (p.tlTapErr = String(e.message).split('\n')[0]));
      await sleep(250);
      p.inspect16 = await rd();
      const reopen = tid('btn-fail-reopen');
      if (await reopen.count()) {
        await reopen.tap();
        await page.waitForSelector('[data-testid="fail-panel"]');
        p.reopened = await rd();
      }
      let workerReqs = 0;
      await page.route('**/diagWorker*.js', async (route) => {
        workerReqs++;
        await sleep(3000);
        await route.continue();
      });
      await resume(16);
      p.slowWorkerFilled = await waitFilled(20000);
      p.slowWorker = await rd();
      p.slowWorkerReqs = workerReqs;
      await page.unroute('**/diagWorker*.js');
    } catch (e) {
      p.err = String(e.message).split('\n')[0];
    }
    const ps = (x) => (x ? `${x.beat}박 패널 「${x.failPanel}」 줄 [${x.failDiagGo.map((d) => d.replace('diag-go-', '')).join(',')}] 다시 보기 「${x.failReopen}」` : '-');
    check('partial inSessionPanel16 (세션 안 16박 패널·다시 보기)', p.inSession?.failPanel === '16박에서 멈춤 — 실패' && !!p.inSession?.failReopen, ps(p.inSession));
    check("partial resumedPanel16 (새로고침 → '계속하기' → 16박 패널)", p.resumed?.beat === 16 && p.resumed?.failPanel === '16박에서 멈춤 — 실패', ps(p.resumed));
    check('partial resumedPanelFilled (줄 채움)', p.filled === true && (p.resumed?.failDiagGo ?? []).length > 0, `채움 ${p.filled}`);
    check('partial resumedDiagSameAsSession (세션 안과 같은 줄)', JSON.stringify(p.resumed?.failDiagGo ?? null) === JSON.stringify(p.inSession?.failDiagGo ?? []), `세션 [${(p.inSession?.failDiagGo ?? []).join(',')}] / 이어하기 [${(p.resumed?.failDiagGo ?? []).join(',')}]`);
    check('partial unlockedTailUnchanged (잠기지 않은 꼬리 문구 그대로)', p.resumed?.failTail === UNLOCKED_TAIL && p.inSession?.failTail === UNLOCKED_TAIL, `꼬리 「${p.resumed?.failTail ?? '-'}」`);
    check("partial reopenButton16 (타임라인 16박 → '16박 실패 원인 다시 보기')", p.inspect16?.failReopen === '16박 실패 원인 다시 보기', `${p.tlTapErr ? `타임라인 탭 오류 ${p.tlTapErr} · ` : ''}${ps(p.inspect16)}`);
    check('partial reopenOpensPanel16 (다시 보기 → 16박 패널)', p.reopened?.failPanel === '16박에서 멈춤 — 실패', ps(p.reopened));
    check('partial slowWorkerPanel16 (진단 Worker 3초 늦춤 → 16박 패널·채움)', p.slowWorker?.failPanel === '16박에서 멈춤 — 실패' && p.slowWorkerFilled === true, `${ps(p.slowWorker)} 채움 ${p.slowWorkerFilled} Worker 요청 ${p.slowWorkerReqs}`);
    check('partial slowWorkerSameDiag (같은 줄)', JSON.stringify(p.slowWorker?.failDiagGo ?? null) === JSON.stringify(p.inSession?.failDiagGo ?? []), `[${(p.slowWorker?.failDiagGo ?? []).join(',')}]`);
    if (p.err) check('partial 흐름 예외', false, p.err);

    const e = {};
    try {
      await rvPrep(page, 'rehearsal1', 'reh1-small-clamp', 21);
      await tid('btn-step').tap();
      await page.waitForSelector('[data-testid="result"]');
      e.inSession = await rd();
      const b = tid('btn-result-failpanel');
      if (await b.count()) {
        await b.tap();
        await waitFilled();
        e.panelFromResult = await rd();
        await tid('btn-fail-continue').tap();
        await page.waitForSelector('[data-testid="result"]');
        e.backToResult = await rd();
      }
      await resume(22);
      await page.waitForSelector('[data-testid="result"]', { timeout: 8000 }).catch(() => {});
      e.resumed = await rd();
      const b2 = tid('btn-result-failpanel');
      if (await b2.count()) {
        await b2.tap();
        await waitFilled();
        e.panelFromResumedResult = await rd();
        await tid('btn-fail-continue').tap();
        await page.waitForSelector('[data-testid="result"]');
      }
      await page.keyboard.press('Escape');
      await sleep(200);
      await tid('tl-head-16')
        .tap({ timeout: 5000 })
        .catch((x) => (e.tlTapErr = String(x.message).split('\n')[0]));
      await sleep(250);
      e.inspect16 = await rd();
    } catch (x) {
      e.err = String(x.message).split('\n')[0];
    }
    const rs = (x) => (x ? `${x.beat}박 결과 「${x.result}」 패널 버튼 「${x.resultFailPanelBtn}」 결과 줄 [${x.resultDiagGo.map((d) => d.replace('diag-go-', '')).join(',')}] 패널 「${x.failPanel}」` : '-');
    check("end resultInSession (22박 '✕ 실패' 결과 창 '✕ 16박 실패 원인 보기')", e.inSession?.result === '✕ 실패' && e.inSession?.resultFailPanelBtn === '✕ 16박 실패 원인 보기', rs(e.inSession));
    check('end resultDiagKept (결과 창 첫 실패 원인 줄 그대로)', (e.inSession?.resultDiagGo ?? []).length > 0, rs(e.inSession));
    check('end panelFromResult16 (그 버튼 → 16박 패널·줄)', e.panelFromResult?.failPanel === '16박에서 멈춤 — 실패' && (e.panelFromResult?.failDiagGo ?? []).length > 0, ps(e.panelFromResult));
    check("end continueBackToResult (패널 '계속 보기' → 결과 창)", e.backToResult?.result === '✕ 실패', rs(e.backToResult));
    check("end resumedResultButton (새로고침 → '계속하기' 결과 창에도 같은 버튼)", e.resumed?.result === '✕ 실패' && e.resumed?.resultFailPanelBtn === '✕ 16박 실패 원인 보기', rs(e.resumed));
    check('end panelFromResumedResult16 (그 버튼 → 16박 패널)', e.panelFromResumedResult?.failPanel === '16박에서 멈춤 — 실패', ps(e.panelFromResumedResult));
    check("end reopenAfterResume22 (결과 창 Esc → 타임라인 16박 → '16박 실패 원인 다시 보기')", e.inspect16?.failReopen === '16박 실패 원인 다시 보기', `${e.tlTapErr ? `타임라인 탭 오류 ${e.tlTapErr} · ` : ''}${ps(e.inspect16)}`);
    if (e.err) check('end 흐름 예외', false, e.err);
  });
  record(
    'N-45',
    "(재검수 RV10) 실패 중 이어하기: 16박 실패 직후 새로고침 → '계속하기'에 그 박 실패 패널·'16박 실패 원인 다시 보기'(Worker 늦어도 같은 줄), 22박 실패 결과 창 '✕ 16박 실패 원인 보기' → 16박 패널 → '계속 보기' → 결과 창(이어하기 뒤에도)",
    specs.map(envLabel).join(' · '),
    rvVerdict(all),
    rvObs(all),
  );
}

/** result-reopen.cjs SNAP — 결과 창·'다음 무대'·실패 패널·한 박/재생·'🏁 결과'(보임·화면 안·가운데 점·크기·이름·inert)·초점·스크롤 */
const RR_SNAP = () => {
  const q = (s) => document.querySelector(`[data-testid="${s}"]`);
  const G = window.__game;
  const ae = document.activeElement;
  const rb = q('btn-result-reopen');
  const r = rb ? rb.getBoundingClientRect() : null;
  const vis = !!rb && !!r && r.width > 0 && r.height > 0 && !rb.closest('[hidden]') && getComputedStyle(rb).visibility !== 'hidden';
  let hit = null;
  if (vis) {
    const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    hit = !!t && (t === rb || rb.contains(t));
  }
  const de = document.documentElement;
  const card = q('result');
  return {
    lv: G.levelId(),
    beat: G.beat(),
    result: card?.querySelector('h2')?.innerText ?? null,
    next: !!q('btn-result-next'),
    failpanelBtn: q('btn-result-failpanel')?.innerText ?? null,
    firstFail: card?.querySelector('.fail-list li div')?.textContent ?? null,
    failPanel: q('fail-panel')?.querySelector('h2')?.innerText ?? null,
    stepEnabled: !q('btn-step')?.disabled,
    playEnabled: !q('btn-play')?.disabled,
    playShown: !!q('btn-play') && q('btn-play').getClientRects().length > 0 && !q('btn-play').closest('[hidden]'),
    ctlRight: Math.round(
      Math.max(...[...document.querySelectorAll('nav.controls > button, nav.controls .seg-btn')].filter((b) => b.getClientRects().length && !b.closest('[hidden]')).map((b) => b.getBoundingClientRect().right)),
    ),
    innerW: innerWidth,
    reopen: rb
      ? {
          visible: vis,
          inView: vis && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth,
          hit,
          w: Math.round(r.width),
          h: Math.round(r.height),
          name: rb.getAttribute('aria-label'),
          text: rb.innerText.replace(/\s+/g, ' ').trim(),
          disabled: rb.disabled,
          inert: !!rb.closest('[inert]'),
        }
      : null,
    focus: ae && ae !== document.body ? (ae.dataset?.testid ?? ae.tagName) : 'BODY',
    firstBtn: card ? (card.querySelector('button')?.dataset?.testid ?? null) : null,
    modals: [...document.querySelectorAll('[role=dialog]')].map((x) => x.dataset.testid),
    scrollY: Math.round(window.scrollY),
    hScroll: Math.max(de.scrollWidth, document.body.scrollWidth) > innerWidth,
    vScroll: de.scrollHeight > innerHeight + 1,
  };
};

/**
 * N-46 (재검수 RV6 보강 — ui-c, 담당 재현 ui-c/result-reopen.cjs A0~A3·B1~B4·C1~C2·D1~D3·E 단언 그대로) — Pixel 7 세로·Pixel 7 가로·1280×800 터치:
 *  결과 창을 Esc·바깥 탭으로 닫으면 마지막 박 진행 조작 줄('재생' 자리)에 '🏁 결과'(btn-result-reopen — 스크롤 없이 화면 안·44px 이상·이름·가운데 점이 그 버튼·inert 아님·
 *  가로 스크롤 없음·조작 줄 오른끝 ≤ 화면 폭) → 누르면 같은 결과 창(성공이면 '다음 무대'·실패면 첫 실패 줄·'✕ 16박 실패 원인 보기', 초점 처음과 같은 첫 버튼) →
 *  그 창 Esc 면 초점 '🏁 결과'. A 리허설 1 22박 바깥 탭 / B Esc → Tab 으로 닿음 → Enter → '다음 무대' 터치 → 리허설 2 0박 / C 종합 무대 110박 / D 22박 '✕ 실패'
 *  (결과 창 '✕ 16박 실패 원인 보기' → 비모달 16박 패널 중에도 '🏁 결과') / E 21박·메뉴(모달) 열림·결과 창 열림에서는 숨김, 메뉴 닫으면 다시, 되감으면 사라지고 '재생' 돌아옴.
 *  1864b0b·1ba1c57: 버튼이 없어 결과·'다음 무대'로 돌아갈 화면 길이 없음(갇힘) → FAIL. 스크린샷 105(Pixel 7 — 바깥 탭 뒤 '🏁 결과').
 */
async function scenarioResultReopenN46() {
  console.log("\n[N-46] (재검수 RV6 보강) 결과 창을 Esc·바깥 탭으로 닫은 뒤 '🏁 결과'로 다시 — Pixel 7 세로·가로·1280×800 터치");
  const specs = [PIXEL7, PIXEL7_LAND, W1280_TOUCH];
  const all = await rvRun(specs, 'n46', async ({ page, check, first }) => {
    const snap = () => g(page, RR_SNAP);
    const tap = (id) => page.locator(`[data-testid="${id}"]`).first().tap({ timeout: 3000 });
    const has = async (id) => (await page.locator(`[data-testid="${id}"]:visible`).count()) > 0;
    const stepToResult = async () => {
      await tap('btn-step');
      await page.waitForSelector('[data-testid=result]', { timeout: 15000 }).catch(() => null);
      await sleep(250);
    };
    const tapOutside = async () => {
      const pt = await g(page, () => {
        const wrap = document.querySelector('.overlay.modal');
        const card = document.querySelector('[data-testid=result]');
        if (!wrap || !card) return null;
        const c = card.getBoundingClientRect();
        const cands = [
          [6, 6],
          [innerWidth - 6, 6],
          [6, innerHeight - 6],
          [innerWidth - 6, innerHeight - 6],
          [c.left / 2, innerHeight / 2],
          [innerWidth / 2, c.top / 2],
        ];
        for (const [x, y] of cands) if (document.elementFromPoint(x, y) === wrap) return { x, y };
        return null;
      });
      if (!pt) return false;
      await page.touchscreen.tap(pt.x, pt.y);
      await sleep(300);
      return true;
    };
    const reopenOk = (s) =>
      !!s.reopen && s.reopen.visible && s.reopen.inView && s.reopen.hit && s.reopen.w >= 44 && s.reopen.h >= 44 && !!s.reopen.name && !s.reopen.disabled && !s.reopen.inert && !s.hScroll && s.ctlRight <= s.innerW;
    const reopenStr = (s) =>
      (s.reopen ? `보임 ${s.reopen.visible}·화면 안 ${s.reopen.inView}·가운데 점 ${s.reopen.hit}·${s.reopen.w}×${s.reopen.h}·이름 「${s.reopen.name}」·글 「${s.reopen.text}」` : '없음') +
      ` · '재생' ${s.playShown ? '보임' : '숨김'} · 조작 줄 오른끝 ${s.ctlRight}/${s.innerW}`;
    // ── A 리허설 1 reh1-A 22박 성공 결과 → 바깥 탭 ──
    try {
      await rvPrep(page, 'rehearsal1', 'reh1-A', 21);
      await stepToResult();
      const a0 = await snap();
      check("A0 결과 창이 떠 있는 동안 '🏁 결과' 없음", a0.result && (!a0.reopen || !a0.reopen.visible), `결과 「${a0.result}」 다음무대 ${a0.next} 초점 ${a0.focus} · 버튼 ${reopenStr(a0)}`);
      const tapped = await tapOutside();
      const a1 = await snap();
      if (first) await shot(page, '105-N46-결과창-바깥탭뒤-결과버튼-pixel7', "(재검수 RV6 보강) 리허설 1 22박 결과 창을 바깥 탭으로 닫은 뒤: 진행 조작 줄 '재생' 자리에 '🏁 결과'(1864b0b·1ba1c57 은 한 박·재생 비활성 — 결과·'다음 무대'로 돌아갈 길 없음)");
      check(
        "A1 바깥 탭으로 닫은 뒤 마지막 박에 '🏁 결과'(스크롤 없이·44px·이름)",
        tapped && a1.beat === 22 && !a1.result && !a1.stepEnabled && !a1.playEnabled && reopenOk(a1) && a1.scrollY === 0,
        `바깥 탭 ${tapped} → ${a1.beat}박 결과 ${a1.result ? '있음' : '없음'} 다음무대 ${a1.next} 한 박 ${a1.stepEnabled}·재생 ${a1.playEnabled} 초점 ${a1.focus} 스크롤 ${a1.scrollY}·가로 ${a1.hScroll} · 버튼 ${reopenStr(a1)}`,
      );
      if (a1.reopen?.visible) {
        await tap('btn-result-reopen');
        await sleep(300);
        const a2 = await snap();
        check(
          "A2 '🏁 결과' → 같은 결과 창·'다음 무대'·초점 첫 버튼",
          a2.result === a0.result && a2.next && a2.focus === a2.firstBtn && a2.focus === a0.focus && a2.modals.join() === 'result' && (!a2.reopen || !a2.reopen.visible),
          `결과 「${a2.result}」 다음무대 ${a2.next} 초점 ${a2.focus}(첫 버튼 ${a2.firstBtn}, 처음 ${a0.focus}) 창 [${a2.modals}] 버튼 ${a2.reopen?.visible ? '보임' : '숨김'}`,
        );
        await page.keyboard.press('Escape');
        await sleep(250);
        const a3 = await snap();
        check("A3 다시 연 결과 창을 Esc 로 닫으면 초점은 '🏁 결과'(연 요소)", !a3.result && reopenOk(a3) && a3.focus === 'btn-result-reopen', `결과 ${a3.result ? '있음' : '없음'} 초점 ${a3.focus} · 버튼 ${reopenStr(a3)}`);
      } else {
        check("A2 '🏁 결과' → 같은 결과 창·'다음 무대'·초점 첫 버튼", false, "버튼 없음 — 결과·'다음 무대'로 돌아갈 화면 길 없음(갇힘)");
        check("A3 다시 연 결과 창을 Esc 로 닫으면 초점은 '🏁 결과'(연 요소)", false, '버튼 없음');
      }
    } catch (e) {
      check('A 예외', false, String(e.message).split('\n')[0]);
    }
    // ── B 같은 결과 → Esc → 키보드로 '🏁 결과' → Enter → '다음 무대' 터치 → 리허설 2 0박 ──
    try {
      await rvPrep(page, 'rehearsal1', 'reh1-A', 21);
      await stepToResult();
      await page.keyboard.press('Escape');
      await sleep(250);
      const b1 = await snap();
      check("B1 Esc 로 닫은 뒤 '🏁 결과'(스크롤 없이·44px·이름)", b1.beat === 22 && !b1.result && reopenOk(b1), `${b1.beat}박 결과 ${b1.result ? '있음' : '없음'} 초점 ${b1.focus} · 버튼 ${reopenStr(b1)}`);
      let n = null;
      for (let i = 1; i <= 12; i++) {
        await page.keyboard.press('Tab');
        const f = await g(page, () => document.activeElement?.dataset?.testid ?? document.activeElement?.tagName);
        if (f === 'btn-result-reopen') {
          n = i;
          break;
        }
      }
      check("B2 키보드(Tab)로 '🏁 결과'에 닿음", n !== null, `${b1.focus}에서 Tab ${n ?? '12회 안에 못 닿음'}`);
      if (n !== null) {
        await page.keyboard.press('Enter');
        await sleep(300);
        const b3 = await snap();
        check("B3 Enter → 결과 창·'다음 무대'·초점 첫 버튼", !!b3.result && b3.next && b3.focus === b3.firstBtn, `결과 「${b3.result}」 다음무대 ${b3.next} 초점 ${b3.focus}`);
      } else check("B3 Enter → 결과 창·'다음 무대'·초점 첫 버튼", false, '버튼에 못 닿음');
      if (await has('btn-result-next')) {
        await tap('btn-result-next');
        await page.waitForFunction(() => window.__game.levelId() === 'rehearsal2', null, { timeout: 8000 }).catch(() => null);
        await sleep(300);
        const b4 = await snap();
        check("B4 '다음 무대' 터치 → 리허설 2 0박", b4.lv === 'rehearsal2' && b4.beat === 0, `레벨 ${b4.lv} ${b4.beat}박`);
      } else {
        const b4 = await snap();
        check("B4 '다음 무대' 터치 → 리허설 2 0박", false, `'다음 무대' 버튼 없음 — 레벨 ${b4.lv} ${b4.beat}박에 남음`);
      }
    } catch (e) {
      check('B 예외', false, String(e.message).split('\n')[0]);
    }
    // ── C 종합 무대 main-A 109 → 110 결과 → 바깥 탭 → '🏁 결과' ──
    try {
      await rvPrep(page, 'main', 'main-A', 109);
      await stepToResult();
      const c0 = await snap();
      const tapped = await tapOutside();
      const c1 = await snap();
      check("C1 110박 결과 바깥 탭 뒤 '🏁 결과'", tapped && c1.beat === 110 && !c1.result && reopenOk(c1), `「${c0.result}」 → 바깥 탭 ${tapped} → ${c1.beat}박 결과 ${c1.result ? '있음' : '없음'} 초점 ${c1.focus} · 버튼 ${reopenStr(c1)}`);
      if (c1.reopen?.visible) {
        await tap('btn-result-reopen');
        await sleep(300);
        const c2 = await snap();
        check("C2 '🏁 결과' → 같은 110박 결과 창(초점 첫 버튼)", c2.result === c0.result && c2.next === c0.next && c2.focus === c2.firstBtn && c2.focus === c0.focus, `결과 「${c2.result}」 다음무대 ${c2.next} 초점 ${c2.focus}(처음 ${c0.focus})`);
      } else check("C2 '🏁 결과' → 같은 110박 결과 창(초점 첫 버튼)", false, '버튼 없음(갇힘)');
    } catch (e) {
      check('C 예외', false, String(e.message).split('\n')[0]);
    }
    // ── D 실패로 끝난 reh1-small-clamp 22박 '✕ 실패' → Esc → '🏁 결과' ──
    try {
      await rvPrep(page, 'rehearsal1', 'reh1-small-clamp', 21);
      await stepToResult();
      const d0 = await snap();
      await page.keyboard.press('Escape');
      await sleep(250);
      const d1 = await snap();
      check("D1 실패 결과 Esc 뒤 '🏁 결과'", d1.beat === 22 && !d1.result && reopenOk(d1), `「${d0.result}」 → ${d1.beat}박 결과 ${d1.result ? '있음' : '없음'} 초점 ${d1.focus} · 버튼 ${reopenStr(d1)}`);
      if (d1.reopen?.visible) {
        await tap('btn-result-reopen');
        await sleep(400);
        const d2 = await snap();
        check(
          "D2 '🏁 결과' → '✕ 실패'·첫 실패 원인·'✕ 16박 실패 원인 보기'·초점 첫 버튼",
          d2.result === d0.result && /^✕ 16박/.test(d2.firstFail ?? '') && /16박 실패 원인 보기/.test(d2.failpanelBtn ?? '') && d2.focus === d2.firstBtn && d2.focus === d0.focus,
          `결과 「${d2.result}」 첫 실패 「${(d2.firstFail ?? '').slice(0, 60)}」 패널 버튼 「${d2.failpanelBtn}」 초점 ${d2.focus}(처음 ${d0.focus})`,
        );
        if (await has('btn-result-failpanel')) {
          await tap('btn-result-failpanel');
          await page.waitForSelector('[data-testid=fail-panel]', { timeout: 6000 }).catch(() => null);
          await sleep(300);
          const d3 = await snap();
          check("D3 결과 창 '✕ 16박 실패 원인 보기' → 16박 패널(비모달) 중에도 '🏁 결과' 보임", !!d3.failPanel && !d3.result && d3.reopen?.visible === true && !d3.reopen.inert, `패널 「${d3.failPanel}」 · 버튼 ${reopenStr(d3)}`);
        } else check("D3 결과 창 '✕ 16박 실패 원인 보기' → 16박 패널(비모달) 중에도 '🏁 결과' 보임", false, "'✕ 16박 실패 원인 보기' 없음");
      } else {
        check("D2 '🏁 결과' → '✕ 실패'·첫 실패 원인·'✕ 16박 실패 원인 보기'·초점 첫 버튼", false, '버튼 없음(갇힘)');
        check("D3 결과 창 '✕ 16박 실패 원인 보기' → 16박 패널(비모달) 중에도 '🏁 결과' 보임", false, '버튼 없음');
      }
    } catch (e) {
      check('D 예외', false, String(e.message).split('\n')[0]);
    }
    // ── E 보이지 않아야 하는 화면 ──
    try {
      await rvPrep(page, 'rehearsal1', 'reh1-A', 21);
      const e0 = await snap();
      await rvPrep(page, 'rehearsal1', 'reh1-A', 21);
      await stepToResult();
      await page.keyboard.press('Escape');
      await sleep(200);
      const e1 = await snap();
      await tap('btn-menu');
      await page.waitForSelector('[data-testid=menu]', { timeout: 4000 }).catch(() => null);
      await sleep(200);
      const e2 = await snap();
      await page.keyboard.press('Escape');
      await sleep(200);
      const e3 = await snap();
      await tap('btn-rewind');
      await sleep(300);
      const e4 = await snap();
      await stepToResult();
      const e5 = await snap();
      const hidden = (s) => !s.reopen || !s.reopen.visible;
      check(
        "E '🏁 결과'는 마지막 박 전·메뉴(모달) 열림·결과 창 열림에서 숨김, 메뉴 닫으면 다시, 되감으면 사라짐",
        hidden(e0) && e0.playShown && e1.reopen?.visible === true && hidden(e2) && e3.reopen?.visible === true && e4.beat === 21 && hidden(e4) && e4.playShown && e4.playEnabled && !!e5.result && hidden(e5),
        `21박 ${hidden(e0) ? '숨김' : '보임'}·'재생' ${e0.playShown ? '보임' : '숨김'} / 22박 결과 닫음 ${e1.reopen?.visible ? '보임' : '숨김'} / 메뉴 ${hidden(e2) ? '숨김' : '보임'}(창 [${e2.modals}]) / 메뉴 닫음 ${e3.reopen?.visible ? '보임' : '숨김'} / 되감기 ${e4.beat}박 ${hidden(e4) ? '숨김' : '보임'}·'재생' ${e4.playShown ? '보임' : '숨김'}(활성 ${e4.playEnabled}) / 다시 한 박 결과 「${e5.result}」 ${hidden(e5) ? '숨김' : '보임'}`,
      );
    } catch (e) {
      check('E 예외', false, String(e.message).split('\n')[0]);
    }
  });
  record(
    'N-46',
    "(재검수 RV6 보강) 결과 창을 Esc·바깥 탭으로 닫은 뒤 마지막 박 진행 조작 줄의 '🏁 결과'(btn-result-reopen — 화면 안·44px·키보드로 닿음) → 같은 결과 창 → '다음 무대'(리허설 2 0박); 실패 결과·비모달 실패 패널 중에도 있고, 마지막 박 전·모달 열림·결과 창 열림에서는 숨김",
    specs.map(envLabel).join(' · '),
    rvVerdict(all),
    rvObs(all),
  );
}

// ───────────────────────────── 재재검수(a97aae9) O-112·O-115: N-47·N-48 ─────────────────────────────

/** 1280×800 데스크톱(터치 없음 — 검수 locked-guidance.py·focus.py 의 1280×800: 마우스 클릭·키보드) */
const W1280_KBD = { name: '1280×800', custom: KBD_SPECS[0].custom };
const lockChipText = (D) => `↺ ${D}박으로 복원…`;
/** main-late-dul(둘째 35박 막차 놓침 — 43박 마지막 퇴장 뒤 잠김) 행동 바 잠금 이유 본문(cursorLockText — O-112 수정 전후 같음, D ≤ L−1 이라 참) */
const LOCK_BODY_L43 = '43박 마지막 퇴장 뒤라 지난 박 계획도 읽기만 할 수 있습니다. 고치려면 ⏮ 되감기·‘리허설 복원’으로 42박 이전으로 돌아가세요';

/** 잠긴 커서 관측(review17 impl/o112.cjs SNAP + 잠금 이유 본문·복원 창 빠른 칸·창 목록·분류 버튼 수) */
const O112_SNAP = () => {
  const q = (s) => document.querySelector(`[data-testid="${s}"]`);
  const G = window.__game;
  const st = G.state();
  const ui = G.ui() ?? {};
  const chip = q('btn-lock-restore');
  const lr = q('lock-reason');
  const rp = q('restore-panel');
  const fp = q('fail-panel');
  const ae = document.activeElement;
  return {
    beat: G.beat(),
    planBeat: ui.planBeat ?? null,
    actor: ui.selectedActor ?? null,
    locked: st?.locked ?? null,
    lastExit: st?.lastExitBeat ?? null,
    chip: chip ? chip.textContent.trim() : null,
    chipLabel: chip?.getAttribute('aria-label') ?? null,
    lockBody: lr ? lr.textContent.replace(chip?.textContent ?? '', '').trim() : null,
    entry: q('entry-line')?.innerText ?? null,
    restore: !!rp,
    restoreValue: q('restore-range')?.value ?? null,
    quick: rp ? [...rp.querySelectorAll('.row.wrap .chip')].map((b) => b.textContent) : null,
    failPanel: fp ? (fp.querySelector('h2')?.innerText ?? '') : null,
    tail: fp ? (fp.querySelector('[data-testid=fail-tail]')?.innerText ?? null) : null,
    result: !!q('result'),
    modals: [...document.querySelectorAll('[role=dialog]')].map((x) => x.dataset.testid),
    cats: document.querySelectorAll('.ap-cats .btn.cat').length,
    focus: ae && ae !== document.body ? (ae.dataset?.testid ?? ae.tagName) : 'BODY',
  };
};

/**
 * 잠긴 커서의 'N박 보기' 공통 조작(N-47·N-48). 터치 문맥은 탭, 아니면 마우스 클릭. hit(loc, 'kbd') 는 검수 focus.py 처럼 Tab 한 번(키보드 모달리티) → 그 버튼에 초점 → Enter.
 * viewLocked = 누른 뒤 잠금 이유(lock-reason)가 그려지고 250ms(검수 focus.py·locked-guidance.py 와 같은 관측 시점).
 */
function o112Tools(page, spec) {
  const touch = !!ctxOptions(spec).hasTouch;
  const tid = (id) => page.locator(`[data-testid="${id}"]`).first();
  const pressLoc = (loc) => (touch ? loc.tap() : loc.click());
  const press = (id) => pressLoc(tid(id));
  const snap = () => g(page, O112_SNAP);
  const panelGo = (n) => page.locator(`[data-testid=fail-panel] [data-testid=diag-go-${n}]`).first();
  const hit = async (loc, how) => {
    await loc.waitFor({ timeout: 20000 });
    if (how === 'kbd' || how === 'space') {
      await page.keyboard.press('Tab');
      await loc.focus();
      await page.keyboard.press(how === 'space' ? 'Space' : 'Enter');
    } else await pressLoc(loc);
  };
  const viewLocked = async (loc, how) => {
    await hit(loc, how);
    await tid('lock-reason').waitFor({ timeout: 8000 });
    await sleep(250);
  };
  const openChipRestore = async () => {
    await press('btn-lock-restore');
    await tid('restore-panel').waitFor();
    await sleep(100);
    return snap();
  };
  const cancelRestore = async () => {
    await press('btn-restore-cancel');
    await sleep(250);
  };
  /** 검수 locked-guidance.py·focus.py 'earlier' 경로: main-late-dul 34 → 한 박(35박 실패 패널) → 계속 보기 → 50박(검수 훅) → 타임라인 50박 머리 → '35박 실패 원인 다시 보기' */
  const lateDul50Panel35 = async () => {
    await rvPrep(page, 'main', 'main-late-dul', 34);
    await press('btn-step');
    await page.waitForSelector('[data-testid=fail-panel]', { timeout: 30000 });
    await press('btn-fail-continue');
    await g(page, () => window.__game.goto(50));
    await page.waitForFunction(() => window.__game.beat() === 50, null, { timeout: 20000 });
    await sleep(200);
    await press('tl-head-50');
    await press('btn-fail-reopen');
    await page.waitForSelector('[data-testid=fail-panel]', { timeout: 30000 });
    await panelGo(35).waitFor({ timeout: 20000 });
  };
  return { touch, tid, press, pressLoc, snap, panelGo, hit, viewLocked, openChipRestore, cancelRestore, lateDul50Panel35 };
}

/**
 * N-47 (재재검수 O-112 — 검수 locked-guidance.py, 담당 재현 review17/impl/o112.cjs A~E 단언 + 계약 3(무대 다시 불러오기)·4(메뉴 복원)) — 1280×800(마우스·키보드)·Pixel 7(탭):
 *  A main-late-dul 34 → 한 박 → 35박 실패 → 계속 보기 → 50박(43박 마지막 퇴장 뒤 잠김) → 타임라인 50박 → '35박 실패 원인 다시 보기' = 꼬리 '(기본 34박)'·패널 '↺ 리허설 복원…' 기본 34 →
 *    '취소'(그 패널) → '35박 보기'(1280 Enter·Pixel 탭) = 잠금 칩 '↺ 34박으로 복원…'·잠금 이유 본문 '…42박 이전으로 돌아가세요' 그대로·안내 '35박 둘째: … 고치려면 ‘34박으로 복원…’' →
 *    칩 → 복원 창 기본 34·빠른 칸 '잠기기 전(42박)' → '취소' = 닫기만(칩 34) → 같은 커서 다음 박(36)·타임라인 둘째 30박 = 칩 34 → 메뉴 '↺ 리허설 복원…' 기본 42(L−1 그대로) → 닫은 뒤 칩 34
 *  C 같은 커서 50·같은 계획으로 무대 다시 불러오기(검수 훅) → 타임라인 둘째 35박(실패 맥락 없음) = 칩 '↺ 42박으로 복원…'·창 기본 42(RV2 그대로)
 *  B 109 → 한 박 → 110박 결과 창 '↺ 리허설 복원…' 기본 34 → '취소' → 결과 창 첫 실패 줄 '35박 보기' = 칩 34·안내 34·칩 복원 창 기본 34(빠른 칸 '잠기기 전(42박)') →
 *    되감기(109 — 아직 잠김) → 타임라인 둘째 35박 = 칩 42·창 기본 42·안내에 '34박으로 복원' 없음(커서가 바뀌면 실패 맥락 지워짐)
 *  E 한 박 → 110박 결과 창 '35박 보기' → 칩 → 기본값 그대로 확정 = 34박(잠기지 않음)·둘째 35박 분류 버튼(그 실패 박을 고칠 수 있음)
 *  D N-43·N-44 STOPPED 계획 109 → 한 박 → 110박(35박 마지막 퇴장 뒤) 꼬리 '(기본 34박)'·패널 복원 34 → '취소' → '9박 보기' = 칩 34·안내 '9박 맏이: … ‘34박으로 복원…’'·칩 복원 34(D = L−1 — 수정 전후 같음)
 *  a97aae9: '35박 보기' 뒤 칩·안내·칩 복원 창이 42(같은 실패에 패널 34 ↔ 칩 42) → FAIL. 스크린샷 106(1280×800 — '35박 보기' 뒤 잠금 칩 34).
 */
async function scenarioLockedFailN47() {
  console.log("\n[N-47] (재재검수 O-112) 잠긴 커서의 실패 'N박 보기' 뒤 잠금 칩·안내·칩 복원 창 = 그 패널 복원 기본 박 — 1280×800·Pixel 7");
  const specs = [W1280_KBD, PIXEL7];
  const all = await rvRun(specs, 'n47', async ({ page, spec, check, first }) => {
    const T = o112Tools(page, spec);
    const C34 = lockChipText(34);
    const C42 = lockChipText(42);
    const flashHas = (s, D) => (s.entry ?? '').includes(`고치려면 ‘${D}박으로 복원…’`);
    const short = (s) => `${s.beat}박·계획 박 ${s.planBeat} ${s.actor ?? '-'}·잠김 ${s.locked}·칩 「${s.chip ?? '없음'}」`;
    const quickStr = (s) => `[${(s.quick ?? []).join(', ')}]`;
    // ── A 검수 절차(50박에서 다시 연 35박 패널) + 같은 커서 유지·메뉴 복원 ──
    try {
      await T.lateDul50Panel35();
      const a0 = await T.snap();
      await T.press('btn-fail-restore');
      await T.tid('restore-panel').waitFor();
      const a1 = await T.snap();
      await T.press('btn-restore-cancel');
      await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
      const a1b = await T.snap();
      check(
        "A 50박(43박 마지막 퇴장 뒤 잠김) 35박 패널 꼬리 '(기본 34박)'·패널 '↺ 리허설 복원…' 기본 34 → '취소' = 그 패널",
        a0.beat === 50 && a0.locked === true && a0.lastExit === 43 && /35박/.test(a0.failPanel ?? '') && (a0.tail ?? '').includes('(기본 34박)') && a1.restoreValue === '34' && a1b.failPanel === a0.failPanel && !a1b.restore,
        `${a0.beat}박 잠김 ${a0.locked}·L ${a0.lastExit} 패널 「${a0.failPanel}」 꼬리 「${a0.tail}」 → 패널 복원 기본 ${a1.restoreValue} → 취소 뒤 「${a1b.failPanel}」`,
      );
      await T.viewLocked(T.panelGo(35), T.touch ? 'ptr' : 'kbd');
      const a2 = await T.snap();
      if (first) await shot(page, '106-N47-잠긴50박-35박보기-잠금칩34-1280', "(재재검수 O-112) main-late-dul 50박(43박 마지막 퇴장 뒤 잠김)에서 다시 연 35박 실패 패널의 '35박 보기'(Enter) 뒤 행동 바 잠금 칩 '↺ 34박으로 복원…'·안내 '…고치려면 ‘34박으로 복원…’' = 패널 꼬리 '(기본 34박)'(a97aae9 '↺ 42박으로 복원…')");
      check(`A '35박 보기'(${T.touch ? '탭' : 'Enter'}) → 둘째 35박 읽기 전용·잠금 칩 '↺ 34박으로 복원…'`, a2.planBeat === 35 && a2.actor === 'dul' && a2.locked === true && a2.chip === C34, short(a2));
      check("A 잠금 이유 본문 그대로 '…43박 마지막 퇴장 … 42박 이전으로 돌아가세요'(cursorLockText)", (a2.lockBody ?? '').includes(LOCK_BODY_L43), `「${a2.lockBody}」`);
      check(
        "A 안내 '35박 둘째: 43박 마지막 퇴장 뒤라 읽기만 — 고치려면 ‘34박으로 복원…’'",
        (a2.entry ?? '').includes('35박 둘째: 43박 마지막 퇴장 뒤라 읽기만 — 고치려면 ‘34박으로 복원…’'),
        `「${a2.entry}」`,
      );
      const a3 = await T.openChipRestore();
      await T.cancelRestore();
      const a4 = await T.snap();
      check("A 칩 → 복원 창 기본 34·빠른 칸 '잠기기 전(42박)' 그대로", a3.restoreValue === '34' && (a3.quick ?? []).includes('잠기기 전(42박)'), `기본 ${a3.restoreValue} 빠른 칸 ${quickStr(a3)}`);
      check(
        "A 칩 복원 '취소' = 닫기만(RV6 'lock') — 칩 34 그대로",
        !a4.restore && a4.modals.length === 0 && a4.failPanel === null && !a4.result && a4.beat === 50 && a4.chip === C34,
        `창 [${a4.modals}] 패널 ${a4.failPanel ?? '없음'} ${short(a4)}`,
      );
      await T.press('btn-planbeat-next');
      await sleep(250);
      const a5 = await T.snap();
      await T.press('tl-dul-30');
      await sleep(250);
      const a6 = await T.snap();
      check(
        'A 같은 커서에서 행동 바 다음 박(36)·타임라인 둘째 30박 → 칩 34 그대로(실패 맥락 유지)',
        a5.planBeat === 36 && a5.chip === C34 && a6.planBeat === 30 && a6.actor === 'dul' && a6.chip === C34,
        `다음 박 ${short(a5)} / 타임라인 ${short(a6)}`,
      );
      await T.press('btn-menu');
      await T.press('menu-restore');
      await T.tid('restore-panel').waitFor();
      const a7 = await T.snap();
      await T.cancelRestore();
      const a8 = await T.snap();
      check(
        "A 메뉴 '↺ 리허설 복원…' 기본 42(L−1 그대로 — 계약 4)·닫은 뒤 칩 34",
        a7.restoreValue === '42' && (a7.quick ?? []).includes('잠기기 전(42박)') && a8.modals.length === 0 && a8.chip === C34,
        `메뉴 복원 기본 ${a7.restoreValue} 빠른 칸 ${quickStr(a7)} → 취소 뒤 창 [${a8.modals}] 칩 「${a8.chip}」`,
      );
    } catch (e) {
      check('A 예외', false, String(e.message).split('\n')[0]);
    }
    // ── C 같은 커서 50·같은 계획으로 무대 다시 불러오기 → 실패 맥락 없는 타임라인 보기 = L−1 ──
    try {
      await rvPrep(page, 'main', 'main-late-dul', 50);
      await T.press('tl-dul-35');
      await T.tid('lock-reason').waitFor({ timeout: 8000 });
      await sleep(250);
      const c0 = await T.snap();
      const c1 = await T.openChipRestore();
      await T.cancelRestore();
      check(
        "C 같은 커서 50·같은 계획을 다시 불러온 뒤 타임라인 둘째 35박(실패 맥락 없음) → 칩 '↺ 42박으로 복원…'·창 기본 42(RV2 그대로)",
        c0.beat === 50 && c0.locked === true && c0.planBeat === 35 && c0.chip === C42 && c1.restoreValue === '42',
        `${short(c0)} → 창 기본 ${c1.restoreValue}`,
      );
    } catch (e) {
      check('C 예외', false, String(e.message).split('\n')[0]);
    }
    // ── B 결과 창 첫 실패 줄 → 되감기로 맥락 지워짐 / E 그 맥락으로 확정 ──
    try {
      await rvPrep(page, 'main', 'main-late-dul', 109);
      await T.press('btn-step');
      await T.tid('result').waitFor({ timeout: 30000 });
      await T.press('btn-result-fix');
      await T.tid('restore-panel').waitFor();
      const b0 = await T.snap();
      await T.press('btn-restore-cancel');
      await T.tid('result').waitFor({ timeout: 8000 });
      const goR = page.locator('[data-testid=result] [data-testid^="diag-go-"]').first();
      await goR.waitFor({ timeout: 20000 });
      const goId = await goR.getAttribute('data-testid');
      await T.viewLocked(goR, 'ptr');
      const b1 = await T.snap();
      const b2 = await T.openChipRestore();
      await T.cancelRestore();
      check(
        "B 110박 결과 창 '↺ 리허설 복원…' 기본 34 → 첫 실패 줄 '35박 보기' → 칩 34·안내 '…‘34박으로 복원…’'",
        b0.restoreValue === '34' && goId === 'diag-go-35' && b1.planBeat === 35 && b1.chip === C34 && flashHas(b1, 34),
        `결과 창 복원 기본 ${b0.restoreValue} → ${goId} → ${short(b1)} 안내 「${b1.entry}」`,
      );
      check("B 칩 → 복원 창 기본 34·빠른 칸 '잠기기 전(42박)'", b2.restoreValue === '34' && (b2.quick ?? []).includes('잠기기 전(42박)'), `기본 ${b2.restoreValue} 빠른 칸 ${quickStr(b2)}`);
      await T.press('btn-rewind');
      await page.waitForFunction(() => window.__game.beat() === 109, null, { timeout: 8000 });
      await sleep(250);
      const b3 = await T.snap();
      await T.press('tl-dul-35');
      await sleep(250);
      const b4 = await T.snap();
      const b5 = await T.openChipRestore();
      await T.cancelRestore();
      check(
        "B 되감기(109 — 아직 잠김)로 커서가 바뀌면 실패 맥락 지워짐: 타임라인 둘째 35박 칩 42·창 기본 42·안내에 '34박으로 복원' 없음",
        b3.beat === 109 && b3.locked === true && !(b3.entry ?? '').includes('34박으로 복원') && (b3.chip === null || b3.chip === C42) && b4.planBeat === 35 && b4.chip === C42 && b5.restoreValue === '42',
        `되감기 ${short(b3)} 안내 「${b3.entry ?? ''}」 → 타임라인 ${short(b4)} → 창 기본 ${b5.restoreValue}`,
      );
      // E: 다시 110박 결과 창 → '35박 보기' → 칩 → 기본값 그대로 확정
      await T.press('btn-step');
      await T.tid('result').waitFor({ timeout: 30000 });
      await T.viewLocked(page.locator('[data-testid=result] [data-testid=diag-go-35]').first(), 'ptr');
      const e0 = await T.snap();
      await T.press('btn-lock-restore');
      await T.tid('restore-panel').waitFor();
      const e1 = await T.snap();
      await T.press('btn-restore-ok');
      await page.waitForFunction(() => window.__game.beat() <= 42, null, { timeout: 20000 }).catch(() => {});
      await sleep(400);
      const e2 = await T.snap();
      check(
        "E 결과 창 '35박 보기' → 칩 → 기본값 그대로 확정 = 34박(잠기지 않음)·둘째 35박 분류 버튼(그 실패 박을 고칠 수 있음)",
        e0.chip === C34 && e1.restoreValue === '34' && e2.beat === 34 && e2.locked === false && e2.chip === null && e2.planBeat === 35 && e2.actor === 'dul' && e2.cats > 0,
        `칩 「${e0.chip}」 → 창 기본 ${e1.restoreValue} → 확정 ${short(e2)} 분류 ${e2.cats}개 (기록: 안내 「${e2.entry ?? ''}」 초점 ${e2.focus})`,
      );
    } catch (e) {
      check('B·E 예외', false, String(e.message).split('\n')[0]);
    }
    // ── D RV9 계획(지금 실패 박의 패널 — D = L−1, 수정 전후 같음) ──
    try {
      await rvPrep(page, 'main', 'main-B', 109, RV8_STOPPED_EDIT);
      await T.press('btn-step');
      await page.waitForSelector('[data-testid=fail-panel]', { timeout: 30000 });
      const d0 = await T.snap();
      await T.press('btn-fail-restore');
      await T.tid('restore-panel').waitFor();
      const d1 = await T.snap();
      await T.press('btn-restore-cancel');
      await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
      await T.viewLocked(T.panelGo(9), 'ptr');
      const d2 = await T.snap();
      const d3 = await T.openChipRestore();
      await T.cancelRestore();
      check(
        "D RV9 계획 110박(35박 마지막 퇴장 뒤) 꼬리 '(기본 34박)'·패널 복원 34 → '9박 보기' → 칩 34·안내 '9박 맏이: 35박 마지막 퇴장 뒤라 읽기만 — 고치려면 ‘34박으로 복원…’'·칩 복원 34",
        d0.beat === 110 &&
          d0.lastExit === 35 &&
          (d0.tail ?? '').includes('(기본 34박)') &&
          d1.restoreValue === '34' &&
          d2.planBeat === 9 &&
          d2.actor === 'mat' &&
          d2.chip === C34 &&
          (d2.entry ?? '').includes('9박 맏이: 35박 마지막 퇴장 뒤라 읽기만 — 고치려면 ‘34박으로 복원…’') &&
          d3.restoreValue === '34',
        `${d0.beat}박 L ${d0.lastExit} 꼬리 「${d0.tail}」 패널 복원 ${d1.restoreValue} → ${short(d2)} 안내 「${d2.entry}」 → 칩 복원 ${d3.restoreValue}`,
      );
    } catch (e) {
      check('D 예외', false, String(e.message).split('\n')[0]);
    }
  });
  record(
    'N-47',
    "(재재검수 O-112) 잠긴 커서에서 실패 패널·결과 창 첫 실패 줄의 'N박 보기' 뒤 잠금 칩 '↺ {D}박으로 복원…'·안내 '…고치려면 ‘{D}박으로 복원…’'·칩 복원 창 기본값 = 그 패널 꼬리 '(기본 D박)'(main-late-dul 50박 35박 패널: 34, 예전 42) — 같은 커서의 다른 박에서도 유지, 되감기·무대 다시 불러오기·실패 맥락 없는 보기에서는 L−1(42), 메뉴 복원 42·잠금 이유 본문·'잠기기 전(42박)' 그대로",
    specs.map(envLabel).join(' · '),
    rvVerdict(all),
    rvObs(all),
  );
}

/** N-48 초점·잠금 칩 이름 관측(검수 focus.py active() + 잠금 칩 글·이름·스크롤) */
const N48_ACT = () => {
  const e = document.activeElement || document.body;
  const chip = document.querySelector('[data-testid="btn-lock-restore"]');
  return {
    tag: e.tagName,
    id: e.dataset?.testid ?? null,
    label: e.getAttribute?.('aria-label') ?? null,
    inCats: !!e.closest?.('.ap-cats'),
    chip: chip ? chip.textContent.trim() : null,
    chipLabel: chip?.getAttribute('aria-label') ?? null,
    failPanel: !!document.querySelector('[data-testid=fail-panel]'),
    scrollY: Math.round(window.scrollY),
    beat: window.__game?.beat?.() ?? null,
    focusVisible: !!e.matches?.(':focus-visible'),
  };
};

/**
 * N-48 (재재검수 O-115 — 검수 focus.py 다섯 경우, 담당 재현 review17/impl/o115.cjs 단언 + 계약 6~8 갈래) — 경우마다 새 문맥:
 *  end     = N-43·N-44 STOPPED 계획 109 → 한 박 → 110박 인사 실패 패널(35박 마지막 퇴장 뒤 잠김) '9박 보기'
 *  earlier = main-late-dul 50박(43박 마지막 퇴장 뒤 잠김)에서 다시 연 35박 패널 '35박 보기'(N-47 A 와 같은 길)
 *  1280×800 Enter(Tab → 그 버튼 초점 → Enter)·클릭(end·earlier), Pixel 7 탭(end): 잠금 이유가 그려지고 250ms 뒤 초점 = 잠금 칩 btn-lock-restore,
 *    칩 aria-label ⊇ 보이는 글('34박으로 복원…' — WCAG 2.5.3)·'리허설 복원'·'{박}박 {배우}'·'고칠 수 있', 클릭·탭은 5.5초 뒤(안내가 끝나 행동 바를 다시 그린 뒤)에도 칩. 다음 Tab 대상은 기록만.
 *  unlocked = 리허설 1 reh1-small-clamp 16박 실패 패널(잠기지 않음) '7박 보기' Enter → 초점 = 분류 버튼(.ap-cats cat-* — 계약 8 그대로, 수정 전후 같음)
 *  noactor  = main-late-dul − 9박 맏이 인사 래치, 110박 실패 패널(43박 잠김)의 배우 없는 줄 '105박 보기' 클릭 → 초점 BODY 아님(진행 조작 줄 버튼 — 계약 6 대체, 수정 전후 같음)
 *  noctx    = main-late-dul 50박 타임라인 둘째 35박(실패 맥락 없음 — 초점 계약 없음) → 칩 aria-label ⊇ '42박으로 복원…'·'리허설 복원'·'35박 둘째', 다음 박 → '36박 둘째'(보던 박 = 계획 박)
 *             → 타임라인 막내 21박(막내 11박 퇴장 — O-123) → 이름 ⊇ '막내 퇴장 전'·'이미 퇴장', '21박 막내 계획을 고칠 수 있' 없음
 *  earlier Space = earlier 를 Space 로(전역 Space '한 박'과 겹치지 않음 — 박 그대로·:focus-visible)
 *  a97aae9: 보기 뒤 초점 btn-rewind·btn-fail-reopen·BODY, 칩 aria-label 없음 → FAIL. 스크린샷 107(1280×800 end Enter — 보기 뒤 초점 테두리가 잠금 칩).
 */
async function scenarioLockFocusN48() {
  console.log("\n[N-48] (재재검수 O-115) 잠긴 커서 'N박 보기' 뒤 초점 = 잠금 칩(이름 ⊇ 보이는 글) — 1280×800 키보드·마우스·Pixel 7 탭");
  const cases = [
    { name: '1280×800 end Enter', base: W1280_KBD, sc: 'end', how: 'kbd' },
    { name: '1280×800 end 클릭', base: W1280_KBD, sc: 'end', how: 'ptr', later: true },
    { name: 'Pixel 7 end 탭', base: PIXEL7, sc: 'end', how: 'ptr', later: true },
    { name: '1280×800 earlier Enter', base: W1280_KBD, sc: 'earlier', how: 'kbd' },
    { name: '1280×800 earlier 클릭', base: W1280_KBD, sc: 'earlier', how: 'ptr' },
    { name: '1280×800 earlier Space', base: W1280_KBD, sc: 'earlier', how: 'space' },
    { name: '1280×800 unlocked Enter', base: W1280_KBD, sc: 'unlocked', how: 'kbd' },
    { name: '1280×800 noactor 클릭', base: W1280_KBD, sc: 'noactor', how: 'ptr' },
    { name: '1280×800 noctx 타임라인', base: W1280_KBD, sc: 'noctx', how: 'ptr' },
  ];
  const specs = cases.map((c) => ({ ...c.base, name: c.name, n48: c }));
  const all = await rvRun(specs, 'n48', async ({ page, spec, check, first }) => {
    const c = spec.n48;
    const T = o112Tools(page, spec);
    const actStr = (a) => `${a.id ?? a.tag}${a.label ? ` 「${a.label}」` : ''}`;
    if (c.sc === 'noctx') {
      await rvPrep(page, 'main', 'main-late-dul', 50);
      await T.press('tl-dul-35');
      await T.tid('lock-reason').waitFor({ timeout: 8000 });
      await sleep(250);
      const n0 = await g(page, N48_ACT);
      await T.press('btn-planbeat-next');
      await sleep(250);
      const n1 = await g(page, N48_ACT);
      const l0 = n0.chipLabel ?? '';
      const l1 = n1.chipLabel ?? '';
      check(
        "실패 맥락 없는 타임라인 둘째 35박: 칩 '↺ 42박으로 복원…' 이름 ⊇ 보이는 글·'리허설 복원'·'35박 둘째', 다음 박 → '36박 둘째'",
        n0.chip === lockChipText(42) && l0.includes('42박으로 복원…') && l0.includes('리허설 복원') && l0.includes('35박 둘째') && n1.chip === lockChipText(42) && l1.includes('42박으로 복원…') && l1.includes('36박 둘째'),
        `35박 칩 「${n0.chip}」 이름 「${l0 || '없음'}」 / 36박 이름 「${l1 || '없음'}」`,
      );
      // O-123: 그 박에 그 배우가 이미 퇴장했으면(막내 11박 퇴장 — 21박) 이름이 그 박 계획을 고칠 수 있다고 약속하지 않음
      await T.press('tl-maknae-21');
      await T.tid('lock-reason').waitFor({ timeout: 8000 });
      await sleep(250);
      const n2 = await g(page, N48_ACT);
      const l2 = n2.chipLabel ?? '';
      check(
        "이미 퇴장한 배우의 박(타임라인 막내 21박): 칩 이름 ⊇ '42박으로 복원…'·'막내 퇴장 전'·'이미 퇴장', '21박 막내 계획을 고칠 수 있' 없음",
        n2.chip === lockChipText(42) && l2.includes('42박으로 복원…') && l2.includes('막내 퇴장 전') && l2.includes('이미 퇴장') && !l2.includes('21박 막내 계획을 고칠 수 있'),
        `21박 막내 칩 「${n2.chip}」 이름 「${l2 || '없음'}」`,
      );
      return;
    }
    let go;
    let want = null;
    if (c.sc === 'end') {
      await rvPrep(page, 'main', 'main-B', 109, RV8_STOPPED_EDIT);
      await T.press('btn-step');
      go = T.panelGo(9);
      want = { D: 34, who: '9박 맏이' };
    } else if (c.sc === 'earlier') {
      await T.lateDul50Panel35();
      go = T.panelGo(35);
      want = { D: 34, who: '35박 둘째' };
    } else if (c.sc === 'unlocked') {
      await rvPrep(page, 'rehearsal1', 'reh1-small-clamp', 15);
      await T.press('btn-step');
      go = T.panelGo(7);
    } else {
      await rvPrep(page, 'main', 'main-late-dul', 109, { remove: [[9, 'mat']], add: [] });
      await T.press('btn-step');
      go = T.panelGo(105);
    }
    await go.waitFor({ timeout: 30000 });
    const y0 = await g(page, () => Math.round(window.scrollY));
    const b0 = await g(page, () => window.__game?.beat?.() ?? null);
    await T.hit(go, c.how);
    if (want) await T.tid('lock-reason').waitFor({ timeout: 8000 });
    else await page.waitForFunction(() => !document.querySelector('[data-testid=fail-panel]'), null, { timeout: 8000 });
    await sleep(want ? 250 : 350);
    const a = await g(page, N48_ACT);
    if (first) await shot(page, '107-N48-잠긴110박-9박보기-Enter-초점-잠금칩-1280', "(재재검수 O-115) 110박 인사 실패(35박 마지막 퇴장 뒤 잠김) '9박 보기'를 Enter 로 누른 뒤 초점 = 행동 바 잠금 칩 '↺ 34박으로 복원…'(a97aae9 '⏮ 되감기')");
    let later = null;
    if (c.later) {
      await sleep(5500);
      later = await g(page, N48_ACT);
    }
    await page.keyboard.press('Tab');
    await sleep(60);
    const nx = await g(page, N48_ACT);
    const rec = `초점 ${actStr(a)} (scrollY ${y0}→${a.scrollY}) · 다음 Tab ${nx.id ?? nx.tag}`;
    if (want) {
      const vis = (a.chip ?? '').replace(/^↺\s*/, '');
      const lab = a.chipLabel ?? '';
      check('보기 뒤 250ms 초점 = 잠금 칩 btn-lock-restore', a.id === 'btn-lock-restore', rec);
      check(
        `잠금 칩 '↺ ${want.D}박으로 복원…' 이름 ⊇ 보이는 글·'리허설 복원'·'${want.who}'·'고칠 수 있'`,
        a.chip === lockChipText(want.D) && vis !== '' && lab.includes(vis) && lab.includes('리허설 복원') && lab.includes(want.who) && lab.includes('고칠 수 있'),
        `칩 「${a.chip}」 이름 「${lab || '없음'}」`,
      );
      if (later) check('5.5초 뒤(안내가 끝나 행동 바를 다시 그린 뒤)에도 초점 = 잠금 칩', later.id === 'btn-lock-restore', `초점 ${actStr(later)}`);
      if (c.how === 'space') check("Space 로 보기: 커서 그대로(전역 Space '한 박'이 같이 돌지 않음)·초점 테두리(:focus-visible)", a.beat === b0 && a.focusVisible, `박 ${b0}→${a.beat} · focus-visible ${a.focusVisible}`);
    } else if (c.sc === 'unlocked') {
      check("잠기지 않은 커서의 키보드 보기 → 초점 = 분류 버튼(.ap-cats — 계약 8 그대로)·잠금 칩 없음", a.inCats && /^cat-/.test(a.id ?? '') && a.chip === null, rec);
    } else {
      check('잠긴 커서의 배우 없는 줄 보기 → 초점 BODY 아님(진행 조작 줄 버튼 — 계약 6 대체)', a.tag !== 'BODY' && /^btn-/.test(a.id ?? '') && !a.failPanel, `${rec} · 칩 ${a.chip ?? '없음'}`);
    }
  });
  record(
    'N-48',
    "(재재검수 O-115) 잠긴 커서에서 배우 줄의 'N박 보기' 뒤 초점 = 행동 바 잠금 칩 btn-lock-restore(1280×800 Enter·Space·클릭, Pixel 7 탭 — 안내가 끝나 다시 그려도 유지, Space 는 박 그대로), 칩 이름 ⊇ 보이는 글 '{D}박으로 복원…'·'리허설 복원'·'{박}박 {배우} … 고칠 수 있'(그 배우가 이미 퇴장한 박이면 '퇴장 전 박' — O-123); 잠기지 않은 키보드 보기 = 분류 버튼, 배우 없는 줄 = 진행 조작 줄(BODY 아님)",
    [...new Set(specs.map(envLabel))].join(' · '),
    rvVerdict(all),
    rvObs(all),
  );
}

/** L-*: 세로/가로 레이아웃 — 가로 스크롤·44px 미만·도면 칸 크기·첫 화면 패널 */
async function scenarioLayouts() {
  console.log('\n[L] 레이아웃');
  for (const spec of LAYOUTS) {
    const env = envLabel(spec);
    const { ctx, page, errs } = await openPage(spec, spec.id);
    const screens = [];
    try {
      await fresh(page);
      screens.push({ name: '첫 화면', m: await measure(page) });
      await page.tap('[data-testid=btn-first]');
      await page.waitForSelector('[data-testid=tutorial]');
      await settle(page);
      const vis = await panelsVisible(page);
      const bs1 = await g(page, () => window.__game.backstage());
      screens.push({ name: '리허설 1 안내', m: await measure(page) });
      // 종합 무대 진입 직후(사용자 경로: 첫 화면 → 무대 선택 '종합 무대' → 소개 카드 '시작')
      await fresh(page);
      await page.tap('[data-testid=stage-main]');
      await page.waitForSelector('[data-testid=briefing]');
      await page.tap('[data-testid=btn-briefing-start]');
      await waitGame(page, () => window.__game.levelId() === 'main' && !document.querySelector('[data-testid=briefing]'));
      await settle(page);
      const visMain = await panelsVisible(page);
      const bsMain = await g(page, () => window.__game.backstage());
      screens.push({ name: '종합 무대 진입', m: await measure(page) });
      record(
        spec.id.replace('L-', 'P-'),
        `세 패널 동시 표시 ${spec.name}(리허설 1 안내 1단계 · 종합 무대 진입 직후, 기준 ≥ ${pct(PANEL_MIN)})`,
        env,
        vis.ok && visMain.ok && !errs.length ? 'PASS' : 'FAIL',
        `안내 1단계: ${visLine(vis)} / 종합 무대 진입: ${visLine(visMain)}`,
      );
      // 종합 무대: 해법 A 12박, 둘째 선택 → 14박 '설치' 분류
      await g(page, () => window.__game.load('main'));
      await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-A').plan));
      await g(page, () => window.__game.goto(12));
      await page.tap('[data-testid=portrait-dul]');
      await waitGame(page, () => window.__game.ui().selectedActor === 'dul');
      while ((await g(page, () => window.__game.ui().planBeat)) < 14) {
        await page.tap('[data-testid=btn-planbeat-next]');
        await sleep(60);
      }
      await page.tap('[data-testid=cat-install]').catch(() => {});
      await settle(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page);
      const bs2 = await g(page, () => window.__game.backstage());
      const mSel = await measure(page);
      const visSel = await panelsVisible(page);
      screens.push({ name: '종합 무대 둘째 선택', m: mSel });
      if (spec.shot) await shot(page, spec.shot, `${spec.name}: 종합 무대 해법 A 12박, 둘째 선택 · 14박 계획`);
      if (spec.addressBar) {
        // 주소창이 나타났다 사라지는 높이 변화(−56px)를 뷰포트 크기 변경으로 모사: 도크가 화면 바닥에 붙어 있고 가로 스크롤이 없는지
        const vp = page.viewportSize();
        const rows = [];
        for (const h of [vp.height - 56, vp.height]) {
          await page.setViewportSize({ width: vp.width, height: h });
          await settle(page);
          const m = await measure(page);
          rows.push({ h, ok: Math.abs(m.dockBottom - m.innerH) <= 1 && m.scrollW <= m.innerW, m });
        }
        record(
          'I-4',
          '주소창 높이 변화 모사(뷰포트 높이 −56px → 원래대로)',
          env,
          rows.every((r) => r.ok) && !errs.length ? 'PASS' : 'FAIL',
          rows.map((r) => `높이 ${r.h}: 도크 바닥 ${r.m.dockBottom}/${r.m.innerH}, 도크 ${r.m.dockH}px, 가로 스크롤 ${r.m.scrollW > r.m.innerW ? '있음' : '없음'}`).join(' → ') + ' (실기기 주소창 동작은 미검증)',
        );
      }
      // 실패 패널(대조군 막내 21박) — 20박 직전에서 한 박
      await page.tap('[data-testid=btn-ap-close]').catch(() => {});
      await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-late-maknae').plan));
      await g(page, () => window.__game.goto(19));
      await page.tap('[data-testid=btn-step]');
      await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
      await settle(page);
      screens.push({ name: '실패 패널', m: await measure(page) });
      // 결과 카드 — 해법 A 109 → 110
      await g(page, () => window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-A').plan));
      await g(page, () => window.__game.goto(109));
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.tap('[data-testid=btn-step]');
      await page.waitForSelector('[data-testid=result]', { timeout: 8000 });
      await settle(page);
      screens.push({ name: '결과 카드', m: await measure(page) });

      const hscroll = screens.filter((s) => s.m.scrollW > s.m.innerW);
      const smallAll = [...new Set(screens.flatMap((s) => s.m.small))];
      const smallCount = screens.reduce((a, s) => a + s.m.small.length, 0);
      const totalCount = screens.reduce((a, s) => a + s.m.total, 0);
      const cells = [bs1, bsMain, bs2].filter(Boolean);
      const cellMin = cells.length ? Math.min(...cells.map((c) => Math.min(c.cellW, c.cellH))) : 0;
      const cellStr = (c) => (c ? `${c.cellW}×${c.cellH}` : '-');
      // FAIL: 가로 스크롤·콘솔 오류. WARN: 44px 미만 DOM 대상, 도면 칸 44px 미만(탭 스냅으로 보정). 세 패널 동시 표시는 P-* 로 따로 판정
      const verdict = hscroll.length || errs.length ? 'FAIL' : smallCount > 0 || cellMin < 44 ? 'WARN' : 'PASS';
      const dockFixed = mSel.dockPos === 'fixed' && mSel.dockH > 0;
      record(
        spec.id,
        `레이아웃 ${spec.name}`,
        env,
        verdict,
        `화면 ${screens.length}개(${screens.map((s) => s.name).join('·')}) 가로 스크롤 ${hscroll.length ? hscroll.map((s) => `${s.name} ${s.m.scrollW}>${s.m.innerW}`).join(', ') : '없음'}; ` +
          `44px 미만 DOM 터치 대상 ${smallCount}/${totalCount}${smallAll.length ? ` [${smallAll.slice(0, 6).join(', ')}${smallAll.length > 6 ? ' …' : ''}]` : ''}; ` +
          `무대 뒤 칸(안내/종합 진입/배우 선택) ${cellStr(bs1)} / ${cellStr(bsMain)} / ${cellStr(bs2)}px; ` +
          `배우 선택 시 도크 ${dockFixed ? `고정 ${mSel.dockH}/${mSel.innerH}px(${pct(mSel.dockH / mSel.innerH)})` : `흐름 안(${mSel.dockPos}, 다른 패널 위에 겹치지 않음)`}, 무대 뒤 가림 ${pct(1 - visSel.backstage)} — 보이는 비율 ${visLine(visSel)}; 콘솔 오류 ${errs.length}`,
      );
    } catch (e) {
      record(spec.id, `레이아웃 ${spec.name}`, env, 'FAIL', `예외: ${String(e.message).split('\n')[0]}`);
    } finally {
      await closePage(ctx, page);
    }
  }
}

/** I-3 키보드(태블릿 가로): 1 선택 · Space 한 박 · P 재생/정지 · Backspace 되감기 · Esc 취소 */
async function scenarioKeys() {
  console.log('\n[I-3] 키보드 — iPad Pro 11 가로');
  const spec = { device: 'iPad Pro 11 landscape' };
  const env = envLabel(spec);
  const { ctx, page } = await openPage(spec, 'keys');
  try {
    await fresh(page);
    await page.keyboard.press('Tab');
    const f0 = await g(page, () => document.activeElement?.getAttribute('data-testid'));
    await g(page, () => window.__game.load('main'));
    await settle(page);
    const ui = () => g(page, () => window.__game.ui());
    const log = [];
    await page.keyboard.press('1');
    let u = await ui();
    log.push(`1→${u.selectedActor}`);
    const sel1 = u.selectedActor === 'maknae';
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    u = await ui();
    log.push(`Esc→${u.selectedActor}`);
    const esc = u.selectedActor === null;
    await page.keyboard.press(' ');
    await waitGame(page, () => window.__game.beat() === 1);
    log.push(`Space→${await g(page, () => window.__game.beat())}박`);
    await page.keyboard.press('p');
    await waitGame(page, () => window.__game.playing() === true);
    await sleep(700);
    await page.keyboard.press('p');
    await waitGame(page, () => window.__game.playing() === false);
    const bp = await g(page, () => window.__game.beat());
    log.push(`P·P→${bp}박 정지`);
    await page.keyboard.press('Backspace');
    await waitGame(page, (bp) => window.__game.beat() === bp - 1, bp);
    log.push(`Backspace→${await g(page, () => window.__game.beat())}박`);
    record(
      'I-3',
      '키보드: Tab·1·Esc·Space·P·Backspace',
      env,
      f0 === 'btn-first' && sel1 && esc && bp >= 1 ? 'PASS' : 'FAIL',
      `첫 화면 Tab → ${f0}; ${log.join(', ')}`,
    );
  } catch (e) {
    record('I-3', '키보드', env, 'FAIL', `예외: ${String(e.message).split('\n')[0]}`);
  } finally {
    await closePage(ctx, page);
  }
}

/**
 * I-3b·I-3c 키보드(5단계) — 1280×800(데스크톱, 터치 없음)·iPad Pro 11 가로.
 *  I-3b 키보드만으로(마우스·터치·훅 조작 없이 — 훅은 계획·박·선택을 읽기만): 첫 화면 Tab → '종합 무대' Enter → 소개 카드 Esc →
 *       '1'(막내) → 문서 맨 앞에서 Tab 으로 행동 바 첫 분류 버튼까지 횟수(≤ 15) → 건너뛰기 링크(Tab 1 → Enter → 분류 버튼) →
 *       '설치' Enter → 빨래집게 Enter → 2레일·1열 후보 Enter(계획 1박 설치) → '한 박' 버튼까지 Tab → Space(1박 진행).
 *       단계마다 document.activeElement 가 BODY 가 아니어야 하고, Enter 뒤 다음 단계 버튼에 초점이 가 있어야 함(Tab 을 누르지 않고 단언).
 *       '문서 맨 앞' = body 맨 앞에 넣은 보이지 않는 측정용 버튼(검수 도구, 게임 상태와 무관)에서 Tab 을 시작.
 *  I-3c 겹침 창: 소개(자동)·메뉴·메뉴→목표 카드·내보내기·복원·실패 패널(alertdialog)·결과 — role=dialog/alertdialog·aria-modal="true",
 *       Tab 20회·Shift+Tab 4회 동안 초점이 창 안, 창이 떠 있는 동안 '1' 무시(실패 패널), Esc 로 닫힘 → 초점이 연 요소로
 *       (자동으로 뜬 소개 → 건너뛰기 링크, 메뉴 계열 → 메뉴 버튼, 한 박으로 띄운 실패 → 한 박 버튼, 마지막 박 결과 → 되감기).
 *       실패·결과 창을 띄울 계획과 박은 훅(setPlan·goto)으로 준비하고, 창은 '한 박' 버튼을 키보드(Enter)로 눌러 띄운다.
 *       안내 말풍선은 모달이 아님(role=region), 타임라인 Tab 정지는 한 칸뿐([data-testid^=tl-][tabindex="0"] 1개).
 */
async function scenarioKeyboard() {
  console.log('\n[I-3b·I-3c] 키보드 경로·겹침 창 — 1280×800 · iPad Pro 11 가로');
  const rowsB = [];
  const rowsC = [];
  for (const spec of KBD_SPECS) {
    const { ctx, page } = await openPage(spec, `kbd-${spec.name}`);
    const steps = []; // [단계, 초점 testid]
    let stage = '시작';
    try {
      const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const focusInfo = () =>
        g(page, () => {
          const a = document.activeElement;
          if (!a || a === document.body || a === document.documentElement) return { id: 'BODY', body: true, text: '', title: '' };
          const id = a.getAttribute('data-testid') || (a.id ? `#${a.id}` : `${a.tagName.toLowerCase()}${a.classList[0] ? '.' + a.classList[0] : ''}`);
          return { id, body: false, text: (a.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40), title: a.getAttribute('title') ?? '' };
        });
      const press = async (key) => {
        await page.keyboard.press(key);
        await frames();
        await sleep(40);
      };
      const tabUntil = async (pred, max, key = 'Tab') => {
        const seen = [];
        for (let i = 1; i <= max; i++) {
          await press(key);
          const f = await focusInfo();
          seen.push(f.id);
          if (pred(f)) return { n: i, f, seen };
        }
        return { n: null, f: await focusInfo(), seen };
      };
      /** 이미 그 버튼에 초점이 있으면 0회, 아니면 Tab 으로 찾아감 */
      const focusTo = async (testid, max) => {
        const f = await focusInfo();
        if (f.id === testid) return { n: 0, f, seen: [] };
        return tabUntil((x) => x.id === testid, max);
      };
      const note = async (label) => {
        const f = await focusInfo();
        steps.push([label, f.id]);
        return f;
      };
      const ui = () => g(page, () => window.__game.ui());
      const allModal = () => g(page, () => [...document.querySelectorAll('[role=dialog],[role=alertdialog]')].map((d) => `${d.getAttribute('data-testid')}:${d.getAttribute('role')}:${d.getAttribute('aria-modal')}`));
      /**
       * 창 하나: 역할·aria-modal·여는 순간 초점이 창 안 → Tab 20·Shift+Tab 4 → (옵션) '1' 무시 → Esc 닫기·초점 복원.
       * 모달(modal=true): aria-modal="true"·Tab 20/20·Shift+Tab 4/4 창 안·떠 있는 모든 dialog 가 aria-modal.
       * 비모달 실패 패널(modal=false, 7단계 E3-2): aria-modal 없음(또는 false)·inert 0·Tab 이 창 밖으로 나감(> 0) →
       *   Shift+Tab 으로 창 안에 돌아온 뒤 Esc(창 안 초점에서 닫아야 연 요소로 복원 — 밖에서 닫으면 초점은 그 자리, I-3h).
       */
      const dialogCheck = async (testid, wantReturn, extra = null, modal = true) => {
        await page.waitForSelector(`[data-testid=${testid}]`, { timeout: 8000 });
        await frames();
        const d0 = await g(
          page,
          (t) => {
            const c = document.querySelector(`[data-testid=${t}]`);
            return { role: c.getAttribute('role'), modal: c.getAttribute('aria-modal'), focusIn: c.contains(document.activeElement), inert: window.__game.inertCount() };
          },
          testid,
        );
        const inside = async () => g(page, (t) => !!document.querySelector(`[data-testid=${t}]`)?.contains(document.activeElement), testid);
        let tIn = 0;
        let sIn = 0;
        for (let i = 0; i < 20; i++) {
          await page.keyboard.press('Tab');
          if (await inside()) tIn++;
        }
        for (let i = 0; i < 4; i++) {
          await page.keyboard.press('Shift+Tab');
          if (await inside()) sIn++;
        }
        let backN = 0;
        if (!modal) {
          backN = null;
          for (let i = 1; i <= 40; i++) {
            if (await inside()) {
              backN = i - 1;
              break;
            }
            await page.keyboard.press('Shift+Tab');
          }
        }
        const modals = await allModal();
        const ex = extra ? await extra() : null;
        await press('Escape');
        await sleep(60);
        const after = await g(page, () => ({ overlay: document.querySelectorAll('.overlay').length }));
        const gone = !(await g(page, (t) => !!document.querySelector(`[data-testid=${t}]`), testid));
        const f = await focusInfo();
        const ok = modal
          ? d0.modal === 'true' && /^(dialog|alertdialog)$/.test(d0.role ?? '') && d0.focusIn && tIn === 20 && sIn === 4 &&
            modals.every((m) => m.endsWith(':true')) && gone && after.overlay === 0 && f.id === wantReturn && (ex === null || ex.ok)
          : (d0.modal === null || d0.modal === 'false') && d0.role === 'alertdialog' && d0.focusIn && d0.inert === 0 && tIn < 20 && backN !== null &&
            modals.length === 1 && gone && after.overlay === 0 && f.id === wantReturn && (ex === null || ex.ok);
        rowsC.push({ spec, testid, ok, d0, tIn, sIn, backN, modalWant: modal, gone, back: f.id, wantReturn, ex });
        return ok;
      };

      // ── I-3b ──
      stage = '첫 화면';
      await fresh(page);
      const first = await tabUntil(() => true, 1);
      const toMain = await tabUntil((f) => f.id === 'stage-main', 30);
      stage = "'종합 무대' Enter";
      await press('Enter');
      await note("'종합 무대' Enter(소개 카드)");
      stage = '소개 카드(자동)';
      await dialogCheck('briefing', 'skip-action');
      await note('소개 카드 Esc');
      const tlStops = await g(page, () => document.querySelectorAll('[data-testid^=tl-][tabindex="0"]').length);
      const mode = (await ui())?.mode;
      stage = "'1' 막내";
      await press('1');
      await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
      await note("'1'(막내 선택)");
      const tlStopsSel = await g(page, () => document.querySelectorAll('[data-testid^=tl-][tabindex="0"]').length);
      // 문서 맨 앞(측정용 버튼)에서 Tab → 행동 바 첫 분류 버튼
      stage = 'Tab 횟수';
      await g(page, () => {
        const b = document.createElement('button');
        b.id = '__qa_start';
        b.type = 'button';
        b.textContent = 'qa';
        b.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
        document.body.prepend(b);
        b.focus();
      });
      const toCat = await tabUntil((f) => /^cat-/.test(f.id), 40);
      const firstTab = toCat.seen[0];
      // 건너뛰기 링크: 맨 앞에서 Tab 1 → Enter
      stage = '건너뛰기 링크';
      await g(page, () => document.getElementById('__qa_start').focus());
      await press('Tab');
      const fSkip = await focusInfo();
      const skipBox = await g(page, () => {
        const s = document.querySelector('[data-testid=skip-action]');
        const r = s?.getBoundingClientRect();
        return s ? { opacity: getComputedStyle(s).opacity, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), text: s.textContent.trim() } : null;
      });
      if (spec.shot) await shot(page, spec.shot, `${spec.name} 키보드: 종합 무대에서 '1'(막내) 뒤 문서 맨 앞 Tab 한 번 — 왼쪽 위 '행동 바로 건너뛰기' 링크(키보드 초점일 때만 보임)`);
      await press('Enter');
      const fSkipEnter = await note('건너뛰기 Enter');
      await g(page, () => document.getElementById('__qa_start')?.remove());
      // 설치 → 빨래집게 → 2레일·1열 (Enter 뒤에는 Tab 을 누르지 않고 초점을 단언)
      stage = "'설치'";
      const toInstall = await tabUntil((f) => f.id === 'cat-install', 12);
      await press('Enter');
      const fAfterCat = await note("'설치' Enter");
      stage = '빨래집게';
      let toTool = null;
      if (fAfterCat.id !== 'tool-clamp') toTool = await tabUntil((f) => f.id === 'tool-clamp', 15);
      await press('Enter');
      const fAfterTool = await note("'빨래집게' Enter");
      stage = '2레일·1열 후보';
      let fc = fAfterTool;
      let arrows = 0;
      while (!(/^cand-/.test(fc.id) && /2레일·1열/.test(`${fc.title} ${fc.text}`)) && arrows < 10) {
        await press('ArrowDown');
        arrows++;
        fc = await focusInfo();
      }
      let candTabs = 0;
      if (!(/^cand-/.test(fc.id) && /2레일·1열/.test(`${fc.title} ${fc.text}`))) {
        const r = await tabUntil((f) => /^cand-/.test(f.id) && /2레일·1열/.test(`${f.title} ${f.text}`), 20);
        candTabs = r.n ?? 20;
        fc = r.f;
      }
      const candId = fc.id;
      await press('Enter');
      const fAfterCand = await note('2레일·1열 후보 Enter');
      const planAfter = await planList(page);
      const uiAfter = await ui();
      // Space 로 1박: Space 는 초점이 다른 버튼이면 그 버튼을 누른다(UX 규칙) → '한 박' 버튼까지 Tab 후 Space
      stage = "'한 박'까지 Tab";
      const toStep = await tabUntil((f) => f.id === 'btn-step', 60);
      stage = 'Space';
      await press(' ');
      await waitGame(page, () => window.__game.beat() >= 1);
      await sleep(300);
      const beatAfter = await g(page, () => window.__game.beat());
      await note('Space(한 박)');
      const rep1 = await g(page, () => window.__game.report(1));
      const inst = rep1?.actions.find((a) => a.actorId === 'maknae' && a.action.type === 'install');
      const installs = planAfter.filter((e) => e.action.type === 'install' && e.action.tool === 'clamp');
      const bodyHits = steps.filter(([, id]) => id === 'BODY');
      const okB =
        first.f.id === 'btn-first' &&
        toCat.n !== null && toCat.n <= 15 && firstTab === 'skip-action' &&
        fSkip.id === 'skip-action' && /^cat-/.test(fSkipEnter.id) &&
        fAfterCat.id === 'tool-clamp' && /^cand-/.test(fAfterTool.id) && /^cat-/.test(fAfterCand.id) &&
        installs.length === 1 && installs[0].beat === 1 && installs[0].actor === 'maknae' && installs[0].action.cell.r === 1 && installs[0].action.cell.c === 0 &&
        planAfter.length === 1 && uiAfter.planBeat === 2 &&
        toStep.n !== null && beatAfter === 1 && inst?.ok === true &&
        bodyHits.length === 0 &&
        tlStops === 1 && tlStopsSel === 1;
      rowsB.push({
        spec, okB, first, toMain, toCat, firstTab, fSkip, skipBox, fSkipEnter, toInstall, toTool, arrows, candTabs, candId, planAfter, uiAfter, toStep, beatAfter, inst, steps: [...steps], tlStops, tlStopsSel, mode,
      });

      // ── I-3c (같은 페이지에 이어서) ──
      // 메뉴: '한 박' 버튼에서 메뉴 버튼까지 Tab → Enter
      stage = '메뉴';
      const toMenu = await focusTo('btn-menu', 60);
      if (toMenu.n === null) throw new Error('메뉴 버튼까지 Tab 으로 못 감');
      await press('Enter');
      await dialogCheck('menu', 'btn-menu');
      for (const [item, testid] of [
        ['menu-briefing', 'briefing'],
        ['menu-export', 'export-panel'],
        ['menu-restore', 'restore-panel'],
      ]) {
        stage = `메뉴 → ${item}`;
        await press('Enter'); // 초점이 메뉴 버튼에 돌아와 있어야 Enter 로 다시 열림
        await page.waitForSelector('[data-testid=menu]', { timeout: 4000 });
        const r = await tabUntil((f) => f.id === item, 20);
        if (r.n === null) throw new Error(`${item} 까지 Tab 으로 못 감`);
        await press('Enter');
        await dialogCheck(testid, 'btn-menu');
      }
      // 실패 패널(alertdialog): 대조군 main-late-maknae 19박 → 키보드로 '한 박'
      stage = '실패 패널';
      await g(page, () => {
        window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-late-maknae').plan);
        window.__game.goto(19);
      });
      await frames();
      const selBefore = (await ui()).selectedActor;
      const toStep2 = await focusTo('btn-step', 60);
      if (toStep2.n === null) throw new Error("'한 박' 버튼까지 Tab 으로 못 감(실패 패널)");
      await press('Enter');
      await dialogCheck(
        'fail-panel',
        'btn-step',
        async () => {
          await page.keyboard.press('1');
          await frames();
          const u = await ui();
          return { ok: u.selectedActor === selBefore, sel: `${selBefore} → ${u.selectedActor}` };
        },
        false,
      );
      // 결과: 해법 A 109박 → 키보드로 '한 박' → 110박 결과(한 박·재생 비활성 → 되감기로 복원)
      stage = '결과';
      await g(page, () => {
        window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-A').plan);
        window.__game.goto(109);
      });
      await frames();
      const toStep3 = await focusTo('btn-step', 60);
      if (toStep3.n === null) throw new Error("'한 박' 버튼까지 Tab 으로 못 감(결과)");
      await press('Enter');
      await dialogCheck('result', 'btn-rewind');
      // 안내 말풍선: 모달 아님(role=region), 겹침 창 없음
      stage = '안내 말풍선';
      await fresh(page);
      await press('Tab');
      await press('Enter'); // 첫 Tab = '첫 리허설'
      await page.waitForSelector('[data-testid=tutorial]', { timeout: 6000 });
      const tut = await g(page, () => {
        const t = document.querySelector('[data-testid=tutorial]');
        return { role: t.getAttribute('role'), modal: t.getAttribute('aria-modal'), overlay: document.querySelectorAll('.overlay').length, level: window.__game.levelId() };
      });
      rowsC.push({ spec, testid: 'tutorial', ok: tut.role === 'region' && tut.modal === null && tut.overlay === 0 && tut.level === 'rehearsal1', tut });
    } catch (e) {
      rowsC.push({ spec, testid: `예외(${stage})`, ok: false, err: String(e.message).split('\n')[0] });
      if (!rowsB.some((r) => r.spec === spec)) rowsB.push({ spec, okB: false, err: `[${stage}] ${String(e.message).split('\n')[0]}`, steps: [...steps] });
    } finally {
      await closePage(ctx, page);
    }
  }
  const strB = (r) =>
    r.err
      ? `${r.spec.name}: 예외 ${r.err}; 단계 ${r.steps.map(([a, b]) => `${a}→${b}`).join(', ')}`
      : `${r.spec.name}(${r.mode}): 첫 화면 Tab 1 → ${r.first.f.id}, '종합 무대'까지 Tab ${r.toMain.n ? r.toMain.n + 1 : '실패'}; ` +
        `'1' 뒤 문서 맨 앞에서 첫 분류 버튼(${r.toCat.f?.id})까지 **Tab ${r.toCat.n ?? '>40'}회**(첫 Tab → ${r.firstTab}; 경로 ${r.toCat.seen.join(' › ')}); ` +
        `건너뛰기: Tab 1 → ${r.fSkip.id}(보임 opacity ${r.skipBox?.opacity}, ${r.skipBox?.x},${r.skipBox?.y} ${r.skipBox?.w}×${r.skipBox?.h} 「${r.skipBox?.text}」) → Enter → ${r.fSkipEnter.id}; ` +
        `'설치'까지 Tab ${r.toInstall.n} → Enter → ${r.steps.find(([a]) => a === "'설치' Enter")?.[1]}${r.toTool ? `(→ Tab ${r.toTool.n})` : ''} → Enter → ${r.steps.find(([a]) => a === "'빨래집게' Enter")?.[1]}` +
        `${r.arrows ? ` → ↓×${r.arrows}` : ''}${r.candTabs ? ` → Tab×${r.candTabs}` : ''} → ${r.candId}(2레일·1열) Enter → ${r.steps.find(([a]) => a === '2레일·1열 후보 Enter')?.[1]}; ` +
        `계획 [${shortPlan(r.planAfter)}], 계획 박 ${r.uiAfter.planBeat}; '한 박'까지 Tab ${r.toStep.n ?? '실패'} → Space → ${r.beatAfter}박(1박 막내 설치 ${r.inst ? (r.inst.ok ? 'ok' : r.inst.reason) : '없음'}); ` +
        `초점 BODY ${r.steps.filter(([, id]) => id === 'BODY').length}회(단계 ${r.steps.length}개); 타임라인 Tab 정지 ${r.tlStops}칸(배우 선택 뒤 ${r.tlStopsSel}칸)`;
  record(
    'I-3b',
    "키보드만으로 '설치 → 빨래집게 → 2레일·1열' 예약 → Space 1박(행동 바 첫 버튼까지 Tab ≤ 15, 초점이 BODY 로 떨어지지 않음)",
    KBD_SPECS.map(envLabel).join(' / '),
    rowsB.length === KBD_SPECS.length && rowsB.every((r) => r.okB) ? 'PASS' : 'FAIL',
    rowsB.map(strB).join(' / '),
  );
  const strC = (r) =>
    r.err
      ? `${r.spec.name} ${r.testid}: ${r.err}`
      : r.testid === 'tutorial'
        ? `${r.spec.name} 안내 말풍선: role=${r.tut.role}, aria-modal ${r.tut.modal ?? '없음'}, 겹침 창 ${r.tut.overlay}${r.ok ? '' : ' ✕'}`
        : r.modalWant
          ? `${r.spec.name} ${r.testid}(${r.d0.role}, aria-modal=${r.d0.modal}, 열 때 초점 안 ${r.d0.focusIn}): Tab ${r.tIn}/20·Shift+Tab ${r.sIn}/4 창 안${r.ex ? `, 창 위 '1' ${r.ex.sel}` : ''}, Esc → ${r.gone ? '닫힘' : '안 닫힘'}, 초점 ${r.back}(기대 ${r.wantReturn})${r.ok ? '' : ' ✕'}`
          : `${r.spec.name} ${r.testid}(비모달 ${r.d0.role}, aria-modal ${r.d0.modal ?? '없음'}, inert ${r.d0.inert}, 열 때 초점 안 ${r.d0.focusIn}): Tab 20회 중 창 안 ${r.tIn}·밖 ${20 - r.tIn}(가두지 않음), Shift+Tab 4회 중 창 안 ${r.sIn} → Shift+Tab ${r.backN ?? '실패'}회 더 눌러 창 안${r.ex ? `, 창 위 '1' ${r.ex.sel}` : ''}, Esc → ${r.gone ? '닫힘' : '안 닫힘'}, 초점 ${r.back}(기대 ${r.wantReturn})${r.ok ? '' : ' ✕'}`;
  record(
    'I-3c',
    "겹침 창: 모달(소개·메뉴·목표 카드·내보내기·복원·결과) aria-modal·Tab 20회 창 안 / 실패 패널은 비모달(7단계 E3-2: aria-modal 없음·inert 0·Tab 이 밖으로) — 모두 Esc 닫기·연 요소로 초점 복원 / 안내 말풍선은 role=region",
    KBD_SPECS.map(envLabel).join(' / '),
    rowsC.length >= KBD_SPECS.length * 8 && rowsC.every((r) => r.ok) ? 'PASS' : 'FAIL',
    rowsC.map(strC).join(' / '),
  );
}

/** 키보드 검사 공통 도구(I-3d·I-3e): 키를 누를 때마다 두 프레임 + 40ms 기다린 뒤 document.activeElement 를 읽는다 */
function kbdTools(page) {
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const focusInfo = () =>
    g(page, () => {
      const beat = window.__game?.beat?.() ?? null;
      const a = document.activeElement;
      if (!a || a === document.body || a === document.documentElement) return { id: 'BODY', body: true, fv: false, disabled: false, vis: false, text: '', cls: '', beat };
      let fv = false;
      try {
        fv = a.matches(':focus-visible');
      } catch {
        /* 옛 브라우저 */
      }
      const r = a.getBoundingClientRect();
      const vis = r.width > 0 && r.height > 0 && getComputedStyle(a).visibility !== 'hidden' && !a.closest('[hidden]');
      const id = a.getAttribute('data-testid') || (a.id ? `#${a.id}` : a.tagName.toLowerCase());
      return { id, body: false, fv, disabled: !!a.disabled, vis, text: (a.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40), cls: String(a.className || ''), beat };
    });
  const press = async (key, n = 1) => {
    for (let i = 0; i < n; i++) {
      await page.keyboard.press(key);
      await frames();
      await sleep(40);
    }
    return focusInfo();
  };
  const tabUntil = async (pred, max, key = 'Tab') => {
    const seen = [];
    for (let i = 1; i <= max; i++) {
      const f = await press(key);
      seen.push(f.id);
      if (pred(f)) return { n: i, f, seen };
    }
    return { n: null, f: await focusInfo(), seen };
  };
  const focusTo = async (testid, max, key = 'Tab') => {
    const f = await focusInfo();
    if (f.id === testid) return { n: 0, f, seen: [] };
    return tabUntil((x) => x.id === testid, max, key);
  };
  /** 초점이 쓸 수 있는 요소에 있고 테두리가 보임 */
  const good = (f) => !f.body && !f.disabled && f.vis && f.fv;
  const fstr = (f) => `${f.id}${f.body ? '' : f.fv ? '' : '(테두리 없음)'}${f.disabled ? '(비활성)' : ''}${!f.body && !f.vis ? '(숨김)' : ''}`;
  return { frames, focusInfo, press, tabUntil, focusTo, good, fstr };
}

/**
 * I-3d·I-3e 키보드 초점 되살리기(5단계 보완 — 접근성 검토 B1·B2·B3 회귀) — 1280×800·iPad Pro 11 가로.
 *  키보드만 쓴다(훅은 박·재생·계획·선택을 읽기만, 결과 창 준비에만 setPlan·goto).
 *  I-3d  빈 계획 종합 무대(막내가 20박에 막차를 놓침):
 *        B1  '한 박' 초점 + P → 재생 중 초점 '재생/정지'(btn-play), 2박 넘게 지나도 그대로 → P 정지 → 초점 '한 박' → Space = 1박 진행
 *        B1′ Tab 으로 직접 '재생/정지' → Enter 재생 → Enter 정지: 초점이 그 버튼에 남음
 *        B2  '되감기' 초점 + Enter 를 0박까지 → 초점 '한 박'(되감기는 비활성) / Space 2번 → '되감기' 초점 + Backspace 2번 → 0박, 초점 '한 박'
 *        B1″ 4× 로 바꾸고 '한 박' 초점 + P → 재생 중 20박 실패 창(초점 창 안) → Esc → 초점이 조작 버튼(재생/정지 또는 한 박)
 *        B3  판정 막대 '실패 원인 다시 보기'(btn-fail-reopen) Enter → 창 '⏮ 직전 박'(btn-fail-rewind) Enter → 19박, 창 닫힘, 초점 '한 박'
 *        B3′ '한 박' Space → 20박 실패 창(자동) → '직전 박' Enter → 19박, 초점 '한 박'
 *        끝 해법 A 109박 → '한 박' Enter → 결과 창 Esc → 초점 '되감기' → Enter → 109박, 초점 '되감기' 유지
 *        모든 단계: activeElement ≠ BODY, 비활성·숨김 아님, :focus-visible(초점 테두리 보임)
 *  I-3e  (a) 종합 무대 '1'(막내) → Tab 으로 타임라인 선택 칸(로빙 tabindex 칸, class sel) → outline 3px solid,
 *            칸 둘레(±8px) 화면이 초점 있을 때와 blur 뒤 다름(선택 표시가 초점 테두리를 덮지 않음). 1280×800 은 스크린샷 30
 *        (b) 리허설 1 안내 2단계를 키보드로: '다음' → '1' → '조정' → '빨래집게 옮기기' → 틀린 칸(1레일·1열) Enter →
 *            안내 2/7 유지·초점이 방금 쓴 분류 '조정'(후보 cand-0 이 아님) → 그 자리에서 Enter 한 번 더 → 계획 그대로(덮어쓰기 없음) →
 *            '빨래집게 옮기기' → 2레일·1열 Enter → 안내 3/7, 계획 [1: 옮기기 (1,0)]
 */
async function scenarioFocusRescue() {
  console.log('\n[I-3d·I-3e] 키보드 초점 되살리기(B1·B2·B3)·타임라인 초점 표시·안내 재시도 — 1280×800 · iPad Pro 11 가로');
  const rowsD = [];
  const rowsE = [];
  for (const spec of KBD_SPECS) {
    // ── I-3d ──
    {
      const { ctx, page, errs } = await openPage(spec, `focus-${spec.name}`);
      const K = kbdTools(page);
      const chk = []; // [이름, ok, 관측]
      const add = (name, ok, obs) => chk.push([name, !!ok, obs]);
      let stage = '시작';
      try {
        const playing = () => g(page, () => window.__game.playing());
        stage = '종합 무대 진입';
        await fresh(page);
        const toMain = await K.tabUntil((f) => f.id === 'stage-main', 30);
        if (toMain.n === null) throw new Error("'종합 무대'까지 Tab 으로 못 감");
        await K.press('Enter');
        await page.waitForSelector('[data-testid=briefing]', { timeout: 8000 });
        await K.frames();
        const fBrief = await K.press('Escape');
        stage = "'한 박'까지 Tab";
        const toStep = await K.focusTo('btn-step', 40);
        if (toStep.n === null) throw new Error("'한 박'까지 Tab 으로 못 감");
        // B1
        stage = 'B1';
        await page.keyboard.press('p');
        await sleep(400);
        const b1a = await K.focusInfo();
        const b1aPlay = await playing();
        await waitGame(page, () => window.__game.beat() >= 2, undefined, 10000);
        const b1b = await K.focusInfo();
        await page.keyboard.press('p');
        await waitGame(page, () => window.__game.playing() === false);
        await K.frames();
        await sleep(250);
        const b1c = await K.focusInfo();
        const beatStop = await g(page, () => window.__game.beat());
        await page.keyboard.press(' ');
        await waitGame(page, (b) => window.__game.beat() === b + 1, beatStop);
        await K.frames();
        await sleep(150);
        const b1d = await K.focusInfo();
        add('B1 P(재생 중)', K.good(b1a) && b1a.id === 'btn-play' && b1aPlay && K.good(b1b) && b1b.id === 'btn-play', `P → ${K.fstr(b1a)}(재생 ${b1aPlay}), ${b1b.beat}박에도 ${K.fstr(b1b)}`);
        add('B1 P(정지)', K.good(b1c) && b1c.id === 'btn-step', `P 정지 → ${K.fstr(b1c)}(${beatStop}박)`);
        add('B1 정지 뒤 Space', K.good(b1d) && b1d.id === 'btn-step' && b1d.beat === beatStop + 1, `Space → ${b1d.beat}박, ${K.fstr(b1d)}`);
        // B1′ 직접 고른 재생/정지 버튼
        stage = "B1′ '재생/정지' 직접";
        const toPlay = await K.focusTo('btn-play', 3);
        await page.keyboard.press('Enter');
        await waitGame(page, () => window.__game.playing() === true);
        await sleep(300);
        const b1e = await K.focusInfo();
        await page.keyboard.press('Enter');
        await waitGame(page, () => window.__game.playing() === false);
        await K.frames();
        await sleep(250);
        const b1f = await K.focusInfo();
        add("B1′ '재생/정지' 직접", toPlay.n !== null && K.good(b1e) && b1e.id === 'btn-play' && K.good(b1f) && b1f.id === 'btn-play', `Tab → btn-play, Enter 재생 → ${K.fstr(b1e)}, Enter 정지 → ${K.fstr(b1f)}(${b1f.beat}박)`);
        // B2 되감기 Enter 로 0박
        stage = 'B2 Enter';
        const toRw = await K.focusTo('btn-rewind', 4, 'Shift+Tab');
        if (toRw.n === null) throw new Error("'되감기'까지 Shift+Tab 으로 못 감");
        const beatB2 = (await K.focusInfo()).beat;
        let b2a = await K.focusInfo();
        for (let i = 0; i < beatB2 && b2a.beat > 0; i++) {
          b2a = await K.press('Enter');
          await sleep(60);
          b2a = await K.focusInfo();
        }
        add('B2 되감기 Enter → 0박', K.good(b2a) && b2a.id === 'btn-step' && b2a.beat === 0, `${beatB2}박에서 Enter ×${beatB2} → ${b2a.beat}박, ${K.fstr(b2a)}`);
        // B2 Backspace
        stage = 'B2 Backspace';
        await K.press(' ', 2);
        await waitGame(page, () => window.__game.beat() === 2);
        const toRw2 = await K.focusTo('btn-rewind', 4, 'Shift+Tab');
        await K.press('Backspace', 2);
        await waitGame(page, () => window.__game.beat() === 0);
        await K.frames();
        await sleep(100);
        const b2b = await K.focusInfo();
        add('B2 되감기 초점 + Backspace → 0박', toRw2.n !== null && K.good(b2b) && b2b.id === 'btn-step' && b2b.beat === 0, `Space ×2 → 2박, '되감기' 초점 + Backspace ×2 → ${b2b.beat}박, ${K.fstr(b2b)}`);
        // B1″ 4× 재생 중 실패 창
        stage = 'B1″ 4×';
        const toSp = await K.focusTo('btn-speed-4', 6);
        if (toSp.n === null) throw new Error("'4×'까지 Tab 으로 못 감");
        await K.press('Enter');
        const speed = (await g(page, () => window.__game.ui())).speed;
        const backStep = await K.focusTo('btn-step', 6, 'Shift+Tab');
        if (backStep.n === null) throw new Error("'한 박'으로 Shift+Tab 못 감");
        await page.keyboard.press('p');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 20000 });
        await K.frames();
        await sleep(150);
        const b1g = await K.focusInfo();
        const inPanel = await g(page, () => !!document.querySelector('[data-testid=fail-panel]')?.contains(document.activeElement));
        const b1h = await K.press('Escape');
        await sleep(60);
        const b1h2 = await K.focusInfo();
        add('B1″ 재생 중 실패 창 Esc', inPanel && K.good(b1h2) && /^btn-(play|step)$/.test(b1h2.id) && b1h2.beat === 20 && speed === 4, `4×(배속 ${speed}) '한 박' + P → ${b1g.beat}박 실패 창(초점 ${b1g.id}, 창 안 ${inPanel}) → Esc → ${K.fstr(b1h2)}`);
        // B3 실패 다시 보기 → 직전 박
        stage = 'B3';
        const toReopen = await K.tabUntil((f) => f.id === 'btn-fail-reopen', 40, 'Shift+Tab');
        if (toReopen.n === null) throw new Error("'실패 원인 다시 보기'까지 Shift+Tab 으로 못 감");
        await K.press('Enter');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 6000 });
        const toRwF = await K.tabUntil((f) => f.id === 'btn-fail-rewind', 20);
        if (toRwF.n === null) throw new Error("'직전 박'까지 Tab 으로 못 감");
        await page.keyboard.press('Enter');
        await waitGame(page, () => window.__game.beat() === 19);
        await K.frames();
        await sleep(200);
        const b3a = await K.focusInfo();
        const panel3a = await g(page, () => !!document.querySelector('[data-testid=fail-panel]'));
        add('B3 실패 다시 보기 → 직전 박', K.good(b3a) && b3a.id === 'btn-step' && b3a.beat === 19 && !panel3a, `Shift+Tab ${toReopen.n} → btn-fail-reopen Enter → 창 → Tab ${toRwF.n} → btn-fail-rewind Enter → ${b3a.beat}박, 창 ${panel3a ? '남음' : '닫힘'}, ${K.fstr(b3a)}`);
        // B3′ 자동으로 뜬 실패 창 → 직전 박
        stage = 'B3′';
        await page.keyboard.press(' ');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
        await K.frames();
        const toRwF2 = await K.tabUntil((f) => f.id === 'btn-fail-rewind', 20);
        if (toRwF2.n === null) throw new Error("'직전 박'까지 Tab 으로 못 감(B3′)");
        await page.keyboard.press('Enter');
        await waitGame(page, () => window.__game.beat() === 19);
        await K.frames();
        await sleep(200);
        const b3b = await K.focusInfo();
        add('B3′ 자동 실패 창 → 직전 박', K.good(b3b) && b3b.id === 'btn-step' && b3b.beat === 19, `Space → 20박 실패 창(자동) → Tab ${toRwF2.n} → btn-fail-rewind Enter → ${b3b.beat}박, ${K.fstr(b3b)}`);
        // 끝 박 결과 → 되감기
        stage = '결과 → 되감기';
        await g(page, () => {
          window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-A').plan);
          window.__game.goto(109);
        });
        await K.frames();
        const toStep4 = await K.focusTo('btn-step', 40);
        if (toStep4.n === null) throw new Error("'한 박'까지 Tab 으로 못 감(결과)");
        await page.keyboard.press('Enter');
        await page.waitForSelector('[data-testid=result]', { timeout: 8000 });
        await K.frames();
        const r1 = await K.press('Escape');
        await sleep(60);
        const r1b = await K.focusInfo();
        await page.keyboard.press('Enter');
        await waitGame(page, () => window.__game.beat() === 109);
        await K.frames();
        await sleep(150);
        const r2 = await K.focusInfo();
        add('결과 Esc → 되감기 Enter', K.good(r1b) && r1b.id === 'btn-rewind' && K.good(r2) && r2.id === 'btn-rewind' && r2.beat === 109, `110박 결과 Esc → ${K.fstr(r1b)} → Enter → ${r2.beat}박, ${K.fstr(r2)}`);
        rowsD.push({ spec, chk, toStep: toStep.n, brief: fBrief.id, errs: errs.length });
      } catch (e) {
        rowsD.push({ spec, chk, err: `[${stage}] ${String(e.message).split('\n')[0]}`, errs: errs.length });
      } finally {
        await closePage(ctx, page);
      }
    }
    // ── I-3e (a) 타임라인 선택 칸 초점 표시 ──
    {
      const { ctx, page, errs } = await openPage(spec, `tlfocus-${spec.name}`);
      const K = kbdTools(page);
      let stage = '시작';
      try {
        await fresh(page);
        const toMain = await K.tabUntil((f) => f.id === 'stage-main', 30);
        if (toMain.n === null) throw new Error("'종합 무대'까지 Tab 으로 못 감");
        await K.press('Enter');
        await page.waitForSelector('[data-testid=briefing]', { timeout: 8000 });
        await K.frames();
        await K.press('Escape');
        stage = "'1'";
        await K.press('1');
        await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
        stage = '타임라인 칸';
        const toTl = await K.tabUntil((f) => /^tl-/.test(f.id), 40);
        if (toTl.n === null) throw new Error('타임라인 칸까지 Tab 으로 못 감');
        await settle(page, 80);
        const st = await g(page, () => {
          const a = document.activeElement;
          const cs = getComputedStyle(a);
          const r = a.getBoundingClientRect();
          return {
            sel: a.classList.contains('sel'),
            outline: `${cs.outlineStyle} ${cs.outlineWidth}`,
            color: cs.outlineColor,
            box: { x: Math.max(0, Math.floor(r.left - 8)), y: Math.max(0, Math.floor(r.top - 8)), width: Math.ceil(r.width + 16), height: Math.ceil(r.height + 16) },
            stops: document.querySelectorAll('[data-testid^=tl-][tabindex="0"]').length,
          };
        });
        const a = await page.screenshot({ clip: st.box, animations: 'disabled' });
        if (spec.shotTl) await shot(page, spec.shotTl, `${spec.name} 키보드: 종합 무대 '1'(막내) 뒤 Tab 으로 타임라인 선택 칸(${toTl.f.id})에 초점 — 바깥 3px 파란 초점 테두리, 선택 표시는 안쪽 그림자(5단계 보완)`);
        await g(page, () => document.activeElement.blur());
        await K.frames();
        await sleep(80);
        const b = await page.screenshot({ clip: st.box, animations: 'disabled' });
        let diff = 0;
        for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) diff++;
        diff += Math.abs(a.length - b.length);
        const ok = st.sel && /^solid 3px$/.test(st.outline) && !a.equals(b) && toTl.f.fv && st.stops === 1;
        rowsE.push({ spec, part: 'tl', ok, toTl, st, diff, errs: errs.length });
      } catch (e) {
        rowsE.push({ spec, part: 'tl', ok: false, err: `[${stage}] ${String(e.message).split('\n')[0]}`, errs: errs.length });
      } finally {
        await closePage(ctx, page);
      }
    }
    // ── I-3e (b) 리허설 1 안내 틀린 칸 키보드 재시도 ──
    {
      const { ctx, page, errs } = await openPage(spec, `tutkbd-${spec.name}`);
      const K = kbdTools(page);
      let stage = '시작';
      try {
        const st = () =>
          g(page, () => ({
            pb: window.__game.ui().planBeat,
            tut: (document.querySelector('[data-testid=tutorial] .tut-count')?.textContent ?? '').replace(/\s+/g, ''),
            plan: (window.__game.plan()?.entries ?? []).map((e) => `${e.beat}:${e.action.type}${e.action.cell ? `(${e.action.cell.r},${e.action.cell.c})` : ''}`).join(','),
          }));
        await fresh(page);
        stage = "'첫 리허설'";
        const t0 = await K.tabUntil((f) => f.id === 'btn-first', 5);
        if (t0.n === null) throw new Error("'첫 리허설'까지 Tab 으로 못 감");
        await K.press('Enter');
        await page.waitForSelector('[data-testid=tutorial]', { timeout: 6000 });
        stage = "안내 '다음'";
        // 6단계 O-17: 화면 전환 직후 초점이 이미 안내 '다음'(Tab 0회). 5단계까지는 BODY 에서 Tab 으로 찾아감
        const tn = await K.focusTo('btn-tut-next', 25);
        if (tn.n === null) throw new Error("안내 '다음'까지 Tab 으로 못 감");
        await K.press('Enter');
        await K.press('1');
        await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
        stage = "'조정'";
        const ta = await K.focusTo('cat-adjust', 25);
        if (ta.n === null) throw new Error("'조정'까지 Tab 으로 못 감");
        await K.press('Enter');
        stage = "'빨래집게 옮기기'";
        const tc = await K.focusTo('sub-act-clamp', 8);
        if (tc.n === null) throw new Error("'빨래집게 옮기기'까지 Tab 으로 못 감");
        const fc0 = await K.press('Enter');
        stage = '틀린 칸 Enter';
        // 첫 후보는 1레일·1열(틀린 칸)이어야 함 — 아니면 화살표로 찾음
        let fw = fc0;
        for (let i = 0; i < 6 && !(/^cand-/.test(fw.id) && /1레일·1열/.test(fw.text)); i++) fw = await K.press('ArrowRight');
        const wrongId = `${fw.id}「${fw.text}」`;
        await K.press('Enter');
        await sleep(200);
        const fAfterWrong = await K.focusInfo();
        const s1 = await st();
        stage = '그 자리에서 Enter';
        await K.press('Enter');
        await sleep(200);
        const fAgain = await K.focusInfo();
        const s2 = await st();
        stage = '바른 칸';
        let fr = fAgain;
        if (fr.id !== 'sub-act-clamp') fr = (await K.tabUntil((f) => f.id === 'sub-act-clamp', 10)).f;
        fr = await K.press('Enter');
        for (let i = 0; i < 6 && !(/^cand-/.test(fr.id) && /2레일·1열/.test(fr.text)); i++) fr = await K.press('ArrowRight');
        const rightId = `${fr.id}「${fr.text}」`;
        await K.press('Enter');
        await sleep(200);
        const fAfterRight = await K.focusInfo();
        const s3 = await st();
        const ok =
          /1레일·1열/.test(wrongId) && fAfterWrong.id === 'cat-adjust' && K.good(fAfterWrong) && s1.tut === '2/7' && s1.pb === 1 &&
          s2.plan === s1.plan && s2.pb === 1 && s2.tut === '2/7' && !fAgain.body &&
          /2레일·1열/.test(rightId) && s3.tut === '3/7' && s3.plan === '1:shift(1,0)' && !fAfterRight.body &&
          // 6단계: 진입 직후 '다음'에 초점(Tab 0회), 안내가 박 진행 단계(3/7 r1-beat1)로 넘어가면 키보드 사용자 초점은 '▶ 한 박'
          tn.n === 0 && fAfterRight.id === 'btn-step' && K.good(fAfterRight);
        rowsE.push({ spec, part: 'tut', ok, tn: tn.n, wrongId, fAfterWrong, s1, fAgain, s2, rightId, fAfterRight, s3, errs: errs.length });
      } catch (e) {
        rowsE.push({ spec, part: 'tut', ok: false, err: `[${stage}] ${String(e.message).split('\n')[0]}`, errs: errs.length });
      } finally {
        await closePage(ctx, page);
      }
    }
  }
  const strD = (r) =>
    r.err
      ? `${r.spec.name}: 예외 ${r.err}${r.chk.length ? `; 완료 ${r.chk.map(([n, ok, o]) => (ok ? `${n} ✓` : `${n} ✕(${o})`)).join(', ')}` : ''}`
      : `${r.spec.name}: 소개 Esc → ${r.brief}, '한 박'까지 Tab ${r.toStep}; ` + r.chk.map(([n, ok, o]) => `${n}: ${o}${ok ? '' : ' ✕'}`).join('; ') + `; 콘솔 오류 ${r.errs}`;
  record(
    'I-3d',
    '키보드 초점 되살리기(B1 재생/정지·B2 0박 되감기·B3 실패 창 직전 박·결과 뒤 되감기): 초점이 BODY 로 떨어지지 않고 테두리가 보임',
    KBD_SPECS.map(envLabel).join(' / '),
    rowsD.length === KBD_SPECS.length && rowsD.every((r) => !r.err && r.chk.length === 10 && r.chk.every(([, ok]) => ok) && r.errs === 0) ? 'PASS' : 'FAIL',
    rowsD.map(strD).join(' / '),
  );
  const strE = (r) =>
    r.err
      ? `${r.spec.name} ${r.part === 'tl' ? '타임라인' : '안내 재시도'}: 예외 ${r.err}`
      : r.part === 'tl'
        ? `${r.spec.name} 타임라인: Tab ${r.toTl.n} → ${r.toTl.f.id}(class ${r.toTl.f.cls}, 테두리 ${r.toTl.f.fv ? '보임' : '없음'}), outline ${r.st.outline} ${r.st.color}, 칸 둘레 ${r.st.box.width}×${r.st.box.height} 화면 초점 있음/없음 ${r.diff}바이트 다름, Tab 정지 ${r.st.stops}칸${r.ok ? '' : ' ✕'}`
        : `${r.spec.name} 안내 재시도: '첫 리허설' Enter 뒤 '다음'까지 Tab ${r.tn}회 → 틀린 칸 ${r.wrongId} Enter → 안내 ${r.s1.tut}, 초점 ${r.fAfterWrong.id}${r.fAfterWrong.fv ? '' : '(테두리 없음)'}, 계획 [${r.s1.plan}]·계획 박 ${r.s1.pb} → 그 자리에서 Enter → 초점 ${r.fAgain.id}, 계획 [${r.s2.plan}](${r.s2.plan === r.s1.plan ? '그대로' : '바뀜'}) → 바른 칸 ${r.rightId} Enter → 안내 ${r.s3.tut}, 계획 [${r.s3.plan}], 초점 ${r.fAfterRight.id}${r.ok ? '' : ' ✕'}`;
  record(
    'I-3e',
    "타임라인 선택 칸 초점 테두리 보임 / 안내 틀린 칸을 키보드로 고른 뒤 초점이 분류 버튼으로(다시 Enter 해도 예약 덮어쓰기 없음), 바른 칸 뒤 박 진행 단계에서 초점 '▶ 한 박'(6단계)",
    KBD_SPECS.map(envLabel).join(' / '),
    rowsE.length === KBD_SPECS.length * 2 && rowsE.every((r) => r.ok && r.errs === 0) ? 'PASS' : 'FAIL',
    rowsE.map(strE).join(' / '),
  );
}

/** CDP 로 키 하나(누름·뗌) — Playwright keyboard.press 가 모르는 키(한글 자판 'ㅜ', 조합 중 'Process')를 실제 입력 이벤트로 보낸다 */
async function cdpKey(cdp, key, code, vk, text = null) {
  const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
  await cdp.send('Input.dispatchKeyEvent', text ? { type: 'keyDown', ...base, text, unmodifiedText: text } : { type: 'rawKeyDown', ...base });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

/** 6단계 D3 계약 문구 */
const STEP_KEY_TEXT = 'N 한 박(Space 는 버튼 밖에서)';
const R1_BEAT1_TEXT = '1박은 빈 박(○) — 손이 자유로운 박이에요. 아래 ‘▶ 한 박’ 버튼(키보드 N)을 눌러 1박을 진행하고, 스크린에서 커진 집게 그림자를 보세요.';

/**
 * I-3f (6단계 D3, O-13 Space 함정) — 1280×800·iPad Pro 11 가로. 키보드만 쓰고 훅은 읽기만(박·계획·선택·보고서).
 *  (a) 종합 무대: 소개 Esc → '1' → '설치' → 빨래집게 → 2레일·1열 Enter(초점 = 다음 박 분류 버튼 cat-*) →
 *      N → 1박 진행, 계획 그대로(엉뚱한 예약 없음) → 눌리지 않은 분류 버튼에 초점 → Space → 그 버튼이 눌림(aria-pressed=true·pick.category), 박·계획 그대로 →
 *      ㅜ(한글 자판: CDP key 'ㅜ' code KeyN) +1박 → 조합 중 N(CDP key 'Process' code KeyN) +1박 → 메뉴 창에서 N → 박 그대로(창이 떠 있으면 막힘) → Esc.
 *      문구: 첫 화면 바닥글·메뉴 menu-keys 에 'N 한 박(Space 는 버튼 밖에서)'.
 *  (b) 리허설 1 r1-beat1 을 키보드로(키 Space·N 각각 새 페이지): '첫 리허설' Enter → '다음' Enter → '1' → '조정' → '빨래집게 옮기기' → 2레일·1열 Enter →
 *      안내 3/7(문구 = 계약 문장), 초점 'btn-step'(테두리 보임) → 키 → 1박·안내 4/7·계획 [1:shift(1,0)] 하나. 1280×800 Space 는 스크린샷 34.
 *  (c) 대조(포인터 사용자): 같은 단계까지 마우스(1280×800)·터치(iPad)로 → 초점을 '한 박'으로 옮기지 않음, 초점이 조작 요소 밖(캔버스)이면 Space → 1박.
 */
async function scenarioSpaceN() {
  console.log('\n[I-3f] N 한 박·Space 함정(O-13) — 1280×800 · iPad Pro 11 가로');
  const rows = [];
  for (const spec of KBD_SPECS) {
    // (a) 종합 무대
    {
      const { ctx, page, errs } = await openPage(spec, `spaceN-${spec.name}`);
      const K = kbdTools(page);
      let stage = '시작';
      try {
        await fresh(page);
        const foot = await g(page, () => document.querySelector('.title-foot')?.textContent ?? '');
        stage = '종합 무대 진입';
        const toMain = await K.tabUntil((f) => f.id === 'stage-main', 30);
        if (toMain.n === null) throw new Error("'종합 무대'까지 Tab 으로 못 감");
        await K.press('Enter');
        await page.waitForSelector('[data-testid=briefing]', { timeout: 8000 });
        await K.frames();
        await K.press('Escape');
        await K.press('1');
        await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
        stage = "'설치'";
        const toInst = await K.tabUntil((f) => f.id === 'cat-install', 40);
        if (toInst.n === null) throw new Error("'설치'까지 Tab 으로 못 감");
        await K.press('Enter');
        stage = '빨래집게';
        let fx = await K.focusInfo();
        if (fx.id !== 'tool-clamp') fx = (await K.tabUntil((f) => f.id === 'tool-clamp', 15)).f;
        fx = await K.press('Enter');
        stage = '2레일·1열 후보';
        for (let i = 0; i < 10 && !(/^cand-/.test(fx.id) && /2레일·1열/.test(fx.text)); i++) fx = await K.press('ArrowDown');
        if (!(/^cand-/.test(fx.id) && /2레일·1열/.test(fx.text))) throw new Error(`2레일·1열 후보를 못 찾음(${fx.id} ${fx.text})`);
        await K.press('Enter');
        await sleep(100);
        const fA = await K.focusInfo();
        const plan0 = await planStr(page);
        const n0 = (await planList(page)).length;
        stage = 'N';
        await K.press('n');
        await waitGame(page, () => window.__game.beat() === 1);
        await sleep(150);
        const fN = await K.focusInfo();
        const planN = await planStr(page);
        const inst1 = await g(page, () => window.__game.report(1)?.actions.find((a) => a.actorId === 'maknae' && a.action.type === 'install') ?? null);
        stage = 'Space(분류 버튼)';
        const target = await g(page, () =>
          [...document.querySelectorAll('.ap-cats button')].find((b) => b.getAttribute('aria-pressed') !== 'true' && b.getAttribute('aria-disabled') !== 'true' && !b.disabled)?.getAttribute('data-testid') ?? null,
        );
        if (!target) throw new Error('눌리지 않은 분류 버튼 없음');
        let toT = await K.focusTo(target, 8);
        if (toT.n === null) toT = await K.focusTo(target, 8, 'Shift+Tab');
        if (toT.n === null) throw new Error(`${target} 까지 Tab 으로 못 감`);
        const beatS0 = await g(page, () => window.__game.beat());
        await K.press(' ');
        await sleep(200);
        const sp = await g(
          page,
          (t) => ({ beat: window.__game.beat(), pressed: document.querySelector(`[data-testid=${t}]`)?.getAttribute('aria-pressed') ?? null, cat: window.__game.ui().pick.category }),
          target,
        );
        const planS = await planStr(page);
        const fS = await K.focusInfo();
        stage = 'ㅜ·조합 중 N';
        const cdp = await ctx.newCDPSession(page);
        await cdpKey(cdp, 'ㅜ', 'KeyN', 78, 'ㅜ');
        await waitGame(page, (b) => window.__game.beat() === b + 1, sp.beat).catch(() => {});
        await K.frames();
        const beatHangul = await g(page, () => window.__game.beat());
        await cdpKey(cdp, 'Process', 'KeyN', 229);
        await waitGame(page, (b) => window.__game.beat() === b + 1, beatHangul).catch(() => {});
        await K.frames();
        const beatIme = await g(page, () => window.__game.beat());
        const planK = await planStr(page);
        stage = '메뉴 창 N';
        const toMenu = await K.focusTo('btn-menu', 60);
        if (toMenu.n === null) throw new Error('메뉴까지 Tab 으로 못 감');
        await K.press('Enter');
        await page.waitForSelector('[data-testid=menu]', { timeout: 4000 });
        const menuKeys = await g(page, () => document.querySelector('[data-testid=menu-keys]')?.textContent ?? '');
        const bM = await g(page, () => window.__game.beat());
        await K.press('n');
        await sleep(200);
        const mN = await g(page, () => ({ beat: window.__game.beat(), menu: !!document.querySelector('[data-testid=menu]') }));
        await K.press('Escape');
        const ok =
          foot.includes(STEP_KEY_TEXT) && menuKeys.includes(STEP_KEY_TEXT) && !/Space 한 박/.test(foot + menuKeys) &&
          /^cat-/.test(fA.id) && n0 === 1 &&
          planN === plan0 && inst1?.ok === true &&
          sp.beat === beatS0 && sp.pressed === 'true' && sp.cat === target.replace('cat-', '') && planS === plan0 &&
          beatHangul === sp.beat + 1 && beatIme === beatHangul + 1 && planK === plan0 &&
          mN.beat === bM && mN.menu === true &&
          errs.length === 0;
        rows.push({ spec, part: 'main', ok, foot, menuKeys, fA, n0, fN, inst1, target, toT: toT.n, beatS0, sp, fS, beatHangul, beatIme, planSame: planN === plan0 && planS === plan0 && planK === plan0, bM, mN, errs: errs.length });
      } catch (e) {
        rows.push({ spec, part: 'main', ok: false, err: `[${stage}] ${String(e.message).split('\n')[0]}` });
      } finally {
        await closePage(ctx, page);
      }
    }
    // (b) 리허설 1 r1-beat1 — Space · N
    for (const key of [' ', 'n']) {
      const { ctx, page, errs } = await openPage(spec, `r1beat1-${spec.name}-${key === ' ' ? 'space' : 'n'}`);
      const K = kbdTools(page);
      let stage = '시작';
      try {
        const tutSt = () =>
          g(page, () => ({
            count: (document.querySelector('[data-testid=tutorial] .tut-count')?.textContent ?? '').replace(/\s+/g, ''),
            text: document.querySelector('[data-testid=tutorial] .tut-text')?.textContent?.trim() ?? '',
            beat: window.__game.beat(),
            plan: (window.__game.plan()?.entries ?? []).map((e) => `${e.beat}:${e.action.type}${e.action.cell ? `(${e.action.cell.r},${e.action.cell.c})` : ''}`).join(','),
          }));
        await fresh(page);
        const t0 = await K.tabUntil((f) => f.id === 'btn-first', 5);
        if (t0.n === null) throw new Error("'첫 리허설'까지 Tab 으로 못 감");
        await K.press('Enter');
        await page.waitForSelector('[data-testid=tutorial]', { timeout: 6000 });
        await K.frames();
        const fEntry = await K.focusInfo();
        stage = "'다음'";
        const tn = await K.focusTo('btn-tut-next', 25);
        if (tn.n === null) throw new Error("'다음'까지 Tab 으로 못 감");
        await K.press('Enter');
        await K.press('1');
        await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
        stage = "'조정'";
        if ((await K.focusTo('cat-adjust', 25)).n === null) throw new Error("'조정'까지 Tab 으로 못 감");
        await K.press('Enter');
        if ((await K.focusTo('sub-act-clamp', 8)).n === null) throw new Error("'빨래집게 옮기기'까지 Tab 으로 못 감");
        let fr = await K.press('Enter');
        stage = '2레일·1열';
        for (let i = 0; i < 6 && !(/^cand-/.test(fr.id) && /2레일·1열/.test(fr.text)); i++) fr = await K.press('ArrowRight');
        await K.press('Enter');
        await waitGame(page, () => /3\s*\/\s*7/.test(document.querySelector('[data-testid=tutorial] .tut-count')?.textContent ?? ''));
        await sleep(200);
        const fStep = await K.focusInfo();
        const s3 = await tutSt();
        if (key === ' ' && spec.shotStep) await shot(page, spec.shotStep, `${spec.name} 키보드: 리허설 1 안내 3/7(r1-beat1 '‘▶ 한 박’ 버튼(키보드 N)') — 키보드로 예약한 뒤 초점이 '▶ 한 박'으로 옮겨 와 있음(6단계 D3, O-13)`);
        stage = key === ' ' ? 'Space' : 'N';
        await K.press(key);
        await waitGame(page, () => window.__game.beat() === 1).catch(() => {});
        await sleep(200);
        const s4 = await tutSt();
        const ok =
          fEntry.id === 'btn-tut-next' && tn.n === 0 &&
          s3.count === '3/7' && s3.text === R1_BEAT1_TEXT && s3.beat === 0 &&
          fStep.id === 'btn-step' && K.good(fStep) &&
          s4.beat === 1 && s4.count === '4/7' && s4.plan === '1:shift(1,0)' &&
          errs.length === 0;
        rows.push({ spec, part: key === ' ' ? 'r1-space' : 'r1-n', ok, fEntry, s3, fStep, s4, errs: errs.length });
      } catch (e) {
        rows.push({ spec, part: key === ' ' ? 'r1-space' : 'r1-n', ok: false, err: `[${stage}] ${String(e.message).split('\n')[0]}` });
      } finally {
        await closePage(ctx, page);
      }
    }
    // (c) 포인터 사용자 대조
    {
      const { ctx, page, errs } = await openPage(spec, `r1ptr-${spec.name}`);
      const K = kbdTools(page);
      const touch = !!ctxOptions(spec).hasTouch;
      const clickAt = async (p) => (touch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y));
      const clickSel = async (sel) => (touch ? page.tap(sel) : page.click(sel));
      let stage = '시작';
      try {
        await fresh(page);
        await clickSel('[data-testid=btn-first]');
        await page.waitForSelector('[data-testid=tutorial]', { timeout: 6000 });
        await K.frames();
        await clickSel('[data-testid=btn-tut-next]');
        await waitGame(page, () => /2\s*\/\s*7/.test(document.querySelector('[data-testid=tutorial] .tut-count')?.textContent ?? ''));
        stage = '집게';
        await settle(page);
        await clickAt(await g(page, () => window.__game.point({ kind: 'actuator', toolId: 'clamp' })));
        await waitGame(page, () => (window.__game.targets() ?? []).length > 0);
        await settle(page);
        await clickAt(await g(page, () => window.__game.point({ kind: 'cell', cell: { r: 1, c: 0 } })));
        await waitGame(page, () => /3\s*\/\s*7/.test(document.querySelector('[data-testid=tutorial] .tut-count')?.textContent ?? ''));
        await sleep(200);
        const fP = await K.focusInfo();
        stage = 'Space';
        await page.keyboard.press(' ');
        await waitGame(page, () => window.__game.beat() === 1).catch(() => {});
        await sleep(150);
        const b1 = await g(page, () => window.__game.beat());
        const ok = fP.id !== 'btn-step' && !fP.fv && b1 === 1 && errs.length === 0;
        rows.push({ spec, part: 'ptr', ok, touch, fP, b1, errs: errs.length });
      } catch (e) {
        rows.push({ spec, part: 'ptr', ok: false, err: `[${stage}] ${String(e.message).split('\n')[0]}` });
      } finally {
        await closePage(ctx, page);
      }
    }
  }
  const str = (r) => {
    if (r.err) return `${r.spec.name} ${r.part}: 예외 ${r.err}`;
    if (r.part === 'main')
      return (
        `${r.spec.name} 종합 무대: 예약 뒤 초점 ${r.fA.id}(계획 ${r.n0}건) → N → 1박(1박 설치 ${r.inst1 ? (r.inst1.ok ? 'ok' : r.inst1.reason) : '없음'}), 초점 ${r.fN.id} → ${r.target}(Tab ${r.toT}) Space → 박 ${r.beatS0}→${r.sp.beat}, ${r.target} aria-pressed ${r.sp.pressed}·분류 ${r.sp.cat}, 초점 ${r.fS.id} → ` +
        `ㅜ → ${r.beatHangul}박, 조합 중 N(Process/KeyN) → ${r.beatIme}박, 계획 ${r.planSame ? '그대로(엉뚱한 예약 없음)' : '바뀜'}; 메뉴 창에서 N → 박 ${r.bM}→${r.mN.beat}, 창 ${r.mN.menu ? '그대로' : '닫힘'}; ` +
        `바닥글·menu-keys '${STEP_KEY_TEXT}' ${r.foot.includes(STEP_KEY_TEXT) && r.menuKeys.includes(STEP_KEY_TEXT) ? '있음' : '없음'}; 콘솔 오류 ${r.errs}${r.ok ? '' : ' ✕'}`
      );
    if (r.part === 'ptr') return `${r.spec.name} 포인터(${r.touch ? '터치' : '마우스'}) 대조: 3/7 에서 초점 ${r.fP.id}${r.fP.fv ? '' : '(테두리 없음)'}('한 박'으로 옮기지 않음) → Space → ${r.b1}박${r.ok ? '' : ' ✕'}`;
    return `${r.spec.name} 리허설 1 ${r.part === 'r1-space' ? 'Space' : 'N'}: 진입 초점 ${r.fEntry.id}, 안내 ${r.s3.count} 문구 ${r.s3.text === R1_BEAT1_TEXT ? '= 계약' : `「${r.s3.text}」`}, 초점 ${r.fStep.id}${r.fStep.fv ? '(테두리 보임)' : '(테두리 없음)'} → ${r.part === 'r1-space' ? 'Space' : 'N'} → ${r.s4.beat}박·안내 ${r.s4.count}·계획 [${r.s4.plan}]${r.ok ? '' : ' ✕'}`;
  };
  record(
    'I-3f',
    "(6단계 D3, O-13) 키보드 예약 뒤 분류 버튼 초점에서 N → 한 박·엉뚱한 예약 없음, Space → 그 버튼(박 그대로), ㅜ·조합 중 N 도 한 박, 창 위 N 막힘 / 리허설 1 박 진행 단계에서 키보드 초점 '▶ 한 박'·Space·N 모두 1박 / 포인터 사용자는 초점 이동 없음",
    KBD_SPECS.map(envLabel).join(' / '),
    rows.length === KBD_SPECS.length * 4 && rows.every((r) => r.ok) ? 'PASS' : 'FAIL',
    rows.map(str).join(' / '),
  );
}

/**
 * I-3g (6단계 D4, 접근성 O-17·O-18·O-19) — 1280×800·iPad Pro 11 가로. 키보드만(훅은 읽기·실패 창 준비용 setPlan·goto).
 *  O-17 화면 전환 직후 초점: 첫 화면 → '첫 리허설' Enter → 안내 '다음'(btn-tut-next) / '‹ 처음 화면' Enter → 첫 화면 제목(title-heading) /
 *       첫 화면 → '종합 무대' Enter → 소개 창 안 / 소개 '시작' Enter → '행동 바로 건너뛰기'(skip-action) / '계속하기'(소개·안내 없음) → skip-action.
 *       모두 BODY 아님. 포인터로 '첫 리허설'에 들어가면 같은 '다음' 초점이지만 :focus-visible 아님(테두리 안 보임).
 *  O-18 제목: 첫 화면 h1 1, 플레이 화면 h1 1(무대 이름)·h2 ≥ 6 / 타임라인 grid > row = 배우 수 + 1, gridcell = 배우 수 × 총 박, columnheader = 1 + 총 박,
 *       role=tab·tablist 0, 분류 묶음 .ap-cats[role=group] 의 버튼 모두 aria-pressed / aria-live: 시계·판정 막대·무대 뒤 상세 줄에 없음,
 *       N 뒤 #sr-live 「N박 hh:mm:ss — …」, 2.5초 연속 재생 동안 글자가 바뀐 live 영역 = sr-live 하나 /
 *       모달(소개·메뉴)이 열리면 __game.inertCount() > 0·'한 박' 이 inert 안·창은 inert 밖, 닫히면 0 / 실패 패널(비모달) 0 /
 *       빈 계획 20박 실패 뒤 tl-maknae-20 aria 에 '(현재 박)'·'✕ 실패: 막차 놓침'.
 *  O-19 무대 뒤 2레일·3열(통로) 칸을 누르면 상세 줄 '트랩으로 나갈 수 있음'('트랩로' 없음).
 *  1280×800 메뉴 창은 스크린샷 35.
 */
async function scenarioA11y() {
  console.log('\n[I-3g] 화면 전환 초점·제목·격자·live·inert(O-17·O-18·O-19) — 1280×800 · iPad Pro 11 가로');
  const rows = [];
  for (const spec of KBD_SPECS) {
    const { ctx, page, errs } = await openPage(spec, `a11y-${spec.name}`);
    const K = kbdTools(page);
    const touch = !!ctxOptions(spec).hasTouch;
    const chk = [];
    const add = (name, ok, obs) => chk.push([name, !!ok, obs]);
    let stage = '시작';
    try {
      const inert = () => g(page, () => window.__game.inertCount());
      // ── O-17 ──
      stage = '첫 화면';
      await fresh(page);
      const titleH1 = await g(page, () => document.querySelectorAll('[data-testid=title] h1').length);
      const fBoot = await K.focusInfo();
      const t0 = await K.tabUntil((f) => f.id === 'btn-first', 5);
      if (t0.n === null) throw new Error("'첫 리허설'까지 Tab 으로 못 감");
      await K.press('Enter');
      await page.waitForSelector('[data-testid=tutorial]', { timeout: 6000 });
      await K.frames();
      const fReh = await K.focusInfo();
      add("첫 화면 → '첫 리허설'", K.good(fReh) && fReh.id === 'btn-tut-next', `첫 화면 h1 ${titleH1}·처음 열 때 초점 ${fBoot.id} → Tab ${t0.n} → '첫 리허설' Enter → ${K.fstr(fReh)}`);
      stage = "'‹ 처음 화면'";
      const toHome = await K.tabUntil((f) => f.id === 'btn-home', 40);
      if (toHome.n === null) throw new Error("'‹ 처음 화면'까지 Tab 으로 못 감");
      await K.press('Enter');
      await page.waitForSelector('[data-testid=title]', { timeout: 6000 });
      await K.frames();
      const fTitle = await K.focusInfo();
      add("'‹ 처음 화면' → 첫 화면", !fTitle.body && fTitle.id === 'title-heading', `Tab ${toHome.n} → btn-home Enter → ${fTitle.id}`);
      stage = "'종합 무대'";
      const toMain = await K.tabUntil((f) => f.id === 'stage-main', 30);
      if (toMain.n === null) throw new Error("'종합 무대'까지 Tab 으로 못 감");
      await K.press('Enter');
      await page.waitForSelector('[data-testid=briefing]', { timeout: 8000 });
      await K.frames();
      const br = await g(page, () => {
        const b = document.querySelector('[data-testid=briefing]');
        return { focusIn: !!b?.contains(document.activeElement), stepInert: !!document.querySelector('[data-testid=btn-step]')?.closest('[inert]'), cardInert: !!b?.closest('[inert]') };
      });
      const fBr = await K.focusInfo();
      const inBr = await inert();
      add('첫 화면 → 종합 무대 소개 창', !fBr.body && br.focusIn && inBr > 0 && br.stepInert && !br.cardInert, `초점 ${fBr.id}(창 안 ${br.focusIn}), inert ${inBr}('한 박' inert 안 ${br.stepInert}, 창 ${br.cardInert ? 'inert 안' : 'inert 밖'})`);
      stage = "소개 '시작'";
      const toStart = await K.focusTo('btn-briefing-start', 10);
      if (toStart.n === null) throw new Error("소개 '시작'까지 Tab 으로 못 감");
      await K.press('Enter');
      await sleep(100);
      const fStart = await K.focusInfo();
      const inStart = await inert();
      add("소개 '시작' 닫기", K.good(fStart) && fStart.id === 'skip-action' && inStart === 0, `'시작' Enter → ${K.fstr(fStart)}, inert ${inStart}`);
      // ── O-18 구조 ──
      stage = '구조';
      await K.press('1');
      await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
      const sx = await g(page, () => {
        const tl = document.querySelector('[data-testid=timeline]');
        const grid = tl?.querySelector('[role=grid]');
        const L = window.__game.state();
        return {
          h1: [...document.querySelectorAll('[data-testid=play] h1')].map((x) => x.textContent.trim()),
          h2: [...document.querySelectorAll('[data-testid=play] h2')].map((x) => x.textContent.trim()),
          rows: grid ? grid.querySelectorAll(':scope > [role=row]').length : -1,
          gridcells: tl?.querySelectorAll('[role=gridcell]').length ?? -1,
          colh: tl?.querySelectorAll('[role=columnheader]').length ?? -1,
          rowh: tl?.querySelectorAll('[role=rowheader]').length ?? -1,
          actors: Object.keys(L?.actors ?? {}).length,
          total: document.querySelectorAll('[data-testid^=tl-head-]').length,
          tabs: document.querySelectorAll('[role=tab],[role=tablist]').length,
          catsRole: document.querySelector('.ap-cats')?.getAttribute('role') ?? null,
          catsPressed: [...document.querySelectorAll('.ap-cats button')].map((b) => b.getAttribute('aria-pressed')),
          liveOn: [...document.querySelectorAll('[aria-live]')].filter((x) => x.getAttribute('aria-live') !== 'off').map((x) => x.id || x.getAttribute('data-testid') || x.className),
          liveBad: ['.tb-clock', '[data-testid=judge-line]', '[data-testid=bs-detail]'].filter((s) => document.querySelector(s)?.hasAttribute('aria-live')),
        };
      });
      add(
        '제목·격자·분류 묶음',
        sx.h1.length === 1 && sx.h2.length >= 6 && sx.rows === sx.actors + 1 && sx.gridcells === sx.actors * sx.total && sx.colh === sx.total + 1 && sx.rowh === sx.actors &&
          sx.tabs === 0 && sx.catsRole === 'group' && sx.catsPressed.length > 0 && sx.catsPressed.every((p) => p === 'true' || p === 'false') && sx.catsPressed.filter((p) => p === 'true').length <= 1,
        `h1 [${sx.h1.join(', ')}], h2 ${sx.h2.length}개 [${sx.h2.join(', ')}]; 타임라인 grid > row ${sx.rows}(배우 ${sx.actors} + 1), gridcell ${sx.gridcells}(= ${sx.actors}×${sx.total}), columnheader ${sx.colh}, rowheader ${sx.rowh}; role=tab·tablist ${sx.tabs}; 분류 묶음 role=${sx.catsRole}, aria-pressed [${sx.catsPressed.join(',')}]`,
      );
      // live 영역: N 뒤 알림 한 줄, 2.5초 재생 동안 바뀐 live 영역
      stage = 'live';
      await K.press('n');
      await waitGame(page, () => window.__game.beat() === 1);
      await sleep(150);
      const sr1 = await g(page, () => document.querySelector('[data-testid=sr-live]')?.textContent ?? '');
      await g(page, () => {
        window.__qaLive = new Set();
        const regionOf = (n) => {
          let e = n.nodeType === 1 ? n : n.parentElement;
          while (e && e !== document.documentElement) {
            const live = e.getAttribute('aria-live');
            if ((live && live !== 'off') || ['status', 'alert', 'log', 'marquee', 'timer'].includes(e.getAttribute('role') ?? '')) return e;
            e = e.parentElement;
          }
          return null;
        };
        window.__qaObs = new MutationObserver((ms) => {
          for (const m of ms) {
            const r = regionOf(m.target);
            if (r) window.__qaLive.add(r.id || r.getAttribute('data-testid') || r.className);
          }
        });
        window.__qaObs.observe(document.body, { subtree: true, childList: true, characterData: true });
      });
      const b0 = await g(page, () => window.__game.beat());
      await K.press('p');
      await sleep(2500);
      await K.press('p');
      await waitGame(page, () => window.__game.playing() === false);
      await sleep(200);
      const live = await g(page, () => {
        window.__qaObs.disconnect();
        return { hits: [...window.__qaLive], beat: window.__game.beat(), sr: document.querySelector('[data-testid=sr-live]')?.textContent ?? '' };
      });
      add(
        'live 영역',
        sx.liveBad.length === 0 && /^1박 \d\d:\d\d:\d\d — /.test(sr1) && live.beat > b0 && live.hits.length === 1 && live.hits[0] === 'sr-live' && /^멈춤 · \d+박 \d\d:\d\d:\d\d — /.test(live.sr),
        `aria-live(끄지 않은 것) [${sx.liveOn.join(', ')}], 시계·판정 막대·상세 줄의 aria-live ${sx.liveBad.length ? sx.liveBad.join(',') : '없음'}; N → sr-live 「${sr1}」; ${b0}박에서 P 2.5초 재생 → ${live.beat}박, 글자가 바뀐 live 영역 [${live.hits.join(', ')}], 멈춘 뒤 「${live.sr}」`,
      );
      // 모달 inert: 메뉴
      stage = '메뉴 inert';
      const toMenu = await K.focusTo('btn-menu', 60);
      if (toMenu.n === null) throw new Error('메뉴까지 Tab 으로 못 감');
      await K.press('Enter');
      await page.waitForSelector('[data-testid=menu]', { timeout: 4000 });
      await K.frames();
      const mi = await g(page, () => ({ n: window.__game.inertCount(), step: !!document.querySelector('[data-testid=btn-step]')?.closest('[inert]'), menu: !!document.querySelector('[data-testid=menu]')?.closest('[inert]') }));
      if (spec.shotMenu) await shot(page, spec.shotMenu, `${spec.name} 키보드: 메뉴 창 — 키 안내 '${STEP_KEY_TEXT}', 뒤 화면은 inert(6단계 D3·D4)`);
      await K.press('Escape');
      await sleep(60);
      const fMenu = await K.focusInfo();
      const miAfter = await inert();
      add('모달 inert(메뉴)', mi.n > 0 && mi.step && !mi.menu && miAfter === 0 && fMenu.id === 'btn-menu', `열림 inert ${mi.n}('한 박' inert 안 ${mi.step}, 창 ${mi.menu ? 'inert 안' : 'inert 밖'}) → Esc → inert ${miAfter}, 초점 ${fMenu.id}`);
      // 실패 패널(비모달) inert 0, 20박 배우 칸 aria
      stage = '실패 패널';
      await g(page, () => {
        window.__game.setPlan({ levelId: 'main', entries: [] });
        window.__game.goto(19);
      });
      await K.frames();
      const toStep = await K.focusTo('btn-step', 60);
      if (toStep.n === null) throw new Error("'한 박'까지 Tab 으로 못 감(실패 패널)");
      await K.press('n');
      await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
      await K.frames();
      const fi = await inert();
      await K.press('Escape');
      await sleep(60);
      const tl20 = await g(page, () => document.querySelector('[data-testid=tl-maknae-20]')?.getAttribute('aria-label') ?? '');
      add('실패 패널(비모달)·20박 배우 칸', fi === 0 && tl20.includes('(현재 박)') && tl20.includes('✕ 실패: 막차 놓침'), `실패 패널 inert ${fi}; tl-maknae-20 aria「${tl20}」`);
      // O-19 무대 뒤 칸 설명(통로 2레일·3열)
      stage = 'O-19';
      await g(page, () => window.__game.select(null));
      await settle(page);
      const pc = await g(page, () => window.__game.point({ kind: 'cell', cell: { r: 1, c: 2 } }));
      if (touch) await page.touchscreen.tap(pc.x, pc.y);
      else await page.mouse.click(pc.x, pc.y);
      await sleep(200);
      const detail = await g(page, () => document.querySelector('[data-testid=bs-detail]')?.textContent ?? '');
      add('O-19 칸 설명 조사', detail.includes('트랩으로 나갈 수 있음') && !detail.includes('트랩로'), `2레일·3열 칸 → 상세 줄 「${detail}」`);
      // '계속하기' → skip-action (소개·안내 없음). 실패 박(20)에서 이어 가면 실패 창이 다시 뜰 수 있어 Backspace 로 19박에 둔다
      stage = "'계속하기'";
      await K.press('Backspace');
      await waitGame(page, () => window.__game.beat() === 19);
      const toHome2 = await K.tabUntil((f) => f.id === 'btn-home', 60, 'Shift+Tab');
      if (toHome2.n === null) throw new Error("'‹ 처음 화면'까지 Tab 으로 못 감(2)");
      await K.press('Enter');
      await page.waitForSelector('[data-testid=title]', { timeout: 6000 });
      const toCont = await K.tabUntil((f) => f.id === 'btn-continue', 10);
      if (toCont.n === null) throw new Error("'계속하기'까지 Tab 으로 못 감");
      await K.press('Enter');
      await page.waitForSelector('[data-testid=play]', { timeout: 6000 });
      await K.frames();
      const fCont = await K.focusInfo();
      const cont = await g(page, () => ({ lv: window.__game.levelId(), beat: window.__game.beat(), brief: !!document.querySelector('[data-testid=briefing]'), tut: !!document.querySelector('[data-testid=tutorial]') }));
      add("'계속하기'(소개·안내 없음)", K.good(fCont) && fCont.id === 'skip-action' && !cont.brief && !cont.tut, `${cont.lv} ${cont.beat}박 진입(소개 ${cont.brief ? '있음' : '없음'}·안내 ${cont.tut ? '있음' : '없음'}) → ${K.fstr(fCont)}`);
      rows.push({ spec, chk, errs: errs.length });
    } catch (e) {
      rows.push({ spec, chk, err: `[${stage}] ${String(e.message).split('\n')[0]}`, errs: errs.length });
    } finally {
      await closePage(ctx, page);
    }
    // 포인터로 들어가면 초점 테두리 없음
    {
      const { ctx, page, errs } = await openPage(spec, `a11yptr-${spec.name}`);
      const K = kbdTools(page);
      const touch = !!ctxOptions(spec).hasTouch;
      try {
        await fresh(page);
        if (touch) await page.tap('[data-testid=btn-first]');
        else await page.click('[data-testid=btn-first]');
        await page.waitForSelector('[data-testid=tutorial]', { timeout: 6000 });
        await K.frames();
        const f = await K.focusInfo();
        const r = rows.find((x) => x.spec === spec);
        r.chk.push(["포인터로 '첫 리허설'", f.id === 'btn-tut-next' && !f.fv, `${touch ? '터치' : '마우스'} → 초점 ${f.id}, :focus-visible ${f.fv}(테두리 ${f.fv ? '보임' : '안 보임'})`]);
        r.errs += errs.length;
      } catch (e) {
        rows.find((x) => x.spec === spec).chk.push(["포인터로 '첫 리허설'", false, `예외 ${String(e.message).split('\n')[0]}`]);
      } finally {
        await closePage(ctx, page);
      }
    }
  }
  const str = (r) =>
    `${r.spec.name}: ` +
    (r.err ? `예외 ${r.err}; ` : '') +
    r.chk.map(([n, ok, o]) => `${n}: ${o}${ok ? '' : ' ✕'}`).join('; ') +
    `; 콘솔 오류 ${r.errs}`;
  record(
    'I-3g',
    '(6단계 D4, O-17·O-18·O-19) 화면 전환 직후 초점(BODY 아님)·제목 h1/h2·타임라인 grid>row>gridcell·분류 버튼 묶음·박 알림 live 영역 하나·모달 배경 inert·배우 칸 aria·칸 설명 조사',
    KBD_SPECS.map(envLabel).join(' / '),
    rows.length === KBD_SPECS.length && rows.every((r) => !r.err && r.chk.length === 11 && r.chk.every(([, ok]) => ok) && r.errs === 0) ? 'PASS' : 'FAIL',
    rows.map(str).join(' / '),
  );
}

/** 7단계 E3 계약 문구(a11y.ts) — 키 안내·안내 보류 */
const ACTOR_KEY_TEXT = '1·2·3 배우(다시 누르면 해제)';
const ENTRY_KEY_TEXT = '무대에 들어오면 초점은 ‘행동 바로 건너뛰기’(안내가 있으면 ‘다음’) — Enter 로 행동 바';
const OVERLAY_TAB_TEXT = '소개·메뉴·결과 같은 창이 떠 있으면 Tab 은 창 안에서만(실패 원인 패널은 밖으로 나갈 수 있음, Esc 로 닫기)';
const TITLE_KEYS_TEXT = `조작: 탭·드래그 · 키보드 ${ACTOR_KEY_TEXT} · 화살표 대상 · Enter 확정 · ${STEP_KEY_TEXT} · P 재생 · Backspace 되감기 · ${ENTRY_KEY_TEXT}`;
const MENU_KEYS_TEXT =
  `키보드: ${ACTOR_KEY_TEXT} · 화살표 대상(무대 뒤 후보) · Enter 확정 · ${STEP_KEY_TEXT} · P 재생 · Backspace 되감기 · Esc 취소·창 닫기 · ` +
  `${ENTRY_KEY_TEXT} · 타임라인은 Tab 한 번에 들어가 화살표로 박·배우, Home·End 처음·끝 박, Enter 고르기 · ${OVERLAY_TAB_TEXT}`;
const HOLD_TAP_TEXT = '먼저 안내를 따라 해 주세요 — ‘다음’을 누르세요. 안내를 끄려면 ‘건너뛰기’';
const HOLD_SHIFT_TEXT = '먼저 안내를 따라 해 주세요 — 장치 옮기기(2레일·1열)를 예약하세요. 안내를 끄려면 ‘건너뛰기’';
const HOLD_BUTTON_TITLE = '안내 단계를 먼저 따라 하세요(‘건너뛰기’로 안내를 끄면 바로 진행할 수 있음)';

/**
 * I-3h (7단계 E3 — 접근성·키 잔여) — 1280×800·iPad Pro 11 가로. 키보드로 조작하고 훅은 읽기·실패 창 준비(setPlan·goto)에만.
 *  (1) 자동 반복: CDP Input.dispatchKeyEvent autoRepeat 로 키 하나를 1번 + 반복 5번(keydown e.repeat = true) 보낸다 —
 *      N(본문 밖 '한 박' 초점) → +1박, Space('한 박' 초점) → +1박, Backspace → −1박, P → 재생(6번 토글이면 정지였을 것), '1' → 막내 선택(6번이면 해제),
 *      '한 박' 버튼 위 Enter → +1박. 페이지 keydown 듣개(측정용)로 repeat 이벤트가 실제로 30개 갔는지 센다.
 *  (2) 실패 패널 비모달: main-late-maknae 19박 '한 박' Enter → role=alertdialog·aria-modal 없음(또는 false)·inertCount 0·초점 = 패널 첫 버튼,
 *      창 위 '1'·N 무시, Tab 20회 중 패널 밖 > 0, Shift+Tab 으로 패널에 돌아와 Esc → 닫힘·초점 btn-step / 다시 띄워 Tab 으로 패널 밖에 나간 뒤 Esc → 닫힘·초점 그 자리.
 *  (3) 메뉴 '안내 다시 보기'(리허설 1) → 초점 = 안내 주 버튼 btn-tut-next(:focus-visible), 안내 1/7, inert 0.
 *  (4) 숫자 키 알림: '1' → #sr-live 「막내 선택 — 1박」, 다시 '1' → 「배우 선택 해제」.
 *  (5) 안내 박 진행 보류(리허설 1): 1/7(tap)에서 N·P·'한 박' Enter·포인터 → 0박·재생 안 함, 힌트 [data-testid=tut-hold][role=status] = 계약 문구,
 *      btn-step·btn-play aria-disabled="true"·title / 2/7(planned)에서 N·Space('한 박' 초점)·Enter → 0박·계획 그대로, 힌트 '장치 옮기기(2레일·1열)를 예약하세요' /
 *      '건너뛰기' → aria-disabled 없음, N → 1박. 1280×800 은 스크린샷 40(2/7 보류 힌트).
 *  (6) 키 문구: 첫 화면 바닥글·메뉴 menu-keys = 계약 전문(ACTOR·ENTRY·OVERLAY_TAB), '첫 Tab' 없음.
 *  (7) 배우 칸 aria: main-A 5박 세 배우 칸에 '△ 오차 +4(꼬리 큐 0.63)'(엔진 5박 오차 +4·꼬리 필수 큐 최저 0.63 과 대조), 퇴장 칸 '퇴장 출구 통과·탑승', '출구 출구' 0.
 */
async function scenarioA11y7() {
  console.log('\n[I-3h] 키 자동 반복·실패 패널 비모달·안내 보류·키 문구·배우 칸 aria(7단계 E3) — 1280×800 · iPad Pro 11 가로');
  const rows = [];
  for (const spec of KBD_SPECS) {
    const chk = [];
    const add = (name, ok, obs) => chk.push([name, !!ok, obs]);
    let errsN = 0;
    // ── (1)(2)(4)(6)(7) 종합 무대 ──
    {
      const { ctx, page, errs } = await openPage(spec, `a11y7-${spec.name}`);
      const K = kbdTools(page);
      const reach = async (testid, max = 60) => {
        let r = await K.focusTo(testid, max);
        if (r.n === null) r = await K.focusTo(testid, max, 'Shift+Tab');
        if (r.n === null) throw new Error(`${testid} 까지 Tab 으로 못 감`);
        return r;
      };
      let stage = '시작';
      try {
        await fresh(page);
        const foot = await g(page, () => document.querySelector('.title-foot')?.textContent ?? '');
        stage = '종합 무대';
        const toMain = await K.tabUntil((f) => f.id === 'stage-main', 30);
        if (toMain.n === null) throw new Error("'종합 무대'까지 Tab 으로 못 감");
        await K.press('Enter');
        await page.waitForSelector('[data-testid=briefing]', { timeout: 8000 });
        await K.frames();
        await K.press('Escape');
        // (4) 숫자 키 알림
        stage = '숫자 키 알림';
        const sr = () => g(page, () => document.querySelector('[data-testid=sr-live]')?.textContent ?? '');
        await K.press('1');
        await sleep(80);
        const a1 = { sel: (await g(page, () => window.__game.ui())).selectedActor, sr: await sr(), pb: (await g(page, () => window.__game.ui())).planBeat };
        await K.press('1');
        await sleep(80);
        const a2 = { sel: (await g(page, () => window.__game.ui())).selectedActor, sr: await sr() };
        add('숫자 키 선택·해제 알림(#sr-live)', a1.sel === 'maknae' && a1.sr === `막내 선택 — ${a1.pb}박` && a2.sel === null && a2.sr === '배우 선택 해제', `'1' → 선택 ${a1.sel}, sr-live 「${a1.sr}」 / 다시 '1' → 선택 ${a2.sel}, 「${a2.sr}」`);
        // (1) 자동 반복(CDP autoRepeat)
        stage = '자동 반복';
        const cdp = await ctx.newCDPSession(page);
        await g(page, () => {
          window.__qaRep = { down: 0, rep: 0 };
          window.addEventListener(
            'keydown',
            (e) => {
              window.__qaRep.down++;
              if (e.repeat) window.__qaRep.rep++;
            },
            true,
          );
        });
        const hold = async (key, code, vk, text = null, n = 5) => {
          for (let i = 0; i <= n; i++)
            await cdp.send('Input.dispatchKeyEvent', {
              type: text ? 'keyDown' : 'rawKeyDown',
              key,
              code,
              windowsVirtualKeyCode: vk,
              nativeVirtualKeyCode: vk,
              autoRepeat: i > 0,
              ...(text ? { text, unmodifiedText: text } : {}),
            });
          await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
          await K.frames();
          await sleep(150);
        };
        const beat = () => g(page, () => window.__game.beat());
        await reach('btn-step');
        const b0 = await beat();
        await hold('n', 'KeyN', 78, 'n');
        const bN = await beat();
        await hold(' ', 'Space', 32, ' ');
        const bS = await beat();
        await hold('Backspace', 'Backspace', 8);
        const bB = await beat();
        await hold('p', 'KeyP', 80, 'p');
        await sleep(200);
        const pl = await g(page, () => window.__game.playing());
        await K.press('p');
        await waitGame(page, () => window.__game.playing() === false);
        await K.frames();
        await sleep(150);
        const bP = await beat();
        await hold('1', 'Digit1', 49, '1');
        const sel1 = (await g(page, () => window.__game.ui())).selectedActor;
        await K.press('1'); // 다시 해제(다음 단계에서 행동 바가 Tab 순서에 끼지 않게)
        await reach('btn-step');
        const bE0 = await beat();
        await hold('Enter', 'Enter', 13, '\r');
        const bE = await beat();
        const rep = await g(page, () => window.__qaRep);
        add(
          '키 자동 반복 무시(CDP autoRepeat, 키마다 1 + 반복 5)',
          bN === b0 + 1 && bS === bN + 1 && bB === bS - 1 && pl === true && sel1 === 'maknae' && bE === bE0 + 1 && rep.rep >= 30,
          `N ${b0}→${bN}박, Space('한 박' 초점) →${bS}박, Backspace →${bB}박, P → 재생 ${pl}(P 로 멈춤 ${bP}박), '1' → 선택 ${sel1}, '한 박' 위 Enter ${bE0}→${bE}박; 페이지가 받은 keydown ${rep.down}개 중 repeat ${rep.rep}개`,
        );
        // (6) 키 문구
        stage = '키 문구';
        await reach('btn-menu');
        await K.press('Enter');
        await page.waitForSelector('[data-testid=menu]', { timeout: 4000 });
        const menuKeys = await g(page, () => document.querySelector('[data-testid=menu-keys]')?.textContent ?? '');
        await K.press('Escape');
        add(
          '키 문구(첫 화면 바닥글·메뉴 menu-keys)',
          foot === TITLE_KEYS_TEXT && menuKeys === MENU_KEYS_TEXT && !/첫 Tab/.test(foot + menuKeys),
          `바닥글 ${foot === TITLE_KEYS_TEXT ? '= 계약 전문' : `「${foot}」`}, menu-keys ${menuKeys === MENU_KEYS_TEXT ? '= 계약 전문' : `「${menuKeys}」`}, '첫 Tab' ${/첫 Tab/.test(foot + menuKeys) ? '있음' : '없음'}`,
        );
        // (2) 실패 패널 비모달
        stage = '실패 패널 비모달';
        await g(page, () => {
          window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-late-maknae').plan);
          window.__game.goto(19);
        });
        await K.frames();
        await reach('btn-step');
        await K.press('Enter');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
        await K.frames();
        const d0 = await g(page, () => {
          const p = document.querySelector('[data-testid=fail-panel]');
          const firstBtn = p.querySelector('button, [href], [tabindex]:not([tabindex="-1"])');
          return {
            role: p.getAttribute('role'),
            modal: p.getAttribute('aria-modal'),
            focusIn: p.contains(document.activeElement),
            focus: document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName,
            firstBtn: firstBtn?.getAttribute('data-testid') ?? null,
            inert: window.__game.inertCount(),
            beat: window.__game.beat(),
            sel: window.__game.ui().selectedActor,
          };
        });
        await K.press('1');
        await K.press('n');
        const d1 = await g(page, () => ({ beat: window.__game.beat(), sel: window.__game.ui().selectedActor, panel: !!document.querySelector('[data-testid=fail-panel]') }));
        const inside = () => g(page, () => !!document.querySelector('[data-testid=fail-panel]')?.contains(document.activeElement));
        let out = 0;
        let firstOut = null;
        for (let i = 0; i < 20; i++) {
          const f = await K.press('Tab');
          if (!(await inside())) {
            out++;
            if (!firstOut) firstOut = f.id;
          }
        }
        let backN = null;
        for (let i = 1; i <= 40; i++) {
          await K.press('Shift+Tab');
          if (await inside()) {
            backN = i;
            break;
          }
        }
        await K.press('Escape');
        await sleep(60);
        const e1 = await g(page, () => ({ panel: !!document.querySelector('[data-testid=fail-panel]'), inert: window.__game.inertCount() }));
        const fE1 = await K.focusInfo();
        // 다시 띄워 Tab 으로 패널 밖에 나간 뒤 Esc → 닫힘·초점 그 자리
        await g(page, () => window.__game.goto(19));
        await K.frames();
        await reach('btn-step');
        await K.press('Enter');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
        await K.frames();
        let outF = null;
        for (let i = 0; i < 20 && !outF; i++) {
          const f = await K.press('Tab');
          if (!(await inside()) && !f.body) outF = f;
        }
        await K.press('Escape');
        await sleep(60);
        const e2 = await g(page, () => ({ panel: !!document.querySelector('[data-testid=fail-panel]') }));
        const fE2 = await K.focusInfo();
        add(
          '실패 패널 비모달(aria-modal 없음·Tab 이 밖으로·inert 0·Esc 초점 복원)',
          d0.role === 'alertdialog' && (d0.modal === null || d0.modal === 'false') && d0.focusIn && d0.focus === d0.firstBtn && d0.inert === 0 && d0.beat === 20 &&
            d1.beat === 20 && d1.sel === d0.sel && d1.panel &&
            out > 0 && backN !== null && !e1.panel && e1.inert === 0 && fE1.id === 'btn-step' && K.good(fE1) &&
            !!outF && !e2.panel && fE2.id === outF.id && !fE2.body,
          `role=${d0.role}, aria-modal ${d0.modal ?? '없음'}, 열 때 초점 ${d0.focus}(패널 첫 버튼 ${d0.firstBtn}), inert ${d0.inert}; 창 위 '1'·N → 선택 ${d1.sel}·${d1.beat}박 그대로; ` +
            `Tab 20회 중 패널 밖 ${out}회(처음 나간 곳 ${firstOut}) → Shift+Tab ${backN}회로 패널 안 → Esc → 패널 ${e1.panel ? '남음' : '닫힘'}·inert ${e1.inert}·초점 ${K.fstr(fE1)}; ` +
            `다시 띄워 Tab 으로 패널 밖(${outF?.id ?? '못 나감'}) → Esc → 패널 ${e2.panel ? '남음' : '닫힘'}·초점 ${K.fstr(fE2)}(그 자리)`,
        );
        // (7) 배우 칸 aria: 오차 △, '출구 출구' 없음
        stage = '배우 칸 aria';
        await g(page, () => {
          window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-A').plan);
          window.__game.goto(109);
        });
        await K.frames();
        await sleep(150);
        const ar = await g(page, () => {
          const lab = (id) => document.querySelector(`[data-testid=${id}]`)?.getAttribute('aria-label') ?? '';
          const r5 = window.__game.report(5);
          const tail = r5?.cueChecks.find((c) => c.roleId === 'tail' && c.kind === 'required') ?? null;
          // 1~109박 모든 배우 칸: aria 의 '△ 오차' 유무 = 엔진 그 박 errorAdded > 0 (오차는 박 단위 판정이라 그 박의 모든 배우 칸에)
          let mism = 0;
          let withErr = 0;
          const errBeats = [];
          for (let n = 1; n <= 109; n++) {
            const e = (window.__game.report(n)?.errorAdded ?? 0) > 0;
            if (e) errBeats.push(n);
            for (const a of ['maknae', 'dul', 'mat']) {
              const has = lab(`tl-${a}-${n}`).includes('△ 오차');
              if (has !== e) mism++;
              if (has) withErr++;
            }
          }
          return {
            mism,
            withErr,
            errBeats,
            c5: ['maknae', 'dul', 'mat'].map((a) => lab(`tl-${a}-5`)),
            exits: [lab('tl-maknae-11'), lab('tl-dul-27'), lab('tl-mat-43')],
            dup: [...document.querySelectorAll('[data-testid^=tl-]')].filter((x) => (x.getAttribute('aria-label') ?? '').includes('출구 출구')).length,
            cells: document.querySelectorAll('[data-testid^=tl-maknae-],[data-testid^=tl-dul-],[data-testid^=tl-mat-]').length,
            err5: r5?.errorAdded ?? null,
            tail5: tail ? { ok: tail.ok, min: Math.min(...tail.ious) } : null,
          };
        });
        const ERR5 = `△ 오차 +4(꼬리 큐 ${ar.tail5 ? fix2(ar.tail5.min) : '?'})`;
        add(
          "배우 칸 aria 오차 △·'출구 출구' 없음",
          ar.err5 === 4 && ar.tail5 && !ar.tail5.ok && fix2(ar.tail5.min) === '0.63' && ar.c5.every((x) => x.includes(ERR5)) && ar.mism === 0 && ar.errBeats.length > 0 &&
            ar.exits.every((x) => x.includes('퇴장 출구 통과·탑승')) && ar.dup === 0,
          `엔진 5박 오차 +${ar.err5}·꼬리 필수 큐 최저 ${ar.tail5 ? fix2(ar.tail5.min) : '-'} → 5박 칸 aria [${ar.c5.map((x) => `「${x}」`).join(' ')}]; 1~109박 오차 박 [${ar.errBeats.join(',')}] — 배우 칸 '△ 오차' ${ar.withErr}칸, 엔진과 어긋난 칸 ${ar.mism}; 퇴장 칸 [${ar.exits.map((x) => `「${x}」`).join(' ')}]; 배우 칸 ${ar.cells}개 중 '출구 출구' ${ar.dup}개`,
        );
      } catch (e) {
        add(`예외(${stage})`, false, String(e.message).split('\n')[0]);
      } finally {
        errsN += errs.length;
        await closePage(ctx, page);
      }
    }
    // ── (5)(3) 리허설 1 안내 보류·건너뛰기·'안내 다시 보기' ──
    {
      const { ctx, page, errs } = await openPage(spec, `a11y7tut-${spec.name}`);
      const K = kbdTools(page);
      const touch = !!ctxOptions(spec).hasTouch;
      const reach = async (testid, max = 60) => {
        let r = await K.focusTo(testid, max);
        if (r.n === null) r = await K.focusTo(testid, max, 'Shift+Tab');
        if (r.n === null) throw new Error(`${testid} 까지 Tab 으로 못 감`);
        return r;
      };
      const st = () =>
        g(page, () => {
          const h = document.querySelector('[data-testid=tut-hold]');
          const r = h?.getBoundingClientRect();
          const b = (id) => {
            const x = document.querySelector(`[data-testid=${id}]`);
            return { aria: x?.getAttribute('aria-disabled') ?? null, title: x?.getAttribute('title') ?? null, held: !!x?.classList.contains('held') };
          };
          return {
            count: (document.querySelector('[data-testid=tutorial] .tut-count')?.textContent ?? '').replace(/\s+/g, ''),
            beat: window.__game.beat(),
            playing: window.__game.playing(),
            plan: (window.__game.plan()?.entries ?? []).map((e) => `${e.beat}:${e.action.type}`).join(','),
            hold: h?.textContent ?? null,
            holdRole: h?.getAttribute('role') ?? null,
            holdVis: !!r && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight,
            step: b('btn-step'),
            play: b('btn-play'),
            tut: !!document.querySelector('[data-testid=tutorial]'),
          };
        });
      let stage = '시작';
      try {
        await fresh(page);
        const t0 = await K.tabUntil((f) => f.id === 'btn-first', 5);
        if (t0.n === null) throw new Error("'첫 리허설'까지 Tab 으로 못 감");
        await K.press('Enter');
        await page.waitForSelector('[data-testid=tutorial]', { timeout: 6000 });
        await K.frames();
        // 1/7(tap)
        stage = '1/7';
        const s1a = await st();
        await K.press('n');
        await K.press('p');
        await sleep(150);
        const s1 = await st();
        await reach('btn-step');
        await K.press('Enter');
        await sleep(120);
        const s1e = await st();
        const sb = await g(page, () => document.querySelector('[data-testid=btn-step]').getBoundingClientRect().toJSON());
        if (touch) await page.touchscreen.tap(sb.x + sb.width / 2, sb.y + sb.height / 2);
        else await page.mouse.click(sb.x + sb.width / 2, sb.y + sb.height / 2);
        await sleep(150);
        const s1p = await st();
        add(
          "안내 보류 1/7('다음' 단계)",
          s1a.count === '1/7' && s1a.step.aria === 'true' && s1a.step.title === HOLD_BUTTON_TITLE && s1a.step.held && s1a.play.aria === 'true' &&
            s1.beat === 0 && !s1.playing && s1.hold === HOLD_TAP_TEXT && s1.holdRole === 'status' && s1.holdVis &&
            s1e.beat === 0 && s1e.hold === HOLD_TAP_TEXT && s1p.beat === 0 && s1p.count === '1/7',
          `${s1a.count}: btn-step aria-disabled ${s1a.step.aria}·title ${s1a.step.title === HOLD_BUTTON_TITLE ? '= 계약' : `「${s1a.step.title}」`}·class held ${s1a.step.held}, btn-play aria-disabled ${s1a.play.aria}; ` +
            `N·P → ${s1.beat}박·재생 ${s1.playing}, 힌트(role=${s1.holdRole}, 화면 안 ${s1.holdVis}) 「${s1.hold}」; '한 박' Enter → ${s1e.beat}박; ${touch ? '터치' : '마우스'}로 '한 박' → ${s1p.beat}박·안내 ${s1p.count}`,
        );
        // 2/7(planned)
        stage = '2/7';
        await reach('btn-tut-next');
        await K.press('Enter');
        await waitGame(page, () => /2\s*\/\s*7/.test(document.querySelector('[data-testid=tutorial] .tut-count')?.textContent ?? ''));
        const s2a = await st();
        await K.press('n');
        await reach('btn-step');
        await K.press(' ');
        await K.press('Enter');
        await sleep(150);
        const s2 = await st();
        if (spec.shotHold) await shot(page, spec.shotHold, `${spec.name} 키보드: 리허설 1 안내 2/7(집게 옮기기 예약 단계)에서 N·Space·'▶ 한 박' → 박 진행 대신 안내 힌트 「${HOLD_SHIFT_TEXT}」, '▶ 한 박'·'재생' 흐리게(aria-disabled, 7단계 E3-8)`);
        add(
          '안내 보류 2/7(예약 단계)',
          s2a.count === '2/7' && s2a.hold === null && s2.beat === 0 && s2.plan === '' && s2.hold === HOLD_SHIFT_TEXT && s2.holdRole === 'status' && s2.step.aria === 'true',
          `'다음' → ${s2a.count}(힌트 ${s2a.hold === null ? '지워짐' : `「${s2a.hold}」`}); N·Space('한 박' 초점)·Enter → ${s2.beat}박·계획 [${s2.plan}], 힌트 「${s2.hold}」, btn-step aria-disabled ${s2.step.aria}`,
        );
        // 건너뛰기 → 즉시 해제, N → 1박
        stage = '건너뛰기';
        await reach('btn-tut-skip');
        await K.press('Enter');
        await sleep(150);
        const s3 = await st();
        await K.press('n');
        await waitGame(page, () => window.__game.beat() === 1).catch(() => {});
        const s3n = await st();
        add(
          "'건너뛰기' 뒤 보류 해제",
          !s3.tut && s3.step.aria === null && s3.step.title === null && !s3.step.held && s3.play.aria === null && s3n.beat === 1,
          `안내 ${s3.tut ? '남음' : '닫힘'}, btn-step aria-disabled ${s3.step.aria ?? '없음'}·title ${s3.step.title ?? '없음'}·held ${s3.step.held}, btn-play aria-disabled ${s3.play.aria ?? '없음'} → N → ${s3n.beat}박`,
        );
        // (3) 메뉴 '안내 다시 보기' → 초점 안내 주 버튼
        stage = "'안내 다시 보기'";
        await reach('btn-menu');
        await K.press('Enter');
        await page.waitForSelector('[data-testid=menu]', { timeout: 4000 });
        const tm = await K.tabUntil((f) => f.id === 'menu-tutorial', 20);
        if (tm.n === null) throw new Error("'안내 다시 보기'까지 Tab 으로 못 감");
        await K.press('Enter');
        await page.waitForSelector('[data-testid=tutorial]', { timeout: 4000 });
        await K.frames();
        await sleep(100);
        const fT = await K.focusInfo();
        const s4 = await st();
        const m4 = await g(page, () => ({ menu: !!document.querySelector('[data-testid=menu]'), inert: window.__game.inertCount() }));
        add(
          "메뉴 '안내 다시 보기' 뒤 초점 = 안내 주 버튼",
          fT.id === 'btn-tut-next' && K.good(fT) && s4.count === '1/7' && !m4.menu && m4.inert === 0,
          `menu-tutorial(Tab ${tm.n}) Enter → 초점 ${K.fstr(fT)}, 안내 ${s4.count}, 메뉴 ${m4.menu ? '남음' : '닫힘'}, inert ${m4.inert}`,
        );
      } catch (e) {
        add(`예외(${stage})`, false, String(e.message).split('\n')[0]);
      } finally {
        errsN += errs.length;
        await closePage(ctx, page);
      }
    }
    rows.push({ spec, chk, errs: errsN });
  }
  const str = (r) => `${r.spec.name}: ` + r.chk.map(([n, ok, o]) => `${n}: ${o}${ok ? '' : ' ✕'}`).join('; ') + `; 콘솔 오류 ${r.errs}`;
  record(
    'I-3h',
    "(7단계 E3) 키 자동 반복 무시(N·Space·Backspace·P·1·'한 박' 위 Enter) · 실패 패널 비모달(aria-modal 없음·Tab 이 밖으로·Esc 초점 복원) · '안내 다시 보기' 뒤 초점 '다음' · 숫자 키 선택 알림 · 안내 보류(1/7·2/7 → 박·계획 그대로 + 힌트, 건너뛰기 뒤 N → 1박) · 키 문구 · 배우 칸 aria △ 오차 · '출구 출구' 없음",
    KBD_SPECS.map(envLabel).join(' / '),
    rows.length === KBD_SPECS.length && rows.every((r) => r.chk.length === 9 && r.chk.every(([, ok]) => ok) && r.errs === 0) ? 'PASS' : 'FAIL',
    rows.map(str).join(' / '),
  );
}

// ───────────────────────────── 8단계 G8: 안내·패널 흐름 ─────────────────────────────

/** 9단계 H7: 낡은 실패 패널 알림을 까닭별로 둘(src/ui/a11y.ts STALE_PANEL_PLAN_TEXT·STALE_PANEL_REWIND_TEXT 와 같은 글자) */
const STALE_PANEL_PLAN_TEXT = '계획이 바뀌어 실패 원인 창을 닫음 — 다시 진행해 확인';
const STALE_PANEL_REWIND_TEXT = '되감아 실패 원인 창을 닫음 — 다시 진행해 확인';
const R1_LAST_TAIL = '다 예약했으면 ‘시작’을 누르고 ‘재생’!';
const HOLD_ATTACH_TEXT = '먼저 안내를 따라 해 주세요 — 못·캠 연결을 예약하세요. 안내를 끄려면 ‘건너뛰기’';
const HOLD_START_TEXT = '먼저 안내를 따라 해 주세요 — ‘시작’을 누르세요. 안내를 끄려면 ‘건너뛰기’';
/** M6(7단계 N-9c 와 같은 항목): M1 + 둘째 25박 꼬리 바퀴 정지·26박 재가동 — 44박 꼬리 실패 패널(첫 고칠 것 24박) */
const M6_ADD = [
  [24, 'dul', A8.tune('tailWheel', 4, 0)],
  [28, 'dul', A8.tune('tailWheel', 2, 0)],
  ...LATE_DUL_ADD,
  [25, 'dul', A8.stop('tailWheel')],
  [26, 'dul', A8.start('tailWheel')],
];

/**
 * I-3i (8단계 G8 1~5 — 7단계 검토관 topGaps 2·4·12, O-22) — 1280×800·iPad Pro 11 가로(키보드) + Pixel 7(터치).
 *  (1) G8-1 안내 박 진행 보류가 연속 재생으로 새지 않음: 리허설 1 키보드로 2/7 집게 옮기기 → 3/7('1박까지 진행')에서 P →
 *      4/7(연결 예약)에 들어선 1박에서 멈춤(playing false), 2.5초 뒤에도 1박, 힌트(role=status) = HOLD_ATTACH_TEXT.
 *      4/7 연결·5/7 조정을 키보드로 예약 → 6/7('4박까지')에서 P → 7/7 의 4박에서 멈춤, 힌트 = HOLD_START_TEXT.
 *      (7단계 검토관 pw7-A: 6초 뒤 5박·14초 뒤 13박 → 16박 MISSED_BUS)
 *  (2) G8-2 7/7 안내 문구가 '…다 예약했으면 ‘시작’을 누르고 ‘재생’!'으로 끝남('다 예약하면 ‘재생’!' 없음). 1280×800 은 스크린샷 47.
 *  (3) G8-4 잠금 뒤 '안내 다시 보기': reh1-A 12박(잠김)에서 메뉴 → 0박·1/7·잠김 false·초점 '다음'·알림 '0박으로 되감고 …' →
 *      '다음' → 3/7('2단계는 이미 예약돼 넘김') → N → 6/7·1박('4·5단계는 이미 예약돼 넘김') → P → 7/7·4박 멈춤 → '시작' → P → 리허설 통과(갇힘 없음).
 *  (4) G8-3 낡은 실패 패널 닫기(M6 44박 패널): (a) [독립 검수 수정 RV2 로 바뀜 — staleDeleteRV2] 잠긴 M6 44박 패널에서 둘째 24박은 읽기 전용(🗑 없음·계획 그대로),
 *      G8-3 은 잠기지 않은 main-late-mat 45박 패널을 연 채 뒤 화면 🗑(마우스·터치)로 맏이 45박 삭제 → 패널 닫힘·커서 44·#sr-live 에 STALE_PANEL_PLAN_TEXT('계획이 바뀌어 …')
 *      (15단계까지: M6 44박 패널에서 24박 삭제 → 커서 23),
 *      (b) 패널 안 초점에서 Backspace → 43박·패널 닫힘·#sr-live = STALE_PANEL_REWIND_TEXT('되감아 …', 9단계 H7 — 계획은 그대로)·초점 btn-step,
 *      (c) Tab 으로 뒤 화면에 나간 뒤 N(막힘 — 44박·패널 유지) → Backspace → 43박·패널 닫힘·#sr-live = STALE_PANEL_REWIND_TEXT·초점 그 자리(G8-6 O-23 유지),
 *      (d) 9단계 H7: 패널을 연 채 뒤 화면 '⏮ 되감기'(마우스·터치) → 43박·패널 닫힘·#sr-live = STALE_PANEL_REWIND_TEXT(계획 문구 아님).
 *  (5) G8-5 O-22: 패널 마지막 버튼(btn-fail-continue)에서 Tab → 문서 밖(BODY)이 아니라 화면 조작 btn-rewind, Shift+Tab → btn-fail-continue.
 *  Pixel 7(터치): (1)의 앞 절반('재생' 탭)·(4a)(🗑 탭)·(4d)('⏮ 되감기' 탭, 9단계 H7).
 *  훅은 읽기·준비(setPlan·goto·select·planBeat·load)에만 쓴다. 안내 단계는 화면 조작으로만 넘긴다(검수 훅 schedule 은 안내를 넘기지 않음).
 */
/**
 * I-3i (4a) — 독립 검수 수정 RV2 로 바뀐 단언(팀장 결정: 마지막 퇴장 뒤 잠긴 커서에서는 어느 박을 열어 보든 모든 편집 경로가 계획·커서를 바꾸지 않음).
 *  8단계 G8-3 은 M6 44박 패널(43박 맏이 마지막 퇴장 뒤 — 잠긴 커서)에서 둘째 24박 🗑 로 '계획이 바뀌어 …'를 봤다. 이제 그 🗑 는 없다(읽기 전용) — 그래서
 *  (i) 잠긴 M6 44박 패널: 둘째·24박을 열면 🗑 0개·잠금 이유 표시·패널·커서·계획 그대로(RV2),
 *  (ii) G8-3 은 잠기지 않은 실패 패널에서: 대조군 main-late-mat 45박(MISSED_BUS — 맏이가 아직 나가지 않아 잠기지 않음)에서 패널을 연 채 맏이 45박 예약 🗑 →
 *       패널 닫힘·커서 44·#sr-live STALE_PANEL_PLAN_TEXT('계획이 바뀌어 …', '되감아 …' 아님). 반환: add() 인자 두 줄.
 */
async function staleDeleteRV2(page, touch, openLockedM6) {
  const out = [];
  const st = () =>
    g(page, () => ({
      panel: !!document.querySelector('[data-testid=fail-panel]'),
      beat: window.__game.beat(),
      locked: window.__game.ui().locked,
      has24: (window.__game.plan()?.entries ?? []).some((e) => e.beat === 24 && e.actor === 'dul'),
      has45: (window.__game.plan()?.entries ?? []).some((e) => e.beat === 45 && e.actor === 'mat'),
      del: document.querySelectorAll('[data-testid=btn-delete-entry]').length,
      reason: document.querySelector('[data-testid=lock-reason]')?.textContent?.trim() ?? null,
      plan: JSON.stringify(window.__game.plan()),
    }));
  const press = async (sel) => {
    try {
      if (touch) await page.tap(sel, { timeout: 3000 });
      else await page.click(sel, { timeout: 3000 });
      return true;
    } catch {
      return false;
    }
  };
  // (i) 잠긴 M6 44박 패널
  await openLockedM6();
  const a0 = await st();
  await g(page, () => {
    window.__game.select('dul');
    window.__game.planBeat(24);
  });
  await settle(page);
  const a1 = await st();
  const tried = a1.del ? await press('[data-testid=btn-delete-entry]') : false;
  await settle(page);
  const a2 = await st();
  out.push([
    `RV2 잠긴 커서(43박 마지막 퇴장 뒤) M6 44박 패널을 연 채 둘째 24박: 🗑 없음(읽기 전용)·패널·커서·계획 그대로`,
    a0.panel && a0.beat === 44 && a0.locked === true && a0.has24 && a1.del === 0 && /잠김/.test(a1.reason ?? '') && !tried && a2.panel && a2.beat === 44 && a2.plan === a0.plan,
    `열림 ${a0.beat}박(잠김 ${a0.locked}) → 둘째·24박: 🗑 ${a1.del}개, 잠금 「${(a1.reason ?? '없음').slice(0, 50)}…」 → 패널 ${a2.panel ? '유지' : '닫힘'}, 커서 ${a2.beat}, 계획 ${a2.plan === a0.plan ? '그대로' : '바뀜'}`,
  ]);
  await closePanel(page);
  // (ii) G8-3 — 잠기지 않은 실패 패널(main-late-mat 45박)
  await g(page, () => {
    window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'main-late-mat').plan);
    window.__game.select(null);
    window.__game.goto(44);
  });
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page);
  if (touch) await page.tap('[data-testid=btn-step]');
  else await page.click('[data-testid=btn-step]');
  await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
  await settle(page);
  const b0 = await st();
  await g(page, () => {
    window.__game.select('mat');
    window.__game.planBeat(45);
  });
  await settle(page);
  const did = await press('[data-testid=btn-delete-entry]');
  await settle(page);
  const sr = await (async () => {
    await sleep(200);
    return g(page, () => document.querySelector('[data-testid=sr-live]')?.textContent ?? '');
  })();
  const b1 = await st();
  out.push([
    `G8-3 (잠기지 않은 main-late-mat 45박 패널) 패널을 연 채 🗑(${touch ? '터치' : '마우스'})로 맏이 45박 삭제 → 패널 닫힘 + #sr-live '계획이 바뀌어 …'`,
    b0.panel && b0.beat === 45 && b0.locked === false && b0.has45 && did && !b1.panel && b1.beat === 44 && !b1.has45 && sr.includes(STALE_PANEL_PLAN_TEXT) && !sr.includes(STALE_PANEL_REWIND_TEXT),
    `열림 ${b0.beat}박(잠김 ${b0.locked}) → 맏이·45박 🗑 ${did ? '누름' : '못 누름'} → 패널 ${b1.panel ? '남음' : '닫힘'}, 커서 ${b1.beat}, 45박 예약 ${b1.has45 ? '남음' : '없음'}, sr-live 「${sr}」`,
  ]);
  await closePanel(page);
  return out;
}

async function scenarioFlow8() {
  console.log('\n[I-3i] 안내 보류 재생·7/7 문구·안내 다시 보기·낡은 실패 패널 닫기·패널 Tab(8단계 G8) — 1280×800 · iPad Pro 11 가로 · Pixel 7');
  const rows = [];
  const tutSt = (page) =>
    g(page, () => {
      const h = document.querySelector('[data-testid=tut-hold]');
      const r = h?.getBoundingClientRect();
      return {
        tut: !!document.querySelector('[data-testid=tutorial]'),
        count: (document.querySelector('[data-testid=tutorial] .tut-count')?.textContent ?? '').replace(/\s+/g, ''),
        text: document.querySelector('[data-testid=tutorial] .tut-text')?.textContent ?? null,
        hint: document.querySelector('[data-testid=tutorial] .tut-hint')?.textContent ?? null,
        hold: h?.textContent ?? null,
        holdRole: h?.getAttribute('role') ?? null,
        holdVis: !!r && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight,
        beat: window.__game.beat(),
        playing: window.__game.playing(),
        locked: window.__game.ui()?.locked ?? null,
        plan: (window.__game.plan()?.entries ?? []).map((e) => `${e.beat}:${e.action.type}`).join(','),
      };
    });
  const countIs = (page, n, timeout = 8000) =>
    waitGame(page, (n) => new RegExp(`^${n}\\s*/\\s*7`).test((document.querySelector('[data-testid=tutorial] .tut-count')?.textContent ?? '').trim()), n, timeout);
  const panelSt = (page) =>
    g(page, () => ({
      panel: !!document.querySelector('[data-testid=fail-panel]'),
      beat: window.__game.beat(),
      has24: (window.__game.plan()?.entries ?? []).some((e) => e.beat === 24 && e.actor === 'dul'),
      sr: document.querySelector('[data-testid=sr-live]')?.textContent ?? '',
      inPanel: !!document.querySelector('[data-testid=fail-panel]')?.contains(document.activeElement),
    }));
  const srAfter = async (page) => {
    await sleep(200);
    return g(page, () => document.querySelector('[data-testid=sr-live]')?.textContent ?? '');
  };
  for (const spec of KBD_SPECS) {
    const chk = [];
    const add = (name, ok, obs) => chk.push([name, !!ok, obs]);
    let errsN = 0;
    const touch = !!ctxOptions(spec).hasTouch;
    // ── (1)(2)(3) 리허설 1 ──
    {
      const { ctx, page, errs } = await openPage(spec, `flow8-${spec.name}`);
      const K = kbdTools(page);
      const reach = async (testid, max = 60, first = 'Tab') => {
        let r = await K.focusTo(testid, max, first);
        if (r.n === null) r = await K.focusTo(testid, max, first === 'Tab' ? 'Shift+Tab' : 'Tab');
        if (r.n === null) throw new Error(`${testid} 까지 Tab 으로 못 감`);
        return r;
      };
      /** 지금 초점 칸에서 cand- 후보 버튼으로 가 글자가 re 와 맞을 때까지 화살표 → Enter */
      const pickCand = async (re, what) => {
        let f = await K.focusInfo();
        for (let i = 0; i < 16 && !(/^cand-/.test(f.id) && re.test(f.text)); i++) f = await K.press(/^cand-/.test(f.id) ? 'ArrowRight' : 'Tab');
        if (!(/^cand-/.test(f.id) && re.test(f.text))) throw new Error(`${what} 후보 없음(${f.id} ${f.text})`);
        await K.press('Enter');
      };
      let stage = '시작';
      try {
        await fresh(page);
        const t0 = await K.tabUntil((f) => f.id === 'btn-first', 8);
        if (t0.n === null) throw new Error("'첫 리허설'까지 Tab 으로 못 감");
        await K.press('Enter');
        await page.waitForSelector('[data-testid=tutorial]', { timeout: 6000 });
        await K.frames();
        stage = '1/7';
        await reach('btn-tut-next');
        await K.press('Enter');
        await countIs(page, 2);
        stage = '2/7 집게 옮기기';
        await K.press('1');
        await waitGame(page, () => window.__game.ui().selectedActor === 'maknae');
        await reach('cat-adjust');
        await K.press('Enter');
        await reach('sub-act-clamp', 12);
        await K.press('Enter');
        await pickCand(/2레일·1열/, '2레일·1열');
        await countIs(page, 3);
        await sleep(120);
        // (1) 3/7 에서 P → 4/7 에 들어선 박에서 멈춤
        stage = '3/7 P';
        const s3 = await tutSt(page);
        await K.press('p');
        await countIs(page, 4, 10000);
        await waitGame(page, () => window.__game.playing() === false, null, 6000);
        await sleep(120);
        const s4 = await tutSt(page);
        await sleep(2500);
        const s4b = await tutSt(page);
        add(
          "G8-1 3/7('1박까지 진행')에서 P → 4/7(연결 예약)에서 멈춤",
          s3.count === '3/7' && s3.beat === 0 && s4.beat === 1 && !s4.playing && s4b.beat === 1 && !s4b.playing && s4.hold === HOLD_ATTACH_TEXT && s4.holdRole === 'status' && s4.holdVis,
          `${s3.count}(${s3.beat}박)에서 P → ${s4.count} ${s4.beat}박 멈춤(재생 ${s4.playing}), 2.5초 뒤 ${s4b.beat}박(재생 ${s4b.playing}), 힌트(role=${s4.holdRole}, 화면 안 ${s4.holdVis}) 「${s4.hold}」`,
        );
        // 4/7 연결·5/7 조정(키보드)
        stage = '4/7 연결';
        await reach('cat-install', 40);
        await K.press('Enter');
        await pickCand(/턱 바퀴/, '못 연결');
        await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 2 && e.action.type === 'attach'));
        await countIs(page, 5);
        stage = '5/7 조정';
        await reach('cat-adjust', 40);
        await K.press('Enter');
        await reach('sub-src-jawWheel', 12);
        await K.press('Enter');
        await pickCand(/주기 4 · 위상 0/, '주기 4·위상 0');
        await waitGame(page, () => (window.__game.plan()?.entries ?? []).some((e) => e.beat === 3 && e.action.type === 'tune'));
        await countIs(page, 6);
        await sleep(120);
        // (1)(2) 6/7 에서 P → 7/7 의 4박에서 멈춤, 7/7 새 문구
        stage = '6/7 P';
        const s6 = await tutSt(page);
        await K.press('p');
        await countIs(page, 7, 12000);
        await waitGame(page, () => window.__game.playing() === false, null, 6000);
        await sleep(120);
        const s7 = await tutSt(page);
        await sleep(2500);
        const s7b = await tutSt(page);
        if (spec.shotFlow) await shot(page, spec.shotFlow, `${spec.name} 키보드: 리허설 1 안내 6/7('4박까지 진행')에서 P → 7/7 에 들어선 4박에서 재생이 멈추고 힌트 「${HOLD_START_TEXT}」, 안내 문구 끝 '${R1_LAST_TAIL}'(8단계 G8-1·G8-2)`);
        add(
          "G8-1 6/7('4박까지')에서 P → 7/7 에서 멈춤",
          s6.count === '6/7' && s6.beat === 1 && s7.beat === 4 && !s7.playing && s7b.beat === 4 && s7.hold === HOLD_START_TEXT && s7.holdVis,
          `${s6.count}(${s6.beat}박)에서 P → ${s7.count} ${s7.beat}박 멈춤(재생 ${s7.playing}), 2.5초 뒤 ${s7b.beat}박, 힌트 「${s7.hold}」`,
        );
        add(
          'G8-2 7/7 안내 문구',
          s7.count === '7/7' && (s7.text ?? '').endsWith(R1_LAST_TAIL) && !/다 예약하면/.test(s7.text ?? ''),
          `「${s7.text}」`,
        );
        // (3) '시작' → 해법 계획 12박(잠김) → 메뉴 '안내 다시 보기'
        stage = '7/7 시작';
        await reach('btn-tut-next', 40, 'Shift+Tab');
        await K.press('Enter');
        await waitGame(page, () => !document.querySelector('[data-testid=tutorial]'));
        stage = '잠금 뒤 안내 다시 보기';
        await g(page, () => {
          window.__game.setPlan(window.__game.solutions().find((s) => s.id === 'reh1-A').plan);
          window.__game.goto(12);
        });
        await K.frames();
        const r0 = await tutSt(page);
        await reach('btn-menu');
        await K.press('Enter');
        await page.waitForSelector('[data-testid=menu]', { timeout: 4000 });
        const tm = await K.tabUntil((f) => f.id === 'menu-tutorial', 20);
        if (tm.n === null) throw new Error("'안내 다시 보기'까지 Tab 으로 못 감");
        await K.press('Enter');
        await page.waitForSelector('[data-testid=tutorial]', { timeout: 4000 });
        await K.frames();
        await sleep(120);
        const r1 = await tutSt(page);
        const fR1 = await K.focusInfo();
        const toast = await g(page, () => document.getElementById('toast')?.textContent ?? '');
        await K.press('Enter');
        await countIs(page, 3);
        await sleep(100);
        const r3 = await tutSt(page);
        await g(page, () => document.activeElement?.blur());
        await K.press('n');
        await countIs(page, 6);
        await sleep(100);
        const r6 = await tutSt(page);
        await K.press('p');
        await countIs(page, 7, 12000);
        await waitGame(page, () => window.__game.playing() === false, null, 6000);
        const r7 = await tutSt(page);
        await reach('btn-tut-next', 40, 'Shift+Tab');
        await K.press('Enter');
        await waitGame(page, () => !document.querySelector('[data-testid=tutorial]'));
        await g(page, () => document.activeElement?.blur());
        await K.press('p');
        await page.waitForSelector('[data-testid=result], [data-testid=fail-panel]', { timeout: 40000 });
        const head = await g(page, () => document.querySelector('[data-testid=result] h2, [data-testid=fail-panel] h2')?.textContent?.trim() ?? '');
        add(
          "G8-4 잠금 뒤 '안내 다시 보기' → 0박·이미 예약된 단계 자동 통과·끝까지",
          r0.beat === 12 && r0.locked === true && r1.beat === 0 && r1.count === '1/7' && r1.locked === false && fR1.id === 'btn-tut-next' && K.good(fR1) &&
            /0박으로 되감고/.test(toast) && r3.count === '3/7' && /2단계는 이미 예약돼 넘김/.test(r3.hint ?? '') &&
            r6.count === '6/7' && r6.beat === 1 && /4·5단계는 이미 예약돼 넘김/.test(r6.hint ?? '') && r7.count === '7/7' && r7.beat === 4 && r7.hold === HOLD_START_TEXT && /리허설 통과/.test(head),
          `전 ${r0.beat}박(잠김 ${r0.locked}) → menu-tutorial(Tab ${tm.n}) Enter → ${r1.beat}박·${r1.count}·잠김 ${r1.locked}·초점 ${K.fstr(fR1)}·알림 「${toast}」 → '다음' → ${r3.count} 「${r3.hint}」 → N → ${r6.count}(${r6.beat}박) 「${r6.hint}」 → P → ${r7.count} ${r7.beat}박 멈춤 → '시작' → P → 「${head}」`,
        );
      } catch (e) {
        const st = await tutSt(page).catch(() => null);
        add(`예외(리허설 1 ${stage})`, false, `${String(e.message).split('\n')[0]} / 상태 ${JSON.stringify(st)}`);
      } finally {
        errsN += errs.length;
        await closePage(ctx, page);
      }
    }
    // ── (4)(5) 종합 무대 M6 패널 ──
    {
      const { ctx, page, errs } = await openPage(spec, `flow8m-${spec.name}`);
      const K = kbdTools(page);
      const reach = async (testid, max = 80) => {
        let r = await K.focusTo(testid, max);
        if (r.n === null) r = await K.focusTo(testid, max, 'Shift+Tab');
        if (r.n === null) throw new Error(`${testid} 까지 Tab 으로 못 감`);
        return r;
      };
      const openM6 = async (how) => {
        await editA(page, LATE_DUL_REMOVE, M6_ADD);
        await g(page, () => {
          window.__game.select(null);
          window.__game.goto(43);
        });
        await settle(page);
        if (how === 'key') {
          await reach('btn-step');
          await K.press('Enter');
        } else if (touch) await page.tap('[data-testid=btn-step]');
        else await page.click('[data-testid=btn-step]');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
        await settle(page);
      };
      let stage = '시작';
      try {
        await fresh(page);
        await g(page, () => window.__game.load('main'));
        await settle(page);
        // (4a) 포인터로 뒤 화면 🗑 — 독립 검수 수정 RV2: 잠긴 M6 44박 패널에서는 🗑 없음(읽기 전용), G8-3 은 잠기지 않은 main-late-mat 45박 패널에서
        stage = '🗑 삭제';
        for (const r of await staleDeleteRV2(page, touch, () => openM6('pointer'))) add(...r);
        // (4b) 패널 안 초점 Backspace
        stage = 'Backspace 패널 안';
        await openM6('key');
        const b0 = await panelSt(page);
        await K.press('Backspace');
        await settle(page);
        const sr2 = await srAfter(page);
        const b1 = await panelSt(page);
        const fB = await K.focusInfo();
        add(
          "패널 안 초점에서 Backspace → 43박·패널 닫힘·#sr-live '되감아 …'(9단계 H7)·초점 btn-step",
          b0.panel && b0.inPanel && !b1.panel && b1.beat === 43 && sr2 === STALE_PANEL_REWIND_TEXT && fB.id === 'btn-step' && K.good(fB),
          `열 때 초점 패널 안 ${b0.inPanel} → Backspace → 패널 ${b1.panel ? '남음' : '닫힘'}, 커서 ${b1.beat}, sr-live 「${sr2}」, 초점 ${K.fstr(fB)}`,
        );
        // (4c) Tab 으로 뒤 화면 → N 막힘 → Backspace → 초점 그 자리
        stage = 'Backspace 뒤 화면';
        await openM6('key');
        let out = null;
        for (let i = 0; i < 12 && !out; i++) {
          const f = await K.press('Tab');
          if (!(await panelSt(page)).inPanel && !f.body) out = f;
        }
        if (!out) throw new Error('Tab 으로 패널 밖에 못 나감');
        await K.press('n');
        const n1 = await panelSt(page);
        await K.press('Backspace');
        await settle(page);
        const sr3 = await srAfter(page);
        const c1 = await panelSt(page);
        const fC = await K.focusInfo();
        add(
          "Tab 으로 뒤 화면 → N 막힘 → Backspace → 패널 닫힘·#sr-live '되감아 …'·초점 그 자리",
          n1.panel && n1.beat === 44 && !c1.panel && c1.beat === 43 && sr3 === STALE_PANEL_REWIND_TEXT && fC.id === out.id && !fC.body,
          `Tab → ${out.id}; N → ${n1.beat}박·패널 ${n1.panel ? '유지' : '닫힘'}; Backspace → 패널 ${c1.panel ? '남음' : '닫힘'}, 커서 ${c1.beat}, sr-live 「${sr3}」, 초점 ${K.fstr(fC)}`,
        );
        // (4d) 9단계 H7: 패널을 연 채 뒤 화면 '⏮ 되감기'(포인터) — 계획은 그대로, 커서만 실패 박 아래로
        stage = "'⏮ 되감기' 포인터";
        await openM6('pointer');
        const d0 = await panelSt(page);
        const plan0 = await planStr(page);
        if (touch) await page.tap('[data-testid=btn-rewind]');
        else await page.click('[data-testid=btn-rewind]');
        await settle(page);
        const sr4 = await srAfter(page);
        const d1 = await panelSt(page);
        const samePlan = (await planStr(page)) === plan0;
        add(
          `H7 패널을 연 채 뒤 화면 '⏮ 되감기'(${touch ? '터치' : '마우스'}) → 43박·패널 닫힘·#sr-live '되감아 …'(계획 그대로)`,
          d0.panel && d0.beat === 44 && !d1.panel && d1.beat === 43 && samePlan && sr4 === STALE_PANEL_REWIND_TEXT,
          `열림 ${d0.beat}박 → '⏮ 되감기' → 패널 ${d1.panel ? '남음' : '닫힘'}, 커서 ${d1.beat}, 계획 ${samePlan ? '그대로' : '바뀜 ✕'}, sr-live 「${sr4}」`,
        );
        // (5) O-22: 마지막 버튼에서 Tab → btn-rewind, Shift+Tab → 복귀
        stage = '패널 Tab';
        await openM6('key');
        const last = await K.tabUntil((f) => f.id === 'btn-fail-continue', 12);
        const after = await K.press('Tab');
        const afterIn = (await panelSt(page)).inPanel;
        const back = await K.press('Shift+Tab');
        const backIn = (await panelSt(page)).inPanel;
        const geo = await g(page, () => {
          const c = document.querySelector('[data-testid=fail-panel]');
          const r = c.getBoundingClientRect();
          const host = c.closest('.overlay-host');
          return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, parent: host?.parentElement?.getAttribute('data-testid') ?? null, display: host ? getComputedStyle(host).display : null };
        });
        await closePanel(page);
        add(
          'G8-5 패널 마지막 버튼 Tab → btn-rewind(BODY 아님), Shift+Tab → 패널 복귀',
          last.n !== null && after.id === 'btn-rewind' && !after.body && !afterIn && back.id === 'btn-fail-continue' && backIn && geo.top >= 0 && geo.bottom <= geo.vh,
          `패널 안 Tab ${last.n}회 → btn-fail-continue → Tab → ${K.fstr(after)}(패널 밖 ${!afterIn}) → Shift+Tab → ${back.id}(패널 안 ${backIn}); 패널 y ${geo.top}~${geo.bottom}/${geo.vh}px, 호스트 부모 ${geo.parent}·display ${geo.display}`,
        );
      } catch (e) {
        add(`예외(종합 무대 ${stage})`, false, String(e.message).split('\n')[0]);
      } finally {
        errsN += errs.length;
        await closePage(ctx, page);
      }
    }
    rows.push({ name: spec.name, chk, errs: errsN, n: 10 }); // 독립 검수 수정 RV2: (4a) 가 두 줄(잠긴 패널 읽기 전용 + 잠기지 않은 패널 G8-3)
  }
  // ── Pixel 7 터치: 3/7 '재생' 탭 → 4/7 멈춤, 패널을 연 채 🗑 탭 ──
  {
    const chk = [];
    const add = (name, ok, obs) => chk.push([name, !!ok, obs]);
    const { ctx, page, errs } = await openPage(PIXEL7, 'flow8-pixel7');
    let stage = '시작';
    try {
      await fresh(page);
      await page.tap('[data-testid=btn-first]');
      await page.waitForSelector('[data-testid=tutorial]');
      await settle(page);
      await page.tap('[data-testid=btn-tut-next]');
      await countIs(page, 2);
      stage = '2/7 집게 옮기기';
      await tapTarget(page, { kind: 'actuator', toolId: 'clamp' });
      await waitGame(page, () => (window.__game.targets() ?? []).length > 0);
      await tapTarget(page, { kind: 'cell', cell: { r: 1, c: 0 } });
      await countIs(page, 3);
      await sleep(120);
      stage = "3/7 '재생'";
      const s3 = await tutSt(page);
      await page.tap('[data-testid=btn-play]');
      await countIs(page, 4, 10000);
      await waitGame(page, () => window.__game.playing() === false, null, 6000);
      await sleep(120);
      const s4 = await tutSt(page);
      await sleep(2500);
      const s4b = await tutSt(page);
      add(
        "G8-1 3/7 에서 '재생' 탭 → 4/7 에서 멈춤",
        s3.beat === 0 && s4.beat === 1 && !s4.playing && s4b.beat === 1 && s4.hold === HOLD_ATTACH_TEXT && s4.holdVis,
        `${s3.count}(${s3.beat}박)에서 '재생' → ${s4.count} ${s4.beat}박 멈춤(재생 ${s4.playing}), 2.5초 뒤 ${s4b.beat}박, 힌트(화면 안 ${s4.holdVis}) 「${s4.hold}」`,
      );
      stage = '🗑 탭';
      await g(page, () => window.__game.load('main'));
      await settle(page);
      const openM6t = async () => {
        await editA(page, LATE_DUL_REMOVE, M6_ADD);
        await g(page, () => {
          window.__game.select(null);
          window.__game.goto(43);
        });
        await settle(page);
        await page.tap('[data-testid=btn-step]');
        await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
        await settle(page);
      };
      for (const r of await staleDeleteRV2(page, true, openM6t)) add(...r);
      // (4d) 9단계 H7: 패널을 연 채 '⏮ 되감기' 탭 → '되감아 …'
      stage = "'⏮ 되감기' 탭";
      await editA(page, LATE_DUL_REMOVE, M6_ADD);
      await g(page, () => {
        window.__game.select(null);
        window.__game.goto(43);
      });
      await settle(page);
      await page.tap('[data-testid=btn-step]');
      await page.waitForSelector('[data-testid=fail-panel]', { timeout: 8000 });
      await settle(page);
      const d0 = await panelSt(page);
      const plan0 = await planStr(page);
      await page.tap('[data-testid=btn-rewind]');
      await settle(page);
      const sr2 = await srAfter(page);
      const d1 = await panelSt(page);
      const samePlan = (await planStr(page)) === plan0;
      add(
        "H7 패널을 연 채 '⏮ 되감기'(터치) → 43박·패널 닫힘·#sr-live '되감아 …'(계획 그대로)",
        d0.panel && d0.beat === 44 && !d1.panel && d1.beat === 43 && samePlan && sr2 === STALE_PANEL_REWIND_TEXT,
        `열림 ${d0.beat}박 → '⏮ 되감기' → 패널 ${d1.panel ? '남음' : '닫힘'}, 커서 ${d1.beat}, 계획 ${samePlan ? '그대로' : '바뀜 ✕'}, sr-live 「${sr2}」`,
      );
    } catch (e) {
      add(`예외(${stage})`, false, String(e.message).split('\n')[0]);
    } finally {
      rows.push({ name: 'Pixel 7(터치)', chk, errs: errs.length, n: 4 }); // RV2: 🗑 가 두 줄
      await closePage(ctx, page);
    }
  }
  const str = (r) => `${r.name}: ` + r.chk.map(([n, ok, o]) => `${n}: ${o}${ok ? '' : ' ✕'}`).join('; ') + `; 콘솔 오류 ${r.errs}`;
  record(
    'I-3i',
    "(8단계 G8·9단계 H7) 안내 박 진행 단계에서 시작한 재생(P·'재생')이 다음 '다음'·예약 단계에 들어서면 멈춤(3/7 → 4/7 1박, 6/7 → 7/7 4박) · 7/7 문구 '…다 예약했으면 ‘시작’을 누르고 ‘재생’!' · 잠금 뒤 '안내 다시 보기' → 0박·예약된 단계 자동 통과·끝까지 · 패널을 연 채 계획을 고치면(🗑 — 잠기지 않은 패널, 독립 검수 RV2: 잠긴 패널은 🗑 없음) 패널 닫힘 + #sr-live '계획이 바뀌어 …', 실패 박 아래로 되감기만 하면(Backspace·뒤 화면 '⏮ 되감기') '되감아 …'(9단계 H7) · 패널 마지막 버튼 Tab → btn-rewind(BODY 아님)",
    [...KBD_SPECS.map(envLabel), envLabel(PIXEL7)].join(' / '),
    rows.length === KBD_SPECS.length + 1 && rows.every((r) => r.chk.length === r.n && r.chk.every(([, ok]) => ok) && r.errs === 0) ? 'PASS' : 'FAIL',
    rows.map(str).join(' / '),
  );
}

/** WebKit(사파리 엔진) 실행 가능 여부 — 설치하지 않는다 */
async function scenarioWebkit() {
  console.log('\n[W] WebKit 실행 시도');
  try {
    const wk = await pw.webkit.launch();
    const v = wk.version();
    const ctx = await wk.newContext({ ...devices['iPad (gen 7)'] });
    const page = await ctx.newPage();
    await page.goto(BASE);
    const ok = await page.locator('[data-testid=title]').count();
    await wk.close();
    record('W-1', 'WebKit(iPad gen 7) 첫 화면', `WebKit ${v}`, ok ? 'PASS' : 'FAIL', `첫 화면 ${ok ? '표시' : '없음'}`, '에뮬레이션(헤드리스 WebKit)');
  } catch (e) {
    record(
      'W-1',
      'WebKit 실행 불가 → iPad Safari 는 Chromium 에뮬레이션만',
      `Playwright ${PW_VERSION}`,
      'INFO',
      `webkit.launch() 실패: ${String(e.message).split('\n')[0].slice(0, 120)} — 실제 Safari 엔진 미검증`,
      '미검증',
    );
  }
}

// ───────────────────────────── 실행 ─────────────────────────────

async function main() {
  const started = Date.now();
  fs.mkdirSync(TMP_DIR, { recursive: true });
  await ensureServer();
  browser = await chromium.launch();
  const meta = {
    when: new Date().toISOString(),
    node: process.version,
    playwright: PW_VERSION,
    chromium: browser.version(),
    os: `${os.type()} ${os.release()} ${os.arch()}`,
    server: serverNote,
    base: BASE,
    shots: !NO_SHOTS,
  };
  console.log(`검수 E2E — Node ${meta.node} · Playwright ${meta.playwright} · Chromium ${meta.chromium} (헤드리스) · ${meta.os}`);
  console.log(`서버: ${serverNote}`);
  try {
    if (want('d6')) await scenarioD6();
    if (want('drag')) await scenarioDrag();
    if (want('drag') || want('rv')) await scenarioDragTutN38(); // 독립 검수 수정 RV4
    if (want('d2')) await scenarioD2();
    if (want('main')) await scenarioMainA();
    if (want('fail')) await scenarioFail();
    if (want('judge')) await scenarioJudge();
    if (want('bound')) await scenarioBound();
    if (want('hold')) {
      await scenarioHold();
      await scenarioPreLockHold();
      await scenarioStuck();
    }
    // 7단계: N-9c·N-10 은 hold, N-8d 는 bound, O-16 은 fail 묶음에 들고, blame 으로 넷만 돌릴 수도 있다
    if (want('hold') || want('blame')) await scenarioBlame();
    if (want('bound') || want('blame')) await scenarioRelink();
    if (want('fail') || want('blame')) await scenarioPanelFit();
    // 9단계: P-9(패널 첫 열기 지연)는 fail 묶음에 들고, lat 로 따로 돌릴 수도 있다
    if (want('fail') || want('lat')) {
      await scenarioLatency9(); // P-9·I-3j(10단계, 12단계부터 미리 진단 끔 — K1 경로 줄 채움은 P-9 관측)
      await scenarioK1(); // 11단계 P-11
      await scenarioL7(); // 12단계 L7 — P-10(실제 흐름)·P-12(차가운 흐름·같은 줄·낡은 미리 진단·Worker 복구)
    } else if (want('a11y')) await scenarioJ7Shell(); // 10단계 I-3j 만
    // 8단계: N-11·N-12 는 hold, N-8e·N-14(보완) 는 bound, N-13 은 reh2 묶음에 들고, blame 으로 다섯 모두(7단계 넷과 함께) 돌릴 수 있다
    {
      const b8 = new Set();
      if (want('hold') || want('blame')) b8.add('N-11').add('N-12');
      if (want('bound') || want('blame')) b8.add('N-8e');
      if (want('reh2') || want('blame')) b8.add('N-13');
      if (want('bound') || want('blame')) b8.add('N-14'); // 8단계 보완(B1·B2·I-c)
      if (want('bound') || want('blame')) b8.add('N-15'); // 9단계 H3·H4
      if (want('hold') || want('blame')) b8.add('N-16'); // 9단계 H1·H5·H6
      if (want('bound') || want('blame')) b8.add('N-17'); // 9단계 보완 R211
      if (b8.size) await scenarioBlame8(b8);
      // 10단계(J1~J6): N-18·N-20 은 bound, N-19 는 hold 묶음에 들고 blame 으로 셋 모두
      const b10 = new Set();
      if (want('bound') || want('blame')) b10.add('N-18').add('N-20');
      if (want('hold') || want('blame')) b10.add('N-19');
      // 11단계(K3~K7): N-21 은 bound, N-22 는 hold 묶음에 들고 blame 으로 모두
      if (want('bound') || want('blame')) b10.add('N-21');
      if (want('hold') || want('blame')) b10.add('N-22');
      if (want('bound') || want('blame')) b10.add('N-23'); // 11단계 보완 K7′(R185)
      // 12단계(L1~L8): N-24·N-25·N-27 은 bound, N-26 은 hold 묶음에 들고 blame 으로 모두(사례를 함께 세는 N-23·N-21·N-18·N-22 와 같은 묶음)
      if (want('bound') || want('blame')) b10.add('N-24').add('N-25').add('N-27');
      if (want('hold') || want('blame')) b10.add('N-26');
      // 13단계(M1·M2·M4~M7): N-28·N-29 는 bound, N-30 은 hold 묶음에 들고 blame 으로 모두(R185·YY42 는 N-23·N-24 와 함께 셈)
      if (want('bound') || want('blame')) b10.add('N-28').add('N-29');
      if (want('hold') || want('blame')) b10.add('N-30');
      // 14단계(N1·N2): N-31 은 hold(N-30 과 같은 인사 래치 꼴), N-32 는 bound 묶음에 들고 blame 으로 모두
      if (want('hold') || want('blame')) b10.add('N-31');
      if (want('bound') || want('blame')) b10.add('N-32');
      // 15단계(V2~V5): N-33·N-34(인사 래치 꼴)·N-36(퇴장 뒤 큐 힌트)은 hold, N-35(교대 실패)는 bound 묶음에 들고 blame 으로 모두
      if (want('hold') || want('blame')) b10.add('N-33').add('N-34').add('N-36');
      if (want('bound') || want('blame')) b10.add('N-35');
      if (b10.size) await scenarioBlame10(b10);
    }
    if (want('reh2')) await scenarioReh2();
    if (want('d5')) await scenarioD5();
    // 독립 검수 수정(15단계 뒤): N-37(RV2 퇴장 뒤 잠금)은 d5 묶음, 새 묶음 rv 로 N-37~N-39 만 돌릴 수도 있다
    if (want('d5') || want('rv')) await scenarioLockN37();
    if (want('d5') || want('rv')) await scenarioResultN39(); // 독립 검수 수정 RV5
    if (want('hold') || want('blame') || want('rv')) await scenarioBowN40(); // 독립 검수 수정 RV3(인사 래치 꼴 — N-30·N-31·N-34 와 같은 hold 묶음)
    if (want('judge') || want('rv')) await scenarioCoverD3UI4(); // 독립 검수 수정 RV1(D3-UI-1·2 와 같은 judge 묶음)
    if (want('d5') || want('rv')) await scenarioRestoreN41(); // 재검수 RV6(복원 창 — N-37·N-39 와 같은 d5 묶음)
    if (want('d5') || want('rv')) await scenarioPlayModalN42(); // 재검수 RV7(재생 중 모달)
    if (want('hold') || want('blame') || want('rv')) await scenarioStoppedSignalN43(); // 재검수 RV8(인사 래치 줄 — N-40 과 같은 hold 묶음)
    if (want('d5') || want('rv')) await scenarioLockTailN44(); // 재검수 RV9(잠긴 실패 패널 꼬리)
    if (want('d5') || want('rv')) await scenarioResumeFailN45(); // 재검수 RV10(실패 중 이어하기)
    if (want('d5') || want('rv')) await scenarioResultReopenN46(); // 재검수 RV6 보강 ui-c('🏁 결과')
    if (want('d5') || want('rv')) await scenarioLockedFailN47(); // 재재검수 O-112(잠긴 실패 'N박 보기' 복원 박 — N-44 와 같은 d5 묶음)
    if (want('d5') || want('a11y') || want('rv')) await scenarioLockFocusN48(); // 재재검수 O-115(잠긴 보기 뒤 초점·칩 이름 — a11y 에도)
    if (want('layout')) await scenarioLayouts();
    if (want('keys')) {
      await scenarioKeys();
      await scenarioKeyboard();
      await scenarioFocusRescue();
    }
    // 6단계: I-3f·I-3g 는 keys 묶음에 들고, a11y 로 따로 돌릴 수도 있다(7단계 I-3h 도 같음)
    if (want('keys') || want('a11y')) {
      await scenarioSpaceN();
      await scenarioA11y();
      await scenarioA11y7();
      await scenarioFlow8(); // 8단계 I-3i
    }
    if (want('webkit')) await scenarioWebkit();
    record(
      'E-1',
      '콘솔 오류·페이지 예외 합계',
      'Chromium 전 문맥',
      consoleErrors.length ? 'FAIL' : 'PASS',
      consoleErrors.length ? consoleErrors.slice(0, 5).map((e) => `[${e.tag}] ${e.text.slice(0, 100)}`).join(' | ') : '0건',
    );
  } finally {
    await browser.close().catch(() => {});
    stopServer();
  }

  const sec = ((Date.now() - started) / 1000).toFixed(1);
  const fails = results.filter((r) => r.verdict === 'FAIL');
  const warns = results.filter((r) => r.verdict === 'WARN');
  console.log('\n## 결과 표\n');
  console.log('| ID | 항목 | 실행 환경 | 관측 | 판정 |');
  console.log('|---|---|---|---|---|');
  for (const r of results) console.log(`| ${r.id} | ${r.title} | ${r.env} | ${r.observed.replace(/\|/g, '/')} | ${r.verdict} |`);
  if (shots.length) {
    console.log('\n## 스크린샷\n');
    for (const s of shots) console.log(`- ${s.file} (${Math.round(s.bytes / 1024)}KB, ${s.how}) — ${s.caption}`);
  }
  console.log(`\n합계: ${results.length}항목 · PASS ${results.filter((r) => r.verdict === 'PASS').length} · WARN ${warns.length} · FAIL ${fails.length} · INFO ${results.filter((r) => r.verdict === 'INFO').length} · ${sec}초`);
  fs.writeFileSync(path.join(TMP_DIR, 'e2e-results.json'), JSON.stringify({ meta, results, shots, consoleErrors, seconds: Number(sec) }, null, 2));
  console.log(`결과 JSON: ${path.relative(ROOT, path.join(TMP_DIR, 'e2e-results.json'))}`);
  process.exitCode = fails.length ? 1 : 0;
}

main().catch((e) => {
  console.error('E2E 중단:', e?.stack ?? e);
  stopServer();
  process.exitCode = 1;
});
