/**
 * 실패 원인 추적(순수 함수): 실패 기록 하나를 받아 "누가 · 몇 박 · 무엇을 · 어떻게 고칠지"를 줄 단위로 만든다.
 * 판정 보고서(진행한 박)·구조 시뮬레이션(전체 계획, 교대 판정 포함)·계획 점검(거부될 행동)을 함께 본다.
 * 실패 패널·결과 카드가 쓰며, 화면만 보고 고칠 배우·박을 설명할 수 있게 하는 것이 목표(D6).
 * 7단계(R-12.14): 교대 뒤 장치가 박자를 놓친 실패는 엔진 반사실 지목(blameRoleCue — 행동 하나를 빼고 다시 계산)의 culprit 을 첫 지목으로,
 * 교대 처방의 '맞는 자리의 장치'는 probeRelink(다시 걸어 계산)로 교대가 성공할 때만 쓴다. 반사실 계산은 blameFor 가 캐시한다.
 * 8단계: 침입 장치 처방(G1)·사전 설치 역할 H = 0(G2)·잔여 원인 residual(G3)·옮겨 걸기 네 갈래(G4 phaseFix·anySubposeOk)·
 * 의심 반사실(G5 blameSuspicion — suspicionFor 가 캐시)·다른 부위 줄(G6)·culprit 없을 때 처방 단서(G7)·실제 신호 도구 이름(G9).
 * 8단계 보완(처방 따라하기 결함): B1 의심 처방은 교대 보존 검사를 통과한 것만(교대 장치를 빼라 하지 않음 — 값 바꾸기·넣기 처방),
 * B2 멈춘 바퀴 교대 처방은 probeWheelStart 로 계산한 가동 박(·위상·옮겨 걸기)만, 못 찾으면 '가동해도 … 성립하지 않음(계산해 봄)',
 * 교대 예약 없음 처방도 그 박에 교대를 넣어 계산(성립 안 하면 장치 처방), I-c 의심 (1) 갈래 culprit 은 의심도 내릴 때만(culpritSuspicion).
 * 9단계: [H2] 실패 패널 하나(그 박의 실패 전부)의 모든 반사실·가정 시험이 함께 쓰는 공유 예산(DIAG_PANEL_BUDGET — 엔진 BlameBudget, 단위 = 가중 진행 박)과
 * 그 예산에 묶인 결정적 캐시(전역 LRU 키 = 입력 + 호출 시작 때 남은 예산, 적중하면 그때 쓴 양을 다시 더함 · 패널 안 메모),
 * [H3] 교대 실패 처방의 계산된 편집(blameHandover — 조정 값 바꾸기·빼기·빈 칸 넣기·칸 바꾸기, '그러면 {H}박 교대 성공(다시 계산해 확인)'),
 * [H4] 위상 처방은 실제 계획 편집으로 확인된 것만(probeRelink.phaseFixAt — 연결 박·조정 박 두 줄), [H5] 잠금 뒤 걸쇠 유지 '움직임' 갈래와 의심 걸쇠 유지 줄도
 * 반사실 지목(값 바꾸기 culpritChange 포함), [H6] 다른 부위 줄 모순 없애기·'부위별로 어긋남'·오차 줄 정리·다음 박 재가동 확인(I-f)·
 * 연결 없는 장치 처방에 실제 도구·바퀴·예약 박(I-g)·계산된 culprit 처방을 노출 처방보다 앞에(I-h).
 * 10단계(UI 진단 1 — J5·J6):
 *  - [J5] I-g 가 거부된 연결 예약을 짚으면 그 배우가 그 박에 실제로 걸 수 있는 바퀴·도구만(connectableWheels — 엔진 validateAction 재사용), [그 예약 박 보기].
 *    '그 작동기에는 이미 신호가 연결돼 있음'으로 거부된 연결은 그 신호를 건 앞선(또는 같은 박 먼저 처리된) 연결 예약을 짚는다(linkedBefore) — 인사 래치는
 *    처방 줄(latchBlockerFix: 그 연결을 뺀 계획을 구조 진행해 래치 연결이 받아들여지면 '다시 계산해 확인'), 막차 놓침의 행동 거부는 원인 줄.
 *  - [J6] 같은 패널 뒤 항목은 앞 항목이 다룬 부위의 다른 부위 줄을 되풀이하지 않음(dropRepeatedParts), 의심 (3) 갈래의 계산된 걸쇠 유지 지목은
 *    '오차 박을 탭해' 줄보다 앞(의심 쪽 단서 holdSuspicionCaveat), 한 처방 줄에 배우가 다른 편집이 함께 들면 첫 편집 항목의 배우가 버튼이고
 *    다른 배우의 편집은 다음 고칠 것 줄로(D2 배우별 나눔 '함께 확인할 것 — …', 확인된 짝 '함께 고칠 것(…와 함께) — …' — partnerLine).
 * 10단계(UI 진단 2 — J1~J4, 엔진 담당 1·2 의 공통 '고쳐짐'·후보 확장·값 선택·동반 실패를 문구로):
 *  - [J1] 멈춘 바퀴 가동(probeWheelStart)·옮겨 걸기 위상 편집(probeRelink.phaseFixAt)은 엔진이 (i) 목표 교대 (ii) 다른 교대 보존 (iii) 새 실패 없음
 *    (iv) 의심 앞당김 없음을 모두 확인한 것만 처방. 모두 걸리면 그 갈래를 처방하지 않고 교대 실패 지목(blameHandover)으로 넘기며, (i) 은 됐지만 걸린 첫 시험은
 *    계산 사실만 단서로 — '…하면 8박 교대는 되지만 39박 날개 교대를 잃음(계산해 봄)'(restartFixText·handoverFixText phaseRejected, editRejectText).
 *    역할 큐 D2 첫 지목이 시험돼 걸렸으면 그 이유, 한도로 시험을 다 못 했으면 '확인하지 못함'(notCheckedFixText). 편집 뒤 패널 실패 박까지 예산으로 잇지 못했으면
 *    (cut) 꼬리 없이 목표 교대 성공만 단정(9단계와 같음).
 *  - [J2] 교대 실패 지목의 새 후보 문구(고정 틀 — 처방 따라하기 검증관이 기계적으로 읽음): 연결 값 '{b}박 {도구} 연결 바퀴를 {바퀴}로·작동기를 {작동기}로 바꾸기(지금 …)',
 *    창 밖 장치 칸 '{b}박 {도구} 설치|옮길 칸을 {칸}으로 바꾸기(지금 …)', 빠진 행동 '{b}박에 {배우}가 {행동}(그 박 빈 칸에 넣기)', 박 옮기기 '{b}박 {행동}을 {b2}박으로 옮기기',
 *    거부된 항목이면 '(지금 … — 거부됨: {사유})'. [N박 보기] = 그 편집 박·배우(넣기는 넣을 박, 옮기기는 새 박 — handoverEditGo).
 *  - [J3] 값 바꾸기는 엔진이 고른 값 그대로. [J4] 같은 박 동반 실패는 '(같은 박(F박) {부위·배우} {실패}는 이 패널의 다른 항목 — 따로 고침)'(coFailureText·editTailText).
 *  - J5 도우미는 엔진 것으로(attachTargets — connectableWheels, signalLinkOf — linkedBefore). 교대 실패 지목 시험 수 한도 48(DIAG_HANDOVER_LIMITS 근거).
 * 11단계(UI 진단 — K2~K7, 엔진 11단계 K3·K4·K6·K7 API 를 문구로):
 *  - [K3] 같은 박 동반 실패 꼬리 '(같은 박 … 은 이 패널의 다른 항목 — 따로 고침)'는 그 동반 실패(패널의 다른 항목)의 원래 처방(그 항목이 쓰는 계산 —
 *    missedBusDecision·suspicionDecision·역할 큐 지목, 패널 메모)을 이 처방과 함께 적용해도 그 목표가 이뤄질 때만(엔진 coFixHolds — 패널 예산) 붙인다.
 *    무너지거나·확인하지 못했거나·그 실패에 계산된 처방이 없으면 단서 '(같은 박 … 의 처방이 바뀔 수 있음 — 고친 뒤 다시 진행해 확인)'(coChangeText).
 *    의심 반사실 원인 줄('이 행동을 빼면 N박까지 의심 X < 한도')에도 같은 꼬리. 항목 계산은 패널 메모라 앞 항목이 먼저 불러도 같은 값(예산은 한 번).
 *    꼬리는 자리표로 두었다가 그 항목의 다른 계산(다른 부위 줄까지)이 끝난 뒤 계산한다(makeTails.resolve) — 12단계 [L6] 뒤로는 패널 모든 항목의 본 계산이 끝난 뒤(아래 [L6]).
 *    이 편집이 동반 처방 편집에 그대로 들어 있으면 다시 계산하지 않고 성립(그 처방을 고를 때 엔진이 확인함). 막차 놓침 동반 처방은 확인 몫(실패 박 × 1/32)을 남기고 찾는다.
 *  - [K4] 멈춘 바퀴 갈래가 고쳐짐을 찾았어도 그 역할 자신의 연결이 다른 역할의 바퀴에 걸려 있으면(probeWheelStart.linkFirst) 교대 실패 지목(blameHandover —
 *    연결 값 바꾸기가 먼저 시험됨)을 먼저 쓰고, 그것이 고쳐짐을 못 찾을 때만 멈춘 바퀴 처방.
 *  - [K5] 인사 래치 연결 예약이 없는데 인사 장치(머리 경첩)에 계획의 다른 연결이 신호를 걸었으면 J5 와 같은 지목 '{b}박 {배우}의 {도구} 연결이 머리 경첩에 이미
 *    신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸기'[b박·그 배우] + 래치로 바꾼 계획의 구조 진행 확인(latchStealFix — 12단계 [L8 b]: 확인하지 못한 '빼기'는 내지 않음).
 *  - [K6] 막차 놓침에서 교대를 마쳤거나 역할이 없으면 '더 일찍 교대하고'를 빼고, 엔진 probeExitMove 의 퇴장 이동 편집(옮기기·경로 바꾸기·넣기)이 있으면
 *    '{N}박까지 출구에 닿도록 {편집} — 그러면 {b}박 탑승(다시 계산해 확인)'[편집 뒤 이동 박·그 배우](exitMoveFixText).
 *  - [K7] 처방 편집이 편집 밖 항목을 새로 거부되게 만들면(엔진 newlyRejected) '(그러면 {b}박 {배우} {행동}이 거부됨)'(newlyRejectedText).
 *  - [보완 K7′] 처방 편집이 목표 박 뒤의 편집 밖 장치 행동(원래 거부)을 받아들여지게 만들면(엔진 newlyAccepted — K5 래치는 같은 진행에서 셈)
 *    '(그러면 {b}박 {배우} {행동}이 새로 받아들여짐)'(newlyAcceptedText) — K7 꼬리 바로 뒤, 잔여 예고 앞.
 *  - [K2] 패널 예산 DIAG_PANEL_BUDGET(근거는 그 상수 주석).
 * 12단계(UI 진단 — L1·L2·L4·L5·L6·L8, 엔진 12단계 API 를 문구로 — 처방 편집의 부작용은 모두 밝히고, 확인한 것만 단정):
 *  - [L1·L5] 부작용 꼬리(sideEffectTailText): '(그러면 {b}박 {배우} {행동}이 거부됨)' = 목표 박 이하 새 거부(K7) + 목표 박 뒤 새 거부(엔진 laterRejected),
 *    '(그러면 {b}박 {배우} {행동}도 대상이 없어 거부됨)' = 딸린 거부(엔진 dep — 편집이 놓거나 치우거나 옮긴 장치를 대상으로 하던 행동),
 *    '(그러면 {b}박 {배우} {행동}이 새로 받아들여짐)' = 목표 박 이하 목표 길 밖(엔진 beforeGoal — 다른 목표의 제 계획이 풀린 것도 같은 말) + 목표 박 뒤(K7′).
 *    묶음마다 박 순 앞 2개(TAIL_SHOW) + '외 N개'(엔진 목록이 한도 4에 닿았으면 '외 N개 이상'). K5 래치 자리 뺏김·J5 래치 지목의 편집도 같은 꼬리(엔진 tailFacts — 같은 잣대).
 *    역할 큐 지목의 잔여 예고는 그 역할 큐의 다시 어긋남(residual)과 F 뒤 패널 박까지 처음 난 다른 새 실패(엔진 freshFailure) 중 이른 것.
 *  - [L2] (b) 걸린 교대(breaks)가 원래 실패하던 대기 교대(origOk = false)면 '…교대를 잃음'이 아니라 '…교대를 고칠 길이 막힘'(editRejectText — 계산한 사실대로).
 *  - [L6] 예산 순서: 패널(그 박 실패 전부)을 한 번에 진단한다(diagnosePanel) — 모든 항목의 원인 줄·첫 고칠 것·다른 부위 줄(본 계산, 엔진 처방 함수는 tails = false)이
 *    먼저 예산을 쓰고, 꼬리(목표 뒤 부작용 tailFacts·동반 처방 유효성 coFixHolds)는 그 뒤 항목 순·만든 순으로 남은 예산에서. 꼬리 계산이 예산으로 멈추면
 *    '({N}박부터 다른 행동에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)'(없다고 단정하지 않음). 잔여 예고(residual)는 (iv) 확인과 같은 진행이라 본 계산에 남는다.
 *  - [L4] 계산 처방 승격: 패널 첫 항목에 계산된 처방 줄이 없으면 패널 순서로 첫 계산 처방(첫 항목의 다른 부위 줄의 교대 편집 → 뒤 항목의 처방 → …) 가운데
 *    패널 박의 실패를 악화시키지 않음이 확인된 첫 것(편집 첫 박..패널 박 판정 진행을 다 함 — 예산·가벼운 확인으로 끊기지 않음, 패널 박 앞 새 실패 없음, 패널 박의 실패는
 *    원래 것뿐)을 첫 항목의 첫 고칠 것 자리에 넣는다(같은 글·같은 [박·배우] — 일반 문구는 그 뒤 고칠 것 줄로, 원인 줄 순서 그대로). 확인하지 못했으면 올리지 않는다.
 *  - [L8] (a) '다른 부위도 어긋남:' 줄은 계산한 사실을 표지로 가진다 — 빼기 지목 '(이 행동을 빼면 통과 — 다시 계산해 확인)', D1 연결 지목(계산하지 않음)은
 *    '(연결된 장치가 {부위} 목표와 거의 겹치지 않음 — 이 연결을 고치면 {H}박 교대가 되는지는 확인하지 못함)'. (b) K5 문구는 계산한 '래치로 바꾸기'만
 *    ('그 연결을 래치로 바꾸기(그러면 {b}박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)') — '빼기'는 쓰지 않는다(QA O-53).
 * 13단계(UI 진단 1차 — M1·M2·M5):
 *  - [M1] 승격 확인 몫: L4 승격 후보의 안전 확인이 본 예산(DIAG_PANEL_BUDGET)에 끊겼으면(엔진 잔여 찾기 cut·residualExhausted, 역할 큐 지목 (iv) 미확인 — 반증된 것
 *    없음 — FixMeta.pending) 본 예산과 따로 세는 고정 몫 DIAG_PROMO_BUDGET(P — 가중 판정 진행 박)으로 그 편집을 편집 첫 박부터 패널 박까지 판정 진행해
 *    L4-promo-safe(패널 박 앞 실패 없음·패널 박 실패는 원래 것뿐)를 확인한다(promoChecker). 후보 순서는 L4 그대로, 확인된 첫 것만 올린다.
 *    본 예산을 쓰지 않으므로 원인 줄·첫 고칠 것·다른 부위 줄·꼬리는 바뀌지 않는다(바뀌는 것은 첫 항목의 첫 고칠 것 자리의 승격뿐).
 *  - [M2] 승격 줄 끝 '제자리' 꼬리: 확인한 진행이 패널 박에 남긴 실패 가운데 그 줄의 다른 꼬리가 말하지 않은 것을
 *    ' (이것만 고치면 {Fp}박 {실패}은/는 그대로 남음 — 그다음 고칠 것 참고)'(remainTailText — 여러 실패는 '·'로). 계산하지 않았으면 쓰지 않는다.
 *  - [M5] 인사 래치 '이미 신호' 지목(latchBlockerFix)은 표지 없는 '…빼거나 다른 작동기로'를 내지 않는다 — 빼도 래치가 거부되면 '그 연결을 빼도 {p}박 …
 *    연결이 거부됨(계산해 봄)', 예산 부족·계산 오류면 '(빼면 래치 연결이 받아들여지는지는 [다시 계산 한도를 넘어 ]확인하지 못함)'.
 * 13단계(UI 진단 2차 — M4·M6·M7):
 *  - [M4] 계산 처방의 인사 부위 변화 꼬리(bowChangeText — 엔진 bowChangeOf, 계산한 사실만): 편집이 있는 처방 줄(부작용 꼬리 side 를 쓰는 줄 — 교대·탑승·의심·
 *    역할 큐·다른 부위 줄)마다, 목표가 인사인 처방(J5 래치 지목·K5 래치 자리 뺏김)은 빼고. (a) '(그러면 인사가 {n}회가 됨 — 계산해 봄)'(이른 인사도 바뀌면
 *    '(그러면 인사 {n}회·이른 인사 {e}회가 됨 — 계산해 봄)'), (b) '(그러면 {b}박부터 머리 움직임이 달라짐 — 인사는 끝까지 진행해 확인)', 한도면
 *    '(인사에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)'(그 줄 부작용 한도 단서와 함께면 '(인사와 {N}박부터 다른 행동에 미치는 영향은 …)' 하나로).
 *    자리: 부작용 묶음(거부됨·대상이 없어 거부됨·새로 받아들여짐) 뒤, 한도 단서·잔여·동반 꼬리 앞(M2 승격 꼬리는 맨 끝). 계산 순서: 패널의 다른 꼬리를 모두
 *    계산한 뒤(resolveBow) 패널 표시 순서(승격 줄 → 항목 순, 항목 안은 첫 고칠 것 → 원인 → 나머지 고칠 것)로 남은 예산 + 인사 꼬리 몫 DIAG_BOW_BUDGET 에서.
 *    다른 줄·꼬리는 이 계산 앞에 끝나므로 바뀌지 않는다(말뭉치 1711패널 — 인사 꼬리를 걷어 내면 12단계·1차 줄과 같음).
 *  - [M7] L4 승격: 첫 항목의 계산된 처방이 모두 그 실패를 고치지 못함이 계산된 것(FixMeta.refutes — 의심 (3) 갈래 걸쇠 유지 지목의 '이것만으로는 F박 의심이
 *    한도 밑으로 내려가지 않음 — 계산해 봄')이면 '계산된 처방 있음'으로 치지 않고, 패널 박에 첫 항목의 실패가 남지 않음까지 계산으로 확인된 처방(엔진 확인이
 *    끝까지 간 것의 remain, 또는 승격 확인 몫의 판정 진행)만 첫 고칠 것으로 올린다(promoPick strict — 그 줄은 그다음 고칠 것으로 남음). R145·MM4945.
 *    승격 확인 몫 P = 36(MM4945 의 34박 확인까지).
 * 14단계(UI 진단 1차 — N1·N5·N6):
 *  - [N1 a] 인사 래치 연결이 '이미 신호'(ACTUATOR_ALREADY_LINKED)로 거부됐고 래치 연결 자신의 값이 인사 규칙과 맞지 않으면(latchRuleCandidates — 동력원은
 *    커튼콜 박을 가진 기계식 큐(R-6.3), 작동기는 두 박 인사 bow2·머리 창에 닿는 장치(R-6.4·R-8.1)) 래치 행동이 원인 후보다. 맞지 않는 칸만 규칙 값으로 바꾼
 *    계획을 K5 와 같은 구조 진행(latchProbe — 래치 받아들여짐·원래 교대 보존)으로 확인해 확인된 것만 첫 고칠 것으로(latchValueFix):
 *    '{p}박 {래치} 연결 동력원을 {큐}로·작동기를 {장치}로 바꾸기(지금 … — 거부됨: …) — 그러면 {p}박 {래치} 연결이 받아들여짐(다시 계산해 확인)' [p박·그 배우]
 *    + 부작용 꼬리(인사 꼬리 없음 — 목표가 인사). 시험하지 못하면 '… (래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함)' 한 줄,
 *    반증되면 J5 앞선 연결 지목 뒤에 계산 사실 '…바꿔도 {p}박 … 거부됨(계산해 봄) ({b}박 {배우}의 {도구} 연결이 {장치}에 이미 신호를 걸었음)' 줄.
 *    Y187·YY68·BB10(13단계 검토관 — QA O-72): 따르면 끝까지 성공(인사 1·이른 0).
 *  - [N1 b] J5 '빼면 교대를 잃음' 갈래는 명령 없는 사실 단서 '— 그 연결을 빼면 {p}박 {래치} 연결은 받아들여지지만 {H}박 {부위} 교대를 잃음(계산해 봄)'
 *    (13단계 '그 연결을 다른 작동기로 옮기기(…)'는 계산하지 않은 명령이라 없앰 — M5·L8 b 와 같은 원칙).
 *  - [N6] M5 '그 연결을 빼도 {p}박 … 거부됨(계산해 봄)'에 같은 진행이 계산한 다시 막는 연결을 꼬리로
 *    ' (빼면 {b'}박 {배우}의 {도구} 연결이 새로 받아들여져 {작동기}를 다시 막음)'(M5_PLAN — 8박 둘째 꼬리 못).
 *  - [N5] 승격 확인 몫 P 의 후보 순서 효과는 측정만(아홉 말뭉치 + 따라하기 단계 2890패널 — P 무제한과 줄 차이 0, 확인 진행은 패널마다 많아야 1회·최대 34박).
 *  J5·K5·N1 의 구조 진행은 latchProbe 하나로 같은 예산 회계(가중 1/32 × (T − 시작 박 + 1) — 패널 본 예산 안)를 쓴다.
 * 14단계(UI 진단 2차 — N2, 엔진 14단계 blameHandoverPair·blameLatchPair 를 문구로):
 *  - [N2] 두 편집 묶음: 패널 첫 고칠 것이 본 계산·L4 승격 뒤에도 계산 처방이 아니면(첫 항목에 계산된 처방 줄 없음 — 일반 문구·I-g 힌트·단서, 승격할 단일 편집도 없음)
 *    본 예산·P·W 와 따로 세는 묶음 몫 DIAG_PAIR_BUDGET(Q)로, 본 계산이 살핀 교대 실패 가운데 단일 편집 지목이 없는 것(패널 항목 순·살핀 순 — 막차 놓침 배우 자신의
 *    역할 → 다른 부위 줄의 교대 실패)마다 엔진 묶음 탐색(본 계산의 blameHandover 결과를 그대로 넘김)을, 없으면 첫 항목의 '이미 신호' 인사 래치에 막는 연결 둘 묶음을
 *    찾아 처음 확인된 것을 첫 항목의 첫 고칠 것 자리에 넣는다(pairStage — 본 계산 줄은 하나도 바뀌지 않고, 일반 문구는 그다음 고칠 것으로 남음):
 *    '{부위} {T}박(●) 교대 실패 — 두 곳을 함께 고치기: {편집1} · {편집2} — 그러면 {T}박 {부위} 교대 성공(다시 계산해 확인)' + 부작용·인사·잔여·동반 꼬리
 *    (+ 첫 항목 자신의 교대가 아니면 L4 승격과 같은 잣대 · M2 '제자리' 꼬리), '{p}박 {래치} 연결 거부 — 두 곳을 함께 고치기: … · … — 그러면 {p}박 {래치} 연결이
 *    받아들여짐(다시 계산해 확인)' + 부작용 꼬리. 편집 글은 단일 교대 편집 문체 그대로(handoverEditStepText). 버튼 = 박 순 첫 편집, 배우가 다르면 둘째 편집을
 *    J6 '함께 고칠 것(…와 함께) — {배우}: {편집2}' 줄로(같은 배우면 줄 없음). 순서의 원리: 단일 편집 계산 처방(본 계산 → L4 승격)이 먼저 — 묶음은 그 공간이 빈 뒤의
 *    다음 단계(엔진 후보 순서 '하기 쉬운 단일 실수 먼저'와 같음)라 본 계산·승격 결과는 그대로다. 캐시 키에 Q. 고정물 WW0·WW5·WW13·WW16·YY42 3단계·T19 2단계·
 *    Y33·Y250 2단계·M5_PLAN — 따르면 끝까지 성공(인사 1·이른 0).
 * 15단계(UI 진단 1차 — V2·V3·V7):
 *  - [V2] J5 받아들여지는 갈래는 계산한 편집만 명령으로 '…그 연결을 빼기(그러면 {p}박 {래치} 연결이 받아들여짐 — 다시 계산해 확인)' — 계산 처방(computed·safe = false,
 *    N1 a 와 같음: 부작용 꼬리는 래치 연결 자신을 빼고, 인사 꼬리 없음, 승격하지 않음). 예산 부족·계산 오류는 명령 없는 단서 '— 그 연결을 빼면 {p}박 {래치} 연결이
 *    받아들여지는지는 [다시 계산 한도를 넘어 ]확인하지 못함'. 14단계까지의 '…빼거나 다른 작동기로'의 '다른 작동기로'는 계산하지 않은 명령이라 어느 갈래에도 없다(QA O-81).
 *    래치 값이 인사 규칙과 맞지 않으면(latchRuleCandidates) '빼기'는 래치를 받아들여지게만 해 인사 실패를 고치지 못함이 규칙으로 정해지므로 FixMeta.refutes(묶음 단계가 돈다).
 *  - [V3] 인사 래치 연결 예약이 있으면 거부 사유와 무관하게(받아들여졌는데 인사가 틀린 것도) 래치 연결 자신의 값·박을 원리로 고친다(latchRepairFix — '이미 신호'는 14단계 N1 a
 *    그대로): 후보(latchRepairCands — 규칙 값 바꾸기(같은 박) → 같은 배우의 가까운 빈 박으로 옮기기(거리 순·앞 박 먼저), 엔진 validateAction 합법성 검사를 통과한 것만,
 *    상한 LATCH_REPAIR_TRIES)를 latchProbe(래치 받아들여짐·원래 교대 보존)로 확인, 받아들여진 래치는 엔진 bowChangeOf 정확 계산으로 인사 1회·이른 0회까지 확인한 것만
 *    처방 — '{p}박 {래치} 연결 … 바꾸기(지금 … — 거부됨: …) — 그러면 {p}박 {래치} 연결이 받아들여짐(다시 계산해 확인)' · '{p}박 {래치} 연결을 {q}박으로 옮기기(지금 {p}박에서는
 *    거부됨: …) — 그러면 {q}박 …' · '… 바꾸기(지금 …) — 그러면 인사 1회·이른 인사 0회가 됨(다시 계산해 확인)' [박·그 배우 — 옮기기면 새 박]. 확인되지 않으면 계산한 사실·단서만.
 *    값 바꾸기가 '이미 신호'로 반증되고 막은 계획 연결을 찾았으면 묶음 단계 (2′)가 '막는 연결 빼기 + 래치 값 바꾸기'를 묶음 몫으로 같은 잣대로 확인(latchPairStage).
 *    일반 문구 '…‘설치 → 인사 래치’를 커튼콜 큐·머리 경첩에 연결'은 래치 연결 예약이 아예 없을 때만.
 *  - [V7] '이미 신호' 래치에서 N1 래치 값 바꾸기가 반증됐는데 J5 가 앞선 계획 연결을 못 찾으면(사전 신호) 반증 사실 줄을 첫 고칠 것 자리에 남긴다(일반 문구 없음).
 * 15단계(UI 진단 2차 — V1 Q·V4·V5·V6):
 *  - [V1] 묶음 몫 Q 는 엔진 묶음 눈금(PAIR_COST — 가중 박 × 3/2 + 진전 편집·보존 검사 고정분)으로 센다. 묶음 단계 (2′)(latchPairStage)의 진행도 같은 눈금(pairScaled).
 *    Q 값은 L7 (c) (1)(Node 패널 3회 최솟값의 최대 ≤ 200ms)을 지키는 범위에서 고정물이 가장 많이 풀리는 값으로 다시 골랐다(DIAG_PAIR_BUDGET 설명).
 *  - [V4] 교대 실패 원인 줄 끝에 엔진 계산 사실(HandoverBlame.windowDevices·missingBench — 예산 없음)을 ' · {부위} 창 안에 설치된 장치 없음({배우} 작업대의 {장치} 설치 예약 없음)'
 *    으로(windowFactText — 처방 아님). 엔진 후보 무리 (7) 'bench'(설치 넣기)의 묶음은 N2 틀 그대로 J2 '넣기' 문체 '{b}박에 {배우}가 {장치}를 {칸}에 설치(그 박 빈 칸에 넣기)'.
 *  - [V5] G7 단서(한도 '확인하지 못함'·'하나만 바꿔서는 …')가 붙은 D2 힌트가 '{b}박 정지·옮기기·조정을 빼거나 …'로 빼기 편집을 짚으면 그 빼기가 원래 성공하던 교대를 지키는지
 *    확인한다 — 엔진 반사실이 그 항목을 빼 본 결과(후보 breaks)가 있으면 그것, 없으면 판정 없는 진행(handoverKeepProbe — 가중 1/32 × 박, 본 계산 줄의 다른 꼬리·인사 꼬리를
 *    모두 계산한 뒤 남은 본 예산에서). 잃으면 '빼거나' 명령 대신 명령 없는 사실 단서 '…을 빼면 {H}박 {부위} 교대를 잃음(계산해 봄)'(같은 결과인 '그 전 값'·'원래 자리로
 *    되돌리기' 갈래도 내지 않고 '바퀴 (주기·)위상을 다시 맞추기' 갈래는 G7 단서와 함께 그대로). 지키거나 확인하지 못하면 지금 힌트 그대로.
 *  - [V6] 줄 표시 순서(a11y diagDisplayOrder): 첫 고칠 것 바로 뒤에 이어진 '함께 고칠 것' 줄(배우가 다른 둘째 편집)은 첫 고칠 것 바로 다음(원인들 앞 — play.ts·인사 꼬리 순서 같음).
 * 15단계 보완(처방 따라하기 검증 결함 1·2·3):
 *  - [결함 3·1] 엔진 합류 검사(origSame)가 mechDiffers 로 먼저 걸러 상태 직렬화를 줄였다(결과 같음 — 열 말뭉치·최악 계획 2177패널 줄 같음). 그 여유로 묶음 몫 Q 를 96 으로
 *    (14단계에 찾던 묶음 다섯 — OO37·W2_30·O2_48·T3_40·D_2 2단계 — 과 O2_4 를 되찾음, DIAG_PAIR_BUDGET 설명).
 *  - [결함 2] 되살리기 묶음(pairStage (1′)): V5 가 '빼면 {H}박 {부위} 교대를 잃음'을 계산한 빼기(엔진 반사실 breaks 또는 handoverKeepProbe — Tails.lose 가 적음)마다 엔진
 *    blameRestorePair(묶음 몫 Q)로 그 교대를 되살리는 편집 하나를 찾아, 합친 편집이 패널 박까지 실패를 남기지 않음(잔여 없음 — 확인이 끝까지 감)이 확인된 것만
 *    '{역할} 장치는 … — 두 곳을 함께 고치기: {편집1} · {편집2} — 그러면 {H}박 {부위} 교대 성공 · {Fp}박까지 실패 없음(다시 계산해 확인)'(N2 틀 · 부작용·인사 꼬리)을
 *    첫 고칠 것으로(V5 사실 단서는 그다음 고칠 것). 찾지 못하면 V5 사실 단서 그대로(W2_2 2단계 — 33박 조정 빼기 + 4박 쌍못 바퀴를 턱 바퀴로).
 * 독립 검수 RV3(15단계 75cbe48 외부 검수 — 인사 원인 오진): 인사 실패(BOW) 항목은 인사 래치의 유무(계획 사실)와 판정된 인사(엔진 기록)를 서로 다른 원인 줄로 말한다.
 *  - 래치 줄: 예약이 없으면 '인사 래치 연결 예약이 없음 — {커튼콜}박 커튼콜에 머리 경첩은 {b}박 {배우}의 {도구} 연결로 {동력원} 신호를 받음'(구조 진행 signalLinkOf —
 *    신호가 없으면 '…에 걸린 신호가 없음', 사전 연결이면 '처음부터 걸린 {도구}로 …'), 거부면 15단계 그대로 '{p}박 … 연결이 거부됨 — {사유}', 받아들여졌으면 없음.
 *  - 판정 관측 줄(bowJudgedLine): 창 안 인사 수·박, 이른 인사 수·첫 시작 박, 창 밖·끝나지 않은 인사, 커튼콜 박 네 세부 자세의 머리 분류 — 판정 보고서로 다시 쌓은
 *    인사 누적(replayBowTrack)을 엔진 bowCounts 로 나눈 값이라 outcome.bowCount·earlyBows 와 같다. '{커튼콜}박 커튼콜에 머리가 숙여지지 않음'은 그 박 네 세부 자세에
 *    숙임(B)이 없을 때만(15단계는 래치 예약이 없으면 늘 이 말을 붙여, 다른 신호로 인사가 난 계획(검수 bow.mjs — 105박 X·X·B·B)에서 관측과 어긋남).
 *    받아들여진 래치의 엔진 메시지 줄('…인사 판정 실패: …' — 헤더와 같은 말)은 이 줄로 바뀐다. 처방 줄(J5·K5·N1·V3·일반 문구)은 그대로다.
 * 재검수 RV8(1864b0b 외부 재검수 — 연결과 신호 수신 혼동): 래치 줄의 '…연결로 {동력원} 신호를 받음'은 엔진이 커튼콜 박에 그 연결을 실제로 발화·구동했을 때만
 *  (bowSignalFlow — 엔진 resolveBeat 의 그 박 fired·camDriven). 연결은 있는데 신호가 오지 않으면 '…연결로 {동력원}에 이어져 있지만 {바퀴}가 {s}박 {배우}의 정지로
 *  멈춰 있어 신호가 오지 않음'(멈춘 바퀴) · '…가동되지 않아 …'(한 번도 가동 안 됨) · '…이어져 있고 {바퀴}는 가동 중이지만 {C}박에는 {도구}가 발화하지 않아 …'(못 자리·
 *  캠 주기) · 계산할 수 없으면 '…에 이어져 있음'까지만. 검수 stopped-signal.mjs(B + 9박 맏이 쌍못 턱 바퀴→머리 경첩 + 12박 맏이 턱 바퀴 정지)는 15단계·RV3 가
 *  '…턱 바퀴 신호를 받음'(105박 바퀴 멈춤·이벤트 0·머리 N·N·N·N). 판정 관측 줄·처방 줄(K5 '…이미 신호를 걸어 …' — R-5.5 연결 사실)은 그대로다.
 */
import {
  actionsForBeat,
  attachTargets,
  blameHandover,
  blameHandoverPair,
  blameLatchPair,
  blameRestorePair,
  blameRoleCue,
  blameSuspicion,
  BLAME_BUDGET_WEIGHTS,
  PAIR_COST,
  createBlameBudget,
  cellLabel,
  clockLabel,
  describeAction,
  devicesInWindow,
  deviceWindowCells,
  isRequiredBeat,
  josa,
  linkedActuators,
  probeRelink,
  rejectMessage,
  requiredBeats,
  sceneAt,
  holdIoU,
  castersMask,
  CUE_IOU_MIN,
  EXPOSURE_MAX,
  setAction,
  signalLinkOf,
  stepBeat,
  validateAction,
  type BlameBudget,
  type BlameCandidate,
  type BlameOptions,
  type BlameResidual,
  type BlameResult,
  type BlameStepCandidate,
  type CoFailure,
  type EditCheck,
  type EditReject,
  type HandoverBlame,
  type HandoverCandidate,
  type HandoverChange,
  type HandoverPair,
  type HandoverResidual,
  type PhaseFixAt,
  type SuspicionBlame,
  type SuspicionOptions,
  probeWheelStart,
  probeExitMove,
  coFixHolds,
  handoverCoFix,
  wheelStartCoFix,
  exitMoveCoFix,
  roleCueCoFix,
  suspicionCoFix,
  type CoFix,
  type ExitMoveFix,
  type ExitMoveProbe,
  type NewReject,
  type NewAccept,
  type PlanEditSpec,
  applyPlanEdit,
  tailFacts,
  bowChangeOf,
  bowCounts,
  type BowScan,
  type TailFacts,
  type RoleBeat,
  type SuspicionCandidate,
  type WheelStartProbe,
  type WheelStartReject,
} from '../core';
import type { Action, ActorId, BeatReport, BowTrack, CueCheck, FailRecord, LevelData, Plan, PlanIssue, RoleId, SimResult, ToolId } from '../core/types';
// 독립 검수 RV3: 판정 보고서로 인사 누적을 다시 쌓는 엔진 도우미(engine stepBeat 인사 분류열과 같은 규칙 — core.rules8 이 판정 진행 states 와 대조)
import { replayBowTrack } from '../core/blame';
// 재검수 RV8: 커튼콜 박에 인사 장치 연결이 실제로 신호를 주는지 — 엔진 박 풀이(R-6.2·R-6.3 신호 계산, 판정 경로 그대로)의 그 박 발화·캠 구동
import { resolveBeat } from '../core/resolve';
import { failLabel } from './labels';
import { diagDisplayOrder } from './a11y';

export interface DiagLine {
  text: string;
  beat: number | null;
  actorId: ActorId | null;
  kind: 'cause' | 'fix';
}

/** 끝의 괄호 묶음('빨래집게(2레일·1열)')을 뺀 낱말로 조사를 고른다 — '빨래집게(2레일·1열)는' */
export function josaParen(word: string, kind: Parameters<typeof josa>[1]): string {
  let base = word;
  while (base.endsWith(')')) {
    let depth = 0;
    let i = base.length - 1;
    for (; i >= 0; i--) {
      if (base[i] === ')') depth++;
      else if (base[i] === '(' && --depth === 0) break;
    }
    if (i <= 0) break;
    base = base.slice(0, i);
  }
  return word + josa(base, kind).slice(base.length);
}

function fix2(x: number): string {
  return (Math.round(x * 100) / 100).toFixed(2);
}

function nameOf(level: LevelData, id: ActorId | null | undefined): string {
  return (id && level.actors.find((a) => a.id === id)?.name) || '배우';
}

function isExitMove(a: { type: string; path?: unknown[] }): boolean {
  if (a.type !== 'move' || !Array.isArray(a.path) || !a.path.length) return false;
  const last = a.path[a.path.length - 1] as { exit?: string };
  return typeof last?.exit === 'string';
}

/** 그 배우의 교대 시도(판정 보고서가 있으면 그것, 없으면 구조 시뮬레이션) */
function handoverAttempts(actorId: ActorId, reports: readonly BeatReport[], struct: SimResult) {
  const out: Array<{ beat: number; ok: boolean; dev: number; devs: number[]; role: number; reason?: string }> = [];
  const seen = new Set<number>();
  for (const src of [reports, struct.reports]) {
    for (const r of src) {
      if (!r || seen.has(r.beat)) continue;
      for (const ho of r.handovers) {
        if (ho.actorId !== actorId) continue;
        seen.add(r.beat);
        out.push({
          beat: r.beat,
          ok: ho.ok,
          dev: ho.deviceIoU.length ? Math.min(...ho.deviceIoU) : 0,
          devs: [...ho.deviceIoU],
          role: ho.roleIoU.length ? Math.min(...ho.roleIoU) : 0,
          reason: ho.reason,
        });
      }
    }
  }
  return out.sort((a, b) => a.beat - b.beat);
}

/**
 * R-5.10(STILL_BOUND): 역할 소품을 쥔 배우가 exitBeat 에 퇴장하려 할 때 먼저 교대할 필수 박.
 * fromBeat 이후 exitBeat 전의 마지막 필수 박, 없으면 exitBeat 이후 첫 필수 박(그 뒤에 퇴장).
 */
export function handoverBeatFor(level: LevelData, roleId: RoleId, exitBeat: number, fromBeat = 1): number | null {
  const before = requiredBeats(level, roleId, Math.max(1, fromBeat), exitBeat - 1);
  if (before.length) return before[before.length - 1]!;
  return requiredBeats(level, roleId, Math.max(1, fromBeat, exitBeat), level.totalBeats)[0] ?? null;
}

/** STILL_BOUND 짧은 안내: "역할을 쥔 채 퇴장 불가 — 먼저 8박(●)에 교대" */
export function stillBoundText(level: LevelData, roleId: RoleId | null, exitBeat: number, fromBeat = 1): { text: string; beat: number | null } {
  const role = roleId ? level.roles.find((r) => r.id === roleId) : undefined;
  const nb = role ? handoverBeatFor(level, role.id, exitBeat, fromBeat) : null;
  const rn = role?.name ?? '역할';
  if (nb === null) return { text: `${rn} 역할을 쥔 채 퇴장 불가 — 먼저 교대`, beat: null };
  return {
    text: nb < exitBeat ? `${rn} 역할을 쥔 채 퇴장 불가 — 먼저 ${nb}박(●)에 교대` : `${rn} 역할을 쥔 채 퇴장 불가 — ${nb}박(●)에 교대한 뒤 퇴장`,
    beat: nb,
  };
}

/** 부위 큐 표시용: 필수 큐는 '턱 큐', 걸쇠 유지 검사(R-7.4b)는 '턱 제자리' */
export function cueLabel(level: LevelData, cc: CueCheck): string {
  const rn = level.roles.find((r) => r.id === cc.roleId)?.name ?? cc.roleId;
  return cc.kind === 'hold' ? `${rn} 제자리` : `${rn} 큐`;
}

/** 가장 나쁜 서브포즈 q: 'hold' 는 ious 인덱스 = q, 'required' 는 지정 서브포즈 순 */
export function worstCueSubpose(level: LevelData, cc: CueCheck): { q: number; iou: number } | null {
  if (!cc.ious.length) return null;
  let k = 0;
  cc.ious.forEach((v, i) => {
    if (v < cc.ious[k]!) k = i;
  });
  if (cc.kind === 'hold') return { q: k, iou: cc.ious[k]! };
  const role = level.roles.find((r) => r.id === cc.roleId);
  const q = role?.designatedSubposes[k];
  return q === undefined ? null : { q, iou: cc.ious[k]! };
}

/**
 * 교대 실패 사유(HandoverCheck.reason)의 장치 안내 꼬리(엔진 stuckDeviceHint, R-12.6) 읽기:
 *   " · 턱 창 안 장치: 가동 중인 빨래집게(2레일·1열), 바퀴가 멈춘 …(…), 연결 안 된 …(…)(장치로 치지 않음) — 바퀴 주기·위상·장치 자리 확인 / 바퀴 가동(다음 박부터 효력) / 못·캠 연결"
 * 항목 순서는 가동 중 → 바퀴가 멈춤 → 연결 안 됨. 엔진은 가동 중인 장치가 있으면 연결 안 된 예비 장치를 넣지 않는다 —
 * 단 교대의 장치 IoU 가 모든 지정 서브포즈에서 0.05 미만이면(연결된 장치가 목표와 거의 안 겹침, 6단계 D1) c 뒤에 a 도 붙인다. 꼬리가 없으면 null.
 */
export function handoverDeviceHint(reason: string | undefined): { part: string; running: string[]; unlinked: string[]; stopped: string[] } | null {
  if (!reason) return null;
  const m = / · (\S+) 창 안 장치: (.+?) — [^—]+$/.exec(reason);
  if (!m) return null;
  const running: string[] = [];
  const unlinked: string[] = [];
  const stopped: string[] = [];
  for (const it of m[2]!.split(', ')) {
    const u = /^연결 안 된 (.+?)\(장치로 치지 않음\)$/.exec(it);
    if (u) unlinked.push(u[1]!);
    else if (it.startsWith('바퀴가 멈춘 ')) stopped.push(it.slice('바퀴가 멈춘 '.length));
    else if (it.startsWith('가동 중인 ')) running.push(it.slice('가동 중인 '.length));
  }
  if (!running.length && !unlinked.length && !stopped.length) return null;
  return { part: m[1]!, running, unlinked, stopped };
}

/** 교대 실패 안내 전용(엔진 HINT_DEVICE_IOU_NEAR_ZERO 와 같은 값): 연결 장치 IoU 가 모든 지정 서브포즈에서 이보다 작으면 '거의 안 겹침'(D1) */
export const NEAR_ZERO_DEVICE_IOU = 0.05;

/**
 * 꼬리에 가동 중(c)과 연결 안 됨(a)이 함께 있는가 = 연결된 장치가 목표와 거의 안 겹쳐 엔진이 a 를 붙인 경우(D1, O-9 반례 T1).
 * deviceIoU(교대의 지정 서브포즈별 장치 IoU)가 주어지면 그 값으로도 확인한다 — 하나라도 0.05 이상이면 a 는 원인이 아니다(O-9 원칙).
 */
export function nearZeroLink(
  hint: { running: string[]; unlinked: string[] } | null,
  deviceIoU?: readonly number[],
): boolean {
  if (!hint || !hint.running.length || !hint.unlinked.length) return false;
  return !deviceIoU || !deviceIoU.length || deviceIoU.every((x) => !(x >= NEAR_ZERO_DEVICE_IOU));
}

/**
 * 못·캠을 연결 안 된 장치로 옮겨 걸었다고 계산해 본 결과(E2, 엔진 probeRelink):
 * ok = 그 장치로 교대가 성공함(tools = 성공한 장치 표시 이름 — 없으면 꼬리의 연결 안 된 장치 전부), false = 옮겨 걸어도 교대 실패(ious = 그때 장치 IoU).
 * 8단계 G4(ok = false 일 때만): phaseFix = 위상 처방(tool = 그 장치 표시 이름, wheelName = 바퀴 이름),
 * anySubposeOk = 원래 위상에서 지정 자세 하나라도 장치 IoU ≥ 0.80(subposeTool = 그 장치) — '자리는 맞지만 박자가 맞지 않음'.
 * 9단계 [H4]: phaseFix 는 실제 계획 편집으로 확인된 것만(엔진 probeRelink.phaseFixAt — 옮겨 걸기와 함께 그 조정 편집을 넣은 계획을 다시 계산해 교대 성공).
 * at = 그 편집: 'change' = at.beat 박 at.actor 의 기존 조정 값을 주기·위상으로 바꾸기(now = 지금 값), 'insert' = at.beat 박 빈 칸에 at.actor 가 조정 넣기.
 * at 이 없으면(직접 호출한 옛 형식) '바퀴 위상을 p로 조정(교대 전 빈 박)'. handoverBeat·roleName 이 있으면 '— 그러면 {H}박 {부위} 교대 성공(다시 계산해 확인)'.
 */
export interface RelinkVerdict {
  ok: boolean;
  ious: readonly number[];
  tools?: readonly string[];
  phaseFix?: {
    tool: string;
    wheelName: string;
    period: number;
    phase: number;
    at?: { beat: number; actor: string; actorId?: ActorId; kind: 'change' | 'insert'; now?: { period: number; phase: number } | null };
    handoverBeat?: number;
    roleName?: string;
    /** 10단계 [J3·J4]: 그 편집(phaseFixCheck)의 잔여·같은 박 동반 실패 꼬리 문구 */
    tail?: string;
    /** 11단계 [K3·K7]: 그 편집 전체(RelinkProbe.phaseFixEdit)와 확인(phaseFixCheck) — 꼬리(동반 처방 유효성·새 거부)를 패널 단계에서 만든다 */
    edit?: PlanEditSpec | null;
    check?: EditCheck | null;
  } | null;
  /** 11단계 [K3]: ok 일 때 옮겨 걸어 교대가 성공한 작동기 id(tools 와 같은 순서 — 동반 처방 CoFix 의 편집) */
  okIds?: readonly string[];
  anySubposeOk?: boolean;
  subposeTool?: string;
  /**
   * 10단계 [J1]: 옮겨 걸기 + 위상 편집으로 (i) 교대는 성공하지만 (ii)~(iv) 에 걸려 버린 첫 편집(probeRelink.phaseFixRejected — 단서, 처방 아님).
   * why = 걸린 이유 문구('39박 날개 교대를 잃음' 등). phaseFix 가 있으면 쓰지 않는다.
   */
  phaseRejected?: (NonNullable<RelinkVerdict['phaseFix']> & { why: string }) | null;
}

/** [H4] 위상 처방 편집 문구: '{b}박 조정을 주기 P·위상 p로 바꾸기(지금 주기 P·위상 q)' / '{b}박에 {배우}가 {바퀴}를 주기 P·위상 p로 조정(그 박 빈 칸에 넣기)' */
export function phaseEditText(pf: NonNullable<RelinkVerdict['phaseFix']>): string {
  const at = pf.at;
  if (!at) return `${pf.wheelName} 위상을 ${josa(String(pf.phase), '(으)로')} 조정(교대 전 빈 박)`;
  if (at.kind === 'insert')
    return `${at.beat}박에 ${josa(at.actor, '이/가')} ${josa(pf.wheelName, '을/를')} 주기 ${pf.period}·위상 ${josa(String(pf.phase), '(으)로')} 조정(그 박 빈 칸에 넣기)`;
  return `${at.beat}박 조정을 주기 ${pf.period}·위상 ${josa(String(pf.phase), '(으)로')} 바꾸기${at.now ? `(지금 주기 ${at.now.period}·위상 ${at.now.phase})` : ''}`;
}

/** 10단계 [J1] 위상 편집 조건절(단서용): '{b}박 조정을 주기 P·위상 p로 바꾸면' / '{b}박에 {배우}가 {바퀴}를 주기 P·위상 p로 조정해 넣으면' */
export function phaseEditClause(pf: NonNullable<RelinkVerdict['phaseFix']>): string {
  const at = pf.at;
  if (!at) return `${pf.wheelName} 위상을 ${josa(String(pf.phase), '(으)로')} 조정하면`;
  if (at.kind === 'insert') return `${at.beat}박에 ${josa(at.actor, '이/가')} ${josa(pf.wheelName, '을/를')} 주기 ${pf.period}·위상 ${josa(String(pf.phase), '(으)로')} 조정해 넣으면`;
  return `${at.beat}박 조정을 주기 ${pf.period}·위상 ${josa(String(pf.phase), '(으)로')} 바꾸면`;
}

/**
 * 10단계 [J1]: 편집이 '고쳐짐'이 아닌 까닭(엔진 EditReject·후보의 breaks·failure·raised — 계산 사실):
 *  breaks '{H}박 {부위} 교대를 잃음' · failure '{b}박 {실패}이 새로 생김' · raised '{b}박 의심이 {원래}에서 {반사실}로 늘어 한도에 닿음'. 이유가 없으면 ''.
 * 12단계 [L2] (b): breaks.origOk = false(원래 실패하던 대기 교대의 장치·바퀴 박자를 건드리고도 그 박 이하에서 성립시키지 못함 — 잃은 것이 아님)면
 *  '{H}박 {부위} 교대를 고칠 길이 막힘'(예: '…하면 8박 교대는 되지만 19박 꼬리 교대를 고칠 길이 막힘(계산해 봄)'). origOk 가 없으면(옛 값) '잃음'.
 */
export function editRejectText(level: LevelData, r: Pick<EditReject, 'breaks' | 'failure' | 'raised'>): string {
  // 12단계 [L2] (b): 원래 실패하던 대기 교대(origOk = false — 그 교대의 장치·바퀴 박자를 건드리고도 성립시키지 못함)는 '잃음'이 아니라 계산한 사실대로
  if (r.breaks) {
    const rn = level.roles.find((x) => x.id === r.breaks!.roleId)?.name ?? r.breaks.roleId;
    return r.breaks.origOk === false ? `${r.breaks.beat}박 ${rn} 교대를 고칠 길이 막힘` : `${r.breaks.beat}박 ${rn} 교대를 잃음`;
  }
  if (r.failure) return `${r.failure.beat}박 ${josa(failLabel(level, r.failure.reason), '이/가')} 새로 생김`;
  if (r.raised) return `${r.raised.beat}박 의심이 ${r.raised.orig}에서 ${josa(String(r.raised.suspicion), '(으)로')} 늘어 한도에 닿음`;
  return '';
}

/**
 * 10단계 [J4] 같은 박 동반 실패 꼬리: ' (같은 박(36박) 턱 퇴장 뒤 부위 큐 실패는 이 패널의 다른 항목 — 따로 고침)'.
 * 동반 실패 = 패널 실패 박에 원래 판정에도 있던 같은 사유·역할·배우의 실패(그 패널의 다른 항목) — 엔진 CoFailure. 없으면 ''.
 */
export function coFailureText(level: LevelData, cos: readonly CoFailure[]): string {
  if (!cos.length) return '';
  return ` (같은 박(${cos[0]!.beat}박) ${josa(coWhat(level, cos), '은/는')} 이 패널의 다른 항목 — 따로 고침)`;
}

/** 계산으로 확인된 교대 처방 꼬리 — ' — 그러면 8박 턱 교대 성공(다시 계산해 확인)' */
export function handoverOkTail(H: number, rn: string): string {
  return ` — 그러면 ${H}박 ${rn} 교대 성공(다시 계산해 확인)`;
}

/**
 * 8단계 보완(B2): 멈춘 바퀴 교대 처방을 계산으로 확인한 결과(엔진 probeWheelStart — 교대 전 빈 박에 '가동'을 넣어 교대를 다시 계산).
 *  - 'start'  : start 박에 그 배우가 가동하면 교대 성공(가장 늦은 박)
 *  - 'retune' : 가동만으로는 안 되고, retune 박 조정의 위상을 바꾸고 start 박에 가동하면 교대 성공
 *  - 'relink' : 그래도 안 되고, 멈춘 장치에 건 못·캠을 창 안의 연결 안 된 장치로 옮겨 걸고 start 박에 가동하면 교대 성공
 *  - 'none'   : 교대 전 박마다 가동(과 기존 조정 위상)을 넣어 봤지만 교대가 성립하지 않음
 *  - 'unknown': 계산하지 못함(장치·바퀴를 못 찾음·예산 초과)
 * 이름은 표시용(배우·바퀴 이름).
 */
export interface RestartVerdict {
  kind: 'start' | 'retune' | 'relink' | 'none' | 'unknown';
  handoverBeat: number;
  wheelName: string;
  start?: { beat: number; actor: string };
  retune?: { beat: number; actor: string; period: number; phase: number };
  /** 'relink': relink.beat 박 {signal}을 {device}(연결 안 된 장치 표시 이름)로 옮겨 걸고 start 박에 가동 */
  relink?: { beat: number; signal: string; device: string };
  /**
   * 10단계 [J1]('none'·'unknown'): (i) 교대는 성공했지만 (ii)~(iv) 에 걸려 버린 첫 시험(엔진 probeWheelStart.rejected[0]) — 단서(처방 아님).
   * why = 걸린 이유('39박 날개 교대를 잃음' 등).
   */
  rejected?: {
    kind: 'start' | 'retune' | 'relink';
    start: { beat: number; actor: string };
    retune?: { beat: number; period: number; phase: number };
    relink?: { beat: number; signal: string; device: string };
    why: string;
  } | null;
  /** 10단계 [J3·J4]: 고른 편집('start'·'retune'·'relink' — probeWheelStart.check)의 잔여·같은 박 동반 실패 꼬리 문구(11단계: 패널 단계에서 K3·K7 꼬리로 만듦) */
  tail?: string;
}

/** 10단계 [J1]: 버린 멈춘 바퀴 시험의 편집(조건절 앞부분) — '{b}박 조정을 주기 P·위상 p로 바꾸고 {s}박에 {배우}가 {바퀴} ‘가동’' */
function restartRejectEdit(rj: NonNullable<RestartVerdict['rejected']>, wheelName: string): string {
  const go = `${rj.start.beat}박에 ${josa(rj.start.actor, '이/가')} ${wheelName} ‘가동’`;
  if (rj.kind === 'retune' && rj.retune) return `${rj.retune.beat}박 조정을 주기 ${rj.retune.period}·위상 ${josa(String(rj.retune.phase), '(으)로')} 바꾸고 ${go}`;
  if (rj.kind === 'relink' && rj.relink) return `${rj.relink.beat}박 ${josa(rj.relink.signal, '을/를')} ${josaParen(rj.relink.device, '(으)로')} 옮겨 걸고 ${go}`;
  return go;
}

/** B2: 멈춘 바퀴 처방 문구(stopped = 꼬리의 '바퀴가 멈춘' 장치 표시 이름들) */
export function restartFixText(stopped: readonly string[], rv: RestartVerdict | null | undefined): string {
  const who = stopped.join('·');
  const H = rv?.handoverBeat;
  const tail = rv?.tail ?? '';
  if (rv?.kind === 'start' && rv.start)
    return `${who}의 바퀴가 멈춰 있음: ${rv.start.beat}박에 ${josa(rv.start.actor, '이/가')} ${rv.wheelName} ‘가동’(다음 박부터 효력 — 그러면 ${H}박 교대 성공, 다시 계산해 확인)${tail}`;
  if (rv?.kind === 'retune' && rv.retune && rv.start)
    return `${who}의 바퀴가 멈춰 있고 위상도 맞지 않음: ${rv.retune.beat}박 조정을 주기 ${rv.retune.period}·위상 ${josa(String(rv.retune.phase), '(으)로')} 바꾸고 ${rv.start.beat}박에 ${josa(rv.start.actor, '이/가')} ${rv.wheelName} ‘가동’(그러면 ${H}박 교대 성공 — 다시 계산해 확인)${tail}`;
  if (rv?.kind === 'relink' && rv.relink && rv.start)
    return `${who}의 바퀴가 멈춰 있고 연결된 장치도 목표와 맞지 않음: ${rv.relink.beat}박 ${josa(rv.relink.signal, '을/를')} ${josaParen(rv.relink.device, '(으)로')} 옮겨 걸고 ${rv.start.beat}박에 ${josa(rv.start.actor, '이/가')} ${rv.wheelName} ‘가동’(그러면 ${H}박 교대 성공 — 다시 계산해 확인)${tail}`;
  // 10단계 [J1]: (i) 교대는 성공하지만 (ii)~(iv) 에 걸려 버린 시험 — 계산 사실만 단서로(처방 아님 — '그러면 …'·'다시 계산해 확인'을 쓰지 않음)
  const rj = rv?.kind === 'none' || rv?.kind === 'unknown' ? rv.rejected ?? null : null;
  const CHECK = ': 바퀴 주기·위상(조정)과 장치 자리·연결을 함께 확인';
  if (rj && rv) {
    const clue = `${restartRejectEdit(rj, rv.wheelName)}하면${rj.kind === 'start' ? '(다음 박부터 효력)' : ''} ${H}박 교대는 되지만 ${rj.why}(계산해 봄)`;
    if (rv.kind === 'unknown') return `${who}의 바퀴가 멈춰 있음 — ${clue} — 다른 가동 박·위상은 계산 한도를 넘어 확인하지 못함${CHECK}`;
    if (rj.kind === 'start') return `${who}의 바퀴가 멈춰 있음 — ${clue}${CHECK}`;
    return `${who}의 바퀴가 멈춰 있음 — 그러나 교대 전 어느 빈 박에 가동해도(다음 박부터 효력) ${H}박 교대가 성립하지 않음(계산해 봄) — ${clue}${CHECK}`;
  }
  if (rv?.kind === 'none')
    return `${who}의 바퀴가 멈춰 있음 — 그러나 교대 전 어느 빈 박에 가동해도(다음 박부터 효력) ${H}박 교대가 성립하지 않음(계산해 봄)${CHECK}`;
  if (rv?.kind === 'unknown')
    return `${who}의 바퀴가 멈춰 있음: 교대 전 박에 바퀴 ‘가동’(다음 박부터 효력) (계산으로 확인하지 못함 — 가동 박에 따라 장치 자세의 홀짝이 달라짐)`;
  return `${who}의 바퀴가 멈춰 있음: 교대 전 박에 바퀴 ‘가동’(다음 박부터 효력)`;
}

/**
 * 교대 실패를 고칠 것(처방): 장치 안내 꼬리가 있으면 그에 맞게(가동 중 → 주기·위상·자리 / 멈춤 → 가동 / 연결 안 됨 → 연결),
 * 없으면 레일·위상·가동 점검. 가동 중인 장치가 있으면 연결 안 된 예비 장치는 원인이 아니므로 처방하지 않는다(O-9).
 * 예외(D1): 꼬리에 가동 중(c)과 연결 안 됨(a)이 함께 오면(연결된 장치가 목표와 거의 안 겹침) 맨 앞에 옮겨 걸기 처방을 두고
 * c 처방을 '또는'으로 잇는다. 옮겨 걸기 문구는 opts.relink(E2 — 다시 걸어 교대를 계산해 본 결과)로 정한다:
 *  - relink.ok = true  → '못·캠을 맞는 자리의 장치(연결 안 된 …)로 옮겨 걸기'(그 장치로 교대가 성공함이 계산으로 확인됨)
 *  - relink.ok = false, phaseFix 있음(8단계 G4) → '창 안의 연결 안 된 장치(…)는 자리는 맞음 — {b}박 {못·캠}을 그 장치로 옮겨 걸고
 *    {바퀴} 위상을 {p}로 조정(교대 전 빈 박)'(위상만 바꾼 가정으로 교대 성공이 계산으로 확인됨)
 *  - relink.ok = false, anySubposeOk(G4) → '창 안의 연결 안 된 장치(…)는 자리는 맞지만 박자가 맞지 않음 — {b}박 {못·캠}을 옮겨 걸고 바퀴 주기·위상 확인'
 *  - relink.ok = false, 그 밖 → '창 안의 연결 안 된 장치(…)도 지금 자리로는 맞지 않음(… 장치 IoU …) — 목표 윤곽과 겹치는 칸에 장치를 두고 못·캠 연결'
 *  - relink 없음(연결 예약을 못 찾아 계산 못 함) → 중립 '창 안의 연결 안 된 장치(…)로 옮겨 걸어 보기'
 * opts.link = 그 엉뚱한 연결 예약(박·도구 이름)을 알면 그 박을 짚는다.
 * 9단계 [H3]: opts.culprit = 계산으로 확인된 교대 편집(blameHandover culprit 문구 — '…바꾸기 — 그러면 {H}박 {부위} 교대 성공(다시 계산해 확인)').
 *  있으면 일반 문구(가동 중 c 의 '바퀴 주기·위상(조정)이나 장치 자리를 확인', 꼬리 없음의 '장치 레일·위상·가동을 확인', 멈춘 바퀴 none·unknown,
 *  신호 없는 장치 a)를 그것으로 바꾼다(D1 이면 옮겨 걸기 처방 뒤 '또는 …'). 없으면 일반 문구 끝에 opts.caveat(G7 단서 — 확인하지 못했음을 밝힘).
 *  opts.unlinkedText = a 갈래 문구(I-g — 실제 작업대 도구·바퀴·연결 예약 박을 넣은 것, 없으면 예전 문구).
 */
export function handoverFixText(
  reason: string | undefined,
  opts: {
    deviceIoU?: readonly number[];
    link?: { beat: number; tool: string } | null;
    relink?: RelinkVerdict | null;
    restart?: RestartVerdict | null;
    culprit?: string | null;
    caveat?: string;
    unlinkedText?: string | null;
  } = {},
): string {
  const hint = handoverDeviceHint(reason);
  if (!hint) return opts.culprit ?? `장치 레일(조명 쪽일수록 그림자가 큼)·위상·가동을 확인${opts.caveat ?? ''}`;
  const parts: string[] = [];
  const near = nearZeroLink(hint, opts.deviceIoU);
  if (near) {
    const NEAR = '연결된 장치가 목표와 거의 겹치지 않음: ';
    const all = hint.unlinked.join('·');
    const rl = opts.relink ?? null;
    const what = opts.link ? `${opts.link.beat}박 ${josa(opts.link.tool, '을/를')} ` : '못·캠을 ';
    if (rl && !rl.ok && rl.phaseFix) {
      // G4·H4: 자리는 맞고 박자(위상)만 틀림 — 옮겨 걸기와 함께 그 조정 편집을 넣은 계획으로 교대 성공이 계산으로 확인됨
      const pf = rl.phaseFix;
      const ok = pf.at && pf.handoverBeat && pf.roleName ? handoverOkTail(pf.handoverBeat, pf.roleName) : '';
      parts.push(`${NEAR}창 안의 연결 안 된 장치(${pf.tool})는 자리는 맞음 — ${what}그 장치로 옮겨 걸고 ${phaseEditText(pf)}${ok}${ok ? pf.tail ?? '' : ''}`);
    } else if (rl && !rl.ok && rl.phaseRejected) {
      // 10단계 J1: 자리는 맞지만(옮겨 걸고 위상을 바꾸면 그 교대는 성공) 그 위상 편집이 다른 교대를 잃거나 새 실패·의심 앞당김을 만듦 — 계산 사실만(처방 아님)
      const pr = rl.phaseRejected;
      const H = pr.handoverBeat ? `${pr.handoverBeat}박 ` : '';
      parts.push(`${NEAR}창 안의 연결 안 된 장치(${pr.tool})는 자리는 맞음 — 그러나 ${what}그 장치로 옮겨 걸고 ${phaseEditClause(pr)} ${H}교대는 되지만 ${pr.why}(계산해 봄)`);
    } else if (rl && !rl.ok && rl.anySubposeOk) {
      // G4: 지정 자세 하나는 맞음(자리는 맞음) — 어느 위상으로도 교대가 성립하진 않아 주기·위상을 확인하게 한다
      parts.push(`${NEAR}창 안의 연결 안 된 장치(${rl.subposeTool ?? all})는 자리는 맞지만 박자가 맞지 않음 — ${what}옮겨 걸고 바퀴 주기·위상 확인`);
    } else if (rl && !rl.ok) {
      // E2: 옮겨 걸어도 교대 실패 — '맞는 자리'라고 단정하지 않는다
      const low = rl.ious.length > 0 && Math.min(...rl.ious) < 0.8;
      const who = opts.link ? what : '';
      const ev = low ? `(${who}옮겨 걸어도 장치 IoU ${rl.ious.map(fix2).join('/')} < 0.80)` : `(${who}옮겨 걸어도 교대 실패)`;
      parts.push(`${NEAR}창 안의 연결 안 된 장치(${all})도 지금 자리로는 맞지 않음${ev} — 목표 윤곽과 겹치는 칸에 장치를 두고 못·캠 연결`);
    } else {
      // 조사는 괄호 앞 낱말('장치', 받침 없음)에 맞춘다
      const spare = rl ? `맞는 자리의 장치(연결 안 된 ${rl.tools?.length ? rl.tools.join('·') : all})로` : `창 안의 연결 안 된 장치(${all})로`;
      const verb = rl ? '옮겨 걸기' : '옮겨 걸어 보기';
      parts.push(
        opts.link
          ? `${NEAR}${opts.link.beat}박 ${opts.link.tool} 연결을 ${spare} ${verb}`
          : `${NEAR}못·캠을 ${spare} ${verb}(교대 전 빈 박(○)에 연결)`,
      );
    }
  }
  // H3: 계산으로 확인된 교대 편집이 있으면 일반 문구 대신 그것
  if (opts.culprit) {
    parts.push(`${near ? '또는 ' : ''}${opts.culprit}`);
    return parts.join(' / ');
  }
  if (hint.running.length)
    parts.push(`${near ? '또는 ' : ''}교대 전 박에 ${hint.running.join('·')}의 바퀴 주기·위상(조정)이나 장치 자리를 확인 — 목표 윤곽과 겹치게${opts.caveat ?? ''}`);
  // B2: 멈춘 바퀴 — 가동 박을 계산으로 확인한 결과(opts.restart)로 박·배우를 정한다. 확인 못 하면 단서를 붙인다(restartFixText)
  if (hint.stopped.length) parts.push(restartFixText(hint.stopped, opts.restart));
  // B2 'relink' 이면 연결 안 된 장치로 옮겨 거는 처방이 이미 앞에 있다
  if (hint.unlinked.length && !hint.running.length && opts.restart?.kind !== 'relink')
    parts.push(opts.unlinkedText ?? `${hint.part} 창 안 ${hint.unlinked.join('·')}에 신호가 없어 장치로 치지 않음: 교대 전 빈 박(○)에 못·캠으로 바퀴에 연결`);
  return parts.join(' / ');
}

/** 걸쇠 유지(hold) 실패의 까닭 말: moved=false(잠금 뒤에만) 는 '멈춘 채 틀린 자세', 그 밖(움직임·옛 기록)은 '빈 박에 움직임' */
export function holdWhy(cc: Pick<CueCheck, 'moved'>): string {
  return cc.moved === false ? '멈춘 채 틀린 자세' : '빈 박에 움직임';
}

/**
 * 이동·행동 미리보기 문장(엔진이 그 박을 진행할 때와 같은 판정 보고서): 경고(◉ 노출·△ 오차)를 맨 앞에 둔다 —
 * 휴대폰에서 판정 줄이 가로로 넘쳐도 경고가 보이는 칸 안에 남게(O-8·L-11). warn = 경고 부분('' = 없음), rest = 수치 부분.
 */
export function previewParts(
  level: LevelData,
  r: Pick<BeatReport, 'minIoU' | 'maxExposure' | 'exposureAdded' | 'errorAdded' | 'exposedActors' | 'cueChecks'>,
): { warn: string; rest: string } {
  const names = r.exposedActors.map((id) => level.actors.find((a) => a.id === id)?.name ?? id).join('·');
  const warn: string[] = [];
  if (r.exposureAdded) warn.push(`◉ +${r.exposureAdded} 노출 예상(${names})`);
  if (r.errorAdded) {
    const why = errorCauses(level, r).join(' · ');
    warn.push(`△ +${r.errorAdded} 오차 예상${why ? `(${why})` : ''}`);
  }
  return { warn: warn.join(' · '), rest: `윤곽 IoU 최소 ${fix2(r.minIoU)} · 노출 최대 ${Math.round(r.maxExposure * 100)}%` };
}

export function previewInfo(level: LevelData, r: Parameters<typeof previewParts>[1]): string {
  const { warn, rest } = previewParts(level, r);
  return warn ? `${warn} · ${rest}` : rest;
}

/**
 * 오차 +4 의 까닭(짧은 글): 걸쇠 유지 실패는 '턱 제자리 0.14: 빈 박에 움직임'(움직이지 않고 틀린 자세면 '…: 멈춘 채 틀린 자세'),
 * 필수 큐 실패는 '꼬리 큐 0.63', 윤곽은 '윤곽 IoU 0.88'. 판정 막대·타임라인·미니 타임라인·미리보기·실패 원인 줄이 같은 말을 쓴다.
 */
export function errorCauses(level: LevelData, rep: Pick<BeatReport, 'cueChecks' | 'minIoU'>): string[] {
  const out: string[] = [];
  for (const cc of rep.cueChecks) {
    if (cc.ok) continue;
    const min = cc.ious.length ? Math.min(...cc.ious) : 0;
    out.push(cc.kind === 'hold' ? `${cueLabel(level, cc)} ${fix2(min)}: ${holdWhy(cc)}` : `${cueLabel(level, cc)} ${fix2(min)}`);
  }
  if (rep.minIoU < 0.9) out.push(`윤곽 IoU ${fix2(rep.minIoU)}`);
  return out;
}

/**
 * 박 진행 알림 한 줄(스크린리더 polite 영역 하나, O-18): '3박 20:53:30 — ✓ 문제 없음 · 의심 0/30'.
 * 실패 > 오차(까닭) > 노출(누가) 순. failName = 실패 사유 이름(화면 라벨과 같게 호출 측이 준다).
 */
export function beatAnnouncement(
  level: LevelData,
  rep: Pick<BeatReport, 'beat' | 'failures' | 'errorAdded' | 'exposureAdded' | 'exposedActors' | 'suspicionAfter' | 'cueChecks' | 'minIoU'>,
  failName: (f: FailRecord) => string = (f) => f.reason,
): string {
  const parts: string[] = [];
  if (rep.failures.length) parts.push(`✕ 실패: ${rep.failures.map((f) => `${failName(f)}${f.actorId ? `(${nameOf(level, f.actorId)})` : ''}`).join(', ')}`);
  if (rep.errorAdded) {
    const why = errorCauses(level, rep).join(' · ');
    parts.push(`△ 오차 +4${why ? `(${why})` : ''}`);
  }
  if (rep.exposureAdded) parts.push(`◉ 노출 +10(${rep.exposedActors.map((a) => nameOf(level, a)).join('·')})`);
  if (!parts.length) parts.push('✓ 문제 없음');
  return `${rep.beat}박 ${clockLabel(level, rep.beat)} — ${parts.join(' · ')} · 의심 ${rep.suspicionAfter}/${level.suspicionLimit}`;
}

/** 그 역할 장치: 역할을 처음 맡은 배우가 만든 비고정 작동기(없으면 비고정 작동기 전부) */
function roleDevicePool(level: LevelData, roleId: RoleId, ctx: { struct: SimResult }, beat: number): Set<string> {
  const holder = level.actors.find((a) => a.roleId === roleId);
  const st = ctx.struct.states[Math.min(beat, ctx.struct.states.length - 1)];
  if (!st) return new Set();
  const acts = Object.values(st.actuators).filter((a) => !a.fixed);
  const mine = acts.filter((a) => holder && a.installedBy === holder.id);
  return new Set((mine.length ? mine : acts).map((a) => a.toolId));
}

/** 그 역할 장치(역할을 처음 맡은 배우가 만든 작동기)를 움직이는 바퀴와, 계획에서 그 바퀴를 조정·연결한 박 */
function roleDeviceWheels(level: LevelData, roleId: RoleId, ctx: { struct: SimResult; plan: Plan }, beat: number) {
  const st = ctx.struct.states[Math.min(beat, ctx.struct.states.length - 1)];
  if (!st) return [];
  const pool = roleDevicePool(level, roleId, ctx, beat);
  const out: Array<{ wheelId: string; name: string; period: number; phase: number; running: boolean; tune: { beat: number; actor: ActorId } | null; attach: { beat: number; actor: ActorId; tool: string } | null }> = [];
  for (const sg of Object.values(st.signals)) {
    if (!pool.has(sg.actuatorId)) continue;
    const w = st.wheels[sg.sourceId];
    if (!w || out.some((o) => o.wheelId === w.id)) continue;
    const spec = level.wheels.find((x) => x.id === w.id);
    const tunes = ctx.plan.entries.filter((e) => e.action.type === 'tune' && e.action.wheel === w.id && e.beat <= beat);
    const t = tunes[tunes.length - 1];
    const at = ctx.plan.entries.find((e) => e.action.type === 'attach' && e.action.source === w.id && e.action.actuator === sg.actuatorId);
    out.push({
      wheelId: w.id,
      name: spec?.name ?? w.id,
      period: w.period,
      phase: w.phase,
      running: w.running,
      tune: t ? { beat: t.beat, actor: t.actor } : null,
      attach: at && at.action.type === 'attach' ? { beat: at.beat, actor: at.actor, tool: at.action.tool } : null,
    });
  }
  return out;
}

/** 구조 시뮬레이션에서 그 박 그 배우의 행동이 받아들여졌는가(보고서가 없으면 받아들여진 것으로 본다) */
function acceptedEntry(ctx: { struct: SimResult }, beat: number, actor: ActorId): boolean {
  const r = ctx.struct.reports[beat - 1];
  const res = r?.actions.find((x) => x.actorId === actor);
  return !res || res.ok;
}

export interface StuckPointer {
  beat: number;
  actor: ActorId;
  text: string;
  kind: 'stop' | 'start' | 'tune' | 'shift' | 'install' | 'attach';
  /** true = 첫 지목(첫 큐 실패 박 F 직전의 마지막 장치·바퀴 행동, 같은 박이면 모두), false = 둘째(참고 하나) */
  primary: boolean;
  /** shift: 옮기기 전 칸(예 '1레일·5열') — 처방 '원래 자리(…)로' */
  from?: string;
}

/** 사전 설치 역할(처음부터 아무 배우도 쥐지 않은 역할 — 리허설 2 턱): 교대 없이 장치가 맡으므로 H = 0(레벨 시작)으로 본다(8단계 G2) */
export function preinstalledRole(level: LevelData, roleId: RoleId): boolean {
  return level.roles.some((r) => r.id === roleId) && !level.actors.some((a) => a.roleId === roleId);
}

/** 그 역할의 마지막 성공 교대 박(beforeBeat 전) — 판정 보고서 먼저, 없으면 구조 시뮬레이션(교대 판정은 늘 계산됨). 사전 설치 역할은 0(G2) */
function roleHandoverBeat(
  roleId: RoleId,
  ctx: { struct: SimResult; reports?: readonly BeatReport[] },
  beforeBeat: number,
  level?: LevelData,
): number | null {
  for (const src of [ctx.reports ?? [], ctx.struct.reports]) {
    let last: number | null = null;
    for (const r of src) if (r && r.beat < beforeBeat && r.handovers.some((h) => h.roleId === roleId && h.ok)) last = Math.max(last ?? 0, r.beat);
    if (last !== null) return last;
  }
  return level && preinstalledRole(level, roleId) ? 0 : null;
}

/**
 * 잠금 뒤 '멈춘 채 틀린 자세'를 고칠 박의 기준(6단계 D2): 그 역할의 교대 박 H 뒤에서 그 역할 부위 큐(필수 'required' 또는
 * 걸쇠 유지 'hold')가 처음 실패한 박 F. 판정 보고서가 없거나 교대가 없으면 F = beforeBeat. level 을 주면 사전 설치 역할은 H = 0(G2).
 * 반환 kind = F 박에 실패한 큐의 종류(문구 '●…큐' / '○…제자리').
 */
export function roleBreakBeat(
  roleId: RoleId,
  ctx: { struct: SimResult; reports?: readonly BeatReport[] },
  beforeBeat: number,
  level?: LevelData,
): { handover: number | null; first: number; kind: 'required' | 'hold' | null } {
  const H = roleHandoverBeat(roleId, ctx, beforeBeat, level);
  if (H === null || !ctx.reports?.length) return { handover: H, first: beforeBeat, kind: null };
  let best: { first: number; kind: 'required' | 'hold' } | null = null;
  for (const r of ctx.reports) {
    if (!r || r.beat <= H || r.beat > beforeBeat || (best && r.beat >= best.first)) continue;
    const cc = r.cueChecks.find((c) => c.roleId === roleId && !c.ok);
    if (cc) best = { first: r.beat, kind: cc.kind === 'hold' ? 'hold' : 'required' };
  }
  return { handover: H, first: best?.first ?? beforeBeat, kind: best?.kind ?? null };
}

/** 교대 박 H 의 장치 마스크에 든 연결 장치(R-12.6: 박 시작에 신호가 걸린 비고정 작동기 중 지정 서브포즈에 부위 창에 닿은 것) */
function handoverDevices(level: LevelData, roleId: RoleId, ctx: { struct: SimResult; plan: Plan }, H: number): Set<string> {
  const role = level.roles.find((r) => r.id === roleId);
  // H = 0(사전 설치 역할, G2): 0박 상태의 연결 장치를 1박 지정 서브포즈 장면으로 본다
  const prev = ctx.struct.states[Math.max(0, H - 1)];
  const out = new Set<string>();
  if (!role || !prev) return out;
  const linked = linkedActuators(prev);
  const beat = Math.max(1, H);
  const acts = actionsForBeat(ctx.plan, beat);
  for (const q of role.designatedSubposes) {
    for (const id of devicesInWindow(level, sceneAt(level, prev, acts, beat, q), role.partId)) {
      const a = prev.actuators[id];
      if (a && !a.fixed && linked.has(id)) out.add(id);
    }
  }
  return out;
}

/** 장치·바퀴 행동이 같은 대상(같은 바퀴 / 같은 작동기)을 건드리는가 — 둘째 지목을 고를 때 */
function sameTarget(a: Action, b: Action): boolean {
  const key = (x: Action): string | null =>
    x.type === 'tune' || x.type === 'start' || x.type === 'stop'
      ? `w:${x.wheel}`
      : x.type === 'shift'
        ? `a:${x.actuator}`
        : x.type === 'install'
          ? `a:${x.tool}`
          : x.type === 'attach'
            ? `a:${x.actuator}`
            : null;
  const ka = key(a);
  return ka !== null && ka === key(b);
}

/**
 * 잠금 뒤 빈 박에 장치가 '움직임 없이 직전 자세와 다른 자세로 멈춰 있음'(CueCheck.moved=false, O-12) 일 때 고칠 박(6단계 D2 지목 기준):
 *  1) 그 역할의 교대 박 H 뒤 첫 부위 큐 실패 박 F(roleBreakBeat).
 *  2) 그 역할 장치 = H 의 장치 마스크에 든 연결 장치(handoverDevices)와 그 동력 바퀴. 교대가 없으면 예전 장치 묶음(roleDevicePool).
 *  3) F 전(박 < F — 행동은 다음 박부터 효력) 그 장치·바퀴에 대한 받아들여진 계획 행동(정지·가동·조정·옮기기·설치·연결) 중
 *     가장 늦은 박의 것을 첫 지목(같은 박에 여럿이면 모두).
 *  4) 둘째 하나: 첫 지목이 정지면 그 바퀴의 다음 재가동(F 뒤여도 — 정지·재가동 짝), 아니면 그 전의 같은 대상 행동(바퀴 이전 조정·
 *     작동기 설치), 없으면 그 전의 가장 늦은 행동.
 *  해당 행동이 없으면 예전 방식(그 장치 설치·신호 연결 박).
 * 7단계(R-12.14)부터는 반사실 지목(culprit)이 없을 때의 대체다. opts.exclude = 지목하지 않을 (박, 배우) 키(`${박}|${배우}`) —
 * 반사실 지목의 noop 후보(같은 값 조정·가동 중 가동·정지 중 정지: 빼도 결과가 같음)를 넘긴다.
 */
export function stuckDevicePointers(
  level: LevelData,
  roleId: RoleId,
  ctx: { struct: SimResult; plan: Plan; reports?: readonly BeatReport[] },
  beforeBeat: number,
  opts: { exclude?: ReadonlySet<string> } = {},
): StuckPointer[] {
  const who = (id: ActorId) => nameOf(level, id);
  const role = level.roles.find((r) => r.id === roleId);
  const rn = role?.name ?? roleId;
  const brk = roleBreakBeat(roleId, ctx, beforeBeat, level);
  const F = brk.first;
  const fromH = brk.handover !== null ? handoverDevices(level, roleId, ctx, brk.handover) : new Set<string>();
  const devs = fromH.size ? fromH : roleDevicePool(level, roleId, ctx, beforeBeat);
  // 동력 바퀴: 교대 박 시작·F 박 시작 상태의 신호 + 계획의 연결 예약(F 전)
  const wheelIds = new Set<string>();
  const isWheel = (id: string) => level.wheels.some((w) => w.id === id);
  for (const idx of [brk.handover !== null ? brk.handover - 1 : -1, F - 1, beforeBeat - 1]) {
    const st = idx >= 0 ? ctx.struct.states[Math.min(idx, ctx.struct.states.length - 1)] : undefined;
    for (const sg of Object.values(st?.signals ?? {})) if (devs.has(sg.actuatorId) && isWheel(sg.sourceId)) wheelIds.add(sg.sourceId);
  }
  for (const e of ctx.plan.entries)
    if (e.action.type === 'attach' && e.beat < F && devs.has(e.action.actuator) && isWheel(e.action.source)) wheelIds.add(e.action.source);
  const touches = (a: Action): boolean =>
    ((a.type === 'stop' || a.type === 'start' || a.type === 'tune') && wheelIds.has(a.wheel)) ||
    (a.type === 'shift' && devs.has(a.actuator)) ||
    (a.type === 'install' && devs.has(a.tool)) ||
    (a.type === 'attach' && (devs.has(a.actuator) || wheelIds.has(a.source)));
  const order = (id: ActorId) => level.actors.findIndex((a) => a.id === id);
  const accepted = (e: { beat: number; actor: ActorId }) => acceptedEntry(ctx, e.beat, e.actor);
  const skip = (e: { beat: number; actor: ActorId }) => !!opts.exclude?.has(`${e.beat}|${e.actor}`);
  const ents = ctx.plan.entries
    .filter((e) => e.beat < F && touches(e.action) && accepted(e) && !skip(e))
    .sort((a, b) => a.beat - b.beat || order(a.actor) - order(b.actor));
  if (!ents.length) return legacyStuckPointers(level, ctx, devs, wheelIds, beforeBeat);

  const stoppedBefore = (wheel: string, beat: number) =>
    ctx.plan.entries.some((x) => x.action.type === 'stop' && x.action.wheel === wheel && x.beat < beat && accepted(x));
  const brkTail =
    brk.kind === 'hold' ? ` — 그 뒤 ${F}박(○) ${rn} 제자리부터 어긋남` : brk.kind === 'required' ? ` — 그 뒤 ${F}박(●) ${rn} 큐부터 어긋남` : '';
  const make = (e: (typeof ents)[number], primary: boolean): StuckPointer => {
    const a = e.action;
    const head = `${e.beat}박 ${who(e.actor)}: `;
    const tail = primary ? brkTail : '';
    switch (a.type) {
      case 'stop':
        return { beat: e.beat, actor: e.actor, primary, kind: 'stop', text: `${head}${describeAction(level, a)}${tail}` };
      case 'start': {
        const re = stoppedBefore(a.wheel, e.beat);
        const wn = level.wheels.find((w) => w.id === a.wheel)?.name ?? a.wheel;
        return { beat: e.beat, actor: e.actor, primary, kind: 'start', text: `${head}${wn} ${re ? '재가동' : '가동'}${tail}` };
      }
      case 'shift': {
        const st = ctx.struct.states[e.beat - 1];
        const c0 = st?.actuators[a.actuator]?.cell;
        const from = c0 ? cellLabel(level, c0) : undefined;
        return {
          beat: e.beat,
          actor: e.actor,
          primary,
          kind: 'shift',
          from,
          text: `${head}${describeAction(level, a)}${from ? `(원래 ${from})` : ''}${tail}`,
        };
      }
      case 'tune':
        return { beat: e.beat, actor: e.actor, primary, kind: 'tune', text: `${head}${describeAction(level, a)}${tail}` };
      case 'install':
        return { beat: e.beat, actor: e.actor, primary, kind: 'install', text: `${head}${describeAction(level, a)}${tail}` };
      default:
        return { beat: e.beat, actor: e.actor, primary, kind: 'attach', text: `${head}${describeAction(level, a)}${tail}` };
    }
  };
  const b1 = ents[ents.length - 1]!.beat;
  const first = ents.filter((e) => e.beat === b1);
  const out = first.map((e) => make(e, true));
  let second: (typeof ents)[number] | undefined;
  const stopWheels = first.flatMap((e) => (e.action.type === 'stop' ? [e.action.wheel] : []));
  if (stopWheels.length) {
    second = ctx.plan.entries
      .filter((x) => x.action.type === 'start' && stopWheels.includes(x.action.wheel) && x.beat > b1 && accepted(x))
      .sort((a, b) => a.beat - b.beat)[0];
  }
  if (!second) {
    // 그 전의 행동 중 첫 지목과 가장 가까운 것: 같은 대상·같은 종류(이전 조정 = 그 전 값) → 같은 대상의 설치(옮기기면 원래 자리) → 같은 대상 → 아무것
    const earlier = ents.filter((e) => e.beat < b1);
    const last = <T,>(xs: T[]): T | undefined => xs[xs.length - 1];
    const sameT = earlier.filter((e) => first.some((p) => sameTarget(p.action, e.action)));
    second =
      last(sameT.filter((e) => first.some((p) => p.action.type === e.action.type))) ??
      (first.some((p) => p.action.type === 'shift') ? last(sameT.filter((e) => e.action.type === 'install')) : undefined) ??
      last(sameT) ??
      last(earlier);
  }
  if (second) out.push(make(second, false));
  return out;
}

/** 예전 방식(장치·바퀴 행동이 하나도 없을 때): 그 장치 설치·신호 연결 박 */
function legacyStuckPointers(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan },
  pool: Set<string>,
  wheelIds: Set<string>,
  beforeBeat: number,
): StuckPointer[] {
  const out: StuckPointer[] = [];
  for (const e of ctx.plan.entries) {
    if (e.beat >= beforeBeat || !acceptedEntry(ctx, e.beat, e.actor)) continue;
    const a = e.action;
    const text = `${e.beat}박 ${nameOf(level, e.actor)}: ${describeAction(level, a)}`;
    if (a.type === 'install' && pool.has(a.tool)) out.push({ beat: e.beat, actor: e.actor, kind: 'install', primary: true, text });
    else if (a.type === 'attach' && pool.has(a.actuator) && wheelIds.has(a.source)) out.push({ beat: e.beat, actor: e.actor, kind: 'attach', primary: true, text });
  }
  return out.sort((a, b) => a.beat - b.beat).slice(0, 3);
}

/**
 * moved=false 처방: 첫 지목 행동 종류에 맞춘 한 줄(정지·재가동 / 옮기기 / 조정 / 가동 / 설치·연결).
 * opts.was = 조정의 '그 전 값'(반사실 지목 후보의 박 시작 값 '주기 P·위상 Q', null = 쓰지 않음). 없으면 둘째 지목(이전 조정) 글에서 읽는다.
 */
function stuckFixText(rn: string, ptrs: StuckPointer[], opts: { was?: string | null; lost?: (group: string) => string | null } = {}): string {
  const head = roleFixHead(rn);
  if (!ptrs.length) return `${head}바퀴 정지·재가동·주기 변경이나 장치 옮기기로 필수 박 동작·자세가 어긋났는지 확인`;
  const prim = ptrs.filter((p) => p.primary);
  const beatsOf = (k: StuckPointer['kind'], list = prim) => [...new Set(list.filter((p) => p.kind === k).map((p) => `${p.beat}박`))];
  // 15단계 [V5]: 그 빼기 편집이 원래 성공하던 교대를 잃게 함이 계산됐으면(lost — '{H}박 {부위} 교대를 잃음') '빼거나' 명령 대신 명령 없는 사실 단서 '…을 빼면 {H}박 {부위} 교대를 잃음(계산해 봄)'.
  // 같은 결과인 갈래(조정의 '그 전 값'으로 되돌리기 · 옮기기의 '원래 자리로 되돌리기' — 박 시작 상태가 빼기와 같음)도 내지 않고, 다른 갈래('바퀴 (주기·)위상을 다시 맞추기')는 G7 단서와 함께 그대로
  const lostOf = (g: string) => opts.lost?.(g) ?? null;
  const parts: string[] = [];
  if (prim.some((p) => p.kind === 'stop')) {
    const st = beatsOf('stop');
    const sa = beatsOf('start', ptrs);
    const what = `${st.join('·')} 정지${sa.length ? `·${sa.join('·')} 재가동을` : '를'}`;
    const ls = lostOf('stop');
    parts.push(ls ? `${what} 빼면 ${ls}(계산해 봄) — 바퀴 위상을 다시 맞추기(멈춘 동안 필수 박 동작이 빠짐)` : `${what} 빼거나 바퀴 위상을 다시 맞추기(멈춘 동안 필수 박 동작이 빠짐)`);
  }
  for (const p of prim.filter((x) => x.kind === 'shift')) {
    const ls = lostOf(`shift:${p.beat}|${p.actor}`);
    parts.push(ls ? `${p.beat}박 옮기기를 빼면 ${ls}(계산해 봄)` : `${p.beat}박 옮기기를 빼거나 장치를 원래 자리${p.from ? `(${p.from})` : ''}로 되돌리기(옮긴 자리에선 그림자 크기·위치가 목표와 달라짐)`);
  }
  if (prim.some((p) => p.kind === 'tune')) {
    const prevTune = ptrs.find((p) => !p.primary && p.kind === 'tune');
    const was = opts.was !== undefined ? opts.was ?? undefined : prevTune ? /주기 \d+·위상 \d+/.exec(prevTune.text)?.[0] : undefined;
    const ls = lostOf('tune');
    parts.push(
      ls
        ? `${beatsOf('tune').join('·')} 조정을 빼면 ${ls}(계산해 봄) — 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게)`
        : `${beatsOf('tune').join('·')} 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(필수 박 동작이 빠지지 않게${was ? ` · 그 전 값 ${was}` : ''})`,
    );
  }
  if (prim.some((p) => p.kind === 'start') && !prim.some((p) => p.kind === 'stop')) parts.push(`${beatsOf('start').join('·')} 가동 박과 바퀴 위상을 다시 맞추기`);
  if (prim.some((p) => p.kind === 'install')) parts.push(`${beatsOf('install').join('·')} 설치 자리(레일·열 — 조명 쪽일수록 그림자가 큼)를 확인`);
  if (prim.some((p) => p.kind === 'attach')) parts.push(`${beatsOf('attach').join('·')} 못·캠 연결(어느 바퀴·어느 장치)과 바퀴 위상을 확인`);
  return `${head}${parts.join(' / ')}`;
}

/** 장치 처방 머리(잠금 뒤 걸쇠 유지·필수 박 큐·의심 공통) */
function roleFixHead(rn: string): string {
  return `${rn} 장치는 필수 박(●)마다 움직이고 빈 박(○)엔 그 자세를 지켜야 함 — `;
}

// ───────────── 반사실 지목(R-12.14, 7단계 E1) ─────────────

/**
 * 9단계 [H2] 실패 패널 공유 예산 한도(가중 진행 박 — 엔진 BLAME_BUDGET_WEIGHTS: 판정 1박 = 1, 판정 없는 1박 = 1/32, 위상 가정 장면 1개 = 1/8).
 * 실패 패널 하나(= 그 박의 실패 전부 — play.ts showFailure 가 차례로 진단)가 createBlameBudget(이 값) 하나를 함께 쓴다: 모든 반사실·가정 시험
 * (blameRoleCue·그 의심 이어 가기·residual, blameSuspicion, probeRelink, probeWheelStart, blameHandover, 다른 부위 줄)이 같은 카운터를 줄인다.
 * 계산 순서 = 그 박의 앞선 실패 → 이 실패의 주 실패 원인·첫 고칠 것 → 다른 부위 줄(값이 큰 것부터 예산을 씀).
 * 근거(9단계 UI 진단 실측, 이 파일 그대로 — 8단계 처방 따라하기 말뭉치 152 + 검토관 사례 16 + 무작위 적대 226 + wingphase 24 = 418 패널):
 *  - Node 22 diagnoseFailure 첫 계산(캐시 없음, 그 박 실패 전부, 3회 중 최솟값): 40 → 최악 72ms · 48 → 최악 99.5ms(p95 69ms) · 56 → 최악 98.7ms
 *  - 헤드리스 Chromium(4174 미리보기, 클릭 → 패널 DOM, 새 페이지 = 차가운 JIT, 1280×800·Pixel 7, 24 계획 × 3회): 48 → 최악 190.5ms(대부분 90~150ms).
 *    패널 공유(같은 박 두 실패가 예산을 따로 쓰면 최악 261ms)와 진단 결과 캐시를 넣기 전에는 200ms 를 넘었다.
 *  - 48 에서 8단계보다 첫 고칠 것이 일반 문구로 바뀐 패널 8/418(의심 반사실이 예산 밖 — 확인하지 못한 것은 단정하지 않음),
 *    일반 문구 → 계산된 처방 124/418, 처방 따라하기 성공 122 → 221.
 * 9~11단계는 엔진 담당 권장(BLAME_PANEL_BUDGET 48)과 같은 값을 썼다(12단계부터 64 — 아래 L7 (c)). 한도에 닿아 확인하지 못한 것은 단정하지 않는다(NOT_CHECKED·SUSPICION_UNCHECKED·handoverCaveat·
 * '(다시 계산 한도를 넘어 원인을 확인하지 못함)'·11단계 K3 '처방이 바뀔 수 있음').
 * 11단계 [K2] 재결정(진단이 Web Worker 로 옮겨 주 스레드를 막지 않음 — K1): B ∈ {48, 64, 96} 중 (a) Node 패널 단위 diagnoseFailure 3회 최솟값의 최대 ≤ 200ms,
 * (b) 헤드리스 Chromium Worker 줄 채움(사례별 3회 최솟값의 최댓값) < 300ms(검토관 최악 12계획 + e2e P-9 8계획, 1280×800·Pixel 7), (c) 결정성을 모두 만족하는 가장 큰 값 → 48 유지.
 * 실측(11단계 UI 진단 — 패널 1196 = 처방 따라하기 850 + 검토관 360 + 최악 계획, 중복 제거):
 *  - (a) Node 최대 48 → 132 · 64 → 159~168 · 96 → 192ms — 셋 다 통과. 결정성 위반 0.
 *  - (b) Chromium(1280/Pixel 7) 세션 넷: 48 = 268/254 · 272/299 · 328/258(느린 세션), 64 = 291/297 · 303/275 · 358/329 · 325/352, 96 = 377/341 · 387/374.
 *    96 은 늘 초과, 64 는 넷 중 하나만 통과(같은 시간대에 48·64 를 번갈아 잰 두 세션에서 모두 초과), 48 은 셋 중 둘 통과 → 규칙상 48.
 *    (모든 회차를 모은 사례별 최솟값으로는 48 = 230/214 · 64 = 253/254 · 96 = 377/341 — 64 의 고유 비용은 300 아래지만 이 용기에서 3회 최솟값으로는 경계)
 *  - 64 를 쓰면: 첫 고칠 것 일반 문구 166 → 148, 늦은 교대 배우 바꿈 (p) 계산 처방 2/10 → 9/10, 동반 꼬리 확인(J4) 늘어남 — 팀장이 (b) 기준·측정을 바꾸면 이 값만 바꾸면 된다.
 * 12단계 [L7 (c)] 재결정 → 64. 팀장 규칙: B = 64 로 올리는 조건은 넷 다 — (1) Node diagnoseFailure 패널 단위 3회 최솟값의 최대 ≤ 200ms(세 말뭉치 + 최악 계획, 12단계 엔진·진단 코드),
 *  (2) 실제 흐름(계획 편집 → 1초 이상 뒤 실패 박 — 12단계 L7 (a) 미리 진단) 줄 채움(사례별 3회 최솟값의 최댓값) < 300ms, (3) 차가운 흐름(계획을 넣자마자 실패 박 — 미리 진단 전)
 *  줄 채움 < 500ms(1280×800·Pixel 7, 단독), (4) 결정성·미리 진단 줄 = 지금 경로 줄. 실측(12단계 UI 진단 — 이 파일 그대로, 패널 1434 = 처방 따라하기 850 + 검토관 343 + 237 + 최악 4):
 *  - (1) Node 최대 48 → 136.8ms(A:X143) · 64 → 155.3ms(C:W3), p99 110.2 / 126.2, 결정성 위반 0(부하 1.0~2.0).
 *  - (2) Chromium 실제 흐름(검토관 최악 16 + P-9 7 = 23계획 × 3회, 미리 진단 켬): 64 → 22.8ms(1280) / 23.0ms(Pixel 7) — 모두 미리 진단 적중.
 *  - (3) 차가운 흐름: 64 → 223.5ms(1280) / 208.7ms(Pixel 7), ≥500 표본 0/138(부하 0.9 → 2.0, 단독). 48 은 238.2 / 205.3.
 *  - (4) 줄 같음 92/92(기기·예산·계획마다 실제·차가운 흐름·3회), Node 결정성 위반 0, 미리 진단 줄 = 동기 경로 줄(diagnose.test L6·a11y.test computePrefetch).
 *  - 64 로 얻는 것(48 대비, 1434 패널): 첫 고칠 것 일반 문구 139 → 121, 다른 부위 줄 '(다시 계산 한도를 넘어 원인을 확인하지 못함)' 73 → 31(11단계에서 사라진 7패널 중 6이 계산된 줄로),
 *    꼬리 계산이 예산으로 멈춘 패널('…다른 행동에 미치는 영향은 … 확인하지 못함') 40 → 8, 늦은 교대 배우 바꿈 (p) '4박 쌍못 연결 도구를 날개 캠으로 바꾸기' 처방 되찾음.
 */
export const DIAG_PANEL_BUDGET: number = 64;

/**
 * 실패 패널의 반사실 지목 계산 한도: 시도 8회(엔진 기본) · 진행 박 수 160(결정적 상한 — 판정 1박 ≈ 1~2ms 라 최악에도 체감 지연이 없게).
 * 지금 사례(종합 무대 M1~M13·O-12)는 시도 1~6회·진행 2~67박이라 한도에 닿지 않는다.
 * 9단계: 패널 안에서는 공유 예산(DIAG_PANEL_BUDGET)이 먼저 묶는다 — 이 값은 예산 없이 부를 때(테스트·직접 호출)의 상한으로 남긴다.
 */
export const DIAG_BLAME_LIMITS: Readonly<{ maxSims: number; maxSimBeats: number }> = { maxSims: 8, maxSimBeats: 160 };

const BLAME_CACHE_MAX = 24;

/**
 * 실패 패널의 의심 반사실(blameSuspicion, 8단계 G5) 한도: 시도 8회 · 진행 박 수 100. 의심 반사실은 교대 뒤 역할 큐 culprit 이 없을 때만 부른다.
 * 근거(브라우저 실측, 패널 열림까지): culprit 이 없는 저장 해법 main-wrong-phase 55박 SUSPICION 이 진행 박 160 이면 200~222ms,
 * 120 이면 177~219ms(Pixel 7 에뮬레이션·1280×800)라 200ms 를 넘어 100 으로 낮춤(판정 1박 ≈ 1.5~2ms). 의심 culprit 시험 하나는
 * 최대 failBeat − 후보 박 + 1 박이라 S 직전 후보(U8: 9박 → 32박 = 24박)는 그대로 찾는다.
 * 8단계 보완(B1): 교대 보존 검사·값 바꾸기 가정 시험(판정 없는 진행, 1박 ≈ 0.07ms)은 따로 900박(≈ 60ms)까지.
 * 9단계: 패널 안에서는 공유 예산이 먼저 묶는다(위와 같음).
 */
export const DIAG_SUSPICION_LIMITS: Readonly<{ maxSims: number; maxSimBeats: number; maxProbeBeats: number }> = { maxSims: 8, maxSimBeats: 100, maxProbeBeats: 900 };

/**
 * 9단계 [H3] 교대 실패 지목(blameHandover) 판정 없는 시험((i)) 수 한도 — 패널 안에서는 공유 예산(DIAG_PANEL_BUDGET)이 먼저 묶는다.
 * 10단계: 24 → 48(엔진 담당 2 제안 — J2 로 후보 무리가 늘어 24 에서 시험을 다 못 하고 '확인하지 못함'으로 끝나는 패널이 생김).
 * 근거(UI 진단 2 실측 — 9단계 follow 398 + 검토관 480 + pwplans9 15 + worst9 4 = 897 패널, 노드, 캐시 비움 3회 최솟값):
 *  - 24 → 48 에서 첫 고칠 것이 계산된 처방으로 바뀐 패널 0(새 처방 없음), '확인하지 못함' 패널 78 → 65 — 그 13개는 '편집 하나로는 고쳐지지 않을 수 있음'(시험을 다 함)으로.
 *  - 지연: 24 = p50 36.7 · p90 77.1 · p99 104.9 · 최대 128.4(7회 재측정 74ms — 소음) / 48 = p50 38.5 · p90 79.8 · p99 95.3 · 최대 109.9. 판정 없는 시험은
 *    1박 = 1/32 단위라 공유 예산 48 이 상한을 정한다(최악 동률). 처방 따라하기 387 단정 중 목표 성공 387·교대 잃음 0(두 값 같음).
 */
export const DIAG_HANDOVER_LIMITS: Readonly<{ maxSims: number }> = { maxSims: 48 };

/** 전역 LRU 항목: 결과 + 그 계산이 쓴 예산(가중 진행 박)과 그 계산 뒤 소진 여부 — 캐시가 맞으면 그 양을 예산에 다시 더한다(결정성) */
interface CacheEntry<T> {
  v: T;
  used: number;
  ex: boolean;
}

const blameCache = new Map<string, CacheEntry<BlameResult | null>>();
const suspicionCache = new Map<string, CacheEntry<SuspicionBlame | null>>();
const handoverCache = new Map<string, CacheEntry<HandoverBlame | null>>();

/**
 * 패널 안 메모(예산 객체마다): 같은 패널이 같은 계산을 다시 부르면(예: 의심 갈래의 역할 큐 지목을 걸쇠 유지 줄·다른 부위 줄이 다시 씀)
 * 예산을 다시 쓰지 않고 그 결과를 쓴다. 패널 안 호출 순서는 결정적이라 결과도 결정적이다.
 */
const panelMemo = new WeakMap<BlameBudget, Map<string, unknown>>();

function lruGet<T>(m: Map<string, T>, key: string): { hit: boolean; v?: T } {
  if (!m.has(key)) return { hit: false };
  const v = m.get(key)!;
  m.delete(key);
  m.set(key, v);
  return { hit: true, v };
}

function lruSet<T>(m: Map<string, T>, key: string, v: T): void {
  m.set(key, v);
  while (m.size > BLAME_CACHE_MAX) m.delete(m.keys().next().value as string);
}

/** 예산 상태 꼬리표(캐시 키): 호출을 시작할 때 남은 예산·소진 여부 — 엔진 결과는 (입력, 이 값)의 결정적 함수 */
function budgetTag(b: BlameBudget | undefined): string {
  return b ? `B${b.limit - b.used}${b.exhausted ? 'x' : ''}` : 'B∞';
}

function memoOf(b: BlameBudget | undefined): Map<string, unknown> | undefined {
  if (!b) return undefined;
  let m = panelMemo.get(b);
  if (!m) panelMemo.set(b, (m = new Map()));
  return m;
}

/**
 * 예산에 묶인 캐시 호출(9단계 H2): 패널 메모 → 전역 LRU(키 = key + 예산 꼬리표; 맞으면 그때 쓴 양을 예산에 더함) → 계산.
 * 그래서 패널 결과는 캐시 이력(다른 패널을 먼저 열었는지)과 무관하다. 예외가 나면 null.
 */
function budgeted<T>(cache: Map<string, CacheEntry<T | null>>, key: string, budget: BlameBudget | undefined, count: () => void, compute: () => T | null): T | null {
  const memo = memoOf(budget);
  if (memo?.has(key)) return memo.get(key) as T | null;
  const gk = `${key}|${budgetTag(budget)}`;
  const c = lruGet(cache, gk);
  let v: T | null;
  if (c.hit) {
    const e = c.v!;
    if (budget) {
      budget.used += e.used;
      if (e.ex) budget.exhausted = true;
    }
    v = e.v;
  } else {
    const u0 = budget?.used ?? 0;
    count();
    try {
      v = compute();
    } catch {
      v = null;
    }
    lruSet(cache, gk, { v, used: (budget?.used ?? 0) - u0, ex: !!budget?.exhausted });
  }
  memo?.set(key, v);
  return v;
}

const planKeyOf = (plan: Plan) => JSON.stringify(plan.entries);

/** 반사실 계산 횟수(캐시 밖에서 실제로 계산한 횟수 — 테스트·측정용) */
export const blameComputeCount = { role: 0, suspicion: 0, handover: 0 };
/**
 * 13단계 [M1] 승격 확인 몫 계산 수(측정·테스트): runs = 판정 진행으로 확인한 후보 수, beats = 판정 진행 박 합, over = 남은 몫이 모자라 확인하지 않은 후보 수
 * (패널 캐시에 맞으면 늘지 않음)
 */
export const promoCheckCount = { runs: 0, beats: 0, over: 0 };
/**
 * 14단계 [N2] 묶음 단계 계산 수(측정·테스트): panels = 묶음 단계를 연 패널 수(첫 고칠 것이 계산 처방이 아니고 목표가 있음), tries = 엔진 묶음 탐색 호출 수(교대 목표·래치),
 * found = 묶음 줄을 낸 패널 수, used = 묶음 탐색이 쓴 몫 합(가중 박 — 꼬리 제외). 패널 캐시에 맞으면 늘지 않음
 */
export const pairCheckCount = { panels: 0, tries: 0, found: 0, used: 0 };
/** 15단계 [V5] 측정용: 힌트 빼기 갈래 — known = 엔진 반사실 결과로 앎, probed = 판정 없는 진행으로 확인, lost = 잃음(사실 단서로 바꿈), limit = 확인하지 못함(힌트 그대로) */
export const hintKeepCount = { known: 0, probed: 0, lost: 0, limit: 0 };

/**
 * 의심 반사실 지목(엔진 blameSuspicion)을 실패 패널용으로 부른다 — 같은 계획·같은 실패 박(과 한도·남은 예산)은 한 번만 계산(LRU).
 * 예외가 나면 null(일반 문구로). opts.budget = 패널 공유 예산(9단계 H2).
 */
export function suspicionFor(
  level: LevelData,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan },
  failBeat: number,
  opts: SuspicionOptions = {},
): SuspicionBlame | null {
  const o: SuspicionOptions = { ...DIAG_SUSPICION_LIMITS, ...opts };
  const key = `${level.id}|S|${failBeat}|${Math.min(failBeat, ctx.reports.length)}|${o.maxSims}|${o.maxSimBeats}|${o.maxProbeBeats}|${o.tails === false ? 'n' : 'N'}|${JSON.stringify(o.prefer ?? [])}|${planKeyOf(ctx.plan)}`;
  return budgeted(suspicionCache, key, o.budget, () => blameComputeCount.suspicion++, () =>
    blameSuspicion(level, ctx.plan, { states: ctx.struct.states, reports: ctx.reports as BeatReport[] }, failBeat, o),
  );
}

/**
 * 반사실 지목(엔진 blameRoleCue)을 실패 패널용으로 부른다 — 같은 계획·같은 역할·같은 실패 박(과 한도·남은 예산)은 한 번만 계산(LRU).
 * sim = 구조 시뮬레이션 states(계획 전체) + 판정 보고서(진행한 박) — 엔진 계약상 같은 답. untilBeat = 실패 박(F 를 그 이하에서만 찾음).
 * 예외가 나면 null(지목 없이 예전 안내로). opts.budget = 패널 공유 예산(9단계 H2).
 */
export function blameFor(
  level: LevelData,
  roleId: RoleId,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan },
  untilBeat: number,
  opts: BlameOptions = {},
): BlameResult | null {
  const o: BlameOptions = { ...DIAG_BLAME_LIMITS, ...opts, untilBeat };
  const limit = Math.min(untilBeat, ctx.reports.length);
  // 12단계 [L6]: 꼬리 계산 여부(tails)도 키에 — 패널은 늘 tails = false(꼬리는 남은 예산에서 tailFacts)
  const base = `${level.id}|${roleId}|${limit}|${o.maxSims}|${o.maxSimBeats}|${o.changes === false ? 'c' : 'C'}|${o.tails === false ? 'n' : 'N'}|${planKeyOf(ctx.plan)}`;
  // 8단계 보완: residual·의심 셈(trackSuspicion)을 한 결과는 그보다 적게 요청한 것에도 쓴다(같은 culprit·같은 시험 — 덧붙인 셈만 다름).
  // 9단계: 예산이 있으면 이 재사용은 패널 안 메모에서만(전역 재사용은 쓴 예산이 달라 다음 계산을 바꾸므로 정확히 같은 요청만)
  const flags = (r: boolean, t: boolean) => `|${r ? 'R' : 'r'}${t ? 'T' : 't'}`;
  const wantR = o.residual !== false;
  const wantT = !!o.trackSuspicion;
  const strip = (v: BlameResult | null) => (v && !wantR && v.residual ? { ...v, residual: null } : v);
  const memo = memoOf(o.budget);
  for (const [r, t] of [[wantR, wantT], [true, wantT], [wantR, true], [true, true]] as const) {
    if ((wantR && !r) || (wantT && !t)) continue;
    const k = base + flags(r, t);
    if (memo?.has(k)) return strip(memo.get(k) as BlameResult | null);
    if (!o.budget) {
      const c = lruGet(blameCache, `${k}|${budgetTag(undefined)}`);
      if (c.hit) return strip(c.v!.v);
    }
  }
  return budgeted(blameCache, base + flags(wantR, wantT), o.budget, () => blameComputeCount.role++, () =>
    blameRoleCue(level, ctx.plan, { states: ctx.struct.states, reports: ctx.reports as BeatReport[] }, roleId, o),
  );
}

/**
 * 9단계 [H3] 교대 실패 반사실 지목(엔진 blameHandover)을 실패 패널용으로 부른다 — 같은 계획·역할·교대 박·실패 박(과 남은 예산)은 한 번만(LRU).
 * wheelStart = 이미 계산한 멈춘 바퀴 가동 확인(probeWheelStart) — 엔진이 다시 계산하지 않게 넘긴다. 예외가 나면 null.
 */
export function handoverBlameFor(
  level: LevelData,
  roleId: RoleId,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan },
  handoverBeat: number,
  untilBeat: number,
  opts: { budget?: BlameBudget; maxSims?: number; wheelStart?: WheelStartProbe | null; tails?: boolean } = {},
): HandoverBlame | null {
  const maxSims = opts.maxSims ?? DIAG_HANDOVER_LIMITS.maxSims;
  const until = Math.min(untilBeat, ctx.reports.length);
  const ws = opts.wheelStart === undefined ? 'u' : JSON.stringify(opts.wheelStart);
  const key = `${level.id}|H|${roleId}|${handoverBeat}|${until}|${maxSims}|${opts.tails === false ? 'n' : 'N'}|${ws}|${planKeyOf(ctx.plan)}`;
  return budgeted(handoverCache, key, opts.budget, () => blameComputeCount.handover++, () =>
    blameHandover(level, ctx.plan, { states: ctx.struct.states, reports: ctx.reports as BeatReport[] }, roleId, handoverBeat, {
      maxSims,
      untilBeat: until,
      ...(opts.budget ? { budget: opts.budget } : {}),
      ...(opts.wheelStart !== undefined ? { wheelStart: opts.wheelStart } : {}),
      ...(opts.tails === false ? { tails: false } : {}),
    }),
  );
}

/** 반사실 지목 캐시 비우기(테스트·측정용 — 역할 큐·의심·교대 지목, 계산 횟수도 0 으로) */
export function clearBlameCache(): void {
  coreCache.clear();
  panelCache.clear();
  blameCache.clear();
  suspicionCache.clear();
  handoverCache.clear();
  blameComputeCount.role = 0;
  blameComputeCount.suspicion = 0;
  blameComputeCount.handover = 0;
}

/** 'F박(●) 꼬리 큐' / 'F박(○) 턱 제자리'(걸쇠 유지 — 화면의 cueLabel 과 같은 말) */
function blameCueText(rn: string, bl: Pick<BlameResult, 'failBeat' | 'failKind'>): string {
  return bl.failKind === 'hold' ? `${bl.failBeat}박(○) ${rn} 제자리` : `${bl.failBeat}박(●) ${rn} 큐`;
}

/** 그 바퀴를 b 박 전에 정지한 받아들여진 예약이 있는가('재가동' 문구) */
function stoppedBeforeBeat(ctx: { struct: SimResult; plan: Plan }, wheel: string, beat: number): boolean {
  return ctx.plan.entries.some((x) => x.action.type === 'stop' && x.action.wheel === wheel && x.beat < beat && acceptedEntry(ctx, x.beat, x.actor));
}

/** 그 바퀴를 b 박 뒤 처음 다시 가동한 받아들여진 예약(정지·재가동 짝) */
function nextRestart(ctx: { struct: SimResult; plan: Plan }, wheel: string, beat: number): { beat: number; actor: ActorId } | null {
  const e = ctx.plan.entries
    .filter((x) => x.action.type === 'start' && x.action.wheel === wheel && x.beat > beat && acceptedEntry(ctx, x.beat, x.actor))
    .sort((a, b) => a.beat - b.beat)[0];
  return e ? { beat: e.beat, actor: e.actor } : null;
}

/** 후보 행동 설명: describeAction + 재가동 / 옮기기 원래 자리(역할 큐·의심 반사실 후보 공통) */
function blameActText(level: LevelData, c: BlameStepCandidate, ctx: { struct: SimResult; plan: Plan }): string {
  const a = c.action;
  if (a.type === 'start') {
    const wn = level.wheels.find((w) => w.id === a.wheel)?.name ?? a.wheel;
    return `${wn} ${stoppedBeforeBeat(ctx, a.wheel, c.beat) ? '재가동' : '가동'}`;
  }
  if (a.type === 'shift' && c.before.kind === 'actuator' && c.before.cell) return `${describeAction(level, a)}(원래 ${cellLabel(level, c.before.cell)})`;
  return describeAction(level, a);
}

/** 조정 후보의 '그 전 값'(박 시작 상태의 주기·위상) — 지금 값과 같으면 null(문구 생략) */
function tuneBefore(c: BlameStepCandidate | undefined): string | null {
  if (!c || c.action.type !== 'tune' || c.before.kind !== 'wheel') return null;
  if (c.before.period === c.action.period && c.before.phase === c.action.phase) return null;
  return `주기 ${c.before.period}·위상 ${c.before.phase}`;
}

/** culprit 원인 줄: '{b}박 {배우}: {행동} — 이 행동을 빼면 {F}박(●) {부위} 큐가 통과함(다시 계산해 확인)' */
export function culpritCauseText(level: LevelData, bl: BlameResult, ctx: { struct: SimResult; plan: Plan }): string {
  const c = bl.culprit!;
  const rn = level.roles.find((r) => r.id === bl.roleId)?.name ?? bl.roleId;
  return `${c.beat}박 ${nameOf(level, c.actor)}: ${blameActText(level, c, ctx)} — 이 행동을 빼면 ${blameCueText(rn, bl)}가 통과함(다시 계산해 확인)`;
}

/**
 * 9단계 [H6 d](I-f): 그 박에 그 배우가 '가동'(재가동)을 넣을 수 있는가 — 그 (박, 배우) 칸이 비었고, 그 박 시작 상태(원래 계획)에서
 * 가동을 넣어 한 박 진행하면(판정 없이) 받아들여질 때만 true. 계산할 수 없으면 false(대안을 쓰지 않음).
 */
export function restartSlotOk(level: LevelData, ctx: { struct: SimResult; plan: Plan }, beat: number, actor: ActorId, wheel: string): boolean {
  if (beat < 1 || beat > level.totalBeats) return false;
  if (ctx.plan.entries.some((e) => e.beat === beat && e.actor === actor)) return false;
  const st = ctx.struct.states[beat - 1];
  if (!st) return false;
  try {
    const rep = stepBeat(level, st, { ...actionsForBeat(ctx.plan, beat), [actor]: { type: 'start', wheel } }, { judge: false }).report;
    return rep.actions.find((x) => x.actorId === actor)?.ok === true;
  } catch {
    return false;
  }
}

/**
 * culprit 처방(첫 고칠 것): 행동 종류별.
 *  - 조정: '{b}박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 주기 P·위상 Q)' — 그 전 값이 지금 값과 같으면 괄호 생략
 *  - 정지: 정지 다음 박이 그 역할 필수 박(●)이면 '정지(·짝 재가동)를 빼기'(다음 박 재가동으로는 그 박 동작이 이미 빠짐),
 *          빈 박(○)이면 '정지를 빼거나 바로 다음 박에 재가동'(짝 재가동이 더 늦으면 '그 재가동을 다음 박으로 당기기')
 *          9단계 I-f: 그 대안은 그 박에 그 배우(당기기면 재가동한 배우)가 빈 칸이고 재가동이 받아들여질 때만(restartSlotOk), 아니면 '정지를 빼기'만
 *  - 옮기기: '옮기기를 빼거나 장치를 원래 자리(…)로 되돌리기' · 가동 · 설치 · 연결
 */
export function culpritFixText(level: LevelData, bl: BlameResult, ctx: { struct: SimResult; plan: Plan }): string {
  const c = bl.culprit!;
  const a = c.action;
  const rn = level.roles.find((r) => r.id === bl.roleId)?.name ?? bl.roleId;
  const b = c.beat;
  if (c.via === 'intruder') {
    // 8단계 G1: 그 역할 교대 장치 밖의 장치(연결 여부 무관 — 큰 우산·연결 안 된 예비 장치)가 부위 창에 그림자를 드리움(R-7.4 부위 큐는 창 안 모든 그림자)
    const ih = intruderFixHead(rn, bl.failKind);
    if (a.type === 'install') return `${ih}${b}박 ${toolNameOf(level, a.tool)} 설치를 빼거나 ${rn} 창에 그림자가 닿지 않는 칸에 두기`;
    if (a.type === 'shift') return `${ih}${b}박 ${toolNameOf(level, a.actuator)} 옮기기를 빼거나 ${rn} 창에 그림자가 닿지 않는 칸으로 옮기기`;
  }
  const head = c.via === 'intruder' ? intruderFixHead(rn, bl.failKind) : roleFixHead(rn);
  switch (a.type) {
    case 'tune': {
      const was = tuneBefore(c);
      return `${head}${b}박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기${was ? `(그 전 값 ${was})` : ''}`;
    }
    case 'stop': {
      const nb = b + 1;
      const re = nextRestart(ctx, a.wheel, b);
      if (isRequiredBeat(level, bl.roleId, nb) || (re && re.beat <= nb))
        return `${head}${b}박 정지${re ? `·${re.beat}박 재가동을` : '를'} 빼기${
          isRequiredBeat(level, bl.roleId, nb) ? `(${nb}박이 ${rn} 필수 박(●)이라 바퀴가 멈추면 그 박 동작이 빠짐)` : ''
        }`;
      const why = '(멈춘 박이 빈 박(○)뿐이면 필수 박 동작이 빠지지 않음)';
      if (re) {
        if (restartSlotOk(level, ctx, nb, re.actor, a.wheel)) return `${head}${b}박 정지를 빼거나 ${re.beat}박 재가동을 ${nb}박으로 당기기${why}`;
        return `${head}${b}박 정지·${re.beat}박 재가동을 빼기`;
      }
      if (restartSlotOk(level, ctx, nb, c.actor, a.wheel)) return `${head}${b}박 정지를 빼거나 바로 다음 박(${nb}박)에 재가동${why}`;
      return `${head}${b}박 정지를 빼기`;
    }
    case 'shift': {
      const from = c.before.kind === 'actuator' && c.before.cell ? `(${cellLabel(level, c.before.cell)})` : '';
      return `${head}${b}박 옮기기를 빼거나 장치를 원래 자리${from}로 되돌리기(옮긴 자리에선 그림자 크기·위치가 목표와 달라짐)`;
    }
    case 'start':
      return `${head}${b}박 ${stoppedBeforeBeat(ctx, a.wheel, b) ? '재가동' : '가동'}을 빼거나 가동 박·바퀴 주기·위상을 다시 맞추기`;
    case 'install':
      return `${head}${b}박 설치를 빼거나 설치 자리(레일·열 — 조명 쪽일수록 그림자가 큼)를 바꾸기`;
    default:
      return `${head}${b}박 연결을 빼거나 못·캠 연결(어느 바퀴·어느 장치)을 바꾸기`;
  }
}

// ───────────── 9단계: 값 바꾸기(culpritChange)·교대 실패 지목(blameHandover) 문구 ─────────────

/** 값 바꾸기·빼기 후보의 원래 계획 항목 행동(넣기면 넣을 행동) */
function entryAction(ctx: { plan: Plan }, c: { entryIndex: number; action: Action }): Action {
  return c.entryIndex >= 0 ? ctx.plan.entries[c.entryIndex]?.action ?? c.action : c.action;
}

/**
 * 값 바꾸기 처방(H3·H5): 조정 '{b}박 조정을 주기 P·위상 p로 바꾸기(지금 주기 P·위상 q)' · 설치 '{b}박 {도구} 설치 칸을 {칸}으로 바꾸기(지금 {칸})'
 * · 옮기기 '{b}박 {도구} 옮길 칸을 {칸}으로 바꾸기(지금 {칸})'. 해당 없으면 null.
 */
export function changeFixText(
  level: LevelData,
  c: { beat: number; entryIndex: number; action: Action; change: HandoverChange | null },
  ctx: { plan: Plan },
  rej = '',
): string | null {
  const ch = c.change;
  const o = entryAction(ctx, c);
  const b = c.beat;
  if (ch?.kind === 'tune')
    return `${b}박 조정을 주기 ${ch.period}·위상 ${josa(String(ch.phase), '(으)로')} 바꾸기${o.type === 'tune' ? `(지금 주기 ${o.period}·위상 ${o.phase}${rej})` : rej ? `(지금${rej})` : ''}`;
  if (ch?.kind === 'install' && o.type === 'install')
    return `${b}박 ${toolNameOf(level, o.tool)} 설치 칸을 ${josa(cellLabel(level, ch.cell), '(으)로')} 바꾸기(지금 ${cellLabel(level, o.cell)}${rej})`;
  if (ch?.kind === 'shift' && o.type === 'shift')
    return `${b}박 ${toolNameOf(level, o.actuator)} 옮길 칸을 ${josa(cellLabel(level, ch.cell), '(으)로')} 바꾸기(지금 ${cellLabel(level, o.cell)}${rej})`;
  if (ch?.kind === 'attach' && o.type === 'attach') {
    const f = attachFields(level, ch, o);
    return `${b}박 ${toolNameOf(level, o.tool)} 연결 ${f.to} 바꾸기(지금 ${f.now}${rej})`;
  }
  return null;
}

/** 동력원(바퀴·기계식 큐) 표시 이름 */
function sourceNameOf(level: LevelData, id: string): string {
  return level.wheels.find((w) => w.id === id)?.name ?? level.cues.find((q) => q.id === id)?.name ?? id;
}

/**
 * 10단계 [J2] 연결 값 바꾸기의 바뀐 칸(엔진 change.changed 순 — 없으면 값이 다른 칸): to = '바퀴를 턱 바퀴로·작동기를 빨래집게로', now = '날개 바퀴·머리 경첩'.
 * 칸 이름: 동력원이 바퀴면 '바퀴'(기계식 큐면 '동력원') · '작동기' · '도구'(못·캠·래치).
 */
function attachFields(
  level: LevelData,
  ch: Extract<HandoverChange, { kind: 'attach' }>,
  o: Extract<Action, { type: 'attach' }>,
): { to: string; now: string } {
  const keys = (ch.changed.length ? ch.changed : (['source', 'tool', 'actuator'] as const).filter((k) => o[k] !== ch[k])) as Array<'tool' | 'source' | 'actuator'>;
  const isWheel = (id: string) => level.wheels.some((w) => w.id === id);
  const label = (k: 'tool' | 'source' | 'actuator') => (k === 'source' ? (isWheel(ch.source) && isWheel(o.source) ? '바퀴' : '동력원') : k === 'actuator' ? '작동기' : '도구');
  const name = (k: 'tool' | 'source' | 'actuator', v: string) => (k === 'source' ? sourceNameOf(level, v) : toolNameOf(level, v));
  return {
    to: keys.map((k) => `${josa(label(k), '을/를')} ${josa(name(k, ch[k]), '(으)로')}`).join('·'),
    now: keys.map((k) => name(k, o[k])).join('·'),
  };
}

/**
 * 값 바꾸기 조건절(원인 줄): '조정을 주기 P·위상 p로 바꾸면' · '설치 칸을 {칸}으로 바꾸면' · '옮길 칸을 {칸}으로 바꾸면'
 * · 10단계 [J2] '바퀴를 턱 바퀴로 바꾸면'(연결 값 — 원래 연결이 필요) · '{b}박으로 옮기면'(박 옮기기)
 */
function changeClause(level: LevelData, ch: HandoverChange | null, o?: Action): string | null {
  if (ch?.kind === 'tune') return `조정을 주기 ${ch.period}·위상 ${josa(String(ch.phase), '(으)로')} 바꾸면`;
  if (ch?.kind === 'install') return `설치 칸을 ${josa(cellLabel(level, ch.cell), '(으)로')} 바꾸면`;
  if (ch?.kind === 'shift') return `옮길 칸을 ${josa(cellLabel(level, ch.cell), '(으)로')} 바꾸면`;
  if (ch?.kind === 'attach' && o?.type === 'attach') return `${attachFields(level, ch, o).to} 바꾸면`;
  if (ch?.kind === 'move') return `${ch.toBeat}박으로 옮기면`;
  return null;
}

/**
 * 10단계 [J2]: 원래 계획 항목이 엔진에 거부됐으면(HandoverCandidate.rejectedReason) '(지금 …' 괄호 안에 붙일 말 ' — 거부됨: {사유}'(계획 점검 문구, 없으면 엔진 사유 문구). 없으면 ''.
 */
function rejectedNote(c: { beat: number; actor: ActorId; rejectedReason?: string | null }, ctx: { issues?: readonly PlanIssue[] }): string {
  if (!c.rejectedReason) return '';
  const msg = ctx.issues?.find((i) => i.beat === c.beat && i.actorId === c.actor)?.message ?? rejectMessage(c.rejectedReason as Parameters<typeof rejectMessage>[0]);
  return ` — 거부됨: ${msg}`;
}

/** 10단계 [J2]: 교대 편집의 [N박 보기] — 박 옮기기면 옮길 박(새 박), 그 밖은 그 편집 박(넣기는 넣을 박)·그 배우 */
export function handoverEditGo(c: Pick<HandoverCandidate, 'beat' | 'actor' | 'change'>): { beat: number; actor: ActorId } {
  return c.change?.kind === 'move' ? { beat: c.change.toBeat, actor: c.actor } : { beat: c.beat, actor: c.actor };
}

/** 빼기 처방의 행동 낱말: 조정 · 정지 · 가동/재가동 · {도구} 설치 · {도구} 옮기기 · {도구} 연결 */
function dropWord(level: LevelData, c: { beat: number; action: Action }, ctx: { struct: SimResult; plan: Plan }): string {
  const a = c.action;
  switch (a.type) {
    case 'tune':
      return '조정';
    case 'stop':
      return '정지';
    case 'start':
      return stoppedBeforeBeat(ctx, a.wheel, c.beat) ? '재가동' : '가동';
    case 'install':
      return `${toolNameOf(level, a.tool)} 설치`;
    case 'shift':
      return `${toolNameOf(level, a.actuator)} 옮기기`;
    case 'attach':
      return `${toolNameOf(level, a.tool)} 연결`;
    default:
      return '행동';
  }
}

const wheelNameOf = (level: LevelData, id: string) => level.wheels.find((w) => w.id === id)?.name ?? '바퀴';

/**
 * 9단계 [H3] 교대 실패 편집 처방(blameHandover culprit — 계산으로 확인됨). 끝에 ' — 그러면 {H}박 {부위} 교대 성공(다시 계산해 확인)'.
 *  - 바꾸기 '{b}박 조정을 주기 P·위상 p로 바꾸기(지금 주기 P·위상 q)' / '{b}박 {도구} 설치 칸을 {칸}으로 바꾸기(지금 {칸})'
 *    (멈춘 바퀴 retune 재사용이면 ' · {s}박에 {배우}가 {바퀴} ‘가동’(그 박 빈 칸에 넣기)')
 *  - 빼기 '{b}박 {행동}을 빼기' · 넣기 '{b}박에 {배우}가 {바퀴}를 주기 P·위상 p로 조정(그 박 빈 칸에 넣기)' / '{b}박에 {배우}가 {바퀴} ‘가동’(그 박 빈 칸에 넣기 — 다음 박부터 효력)'
 */
export function handoverEditFixText(
  level: LevelData,
  c: HandoverCandidate,
  ctx: { struct: SimResult; plan: Plan; issues?: readonly PlanIssue[] },
  H: number,
  rn: string,
): string {
  return `${handoverEditStepText(level, c, ctx)}${handoverOkTail(H, rn)}`;
}

/**
 * 교대 편집 하나의 처방 글(끝 ' — 그러면 …' 없이 — handoverEditFixText 의 본문, 14단계 [N2] 두 편집 묶음의 각 편집도 이 글):
 * 빼기 '{b}박 {행동}을 빼기' · 박 옮기기 '{b}박 {행동}을 {b2}박으로 옮기기' · 넣기 '{b}박에 {배우}가 …(그 박 빈 칸에 넣기)' · 값 바꾸기 changeFixText(+ 함께 가동).
 */
export function handoverEditStepText(
  level: LevelData,
  c: Pick<HandoverCandidate, 'beat' | 'actor' | 'action' | 'entryIndex' | 'removed' | 'change' | 'inserted' | 'alsoStart' | 'rejectedReason'>,
  ctx: { struct: SimResult; plan: Plan; issues?: readonly PlanIssue[] },
): string {
  const b = c.beat;
  const a = c.action;
  const who = nameOf(level, c.actor);
  const rej = rejectedNote(c, ctx);
  if (c.removed) return `${b}박 ${josa(dropWord(level, c, ctx), '을/를')} 빼기`;
  if (c.change?.kind === 'move') {
    // 10단계 [J2](d): '{b}박 {행동}을 {b2}박으로 옮기기' — 원래 박은 비우고 같은 배우의 b2 박 빈 칸에 같은 행동
    const o = { beat: b, action: entryAction(ctx, c) };
    return `${b}박 ${josa(dropWord(level, o, ctx), '을/를')} ${c.change.toBeat}박으로 옮기기${rej ? `(지금 ${b}박에서는 ${rej.slice(3)})` : ''}`;
  }
  if (c.inserted) {
    if (a.type === 'tune' && c.change?.kind === 'tune')
      return `${b}박에 ${josa(who, '이/가')} ${josa(wheelNameOf(level, a.wheel), '을/를')} 주기 ${c.change.period}·위상 ${josa(String(c.change.phase), '(으)로')} 조정(그 박 빈 칸에 넣기)`;
    if (a.type === 'start') return `${b}박에 ${josa(who, '이/가')} ${wheelNameOf(level, a.wheel)} ‘가동’(그 박 빈 칸에 넣기 — 다음 박부터 효력)`;
    // 10단계 [J2](c): 빠진 연결·설치·옮기기 넣기 — '{b}박에 {배우}가 {행동}(그 박 빈 칸에 넣기)'
    return `${b}박에 ${josa(who, '이/가')} ${describeAction(level, a)}(그 박 빈 칸에 넣기)`;
  }
  const t = changeFixText(level, c, ctx, rej) ?? `${b}박 행동을 ‘${describeAction(level, a)}’로 바꾸기${rej ? `(지금${rej})` : ''}`;
  const st = c.alsoStart;
  const w = a.type === 'tune' ? wheelNameOf(level, a.wheel) : '바퀴';
  return `${t}${st ? ` · ${st.beat}박에 ${josa(nameOf(level, st.actor), '이/가')} ${w} ‘가동’(그 박 빈 칸에 넣기)` : ''}`;
}

/**
 * 9단계 [H3·H6 a] 다른 부위 교대 실패 줄의 지목: '{b}박 {배우}: {원래 행동} — {이 행동을 빼면 | 조정을 … 바꾸면 | …} {H}박 {부위} 교대 성공(다시 계산해 확인)'
 * (넣기: '{b}박 {배우}: (빈 칸) — {바퀴}를 주기 P·위상 p로 조정해 넣으면 …').
 */
export function handoverEditCauseText(
  level: LevelData,
  c: HandoverCandidate,
  ctx: { struct: SimResult; plan: Plan; issues?: readonly PlanIssue[] },
  H: number,
  rn: string,
): string {
  const ok = `${H}박 ${rn} 교대 성공(다시 계산해 확인)`;
  const who = `${c.beat}박 ${nameOf(level, c.actor)}`;
  const a = c.action;
  if (c.inserted && c.change?.kind !== 'move') {
    if (a.type === 'tune' && c.change?.kind === 'tune')
      return `${who}: (빈 칸) — ${josa(wheelNameOf(level, a.wheel), '을/를')} 주기 ${c.change.period}·위상 ${josa(String(c.change.phase), '(으)로')} 조정해 넣으면 ${ok}`;
    if (a.type === 'start') return `${who}: (빈 칸) — ${wheelNameOf(level, a.wheel)} ‘가동’을 넣으면 ${ok}`;
    const d = describeAction(level, a);
    return `${who}: (빈 칸) — ‘${d}’${josa(d, '을/를').slice(d.length)} 넣으면 ${ok}`;
  }
  if (c.removed) return `${who}: ${blameActText(level, c, ctx)} — 이 행동을 빼면 ${ok}`;
  const o = entryAction(ctx, c);
  // 10단계 [J2]: 원래 항목이 거부됐으면 '(거부됨: …)'
  const rej = rejectedNote(c, ctx);
  const was = `${describeAction(level, o)}${rej ? `(${rej.slice(3)})` : ''}`;
  const cl = changeClause(level, c.change, o) ?? '값을 바꾸면';
  const st = c.alsoStart ? ` ${c.alsoStart.beat}박에 가동도 넣으면` : '';
  return `${who}: ${was} — ${st ? cl.replace(/면$/, '고') + st : cl} ${ok}`;
}

/** 9단계 [H3] blameHandover residual(G3 꼬리): ' (이것만 고치면 45박 막차 놓침(맏이)으로 다시 멈춤 — 고친 뒤 다시 진행해 확인)' */
export function handoverResidualText(level: LevelData, r: HandoverResidual): string {
  const who = r.roleId ? level.roles.find((x) => x.id === r.roleId)?.name ?? r.roleId : r.actorId ? nameOf(level, r.actorId) : null;
  return ` (이것만 고치면 ${r.beat}박 ${josaParen(`${failLabel(level, r.reason)}${who ? `(${who})` : ''}`, '(으)로')} 다시 멈춤 — 고친 뒤 다시 진행해 확인)`;
}

/**
 * 10단계 [J3·J4]: 계산된 편집(교대 편집·멈춘 바퀴·위상 편집)의 끝 꼬리 — 잔여(이 편집 뒤 처음 난 실패, G3)는 handoverResidualText,
 * 패널 실패 박의 같은 박 동반 실패(residual.coFailure 또는 coFailures)는 coFailureText. 둘 다 없으면 ''.
 */
export function editTailText(level: LevelData, r: HandoverResidual | null | undefined, cos: readonly CoFailure[] = []): string {
  const res = r && !r.coFailure ? handoverResidualText(level, r) : '';
  const co = cos.length ? cos : r?.coFailure ? [{ beat: r.beat, reason: r.reason, ...(r.roleId ? { roleId: r.roleId } : {}), ...(r.actorId ? { actorId: r.actorId } : {}) }] : [];
  // 잔여가 패널 실패 박보다 앞이면(그 박에서 다시 멈춤) 동반 실패 꼬리는 쓰지 않는다 — 그 박까지 가지 못함
  return res + (co.length && (!r || r.coFailure || r.beat >= co[0]!.beat) ? coFailureText(level, co) : '');
}


/**
 * 9단계 [H3] 교대 편집을 찾지 못했을 때 일반 교대 처방 끝 단서(G7): 한도로 시험을 다 못 했으면 '확인하지 못함',
 * 대상 장치가 없으면(위상 무관 교대 장치 G 가 비었음 — 계산으로 확인) '어느 위상으로도 창에 닿는 연결된 장치가 없음', 그 밖은 '편집 하나로는 …'.
 */
export function handoverCaveat(hb: HandoverBlame | null, H: number, rn = '부위'): string {
  if (!hb) return '';
  if (hb.exhausted) return ' (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — 여러 행동이 겹쳤을 수 있음)';
  if (!hb.devices.actuators.length) return ` (${H}박에 ${rn} 창에 그림자가 닿는 연결된 장치가 바퀴 위상을 바꿔도 없음 — 계산해 봄)`;
  return ` (행동 하나만 바꿔서는 ${H}박 교대가 고쳐지지 않을 수 있음 — ${H}박 앞 장치 행동들을 함께 확인)`;
}

/**
 * 15단계 [V4] 교대 실패 원인 줄의 창 사실(엔진 HandoverBlame.windowDevices·missingBench — 예산 없는 계산 사실, 원래 진행 T 박 시작 상태):
 * 그 부위 창에 그림자가 닿을 수 있는 칸(deviceWindowCells — R-5.8)에 놓인 비고정 작동기가 하나도 없으면 ' · {부위} 창 안에 설치된 장치 없음', 그 역할 배우의 처음 작업대
 * 작동기 가운데 창에 닿을 수 있는데 계획에 설치 예약이 없는 것(benchGaps)이 있으면 '({배우} 작업대의 {장치·…} 설치 예약 없음)'을 붙인다. 엔진 교대 사유 꼬리가 창 안 장치를
 * 이미 늘어놓았으면(' · {부위} 창 안 장치: …') 쓰지 않는다. 처방이 아니다(계산한 사실만 — '설치 넣기' 처방은 엔진 후보 무리 (7) 'bench' 가 확인한 것만 처방·묶음 줄로).
 */
export function windowFactText(level: LevelData, hb: Pick<HandoverBlame, 'windowDevices' | 'missingBench'> | null | undefined, part: string, holder: string, reason?: string | null): string {
  if (!hb?.windowDevices || hb.windowDevices.length || (reason ?? '').includes('창 안 장치:')) return '';
  const miss = (hb.missingBench ?? []).map((id) => toolNameOf(level, id));
  return ` · ${part} 창 안에 설치된 장치 없음${miss.length ? `(${holder} 작업대의 ${miss.join('·')} 설치 예약 없음)` : ''}`;
}

/** 9단계 H2: 의심 (1) 갈래 culprit 의 의심 확인을 예산으로 하지 못했을 때 처방 끝 단서 */
export const SUSPICION_UNCHECKED = ' (이것으로 의심이 한도 밑으로 내려가는지는 다시 계산 한도를 넘어 확인하지 못함)';

/** 10단계 J6: 그 편집만 한 반사실의 실패 박 의심이 한도 이상임이 계산으로 확인됐을 때 처방 끝 단서 */
export function suspicionStaysText(F: number): string {
  return ` (이것만으로는 ${F}박 의심이 한도 밑으로 내려가지 않음 — 계산해 봄)`;
}

/**
 * 10단계 [J6]: 의심 (3) 갈래(주 지목 없음)에서 '오차 박을 탭해' 줄보다 앞으로 옮긴 걸쇠 유지 지목 처방의 끝 단서 — 의심 쪽은 계산으로 확인된 것만.
 *  - 그 지목(culprit → 묶음 → 값 바꾸기)의 반사실 의심(culpritSuspicion — 역할 큐 지목을 판정 진행으로 이어 셈)이 F 에서 한도 이상이거나,
 *    빼기 지목이고 의심 반사실(blameSuspicion)이 같은 항목을 빼 보고 F 의심이 한도 이상이었으면 suspicionStaysText(F),
 *  - 그 밖(셈하지 못함·다른 까닭으로 고쳐짐 아님)은 SUSPICION_UNCHECKED(9단계 (1) 갈래와 같은 단서 — 역할 큐가 통과함만 단정).
 */
export function holdSuspicionCaveat(level: LevelData, bl: BlameResult, sb: SuspicionBlame | null, F: number): string {
  const lim = level.suspicionLimit;
  const cs = bl.culpritSuspicion;
  if (cs && !cs.ok && cs.after !== null && cs.after >= lim) return suspicionStaysText(F);
  const c = bl.culprit;
  const sc = c && sb ? sb.candidates.find((x) => x.beat === c.beat && x.actor === c.actor && !x.change && !x.inserted) : undefined;
  if (sc?.tested && sc.fixes === false && sc.after !== null && sc.after >= lim) return suspicionStaysText(F);
  return SUSPICION_UNCHECKED;
}

/** culprit 이 없을 때 첫 지목 줄 끝에 붙이는 말(시험했으면 '하나만 빼서는 고쳐지지 않음', 한도로 못 했으면 '확인하지 못함') */
export const NO_SINGLE_FIX = ' (이 행동 하나만 빼서는 고쳐지지 않음 — 여러 행동이 겹쳤을 수 있음)';
export const NOT_CHECKED = ' (다시 계산 한도를 넘어 확인하지 못함 — 여러 행동이 겹쳤을 수 있음)';

/** 8단계 G7: culprit(과 묶음)이 없을 때 첫 고칠 것 끝에 붙이는 단서 — D2 대체 지목을 처방으로 단정하지 않는다. F = 그 역할 큐가 처음 실패한 박 */
export function mayNotFixText(F: number): string {
  return ` (이 행동 하나만 바꿔서는 고쳐지지 않을 수 있음 — ${F}박 앞 장치 행동들을 함께 확인)`;
}

/** 10단계: G7 단서의 한도 소진 판 — 반사실 시험을 한도(예산·시도 수)로 다 하지 못했을 때(엔진 BlameResult.exhausted) */
export function notCheckedFixText(F: number): string {
  return ` (다시 계산 한도를 넘어 고칠 행동을 확인하지 못함 — ${F}박 앞 장치 행동들을 함께 확인)`;
}

/** 10단계: culprit·묶음·값 바꾸기가 없을 때의 G7 단서 — 한도로 다 시험하지 못했으면 notCheckedFixText, 다 시험했으면 mayNotFixText */
function g7Caveat(bl: Pick<BlameResult, 'exhausted' | 'failBeat'> | null | undefined): string {
  return bl ? (bl.exhausted ? notCheckedFixText(bl.failBeat) : mayNotFixText(bl.failBeat)) : '';
}

/**
 * 10단계 [J1]: D2 첫 지목 후보를 빼면 그 역할 큐는 통과하지만 '고쳐짐' 확인(교대 보존·새 실패·의심 앞당김)에 걸렸을 때 그 원인 줄 끝 —
 * ' (이 행동을 빼면 {F}박(●) {부위} 큐는 통과하지만 {H}박 {부위} 교대를 잃음 — 계산해 봄)'. why = editRejectText.
 */
function removeRejectText(bl: Pick<BlameResult, 'failBeat' | 'failKind' | 'roleId'> & { rn?: string }, why: string): string {
  return ` (이 행동을 빼면 ${bl.failBeat}박(${bl.failKind === 'hold' ? '○' : '●'}) ${bl.rn ?? '부위'} ${bl.failKind === 'hold' ? '제자리' : '큐'}는 통과하지만 ${why} — 계산해 봄)`;
}

/** 8단계 G3: culprit(또는 묶음)만 고친 계획에서 그 역할 큐가 다시 어긋나는 박 — 첫 고칠 것 끝에 붙인다 */
export function residualText(rn: string, r: BlameResidual): string {
  const where = r.kind === 'hold' ? `${r.beat}박(○) ${rn} 제자리` : `${r.beat}박(●) ${rn} 큐`;
  return ` (이것만 고치면 ${where}에서 다시 어긋남 — 고친 뒤 다시 진행해 확인)`;
}

/** 8단계 G1: 침입 장치 처방 머리 — '꼬리 창에 다른 장치 그림자가 들면 꼬리 큐가 어긋남 — ' */
function intruderFixHead(rn: string, kind: 'required' | 'hold'): string {
  return `${rn} 창에 다른 장치 그림자가 들면 ${rn} ${kind === 'hold' ? '제자리가' : '큐가'} 어긋남 — `;
}

function toolNameOf(level: LevelData, id: string): string {
  return level.tools.find((t) => t.id === id)?.name ?? id;
}

/**
 * 교대 뒤 그 역할 큐 실패의 지목 줄(R-12.14): 반사실 지목 bl 이 있으면 그것으로, 없으면 D2 지목(stuckDevicePointers)으로.
 *  - culprit 있음: 원인 = culprit 줄(+ 정지면 짝 재가동 줄), 고칠 것 = culpritFixText([b박 보기] = 그 박·그 배우)
 *  - culprit 없음(bl 은 있음): D2 지목(noop 후보 제외) 첫 줄 끝에 NO_SINGLE_FIX(그 행동을 시험해 안 고쳐짐) / NOT_CHECKED(한도로 시험 못 함).
 *    보조 묶음(culpritGroup — 같은 값을 다시 건 noop 과 함께 빼면 고쳐짐)이 있으면 그 줄과 '함께 빼기' 처방.
 *    묶음도 없으면 D2 처방 끝에 mayNotFixText(F)(8단계 G7 — 걸쇠 유지·필수 박 두 갈래 모두; 10단계: 한도로 다 시험 못 했으면 notCheckedFixText — g7Caveat)
 *  - bl 없음(교대 성공·교대 뒤 큐 실패가 없음 등): 예전 D2 지목 그대로
 *  - 8단계 G3: culprit(또는 묶음)의 residual 이 있으면 첫 고칠 것 끝에 residualText. G1: culprit.via = 'intruder' 면 침입 장치 처방(culpritFixText)
 *  - 9단계 H5: culprit·묶음이 없고 값 바꾸기(culpritChange)가 있으면 원인 '{b}박 {배우}: {행동} — 조정을 … 바꾸면 F박 … 통과함(다시 계산해 확인)'
 *    + 처방 '{b}박 조정을 주기 P·위상 p로 바꾸기(지금 …)'(D2 대체 지목은 쓰지 않음)
 */
function roleBlameLines(
  level: LevelData,
  roleId: RoleId,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan },
  beforeBeat: number,
  bl: BlameResult | null,
  tl?: Pick<Tails, 'co' | 'side' | 'keep' | 'defer' | 'lose'>,
  Fp: number = beforeBeat,
): { causes: DiagLine[]; fix: DiagLine; extra: DiagLine[]; meta: FixMeta } {
  const rn = level.roles.find((r) => r.id === roleId)?.name ?? roleId;
  // 11단계: 지목 처방 꼬리 — 새 거부(K7) · 잔여(G3) · 같은 박 동반 실패(K3 — 그 실패의 원래 처방이 함께 성립할 때만 '따로 고침', 아니면 단서)
  // 12단계 [L5]: 잔여 예고 = 그 역할 큐의 다시 어긋남(residual)과 F 뒤 패널 박까지 처음 난 다른 새 실패(freshFailure) 중 이른 것 — 새 실패가 패널 박 앞이면
  // 그 박에서 멈추므로 동반 실패 꼬리는 쓰지 않는다(editTailText 와 같음)
  const fresh = (b: BlameResult) => (b.freshFailure && (!b.residual || b.freshFailure.beat < b.residual.beat) ? b.freshFailure : null);
  const coT = (b: BlameResult) => {
    const cos = b.coFailures ?? [];
    const ff = fresh(b);
    if (ff && cos.length && ff.beat < cos[0]!.beat) return '';
    return tl ? tl.co(b.edit, cos) : coFailureText(level, cos);
  };
  const resT = (b: BlameResult) => {
    const ff = fresh(b);
    return ff ? handoverResidualText(level, ff) : b.residual ? residualText(rn, b.residual) : '';
  };
  // 12단계 [L1·L5·L6]: 부작용 꼬리(목표 = 그 역할 큐 실패 박 F) — 목표 뒤는 남은 예산에서(tl.side)
  const nrT = (b: BlameResult) => (tl ? tl.side(b, b.edit, b.failBeat) : sideEffectTailText(level, b));
  const L = (kind: DiagLine['kind'], text: string, beat: number | null, actorId: ActorId | null): DiagLine => ({ kind, text, beat, actorId });
  // 12단계 [L4]: 계산된 지목 처방(culprit·값 바꾸기·묶음)과 그것이 패널 박 Fp 의 앞 항목을 악화시키지 않음이 확인됐는가
  const meta = (b: BlameResult): FixMeta => blameMeta(b, Fp);
  if (bl?.culprit) {
    const c = bl.culprit;
    const causes = [L('cause', culpritCauseText(level, bl, ctx), c.beat, c.actor)];
    const extra: DiagLine[] = [];
    const fixText = culpritFixText(level, bl, ctx);
    if (c.action.type === 'stop') {
      const re = nextRestart(ctx, c.action.wheel, c.beat);
      const wn = level.wheels.find((w) => w.id === (c.action as { wheel: string }).wheel)?.name ?? '바퀴';
      if (re) causes.push(L('cause', `${re.beat}박 ${nameOf(level, re.actor)}: ${wn} 재가동`, re.beat, re.actor));
      // J6: 처방이 다른 배우의 재가동까지 짚으면(정지·재가동 함께 빼기 / 재가동 당기기) 그 편집은 다음 고칠 것 줄로
      if (re && re.actor !== c.actor && fixText.includes(`${re.beat}박 재가동`)) {
        const pull = /재가동을 (\d+)박으로 당기기/.exec(fixText);
        extra.push(
          pull
            ? L('fix', `또는(${c.beat}박 정지를 두면) — ${re.beat}박 ${nameOf(level, re.actor)}: ${wn} 재가동을 ${pull[1]}박으로 당기기`, re.beat, re.actor)
            : partnerLine(level, `${c.beat}박 정지 빼기`, re, `${wn} 재가동 빼기`),
        );
      }
    }
    return { causes, fix: L('fix', `${fixText}${nrT(bl)}${resT(bl)}${coT(bl)}`, c.beat, c.actor), extra, meta: meta(bl) };
  }
  if (bl && !bl.culpritGroup && bl.culpritChange) {
    // 9단계 H5: 빼기·묶음으로 못 찾고 값 바꾸기 시험에서 고쳐짐 — '{b}박 {배우}: {행동} — 조정을 … 바꾸면 F박 … 통과함' + '{b}박 조정을 … 바꾸기(지금 …)'
    const c = bl.culpritChange;
    const cl = changeClause(level, c.change) ?? '값을 바꾸면';
    const head = c.via === 'intruder' ? intruderFixHead(rn, bl.failKind) : roleFixHead(rn);
    const t = changeFixText(level, c, ctx) ?? `${c.beat}박 행동을 ‘${describeAction(level, c.action)}’로 바꾸기`;
    return {
      causes: [L('cause', `${c.beat}박 ${nameOf(level, c.actor)}: ${describeAction(level, entryAction(ctx, c))} — ${cl} ${blameCueText(rn, bl)}가 통과함(다시 계산해 확인)`, c.beat, c.actor)],
      fix: L('fix', `${head}${t}${nrT(bl)}${resT(bl)}${coT(bl)}`, c.beat, c.actor),
      extra: [],
      meta: meta(bl),
    };
  }
  const noop = new Set((bl?.candidates ?? []).filter((x) => x.noop).map((x) => `${x.beat}|${x.actor}`));
  const ptrs = stuckDevicePointers(level, roleId, ctx, beforeBeat, { exclude: noop });
  const candOf = (p: { beat: number; actor: ActorId }) => bl?.candidates.find((x) => x.beat === p.beat && x.actor === p.actor);
  const group = bl?.culpritGroup ?? null;
  const causes: DiagLine[] = [];
  for (const p of ptrs) {
    if (group && !p.primary) continue; // 묶음 줄이 그 자리를 대신한다
    const cd = candOf(p);
    // 10단계 J1: 빼면 그 역할 큐는 통과하지만 '고쳐짐' 확인(교대 보존·새 실패·의심 앞당김)에 걸린 후보는 그 이유(계산 사실)를 — '빼서는 고쳐지지 않음'만으로는 오해
    const why = cd?.tested && cd.fixes === false ? editRejectText(level, { breaks: cd.breaks ?? null, failure: cd.failure ?? null, raised: cd.raised ?? null }) : '';
    const tail = bl && p.primary ? (why ? removeRejectText({ ...bl, rn }, why) : cd?.tested && cd.fixes === false ? NO_SINGLE_FIX : NOT_CHECKED) : '';
    causes.push(L('cause', `${p.text}${tail}`, p.beat, p.actor));
  }
  const prim = ptrs.find((p) => p.primary);
  const was = bl && prim?.kind === 'tune' ? tuneBefore(candOf(prim)) : undefined;
  if (bl && group) {
    const all = [group.lead, ...group.restatements];
    const beats = all.map((x) => `${x.beat}박`).join('·');
    const who = [...new Set(all.map((x) => nameOf(level, x.actor)))].join('·');
    const rs = group.restatements;
    causes.push(
      L(
        'cause',
        `${beats} ${who}: ${blameActText(level, group.lead, ctx)}(${rs.map((x) => `${x.beat}박`).join('·')}은 같은 값 다시 걸기) — ${all.length === 2 ? '둘 다' : '모두'} 빼면 ${blameCueText(rn, bl)}가 통과함(다시 계산해 확인)`,
        rs[0]!.beat,
        rs[0]!.actor,
      ),
    );
    const kw = group.lead.action.type === 'tune' ? '조정을' : group.lead.action.type === 'stop' ? '정지를' : '가동을';
    const gw = tuneBefore(group.lead);
    const fixText =
      group.lead.action.type === 'tune'
        ? `${roleFixHead(rn)}${beats} ${kw} 함께 빼거나 바퀴 주기·위상을 다시 맞추기${gw ? `(그 전 값 ${gw})` : ''}`
        : `${roleFixHead(rn)}${beats} ${kw} 함께 빼기`;
    // J6: 묶음에 다른 배우의 같은 값 다시 걸기가 있으면 그 배우 몫을 다음 고칠 것 줄로(배우마다 한 줄, [그 배우의 첫 박 보기])
    const word = kw.slice(0, -1);
    const extra: DiagLine[] = [];
    for (const a of [...new Set(rs.map((x) => x.actor))].filter((a) => a !== group.lead.actor)) {
      const mine = rs.filter((x) => x.actor === a);
      extra.push(partnerLine(level, `${group.lead.beat}박 ${word} 빼기`, mine[0]!, `${mine.map((x) => `${x.beat}박`).join('·')} 같은 값 ${kw} 빼기`, false));
    }
    return { causes, fix: L('fix', `${fixText}${nrT(bl)}${resT(bl)}`, group.lead.beat, group.lead.actor), extra, meta: meta(bl) };
  }
  // G7: 반사실 지목을 했는데 culprit·묶음이 없으면 D2 대체 처방을 단정하지 않는다(그 역할 큐가 처음 실패한 박 F 를 함께 적음).
  // 10단계: 한도(예산·시도 수)로 후보를 다 시험하지 못했으면 '하나만 바꿔서는 …' 대신 '확인하지 못함'(엔진 exhausted — 시험하지 않은 것을 말하지 않음)
  const caveat = g7Caveat(bl);
  // 15단계 [V5] 힌트가 교대를 잃게 하지 않기: G7 단서(한도 '확인하지 못함' · '하나만 바꿔서는 …')가 붙은 D2 힌트가 '{b}박 정지·옮기기·조정을 빼거나 …'로 구체적인 빼기 편집을 짚으면
  // 그 빼기(정지는 짝 재가동까지 — 글이 함께 빼라는 것)가 원래 성공하던 교대를 지키는지 확인한다 — (a) 엔진 반사실이 그 항목 하나를 빼 본 결과(후보 breaks — 잃음, 계산 사실 그대로)
  // 가 있으면 그것, (b) 없으면 판정 없는 진행(handoverKeepProbe — 가중 1/32 × 박, 패널의 다른 꼬리·인사 꼬리를 모두 계산한 뒤 남은 예산에서 — Tails.defer). 잃으면 그 갈래를
  // 명령 없는 사실 단서 '…을 빼면 {H}박 {부위} 교대를 잃음(계산해 봄)'으로(stuckFixText lost), 지키거나 예산이 모자라면 지금 힌트 그대로.
  const hintText = (sub: StuckPointer[], o: { was?: string | null }): string => {
    const base = `${stuckFixText(rn, sub, o)}${caveat}`;
    if (!bl || !tl || !caveat) return base;
    const prim = sub.filter((p) => p.primary);
    const uniq = (xs: StuckPointer[]) => [...new Map(xs.map((p) => [`${p.beat}|${p.actor}`, { beat: p.beat, actor: p.actor }])).values()];
    const groups: Array<{ g: string; drop: Array<{ beat: number; actor: ActorId }> }> = [];
    if (prim.some((p) => p.kind === 'stop')) groups.push({ g: 'stop', drop: uniq([...prim.filter((p) => p.kind === 'stop'), ...sub.filter((p) => p.kind === 'start')]) });
    for (const p of prim.filter((x) => x.kind === 'shift')) groups.push({ g: `shift:${p.beat}|${p.actor}`, drop: [{ beat: p.beat, actor: p.actor }] });
    if (prim.some((p) => p.kind === 'tune')) groups.push({ g: 'tune', drop: uniq(prim.filter((p) => p.kind === 'tune')) });
    if (!groups.length) return base;
    const lostWord = (rb: RoleBeat) => `${rb.beat}박 ${level.roles.find((r) => r.id === rb.roleId)?.name ?? rb.roleId} 교대를 잃음`;
    const known = new Map<string, RoleBeat | null | undefined>();
    for (const gr of groups) {
      if (gr.drop.length !== 1) continue;
      const d = gr.drop[0]!;
      const cd = bl.candidates.find((x) => x.beat === d.beat && x.actor === d.actor);
      if (cd?.tested && cd.fixes === false && cd.breaks && cd.breaks.origOk !== false) known.set(gr.g, { roleId: cd.breaks.roleId, beat: cd.breaks.beat });
    }
    const render = (m: ReadonlyMap<string, RoleBeat | null | undefined>) =>
      `${stuckFixText(rn, sub, {
        ...o,
        lost: (g) => {
          const v = m.get(g);
          return v ? lostWord(v) : null;
        },
      })}${caveat}`;
    hintKeepCount.known += known.size;
    hintKeepCount.lost += known.size;
    // 15단계 보완: 빼기 하나가 교대를 잃게 함이 계산됐으면 묶음 단계의 '빼기 + 잃은 교대 되살리기' 목표로 적는다(묶음 몫으로 확인 — pairStage)
    const loseOf = (gr: (typeof groups)[number], v: RoleBeat | null | undefined) => {
      if (v && gr.drop.length === 1) tl.lose(gr.drop[0]!, v, rn);
    };
    for (const gr of groups) loseOf(gr, known.get(gr.g));
    if (groups.every((gr) => known.has(gr.g))) return render(known);
    return tl.defer(() => {
      const m = new Map(known);
      for (const gr of groups)
        if (!m.has(gr.g)) {
          const v = tl.keep({ drop: gr.drop, put: [] });
          m.set(gr.g, v);
          loseOf(gr, v);
          if (v === undefined) hintKeepCount.limit++;
          else {
            hintKeepCount.probed++;
            if (v) hintKeepCount.lost++;
          }
        }
      return render(m);
    });
  };
  // J6: 첫 지목(같은 박 행동 여럿)의 배우가 둘 이상이면 처방 줄을 배우마다 나눈다 — 첫 줄은 문구의 첫 편집 항목(종류 순: 정지·옮기기·조정·가동·설치·연결)의
  //  배우 몫 + 단서, [그 배우 박 보기]. 다른 배우 몫은 '함께 확인할 것 — {배우}: …' 다음 고칠 것 줄([그 배우 박 보기]). 둘째 지목(짝 재가동·이전 조정)은 모든 줄이 함께 본다.
  const prims = ptrs.filter((p) => p.primary);
  const byKind = [...prims].sort((a, b) => STUCK_KIND_ORDER.indexOf(a.kind) - STUCK_KIND_ORDER.indexOf(b.kind));
  const actors = [...new Set(byKind.map((p) => p.actor))];
  if (actors.length > 1) {
    const sub = (a: ActorId) => ptrs.filter((p) => !p.primary || p.actor === a);
    const wasOf = (a: ActorId) => {
      const tp = prims.find((p) => p.actor === a && p.kind === 'tune');
      return bl && tp ? { was: tuneBefore(candOf(tp)) } : {};
    };
    const head = roleFixHead(rn);
    const first = byKind[0]!;
    const extra = actors.slice(1).map((a) => {
      const p0 = byKind.find((p) => p.actor === a)!;
      return L('fix', `함께 확인할 것 — ${nameOf(level, a)}: ${stuckFixText(rn, sub(a), wasOf(a)).slice(head.length)}`, p0.beat, a);
    });
    return { causes, fix: L('fix', hintText(sub(first.actor), wasOf(first.actor)), first.beat, first.actor), extra, meta: NOT_COMPUTED };
  }
  return { causes, fix: L('fix', hintText(ptrs, was !== undefined ? { was } : {}), ptrs[0]?.beat ?? beforeBeat, ptrs[0]?.actor ?? null), extra: [], meta: NOT_COMPUTED };
}

/**
 * 12단계 [L4] 고칠 것 줄의 성격: computed = 계산으로 확인된 처방(엔진 지목·편집 — '그러면 …(다시 계산해 확인)' 류), safe = 그 편집이 패널 박 Fp 의 다른 실패
 * (같은 박 앞 항목)를 악화시키지 않음이 확인됨 — 편집 첫 박..Fp 판정 진행을 다 했고(예산·가벼운 확인으로 끊기지 않음) Fp 앞 새 실패가 없으며 Fp 의 실패는 원래 있던 것뿐.
 * safe 인 처방만 앞 항목(일반 문구뿐)의 첫 고칠 것으로 올린다(promoteComputed).
 */
interface FixMeta {
  computed: boolean;
  safe: boolean;
  /**
   * 13단계 [M1]: safe 가 아닌 까닭이 '확인이 예산에 끊김'뿐일 때(반증된 것 없음) 그 처방 편집 — 승격 확인 몫(DIAG_PROMO_BUDGET)으로 따로 확인할 대상(promoChecker).
   * 확인이 끝나 실패를 찾은 처방(반증)·편집이 없는 처방은 없음.
   */
  pending?: PlanEditSpec;
  /**
   * 13단계 [M7]: 계산된 처방이지만 이 항목의 실패(패널 실패)는 고치지 못함이 계산으로 확인됨(의심 (3) 갈래 걸쇠 유지 지목의 '이것만으로는 F박 의심이 한도 밑으로
   * 내려가지 않음 — 계산해 봄'). 그 줄은 그대로 두되, L4 승격에서 '첫 항목에 계산된 처방이 있음'으로 치지 않는다(promoPick — 패널 실패를 고친다고 확인된 처방만 올림).
   */
  refutes?: boolean;
  /**
   * 13단계 [M7]: safe 일 때 그 처방을 따른 진행이 패널 박 Fp 에 남긴 실패(엔진 확인 — 동반 실패·Fp 의 잔여). 알 수 없으면 없음.
   */
  remain?: CoFailure[];
}
const NOT_COMPUTED: FixMeta = { computed: false, safe: false };

/** [L4] 역할 큐 지목(blameRoleCue): (iii)·(iv) 를 Fp 까지 확인했고 F 뒤 새 실패가 없으며 그 역할 큐의 다시 어긋남도 Fp 앞이 아님 */
function blameSafe(bl: BlameResult, Fp: number): boolean {
  return !bl.raisedUnchecked && !bl.failureUnchecked && !bl.freshFailure && (!bl.residual || bl.residual.beat >= Fp);
}

/** [L4·M1] 역할 큐 지목 처방의 FixMeta — 확인이 끊겨((iii)·(iv) 미확인) safe 가 아니고 반증(새 실패·Fp 앞 다시 어긋남)도 없으면 승격 확인 몫 대상(pending) */
function blameMeta(bl: BlameResult, Fp: number): FixMeta {
  // [M7] remain: 그 역할 큐가 Fp 에 다시 어긋나면 그것이 Fp 의 어떤 실패인지(잠금 전 오차·잠금 뒤 큐 실패) 정하지 않으므로 모름
  if (blameSafe(bl, Fp))
    return { computed: true, safe: true, ...(!bl.residual || bl.residual.beat > Fp ? { remain: (bl.coFailures ?? []).filter((c) => c.beat === Fp).map((c) => ({ ...c })) } : {}) };
  const refuted = !!bl.freshFailure || (!!bl.residual && bl.residual.beat < Fp);
  return { computed: true, safe: false, ...(!refuted && bl.edit ? { pending: bl.edit } : {}) };
}

/**
 * [L4·M1] 편집 확인(잔여 — 목표 뒤 Fp 까지 판정 진행)이 붙은 처방의 FixMeta: 끊기지 않았으면 residualSafe 그대로, 끊겼으면(엔진은 끊긴 확인의 잔여·동반을 비워 둠 —
 * 반증된 것 없음) 승격 확인 몫 대상(pending = 그 편집). 편집이 없으면 확인할 길이 없어 safe = false.
 */
function editMeta(
  r: HandoverResidual | null | undefined,
  cut: boolean,
  Fp: number,
  orig: readonly FailRecord[],
  edit: PlanEditSpec | null | undefined,
  cos: readonly CoFailure[] = [],
): FixMeta {
  if (!cut) {
    const safe = residualSafe(r, false, Fp, orig);
    return { computed: true, safe, ...(safe ? { remain: fpAll(r, cos, Fp) } : {}) };
  }
  if (r && !residualSafe(r, false, Fp, orig)) return { computed: true, safe: false };
  return { computed: true, safe: false, ...(edit ? { pending: edit } : {}) };
}

/** [L4] 편집 확인(잔여 = 목표 뒤 Fp 까지 처음 난 실패): 끊기지 않았고 Fp 앞 실패가 없으며 Fp 의 것은 동반 실패(원래 있던 같은 실패)이거나 원래 Fp 실패 */
function residualSafe(r: HandoverResidual | null | undefined, cut: boolean, Fp: number, orig: readonly FailRecord[]): boolean {
  if (cut) return false;
  if (!r) return true;
  if (r.coFailure) return true;
  return r.beat >= Fp && orig.some((g) => g.reason === r.reason && (g.roleId ?? null) === (r.roleId ?? null) && (g.actorId ?? null) === (r.actorId ?? null));
}

/**
 * 10단계 [J6]: 교대 실패 처방 줄에 함께 든 다른 배우의 편집 — 다음 고칠 것 줄로([그 박 · 그 배우]). 첫 줄 버튼은 그대로 첫 편집 항목(조정·옮겨 걸기 박).
 *  - 멈춘 바퀴 retune·relink(계산 확인 — 두 편집 함께): '함께 고칠 것({b}박 조정 바꾸기|옮겨 걸기와 함께) — {s}박 {배우}: {바퀴} ‘가동’(그 박 빈 칸에 넣기 — 다음 박부터 효력)'
 *  - 교대 편집의 함께 가동(alsoStart): '함께 고칠 것({b}박 조정 바꾸기와 함께) — {s}박 {배우}: {바퀴} ‘가동’(그 박 빈 칸에 넣기)'
 *  - D1 옮겨 걸기 처방 뒤 '또는 …' 교대 편집이 다른 배우 것이면: '또는 — {b}박 {배우}: (위 ‘또는’ 처방)' 버튼 줄
 * 같은 배우면 줄을 더하지 않는다(그 배우 박 보기 하나로 두 박을 고칠 수 있음).
 */
function handoverPartnerLines(
  level: LevelData,
  restart: { verdict: RestartVerdict; at: { beat: number; actor: ActorId } | null; tuneAt: { beat: number; actor: ActorId } | null } | null,
  hc: HandoverCandidate | null,
  link: { beat: number; actor: ActorId } | null,
): DiagLine[] {
  const out: DiagLine[] = [];
  const v = restart?.verdict;
  const at = restart?.at;
  const tuneAt = restart?.tuneAt;
  if (v && (v.kind === 'retune' || v.kind === 'relink') && at && tuneAt && at.actor !== tuneAt.actor)
    out.push(partnerLine(level, `${tuneAt.beat}박 ${v.kind === 'retune' ? '조정 바꾸기' : '옮겨 걸기'}`, at, `${v.wheelName} ‘가동’(그 박 빈 칸에 넣기 — 다음 박부터 효력)`));
  if (hc) {
    if (link && hc.actor !== link.actor) out.push({ kind: 'fix', text: `또는 — ${hc.beat}박 ${nameOf(level, hc.actor)}: 위 ‘또는’ 처방의 편집`, beat: hc.beat, actorId: hc.actor });
    const st = hc.alsoStart;
    const lead = link ? null : { beat: hc.beat, actor: hc.actor };
    if (st && lead && st.actor !== lead.actor) {
      const w = hc.action.type === 'tune' ? wheelNameOf(level, hc.action.wheel) : '바퀴';
      out.push(partnerLine(level, `${hc.beat}박 조정 바꾸기`, st, `${w} ‘가동’(그 박 빈 칸에 넣기)`));
    }
  }
  return out;
}

/** D2 처방 부분의 순서(stuckFixText 가 문구에 넣는 종류 순) — J6 첫 편집 항목의 배우 */
const STUCK_KIND_ORDER: readonly StuckPointer['kind'][] = ['stop', 'shift', 'tune', 'start', 'install', 'attach'];

/**
 * 10단계 [J6]: 한 처방에 배우가 다른 편집이 함께 들어가면 둘째 배우의 편집을 다음 고칠 것 줄로 — 첫 줄 버튼은 첫 편집 항목의 배우, 이 줄은 [그 편집 박 · 그 배우].
 *  '함께 고칠 것({앞 편집}와 함께) — {b}박 {배우}: {편집}' (beatInText = false 면 '— {배우}: {편집}' — 편집 글에 박이 이미 있을 때)
 */
function partnerLine(level: LevelData, withWhat: string, p: { beat: number; actor: ActorId }, what: string, beatInText = true): DiagLine {
  return { kind: 'fix', text: `함께 고칠 것(${josa(withWhat, '와/과')} 함께) — ${beatInText ? `${p.beat}박 ` : ''}${nameOf(level, p.actor)}: ${what}`, beat: p.beat, actorId: p.actor };
}

/**
 * D1: 교대 꼬리의 '가동 중인 {도구}({칸})' 항목(running)에 못·캠을 건 연결 예약 — beforeBeat 전, 받아들여진 것 중 가장 늦은 것.
 * 도구는 이름+칸 글자로 맞춘다(꼬리 글은 엔진 stuckDeviceHint 형식). entryIndex = plan.entries 안의 위치(E2 probeRelink 용).
 */
function wrongLinkEntry(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan },
  running: string[],
  beforeBeat: number,
): { beat: number; actor: ActorId; tool: string; desc: string; entryIndex: number } | null {
  const ids = toolsByLabel(level, ctx, running, beforeBeat);
  let best: { beat: number; actor: ActorId; tool: string; desc: string; entryIndex: number } | null = null;
  ctx.plan.entries.forEach((e, i) => {
    const a = e.action;
    if (a.type !== 'attach' || e.beat >= beforeBeat || !ids.includes(a.actuator) || !acceptedEntry(ctx, e.beat, e.actor)) return;
    // 같은 박이면 뒤 항목(같은 (박, 배우) 키는 마지막이 유효)
    if (!best || e.beat >= best.beat)
      best = { beat: e.beat, actor: e.actor, tool: level.tools.find((t) => t.id === a.tool)?.name ?? a.tool, desc: describeAction(level, a), entryIndex: i };
  });
  return best;
}

/** 꼬리 글의 '{도구}({칸})' 표시 이름 → 도구 id(beforeBeat 시작 상태의 자리로 맞춤) */
function toolsByLabel(level: LevelData, ctx: { struct: SimResult }, labels: readonly string[], beforeBeat: number): ToolId[] {
  const st = ctx.struct.states[Math.max(0, beforeBeat - 1)];
  const out: ToolId[] = [];
  for (const t of level.tools) {
    const a = st?.actuators[t.id];
    if (a && labels.includes(`${t.name}(${cellLabel(level, a.cell)})`)) out.push(t.id);
  }
  return out;
}

/**
 * 교대 예약이 없는 교대 실패의 처방: 그 박(boundBeat — 퇴장 거부 문구가 가리킨 교대 박)에 '교대'를 넣어 그 박을 다시 계산해 본다(판정 없이 한 박).
 * 성립하면(또는 계산할 수 없으면) '교대 예약이 없음: 그 박에 자리에서 ‘교대’를 고르기 …', 성립하지 않으면(장치가 없거나 모양이 다름)
 * '교대만 넣어서는 성립하지 않음(계산해 봄)'과 장치 처방 — 계산 확인 없이 교대 추가를 단정하지 않는다(8단계 보완, B2 와 같은 원칙).
 */
function noHandoverText(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan },
  roleId: RoleId,
  actor: ActorId | null,
  beat: number | null,
  nm: string,
  rn: string,
): string {
  const head = `${nm}: ${rn} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — `;
  const plain = `${head}교대 예약이 없음: 그 박에 자리에서 ‘교대’를 고르기(장치가 같은 모양으로 함께 움직여야 함)`;
  const st = beat !== null && beat >= 1 ? ctx.struct.states[beat - 1] : undefined;
  if (!st || !actor) return plain;
  let ok: boolean | null = null;
  try {
    const rep = stepBeat(level, st, { ...actionsForBeat(ctx.plan, beat!), [actor]: { type: 'handover' } }, { judge: false }).report;
    const h = rep.handovers.find((x) => x.roleId === roleId);
    ok = h ? h.ok : null;
  } catch {
    ok = null;
  }
  if (ok !== false) return plain;
  return `${head}교대 예약이 없고, ${beat}박에 ‘교대’를 넣어도 장치 그림자가 ${josa(rn, '와/과')} 맞지 않아 성립하지 않음(계산해 봄) — 먼저 ${rn} 창에 장치를 두고 못·캠으로 바퀴에 연결해 같은 모양으로 움직이게 한 뒤 교대`;
}

/**
 * 9단계 [H6 e](I-g): 교대 꼬리의 '연결 안 된 …(장치로 치지 않음)'만 있을 때의 처방 — 실제 작업대 도구·바퀴 이름과 연결 예약 상태를 넣는다.
 *  '{부위} 창 안 {장치}에 신호가 없어 장치로 치지 않음({b}박 {배우}의 {도구} 연결이 거부됨 — {사유} | 교대 전 {장치} 연결 예약이 없음):
 *   교대 전 빈 박(○)에 못·캠으로 바퀴에 연결 — {배우} 작업대의 {못 또는 캠}을 {바퀴}에'
 *  - 도구: 교대하려는 배우 작업대의 못·캠 중 교대 박 시작에 아직 쓰지 않은 것(다 쓰였으면 작업대의 못·캠 전부). 없으면 '못·캠'.
 *  - 바퀴: 그 장치에 걸려다 거부된 연결의 바퀴 → 그 배우가 교대 전에 조정·가동·정지한 바퀴(계획 순). 없으면 '바퀴'.
 *  - 예약: 교대 박 전 그 장치(작동기)에 거는 연결 예약, 또는 그 배우가 작업대 못·캠으로 거는 연결 예약 중 거부된 것(마지막),
 *    없고 그 장치에 거는 받아들여진 예약도 없으면 '연결 예약이 없음'.
 * 10단계 [J5]: 거부된 연결 예약을 짚으면(위 '{b}박 … 연결이 거부됨')
 *  - 바퀴·도구는 그 배우가 그 박 시작 상태에서 실제로 걸 수 있는 것만 적는다(connectableWheels — 엔진 validateAction 재사용:
 *    손이 닿지 않는 바퀴·없는 동력원·캠 주기가 다른 바퀴는 빠짐). 위 후보가 모두 빠지면 레벨의 바퀴 중 걸 수 있는 것, 그것도 없으면
 *    거부된 연결의 바퀴를 뺀 후보(계산으로 가리지 못함).
 *  - [N박 보기]는 거부된 연결 예약 박·그 배우(go). 연결 예약이 없으면 지금처럼(go = null — 호출한 쪽이 교대 박 − 1·교대 배우).
 * 계산으로 성공을 확인한 처방이 아니므로 '그러면 … 성공'은 붙이지 않는다.
 */
export function unlinkedSignalFix(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan; issues?: readonly PlanIssue[] },
  part: string,
  unlinked: readonly string[],
  handoverBeat: number,
  actorId: ActorId | null,
): { text: string; go: { beat: number; actor: ActorId } | null } {
  const ids = toolsByLabel(level, ctx, unlinked, handoverBeat);
  const st = ctx.struct.states[Math.max(0, handoverBeat - 1)];
  const used = new Set(Object.values(st?.signals ?? {}).map((s) => s.toolId));
  const actor = level.actors.find((a) => a.id === actorId);
  const sigs = level.tools.filter((t) => (t.type === 'nail' || t.type === 'cam') && !!actor?.workbench.includes(t.id));
  const free = sigs.filter((t) => !used.has(t.id));
  let toolIds = (free.length ? free : sigs).map((t) => t.id);
  const before = ctx.plan.entries.filter((e) => e.beat < handoverBeat && e.action.type === 'attach' && ids.includes(e.action.actuator));
  // 거부된 연결: 그 장치에 걸려던 것, 또는 그 배우가 작업대의 못·캠으로 걸려던 것(다른 작동기에 걸려다 거부됐어도 신호가 빠진 까닭)
  const rejected = ctx.plan.entries.filter(
    (e) =>
      e.beat < handoverBeat &&
      e.action.type === 'attach' &&
      (ids.includes(e.action.actuator) || (e.actor === actorId && sigs.some((t) => t.id === (e.action as { tool: string }).tool))) &&
      !acceptedEntry(ctx, e.beat, e.actor),
  );
  const rej = rejected[rejected.length - 1];
  let wheelIds: string[] = [];
  const addW = (w: string) => {
    if (level.wheels.some((x) => x.id === w) && !wheelIds.includes(w)) wheelIds.push(w);
  };
  for (const e of rejected) if (e.action.type === 'attach') addW(e.action.source);
  for (const e of ctx.plan.entries) {
    const a = e.action;
    if (e.actor === actorId && e.beat < handoverBeat && (a.type === 'tune' || a.type === 'start' || a.type === 'stop') && acceptedEntry(ctx, e.beat, e.actor)) addW(a.wheel);
  }
  const devName = ids.length ? ids.map((id) => toolNameOf(level, id)).join('·') : '그 장치';
  let note: string;
  let go: { beat: number; actor: ActorId } | null = null;
  if (rej && rej.action.type === 'attach') {
    const ra = rej.action;
    const msg = ctx.issues?.find((i) => i.beat === rej.beat && i.actorId === rej.actor)?.message;
    note = `${rej.beat}박 ${nameOf(level, rej.actor)}의 ${toolNameOf(level, ra.tool)} 연결이 거부됨${msg ? ` — ${msg}` : ''}`;
    go = { beat: rej.beat, actor: rej.actor };
    // J5: 그 배우가 그 박에 실제로 걸 수 있는 바퀴·도구만(그 예약의 작동기 — 연결 안 된 장치를 겨눈 예약이 아니면 그 장치)
    const s0 = ctx.struct.states[rej.beat - 1];
    const target = ids.includes(ra.actuator) || !ids.length ? ra.actuator : ids[0]!;
    const probeTools = rej.actor === actorId && toolIds.length ? toolIds : [ra.tool];
    const fromList = s0 ? connectableWheels(level, s0, rej.actor, rej.beat, wheelIds, probeTools, target) : null;
    const pick = fromList?.wheels.length ? fromList : s0 ? connectableWheels(level, s0, rej.actor, rej.beat, level.wheels.map((w) => w.id), probeTools, target) : null;
    if (pick?.wheels.length) {
      wheelIds = pick.wheels;
      if (rej.actor === actorId) toolIds = toolIds.filter((t) => pick.tools.includes(t));
    } else wheelIds = wheelIds.filter((w) => !rejected.some((e) => e.action.type === 'attach' && e.action.source === w));
  } else if (!before.length) note = `교대 전 ${devName} 연결 예약이 없음`;
  else note = '';
  const tools = toolIds.map((id) => toolNameOf(level, id));
  const wheel = wheelIds.length ? wheelIds.map((w) => wheelNameOf(level, w)).join('·') : '바퀴';
  const what = tools.length ? `${actor ? `${actor.name} 작업대의 ` : ''}${josa(tools.join(' 또는 '), '을/를')} ${wheel}에` : '';
  return { text: `${part} 창 안 ${unlinked.join('·')}에 신호가 없어 장치로 치지 않음${note ? `(${note})` : ''}: 교대 전 빈 박(○)에 못·캠으로 바퀴에 연결${what ? ` — ${what}` : ''}`, go };
}

/**
 * 14단계 인사 래치 편집 확인(구조 진행 — J5 latchBlockerFix·K5 latchStealFix·N1 latchValueFix 가 같이 씀): 편집한 계획 plan2 를 판정 없이 from 박부터 끝까지
 * 다시 진행한다(가중 1/32 박 × (T − from + 1) — 패널 예산 안에서만, 넘으면 'limit'·budget.exhausted). 상태 없음·예외는 'error'.
 *  - latchOk: latch(박·배우)의 래치 연결이 받아들여짐, latchReason: 거부 사유(받아들여지면 null)
 *  - lost: 원래 성공하던 교대(역할마다 처음 성공한 박 H0 ≥ from) 가운데 편집 계획에서 H0 이하에 성공하지 못한 첫 것(역할 순)
 *  - reblock(14단계 [N6]): 래치가 'ACTUATOR_ALREADY_LINKED'로 거부되면 그 박까지 그 작동기에 받아들여진 마지막 다른 연결(박·배우·도구) — 래치 연결 자신은 뺌
 */
type LatchProbe =
  | { kind: 'limit' }
  | { kind: 'error' }
  | { kind: 'ran'; latchOk: boolean; latchReason: string | null; lost: RoleBeat | null; reblock: { beat: number; actor: ActorId; tool: ToolId } | null };
function latchProbe(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan },
  plan2: Plan,
  from: number,
  latch: { beat: number; actor: ActorId; actuator: ToolId },
  budget?: BlameBudget,
): LatchProbe {
  const T = level.totalBeats;
  const cost = (T - from + 1) * BLAME_BUDGET_WEIGHTS.structural;
  if (budget && budget.used + cost > budget.limit) {
    budget.exhausted = true;
    return { kind: 'limit' };
  }
  if (budget) budget.used += cost;
  const s0 = ctx.struct.states[from - 1];
  if (!s0) return { kind: 'error' };
  let latchOk = false;
  let latchReason: string | null = null;
  let held: { beat: number; actor: ActorId; tool: ToolId } | null = null;
  const okAt = new Map<RoleId, number>(); // 역할 → 편집 계획에서 처음 성공한 교대 박
  try {
    // from 박 시작에 그 작동기에 이미 걸린 계획 연결(편집은 from 박부터라 원래 진행과 같은 상태 — 엔진 signalLinkOf)
    const sl = signalLinkOf(level, ctx.plan, { states: ctx.struct.states, reports: ctx.struct.reports }, latch.actuator, from);
    if (sl && sl.kind === 'plan' && sl.actor) held = { beat: sl.beat, actor: sl.actor, tool: sl.tool };
    let state = s0;
    for (let n = from; n <= T; n++) {
      const { state: next, report } = stepBeat(level, state, actionsForBeat(plan2, n), { judge: false });
      if (n <= latch.beat)
        for (const r of report.actions)
          if (!r.auto && r.ok && r.action.type === 'attach' && r.action.actuator === latch.actuator && !(n === latch.beat && r.actorId === latch.actor))
            held = { beat: n, actor: r.actorId, tool: r.action.tool };
      if (n === latch.beat) {
        const r = report.actions.find((x) => x.actorId === latch.actor);
        latchOk = r?.ok === true;
        latchReason = latchOk ? null : r?.reason ?? null;
      }
      for (const h of report.handovers) if (h.ok && !okAt.has(h.roleId)) okAt.set(h.roleId, n);
      state = next;
    }
  } catch {
    return { kind: 'error' };
  }
  let lost: RoleBeat | null = null;
  for (const role of level.roles) {
    const H0 = ctx.struct.reports.find((r) => r && r.handovers.some((h) => h.roleId === role.id && h.ok))?.beat;
    if (H0 === undefined || H0 < from) continue;
    const H1 = okAt.get(role.id);
    if (H1 === undefined || H1 > H0) {
      lost = { roleId: role.id, beat: H0 };
      break;
    }
  }
  return { kind: 'ran', latchOk, latchReason, lost, reblock: !latchOk && latchReason === 'ACTUATOR_ALREADY_LINKED' ? held : null };
}

/**
 * 15단계 [V5] 힌트 편집의 교대 보존 확인(latchProbe 와 같은 잣대에서 래치를 뺀 것): 편집을 넣은 계획을 편집 첫 박 b 부터 원래 성공하던 교대(역할마다 원래 구조 진행에서 처음 성공한 박
 * H0 ≥ b) 가운데 가장 늦은 박까지 판정 없이(구조) 진행해, 그 교대가 H0 이하에 성공하는지 본다. 잃는 것이 있으면 가장 이른 것(박 순 — 같은 박이면 level.roles 순).
 * 비용 (끝 − b + 1) × 1/32 가중 박(BLAME_BUDGET_WEIGHTS.structural) — 남은 예산을 넘으면 하지 않음(limit). b 이후에 원래 성공하던 교대가 없으면 진행 없이 지킴(0 가중).
 */
function handoverKeepProbe(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan },
  edit: PlanEditSpec,
  budget: BlameBudget,
): { kind: 'limit' } | { kind: 'error' } | { kind: 'ran'; lost: RoleBeat | null } {
  const beats = [...edit.drop.map((d) => d.beat), ...edit.put.map((p) => p.beat)];
  if (!beats.length) return { kind: 'error' };
  const b = Math.min(...beats);
  const orig: RoleBeat[] = [];
  for (const role of level.roles) {
    const H0 = ctx.struct.reports.find((r) => r && r.handovers.some((h) => h.roleId === role.id && h.ok))?.beat;
    if (H0 !== undefined && H0 >= b) orig.push({ roleId: role.id, beat: H0 });
  }
  if (!orig.length) return { kind: 'ran', lost: null };
  const end = Math.max(...orig.map((x) => x.beat));
  const cost = (end - b + 1) * BLAME_BUDGET_WEIGHTS.structural;
  if (budget.used + cost > budget.limit) {
    budget.exhausted = true;
    return { kind: 'limit' };
  }
  budget.used += cost;
  const s0 = ctx.struct.states[b - 1];
  if (!s0) return { kind: 'error' };
  const okAt = new Map<RoleId, number>();
  try {
    const plan2 = applyPlanEdit(ctx.plan, edit);
    let state = s0;
    for (let n = b; n <= end; n++) {
      const { state: next, report } = stepBeat(level, state, actionsForBeat(plan2, n), { judge: false });
      for (const h of report.handovers) if (h.ok && !okAt.has(h.roleId)) okAt.set(h.roleId, n);
      state = next;
    }
  } catch {
    return { kind: 'error' };
  }
  const lost = orig.filter((x) => (okAt.get(x.roleId) ?? Infinity) > x.beat).sort((x, y) => x.beat - y.beat)[0] ?? null;
  return { kind: 'ran', lost };
}

/**
 * 10단계 [J5]: 인사 래치 연결이 '그 작동기에는 이미 신호가 연결돼 있음'(ACTUATOR_ALREADY_LINKED)으로 거부된 BOW 처방 — 그 작동기에 신호를 건 앞선 연결 예약을 짚는다.
 *  머리 '{b}박 {배우}의 {도구} 연결이 {작동기}에 이미 신호를 걸어 {래치}를 연결할 수 없음 — ' [b박 보기 · 그 배우]
 *  그 연결을 뺀 계획을 판정 없이(구조) 그 박부터 끝까지 다시 진행해(가중 1/32 박 — 패널 예산 안에서만 — latchProbe)
 *   - 래치 연결이 받아들여지고 원래 성공하던 교대(역할마다 처음 성공한 박)를 그 박 이하에 모두 지키면 15단계 [V2] 계산한 편집만 명령으로
 *     '…그 연결을 빼기(그러면 {p}박 {래치} 연결이 받아들여짐 — 다시 계산해 확인)' — 계산 처방(편집 = 그 연결 빼기, N1 a·K5 와 같이 computed·safe = false:
 *     부작용 꼬리 tl.side 는 래치 연결 자신(목표)을 빼고, 인사 꼬리는 없음 — 목표가 인사, 인사 판정은 계산하지 않아 승격하지 않음).
 *     (14단계까지의 '…빼거나 다른 작동기로(빼면 …)'의 '다른 작동기로'는 계산하지 않은 명령이라 없앰 — QA O-81, 검토관 따라 보기 0/23 성공)
 *   - 14단계 [N1 b] 래치는 받아들여지지만 교대를 잃으면 명령 없는 사실 단서 '— 그 연결을 빼면 {p}박 {래치} 연결은 받아들여지지만 {H}박 {부위} 교대를 잃음(계산해 봄)'
 *     (13단계까지의 '그 연결을 다른 작동기로 옮기기(…)'는 계산하지 않은 명령이라 내지 않는다 — QA O-72, M5·L8 b 와 같은 원칙),
 *   - 13단계 [M5] 그 밖은 계산한 사실대로(K5 네 꼴과 같은 문체):
 *     · 빼도 래치가 거부됨(계산이 반증한 처방 — 처방 아님): '— 그 연결을 빼도 {p}박 {래치} 연결이 거부됨(계산해 봄)'
 *       14단계 [N6]: 같은 진행에서 그 작동기에 다른 연결이 받아들여져 다시 막았으면 그 사실을 꼬리로
 *       ' (빼면 {b'}박 {배우}의 {도구} 연결이 새로 받아들여져 {작동기}를 다시 막음)'(원래도 받아들여지던 연결이면 '새로' 없이 — 계산한 사실만)
 *     · 15단계 [V2] 예산 부족: '— 그 연결을 빼면 {p}박 {래치} 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함'(명령 없는 단서)
 *     · 15단계 [V2] 계산 오류(상태 없음·예외): '— 그 연결을 빼면 {p}박 {래치} 연결이 받아들여지는지는 확인하지 못함'
 *   이 셋은 계산된 처방이 아니다(편집을 내지 않음 — 부작용 꼬리·승격 없음).
 *  '인사 성공'은 단정하지 않는다: 인사 판정(R-8.2)은 그 박부터 마지막 박까지 판정 진행(장면 판정)이 필요해 패널 예산(가중 64 — DIAG_PANEL_BUDGET)을 넘는다(그 박이 6박이면 105박).
 * 신호를 건 예약을 찾지 못하면(사전 신호 등) null — 호출한 쪽이 N1 반증 사실 줄을 남긴다(15단계 [V7]).
 */
function latchBlockerFix(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan },
  planned: { beat: number; actor: ActorId; action: Action },
  budget?: BlameBudget,
): { text: string; beat: number; actor: ActorId; edit?: PlanEditSpec } | null {
  const la = planned.action;
  const prior = linkedBefore(level, ctx, planned);
  if (la.type !== 'attach' || !prior) return null;
  const latch = toolNameOf(level, la.tool);
  const head = `${prior.beat}박 ${nameOf(level, prior.actor)}의 ${toolNameOf(level, prior.tool)} 연결이 ${toolNameOf(level, la.actuator)}에 이미 신호를 걸어 ${josa(latch, '을/를')} 연결할 수 없음 — `;
  const out = (text: string, edit?: PlanEditSpec) => ({ text, beat: prior.beat, actor: prior.actor, ...(edit ? { edit } : {}) });
  // 13단계 [M5]·15단계 [V2]: 확인하지 못한 것은 명령 없는 단서로 — 계산하지 않은 '다른 작동기로'는 어느 갈래에도 내지 않는다(QA O-81)
  const unchecked = (limit: boolean) => out(`${head}그 연결을 빼면 ${planned.beat}박 ${latch} 연결이 받아들여지는지는 ${limit ? '다시 계산 한도를 넘어 ' : ''}확인하지 못함`);
  const pr = latchProbe(level, ctx, setAction(ctx.plan, prior.beat, prior.actor, null), prior.beat, { beat: planned.beat, actor: planned.actor, actuator: la.actuator }, budget);
  if (pr.kind !== 'ran') return unchecked(pr.kind === 'limit');
  // 13단계 [M5]: 빼도 래치 연결이 거부됨 — 계산이 반증한 처방이라 처방하지 않고 계산한 사실만(K5 '바꿔도 … 거부됨(계산해 봄)'과 같은 꼴)
  // 14단계 [N6]: 같은 진행이 '빼면 다른 연결이 그 작동기를 다시 막음'을 계산했으면 그 사실을 꼬리로
  if (!pr.latchOk) {
    const rb = pr.reblock;
    const again = rb
      ? ` (빼면 ${rb.beat}박 ${nameOf(level, rb.actor)}의 ${toolNameOf(level, rb.tool)} 연결이 ${acceptedEntry(ctx, rb.beat, rb.actor) ? '' : '새로 '}받아들여져 ${josa(toolNameOf(level, la.actuator), '을/를')} 다시 막음)`
      : '';
    return out(`${head}그 연결을 빼도 ${planned.beat}박 ${latch} 연결이 거부됨(계산해 봄)${again}`);
  }
  // 14단계 [N1 b]: 빼면 원래 성공하던 교대를 잃음 — 명령 없는 사실 단서(계산하지 않은 '다른 작동기로 옮기기'는 내지 않음)
  if (pr.lost) {
    const rn = level.roles.find((r) => r.id === pr.lost!.roleId)?.name ?? pr.lost.roleId;
    return out(`${head}그 연결을 빼면 ${planned.beat}박 ${latch} 연결은 받아들여지지만 ${pr.lost.beat}박 ${rn} 교대를 잃음(계산해 봄)`);
  }
  // 15단계 [V2]: 계산한 편집(빼기)만 명령으로 — '그 연결을 빼기(그러면 {p}박 {래치} 연결이 받아들여짐 — 다시 계산해 확인)'(N1 a·K5 와 같은 계산 처방)
  // 12단계 [L1]: 그 연결을 뺀 편집의 부작용(래치 연결 자체 — 목표 — 는 빼고)은 호출한 쪽이 꼬리로(edit)
  return out(`${head}그 연결을 빼기(그러면 ${planned.beat}박 ${latch} 연결이 받아들여짐 — 다시 계산해 확인)`, { drop: [{ beat: prior.beat, actor: prior.actor }], put: [] });
}

/**
 * 14단계 [N1 a] 인사 래치 연결 자신의 값이 인사 규칙과 맞지 않음: 래치가 인사를 내려면(레벨 데이터·규칙만으로 판정)
 *  - 동력원 = 커튼콜 박(level.bow.cueBeat)을 가진 기계식 큐(R-6.3 — 래치는 큐 박에 한 번 발화하고 바퀴면 카운터 0 박에 발화해 커튼콜 박이 아님),
 *  - 작동기 = 인사 장치: 동작이 두 박 인사(bow2 — R-6.4·R-4.3 인사 안무)이고 인사 부위 창에 닿을 수 있는 작동기(엔진 deviceWindowCells — R-8.1 머리 창).
 * 도구는 래치 그대로다(이 항목은 래치 도구로 찾은 예약이다). 맞지 않는 칸만 규칙이 허용하는 값으로 바꾼 후보(레벨 순 — 동력원 바깥, 작동기 안쪽, 결정적).
 * 다 맞으면 [](래치 값은 원인이 아님 — J5 앞선 연결 지목만).
 */
export function latchRuleCandidates(level: LevelData, la: Extract<Action, { type: 'attach' }>): Array<Extract<Action, { type: 'attach' }>> {
  const bow = level.bow;
  if (!bow) return [];
  const cues = level.cues.filter((q) => q.beats.includes(bow.cueBeat)).map((q) => q.id);
  const acts = level.tools.filter((t) => t.type === 'actuator' && t.nailGesture === 'bow2' && deviceWindowCells(level, t.id, bow.partId).length > 0).map((t) => t.id);
  const srcOk = cues.includes(la.source);
  const actOk = acts.includes(la.actuator);
  if (srcOk && actOk) return [];
  const out: Array<Extract<Action, { type: 'attach' }>> = [];
  for (const source of srcOk ? [la.source] : cues) for (const actuator of actOk ? [la.actuator] : acts) out.push({ type: 'attach', tool: la.tool, source, actuator });
  return out;
}

/** 14단계 [N1 a]: 래치 값 바꾸기 후보를 몇 개까지 시험하는가(레벨 순 — 한 레벨의 인사 큐·인사 장치는 보통 하나씩이라 1, 결정적 상한) */
export const LATCH_VALUE_TRIES = 2;

/**
 * 14단계 [N1 a]: 인사 래치 연결이 '이미 신호'(ACTUATOR_ALREADY_LINKED)로 거부됐고 래치 연결 자신의 값(동력원·작동기)이 인사 규칙과 맞지 않으면(latchRuleCandidates)
 * 래치 행동이 원인 후보다. 그 값을 규칙이 허용하는 값으로 바꾼 계획을 K5 latchStealFix 와 같은 확인(latchProbe — 그 박부터 끝까지 구조 진행: 래치 연결이 받아들여짐·
 * 원래 성공하던 교대를 그 박 이하에 모두 지킴)으로 시험해 확인된 첫 후보만 처방한다 [래치 박 · 그 배우] — kind 'ok':
 *  '{p}박 {래치} 연결 동력원을 {큐}로·작동기를 {장치}로 바꾸기(지금 {동력원}·{작동기} — 거부됨: {사유}) — 그러면 {p}박 {래치} 연결이 받아들여짐(다시 계산해 확인)'
 *  (J2 연결 값 바꾸기 문체 changeFixText — 맞는 칸은 적지 않음) + 부작용 꼬리(호출한 쪽 — tl.side, 그 박의 다른 배우 행동부터, 인사 꼬리 없음 — 목표가 인사).
 * 확인되지 않으면 계산한 사실만(처방 아님 — 편집 없음):
 *  - 'limit'·'error'(첫 후보를 시험하지 못함): '{p}박 {래치} 연결 … 바꾸기(지금 … — 거부됨: …) (래치 연결이 받아들여지는지는 [다시 계산 한도를 넘어 ]확인하지 못함)'
 *    — 호출한 쪽은 이 줄만 쓴다(앞선 연결을 빼는 시험은 비용이 더 커 같은 예산으로는 할 수 없음 — J5 단서보다 원인 후보인 래치 값을 표지와 함께).
 *  - 'refuted'(모든 후보가 반증): 마지막 후보의 계산 사실 — 바꿔도 거부 '{p}박 {래치} 연결 … 바꿔도 {p}박 {래치} 연결이 거부됨(계산해 봄)'
 *    (+ 그 작동기를 막은 연결을 찾았으면 ' ({b'}박 {배우}의 {도구} 연결이 {작동기}에 이미 신호를 걸었음)'), 교대를 잃음 '… 바꾸면 {p}박 {래치} 연결은 받아들여지지만
 *    {H}박 {부위} 교대를 잃음(계산해 봄)' — 호출한 쪽은 J5 앞선 연결 지목(latchBlockerFix) 뒤 줄로 덧붙인다.
 * 래치 값이 규칙과 맞으면 null(J5 그대로). '인사 성공'은 단정하지 않는다(J5·K5 와 같음 — 인사 판정은 패널 예산 밖).
 * 15단계 [V3]: 반증이 '이미 신호'이고 그 작동기를 막은 계획 연결(latchProbe.reblock)을 찾았으면 'refuted' 에 묶음 힌트(pair — 막는 연결 빼기 + 이 값 바꾸기)를 담는다
 * (줄 글은 그대로 — 묶음 단계 pairStage (2′)가 묶음 몫으로 확인). latchRepairFix(15단계 [V3] — 다른 거부 사유·받아들여진 래치)도 같은 결과 꼴('none' = 합법 후보 없음).
 */
type LatchValueFix =
  | { kind: 'ok'; text: string; beat: number; actor: ActorId; edit: PlanEditSpec }
  | { kind: 'limit' | 'refuted' | 'none'; text: string; beat: number; actor: ActorId; pair?: LatchPairHint };
function latchValueFix(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan; issues?: readonly PlanIssue[] },
  planned: { beat: number; actor: ActorId; action: Action },
  budget?: BlameBudget,
): LatchValueFix | null {
  const la = planned.action;
  if (la.type !== 'attach') return null;
  const latch = toolNameOf(level, la.tool);
  const p = planned.beat;
  const rej = rejectedNote({ beat: p, actor: planned.actor, rejectedReason: 'ACTUATOR_ALREADY_LINKED' }, ctx);
  let last: LatchValueFix | null = null;
  let hint: LatchPairHint | undefined;
  for (const cand of latchRuleCandidates(level, la).slice(0, LATCH_VALUE_TRIES)) {
    const ch: HandoverChange = { kind: 'attach', tool: cand.tool, source: cand.source, actuator: cand.actuator, changed: [] };
    const what = changeFixText(level, { beat: p, entryIndex: -1, action: la, change: ch }, ctx, rej);
    if (!what) continue;
    const to = attachFields(level, ch, la).to;
    const pr = latchProbe(level, ctx, setAction(ctx.plan, p, planned.actor, cand), p, { beat: p, actor: planned.actor, actuator: cand.actuator }, budget);
    if (pr.kind !== 'ran') {
      // 첫 후보를 시험하지 못했으면 원인 후보(래치 값)를 표지와 함께 — 뒤 후보가 반증된 뒤 끊겼으면 앞 반증 사실을 그대로 둠
      if (!last) last = { kind: 'limit', text: `${what} (래치 연결이 받아들여지는지는 ${pr.kind === 'limit' ? '다시 계산 한도를 넘어 ' : ''}확인하지 못함)`, beat: p, actor: planned.actor };
      break;
    }
    if (pr.latchOk && !pr.lost)
      return {
        kind: 'ok',
        text: `${what} — 그러면 ${p}박 ${latch} 연결이 받아들여짐(다시 계산해 확인)`,
        beat: p,
        actor: planned.actor,
        edit: { drop: [], put: [{ beat: p, actor: planned.actor, action: cand }] },
      };
    if (!pr.latchOk) {
      const rb = pr.reblock;
      const by = rb ? ` (${rb.beat}박 ${nameOf(level, rb.actor)}의 ${toolNameOf(level, rb.tool)} 연결이 ${toolNameOf(level, cand.actuator)}에 이미 신호를 걸었음)` : '';
      // 15단계 [V3]: 그 작동기를 막은 계획 연결을 찾았으면 '막는 연결 빼기 + 래치 값 바꾸기' 묶음 힌트(묶음 몫으로 확인 — pairStage)
      if (rb && !hint) hint = { latch: { beat: p, actor: planned.actor }, from: la, to: cand, drop: rb, rejectedReason: 'ACTUATOR_ALREADY_LINKED' };
      last = { kind: 'refuted', text: `${p}박 ${latch} 연결 ${to} 바꿔도 ${p}박 ${latch} 연결이 거부됨(계산해 봄)${by}`, beat: p, actor: planned.actor, ...(hint ? { pair: hint } : {}) };
    } else {
      const rn = level.roles.find((r) => r.id === pr.lost!.roleId)?.name ?? pr.lost!.roleId;
      last = { kind: 'refuted', text: `${p}박 ${latch} 연결 ${to} 바꾸면 ${p}박 ${latch} 연결은 받아들여지지만 ${pr.lost!.beat}박 ${rn} 교대를 잃음(계산해 봄)`, beat: p, actor: planned.actor, ...(hint ? { pair: hint } : {}) };
    }
  }
  return last;
}

/**
 * 15단계 [V3] '막는 연결 빼기 + 래치 값 바꾸기' 묶음 힌트: 래치 값 바꾸기(규칙 값 — latchRuleCandidates)가 '그 작동기에는 이미 신호'로 반증됐고 같은 진행이 그 작동기를 막은
 * 계획 연결(latchProbe.reblock)을 찾았을 때 — 묶음 단계(pairStage — 묶음 몫 Q)가 두 편집을 함께 넣은 계획을 같은 잣대(latchProbe, 받아들여진 래치면 + 인사 수 bowChangeOf)로 확인한다.
 * from = 지금 래치 행동, to = 규칙 값, drop = 막는 연결(박·배우·도구), rejectedReason = 지금 래치 연결의 거부 사유(받아들여졌으면 null).
 */
interface LatchPairHint {
  latch: { beat: number; actor: ActorId };
  from: Extract<Action, { type: 'attach' }>;
  to: Extract<Action, { type: 'attach' }>;
  drop: { beat: number; actor: ActorId; tool: ToolId };
  rejectedReason: string | null;
}

/** 15단계 [V3]: 래치 연결 고치기 후보를 몇 개까지 판정 없는 진행으로 시험하는가(합법성 검사를 통과한 것만 — 그 검사가 엔진 validateAction 이라 첫 후보가 거의 늘 확인됨, 결정적 상한) */
export const LATCH_REPAIR_TRIES = 2;

/**
 * 15단계 [V3] 래치 고치기 후보의 합법성 검사 하나의 가중(BLAME_BUDGET_WEIGHTS 눈금): 엔진 validateAction 한 번(그 박 시작 상태에서 그 배우의 래치 연결 — 진행 없음).
 * 실측(15단계 UI 진단 1차 보고 — 부하 약 3에서 4160회 3번): 한 번 2.0~3.2µs. 가중 structural / 4(= 1/128 가중 박 ≈ 7.8µs — 1 가중 박 ≈ 1ms 눈금)는 실제 비용보다 가볍지 않다(약 2.4배 여유).
 */
export const LATCH_LEGAL_WEIGHT = BLAME_BUDGET_WEIGHTS.structural / 4;

/** 15단계 [V3] 래치 고치기 후보: 박 beat(옮기면 새 박)·행동 action(값 바꾸기면 규칙 값)·옮기기·값 바뀜 */
interface LatchCand {
  beat: number;
  action: Extract<Action, { type: 'attach' }>;
  moved: boolean;
  changed: boolean;
}

/**
 * 15단계 [V3] 래치 연결 고치기 후보(결정적 순서 — 원리):
 *  1) 값 바꾸기(같은 박): 래치 값이 인사 규칙과 맞지 않으면(latchRuleCandidates — 동력원 = 커튼콜 박을 가진 기계식 큐, 작동기 = bow2·머리 창) 규칙 값(레벨 순, 상한 LATCH_VALUE_TRIES).
 *     그 박에서 합법(엔진 validateAction — 그 박 시작 상태)이거나 막는 것이 '그 작동기에 이미 신호'뿐인 값만(후자는 반증 사실과 '막는 연결 빼기 + 값 바꾸기' 묶음 힌트를 냄).
 *  2) 박 옮기기(같은 배우의 가까운 빈 박 — 그 배우의 계획 항목이 없는 박, 커튼콜 큐 박 앞): 원래 래치 박과의 거리 순, 같은 거리면 앞 박 먼저(퇴장·잠금 전 —
 *     이른 박일수록 그 배우가 아직 무대에 있음). 값은 규칙 값(맞지 않으면)이나 지금 값. 그 박에서 합법인 것만(validateAction ok).
 *     받아들여진 래치(accepted)는 값이 규칙과 맞지 않을 때만 후보가 있다(맞으면 [] — 래치 값은 원인이 아님).
 * 합법성 검사는 원래 구조 진행의 그 박 시작 상태로 한다 — 거부된 래치 연결은 효과가 없어 편집 계획의 그 박 시작 상태와 같고(받아들여진 래치는 값 바꾸기만 같은 박이라 같음),
 * 같은 박 앞선 배우의 차지(엔진 overlay)는 보지 않으므로 '거부'는 정확하고 '합법'은 진행 확인(latchProbe)이 마저 확인한다. 검사마다 LATCH_LEGAL_WEIGHT 를 예산에 센다
 * (모자라면 거기서 멈춤 — 결정적). 상한 LATCH_REPAIR_TRIES 개를 모으면 멈춘다. scanned = 박 옮기기를 모든 빈 박까지 검사했는가(후보 없음을 단정할 수 있음).
 */
function latchRepairCands(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan },
  planned: { beat: number; actor: ActorId; action: Extract<Action, { type: 'attach' }> },
  accepted: boolean,
  budget?: BlameBudget,
): { cands: LatchCand[]; scanned: boolean } {
  const la = planned.action;
  const p = planned.beat;
  const actor = planned.actor;
  const vals = latchRuleCandidates(level, la).slice(0, LATCH_VALUE_TRIES);
  const out: LatchCand[] = [];
  if (accepted && !vals.length) return { cands: out, scanned: true };
  let cut = false;
  const check = (q: number, v: Extract<Action, { type: 'attach' }>, linkedOk: boolean): boolean => {
    if (budget) {
      if (budget.used + LATCH_LEGAL_WEIGHT > budget.limit) {
        budget.exhausted = true;
        cut = true;
        return false;
      }
      budget.used += LATCH_LEGAL_WEIGHT;
    }
    const st = ctx.struct.states[q - 1];
    if (!st) return false;
    try {
      const r = validateAction(level, st, actor, v, q);
      return r.ok || (linkedOk && r.reason === 'ACTUATOR_ALREADY_LINKED');
    } catch {
      return false;
    }
  };
  for (const v of vals) {
    if (out.length >= LATCH_REPAIR_TRIES || cut) break;
    if (check(p, v, true)) out.push({ beat: p, action: v, moved: false, changed: true });
  }
  const use = vals.length ? vals : [la];
  const last = Math.min(level.totalBeats, (level.bow?.cueBeat ?? level.totalBeats + 1) - 1);
  const taken = new Set(ctx.plan.entries.filter((e) => e.actor === actor).map((e) => e.beat));
  for (let d = 1; out.length < LATCH_REPAIR_TRIES && !cut && (p - d >= 1 || p + d <= last); d++) {
    for (const q of [p - d, p + d]) {
      if (q < 1 || q > last || taken.has(q)) continue;
      for (const v of use) {
        if (out.length >= LATCH_REPAIR_TRIES || cut) break;
        if (check(q, v, false)) out.push({ beat: q, action: v, moved: true, changed: v !== la });
      }
    }
  }
  return { cands: out, scanned: !cut };
}

/**
 * 15단계 [V3] 인사 래치 연결 고치기(래치 연결 예약이 있고 '이미 신호'가 아닌 거부 · 또는 받아들여졌는데 인사가 틀림): 래치 연결 자신의 값·박을 원리로 고친다.
 * 후보(latchRepairCands 순)마다 편집 계획을 N1 a 와 같은 확인(latchProbe — 그 박부터 끝까지 구조 진행: 래치 연결 받아들여짐 · 원래 성공하던 교대를 그 박 이하에 모두 지킴)으로
 * 시험해 확인된 첫 것을 처방한다 [박·그 배우 — 옮기기면 새 박]:
 *  - 값 바꾸기 '{p}박 {래치} 연결 동력원을 {큐}로·작동기를 {장치}로 바꾸기(지금 … — 거부됨: {사유}) — 그러면 {p}박 {래치} 연결이 받아들여짐(다시 계산해 확인)'(N1 a 문체)
 *  - 옮기기 '{p}박 {래치} 연결을 {q}박으로 옮기기(지금 {p}박에서는 거부됨: {사유}) — 그러면 {q}박 {래치} 연결이 받아들여짐(다시 계산해 확인)'(J2 박 옮기기 문체),
 *    값도 바꾸면 '{p}박 {래치} 연결을 {q}박으로 옮기고 동력원을 {큐}로 바꾸기(지금 {p}박 {값} — 거부됨: {사유}) — 그러면 …'
 *  - 받아들여진 래치(값이 규칙과 맞지 않음): 래치 확인에 더해 인사 수를 엔진 bowChangeOf(13단계 M4 — 머리 창 서명으로 1..끝 박 인사 분류열을 세는 정확 계산, engine
 *    bowCounts 와 같은 셈)로 세어 창 안 인사 1회·이른 인사 0회가 될 때만 '{p}박 {래치} 연결 … 바꾸기(지금 …) — 그러면 인사 1회·이른 인사 0회가 됨(다시 계산해 확인)'.
 *    인사 수가 다르게 나오면 그 사실 '… 바꾸면 인사 {n}회·이른 인사 {e}회가 됨(계산해 봄)', 그대로면 '… 바꿔도 인사 수가 그대로임(계산해 봄)', 예산으로 세지 못하면
 *    '… (인사가 한 번이 되는지는 다시 계산 한도를 넘어 확인하지 못함)'.
 * 확인되지 않으면 계산한 사실만(처방 아님 — 편집 없음): 'limit'(첫 후보를 시험하지 못함) '{편집} (래치 연결이 받아들여지는지는 [다시 계산 한도를 넘어 ]확인하지 못함)',
 * 'refuted' 마지막 후보의 반증 사실('… 바꿔도|옮겨도 {q}박 {래치} 연결이 거부됨(계산해 봄)' + 막은 연결, '… 바꾸면|옮기면 … 받아들여지지만 {H}박 {부위} 교대를 잃음(계산해 봄)'),
 * 'none'(합법 후보 없음 — 모든 빈 박을 검사함) '{p}박 {래치} 연결은 [규칙 값으로 바꿔도·]같은 배우의 다른 빈 박으로 옮겨도 받아들여지지 않음(계산해 봄)'
 *   + 도구 주인이 다른 배우면 꼬리 ' ({래치}는 {배우} 작업대 도구)'(레벨 데이터 — 명령 아님, O-87).
 * 값 바꾸기가 '이미 신호'로 반증되고 막은 계획 연결을 찾았으면 묶음 힌트(pair — pairStage). 받아들여진 래치의 값이 규칙과 맞으면 null(래치 값은 원인이 아님).
 * 비용은 패널 본 예산 안(합법성 검사 LATCH_LEGAL_WEIGHT·latchProbe 1/32 × 진행 박·bowChangeOf 가중) — 결정적.
 */
function latchRepairFix(
  level: LevelData,
  ctx: PanelCtx,
  planned: { beat: number; actor: ActorId; action: Action },
  bad: PlanIssue | undefined,
  budget?: BlameBudget,
): LatchValueFix | null {
  const la = planned.action;
  if (la.type !== 'attach') return null;
  const accepted = !bad;
  const p = planned.beat;
  const actor = planned.actor;
  const latch = toolNameOf(level, la.tool);
  const ruleWrong = latchRuleCandidates(level, la).length > 0;
  if (accepted && !ruleWrong) return null;
  const { cands, scanned } = latchRepairCands(level, ctx, { beat: p, actor, action: la }, accepted, budget);
  const rej = bad ? rejectedNote({ beat: p, actor, rejectedReason: bad.reason }, ctx) : '';
  if (!cands.length) {
    if (accepted && !ruleWrong) return null;
    if (!scanned) return { kind: 'limit', text: `${p}박 ${josa(`${latch} 연결`, '을/를')} 받아들여지게 고칠 값·박은 다시 계산 한도를 넘어 확인하지 못함`, beat: p, actor };
    // 그 배우 작업대에 래치가 없으면(도구 주인이 다른 배우) 그 사실을 꼬리로(레벨 데이터 — 명령 아님)
    const holder = level.actors.find((a) => a.workbench.includes(la.tool));
    const whose = holder && holder.id !== actor ? ` (${josa(latch, '은/는')} ${holder.name} 작업대 도구)` : '';
    return { kind: 'none', text: `${p}박 ${latch} 연결은 ${ruleWrong ? '인사 규칙 값(커튼콜 큐·인사 장치)으로 바꿔도·' : ''}같은 배우의 다른 빈 박으로 옮겨도 받아들여지지 않음(계산해 봄)${whose}`, beat: p, actor };
  }
  const sim = { states: ctx.struct.states, reports: ctx.reports as BeatReport[] };
  let last: LatchValueFix | null = null;
  let hint: LatchPairHint | undefined;
  const ph = () => (hint ? { pair: hint } : {});
  for (const c of cands) {
    const q = c.beat;
    const ch: HandoverChange = { kind: 'attach', tool: c.action.tool, source: c.action.source, actuator: c.action.actuator, changed: [] };
    const f = c.changed ? attachFields(level, ch, la) : null;
    // 처방 글(편집) · 반증 사실의 조건절(바꿔도/옮겨도 · 바꾸면/옮기면)
    const what = c.moved
      ? f
        ? `${p}박 ${josa(`${latch} 연결`, '을/를')} ${q}박으로 옮기고 ${f.to} 바꾸기(지금 ${p}박 ${f.now}${rej})`
        : `${p}박 ${josa(`${latch} 연결`, '을/를')} ${q}박으로 옮기기${rej ? `(지금 ${p}박에서는 ${rej.slice(3)})` : ''}`
      : changeFixText(level, { beat: p, entryIndex: -1, action: la, change: ch }, ctx, rej) ?? `${p}박 ${latch} 연결 ${f!.to} 바꾸기`;
    const cond = c.moved ? `${p}박 ${josa(`${latch} 연결`, '을/를')} ${q}박으로 ${f ? `옮기고 ${f.to} ` : ''}` : `${p}박 ${latch} 연결 ${f!.to} `;
    const if0 = c.moved ? (f ? '바꿔도' : '옮겨도') : '바꿔도';
    const if1 = c.moved ? (f ? '바꾸면' : '옮기면') : '바꾸면';
    const edit: PlanEditSpec = c.moved ? { drop: [{ beat: p, actor }], put: [{ beat: q, actor, action: c.action }] } : { drop: [], put: [{ beat: p, actor, action: c.action }] };
    const pr = latchProbe(level, ctx, applyPlanEdit(ctx.plan, edit), Math.min(p, q), { beat: q, actor, actuator: c.action.actuator }, budget);
    if (pr.kind !== 'ran') {
      if (!last) last = { kind: 'limit', text: `${what} (래치 연결이 받아들여지는지는 ${pr.kind === 'limit' ? '다시 계산 한도를 넘어 ' : ''}확인하지 못함)`, beat: c.moved ? q : p, actor };
      break;
    }
    if (pr.latchOk && !pr.lost) {
      if (!accepted) return { kind: 'ok', text: `${what} — 그러면 ${q}박 ${latch} 연결이 받아들여짐(다시 계산해 확인)`, beat: c.moved ? q : p, actor, edit };
      // 받아들여진 래치: 인사 수(엔진 bowChangeOf — 정확 계산일 때만 단정)
      let sc: BowScan | null = null;
      try {
        sc = bowChangeOf(level, ctx.plan, sim, edit, budget ? { budget } : undefined);
      } catch {
        sc = null;
      }
      const to = sc?.change?.exact ? sc.change.to : undefined;
      if (to && to.inWindow === 1 && to.early === 0)
        return { kind: 'ok', text: `${what} — 그러면 인사 1회·이른 인사 0회가 됨(다시 계산해 확인)`, beat: c.moved ? q : p, actor, edit };
      if (to) last = { kind: 'refuted', text: `${cond}${if1} 인사 ${to.inWindow}회·이른 인사 ${to.early}회가 됨(계산해 봄)`, beat: p, actor, ...ph() };
      else if (sc && !sc.change && sc.exact) last = { kind: 'refuted', text: `${cond}${if0} 인사 수가 그대로임(계산해 봄)`, beat: p, actor, ...ph() };
      else {
        if (!last) last = { kind: 'limit', text: `${what} (인사가 한 번이 되는지는 다시 계산 한도를 넘어 확인하지 못함)`, beat: c.moved ? q : p, actor };
        break;
      }
      continue;
    }
    if (!pr.latchOk) {
      const rb = pr.reblock;
      const by = rb ? ` (${rb.beat}박 ${nameOf(level, rb.actor)}의 ${toolNameOf(level, rb.tool)} 연결이 ${toolNameOf(level, c.action.actuator)}에 이미 신호를 걸었음)` : '';
      if (rb && !c.moved && !hint) hint = { latch: { beat: p, actor }, from: la, to: c.action, drop: rb, rejectedReason: bad?.reason ?? null };
      last = { kind: 'refuted', text: `${cond}${if0} ${q}박 ${latch} 연결이 거부됨(계산해 봄)${by}`, beat: p, actor, ...ph() };
    } else {
      const rn = level.roles.find((r) => r.id === pr.lost!.roleId)?.name ?? pr.lost!.roleId;
      last = { kind: 'refuted', text: `${cond}${if1} ${q}박 ${latch} 연결은 받아들여지지만 ${pr.lost!.beat}박 ${rn} 교대를 잃음(계산해 봄)`, beat: p, actor, ...ph() };
    }
  }
  return last;
}

/** 독립 검수 RV3: 판정 보고서 서브포즈 인사 분류(R-8.1)의 머리 말 — N 안 숙임 · B 숙임 · X 어긋남(숙인 머리·안 숙인 머리 어느 목표와도 맞지 않음) */
export const BOW_CLASS_WORD: Readonly<Record<'N' | 'B' | 'X', string>> = { N: '안 숙임', B: '숙임', X: '어긋남' };

/**
 * 독립 검수 RV3 판정 관측 줄(원인 — 엔진 기록만으로, 래치 사실·처방과 섞지 않음). 판정 보고서 1..upto 박의 서브포즈 인사 분류로 다시 쌓은 인사 누적
 * (replayBowTrack — engine stepBeat 인사 분류열과 같은 규칙 R-8.2)을 엔진 bowCounts(R-8.3)로 인사 하나씩 나눈다(합 = outcome.bowCount·earlyBows — 같은 함수):
 *   '인사 판정: {ws}~{we}박 창 안 인사 {n}회({s}~{e}박·…) · 이른 인사 {k}회(첫 시작 {b}박 | 한 번이면 {b}박 시작)[ · 창 밖 인사 {m}회(…)]
 *    [ · {p}박에 시작한 인사는 끝나지 않음] — {cue}박 커튼콜 세부 자세 1~4 머리: {분류}·{분류}·{분류}·{분류}'
 *   (한 박 안에 시작·완주한 인사는 '{s}박', 네 분류가 같으면 '세부 자세 1~4 머리 모두 {분류}'. 커튼콜 박 네 세부 자세에 숙임이 없으면
 *    '— {cue}박 커튼콜에 머리가 숙여지지 않음(세부 자세 1~4 머리 …)'.) [N박 보기] = 커튼콜 박. 인사 판정이 없는 레벨·보고서가 커튼콜 박까지 없으면 null.
 * 비용: 보고서 한 번 훑기(진행 없음) — 패널 예산을 쓰지 않는다. 결정적.
 */
export function bowJudgedLine(level: LevelData, ctx: { reports: readonly BeatReport[]; struct: SimResult }, upto: number): { text: string; beat: number } | null {
  const bw = level.bow;
  const n = Math.min(upto, ctx.reports.length);
  const st = ctx.struct.states[n];
  const cueRep = bw ? ctx.reports[bw.cueBeat - 1] : undefined;
  if (!bw || !st || !cueRep || cueRep.beat !== bw.cueBeat || n < bw.cueBeat) return null;
  const bt = replayBowTrack(ctx.reports, n);
  // 인사 하나씩 엔진 bowCounts 로 나눔(창 안 · 이른 · 둘 다 아님 = 창 밖) — 규칙(R-8.2·R-8.3)을 여기서 다시 쓰지 않는다
  const one = (b: BowTrack['completed'][number] | null, pending: number | null) =>
    bowCounts(level, { ...st, bowTrack: { last: pending === null ? 'N' : 'B', pendingStartBeat: pending, completed: b ? [b] : [] } });
  const inWin: string[] = [];
  const outside: string[] = [];
  const early: number[] = [];
  const span = (b: { startBeat: number; endBeat: number }) => (b.startBeat === b.endBeat ? `${b.startBeat}박` : `${b.startBeat}~${b.endBeat}박`);
  for (const b of bt.completed) {
    const c = one(b, null);
    if (c.inWindow) inWin.push(span(b));
    else if (c.early) early.push(b.startBeat);
    else outside.push(span(b));
  }
  // 끝나지 않은 인사(마지막 박까지 숙인 채): 창 시작 전에 시작했으면 이른 인사(엔진 셈), 아니면 어느 수에도 들지 않음 — 따로 말함
  const p = bt.pendingStartBeat;
  const pendEarly = p !== null && one(null, p).early > 0;
  if (pendEarly) early.push(p!);
  const firstEarly = early.length ? Math.min(...early) : null;
  const parts = [
    `${bw.windowStart}~${bw.windowEnd}박 창 안 인사 ${inWin.length}회${inWin.length ? `(${inWin.join('·')})` : ''}`,
    `이른 인사 ${early.length}회${firstEarly === null ? '' : early.length === 1 ? `(${firstEarly}박 시작)` : `(첫 시작 ${firstEarly}박)`}`,
    ...(outside.length ? [`창 밖 인사 ${outside.length}회(${outside.join('·')})`] : []),
    ...(p !== null && !pendEarly ? [`${p}박에 시작한 인사는 끝나지 않음`] : []),
  ];
  const cls = cueRep.subposes.map((sp) => (sp.bowClass ? BOW_CLASS_WORD[sp.bowClass] : '판정 없음'));
  const poses = cls.every((c) => c === cls[0]) ? `세부 자세 1~4 머리 모두 ${cls[0]}` : `세부 자세 1~4 머리: ${cls.join('·')}`;
  const cue = cueRep.subposes.some((sp) => sp.bowClass === 'B') ? `${bw.cueBeat}박 커튼콜 ${poses}` : `${bw.cueBeat}박 커튼콜에 머리가 숙여지지 않음(${poses})`;
  return { text: `인사 판정: ${parts.join(' · ')} — ${cue}`, beat: bw.cueBeat };
}

/**
 * 재검수 RV8(1864b0b 외부 재검수 '진단에서 연결과 신호 수신을 혼동'): 박 beat 에 작동기에 걸린 연결 sl(signalLinkOf — 계획 사실)이 그 박에 실제로 신호를 주는가.
 * 판정은 엔진 resolveBeat(판정 경로 그대로 — R-6.2·R-6.3: 그 박 시작 상태 prev 의 바퀴·큐·신호로 못·래치 발화 fired, 캠 구동 camDriven)의 그 박 결과로 하고
 * 규칙을 여기서 다시 쓰지 않는다. 신호가 오지 않으면 그 까닭을 구조 진행 기록으로:
 *  - 'fires'   : 그 박에 그 도구가 발화(못·래치)·구동(캠)함 — 엔진이 그 작동기에 신호를 줌(bow2 진행 중 재발화 무시·캠이 같은 자세로 구동함은 R-6.4 대로 여기 듦)
 *  - 'stopped' : 동력원이 바퀴이고 그 박 시작에 멈춰 있음 — 마지막으로 가동 → 멈춤으로 바뀐 박 s(states[s−1] 가동·states[s] 멈춤)와 그 박에 받아들여진
 *                그 바퀴 '정지'의 배우(구조 보고서 actions). 기록에서 찾지 못하면 beat·actor null
 *  - 'idle'    : 동력원이 바퀴이고 0..beat−1 박 끝 상태 어디에서도 가동된 적 없음(R-6.2 — 가동 안 된 바퀴는 아무 신호도 없음)
 *  - 'quiet'   : 동력원은 살아 있지만(가동 중인 바퀴 · 늘 동력이 있는 기계식 큐) 그 박에 그 도구가 발화·구동하지 않음(못 자리·캠 주기·큐 박·쓴 래치)
 *  - 'unknown' : 그 박 시작 상태가 없거나 엔진 계산이 실패함 — 단정하지 않는다(문구는 '이어져 있음'까지만)
 * 비용: 한 박 resolveBeat(장면·판정 없음) + 바퀴 상태 한 번 훑기 — 패널 예산을 쓰지 않는다. 결정적.
 */
export type BowSignalFlow =
  | { kind: 'fires' }
  | { kind: 'stopped'; beat: number | null; actor: ActorId | null }
  | { kind: 'idle' }
  | { kind: 'quiet'; source: 'wheel' | 'cue' }
  | { kind: 'unknown' };

export function bowSignalFlow(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan },
  sl: Pick<NonNullable<ReturnType<typeof signalLinkOf>>, 'tool' | 'source'>,
  beat: number,
): BowSignalFlow {
  const prev = ctx.struct.states[beat - 1];
  if (!prev || !Number.isInteger(beat) || beat < 1) return { kind: 'unknown' };
  let fires: boolean;
  try {
    const rb = resolveBeat(level, prev, actionsForBeat(ctx.plan, beat), beat);
    fires = rb.fired.includes(sl.tool) || rb.camDriven.includes(sl.tool);
  } catch {
    return { kind: 'unknown' };
  }
  if (fires) return { kind: 'fires' };
  const w = prev.wheels[sl.source];
  if (w) {
    if (w.running) return { kind: 'quiet', source: 'wheel' };
    // 마지막으로 가동 → 멈춤이 된 박(그 박 끝에 정지가 효력 — R-6.2 '다음 박부터')
    let s = 0;
    for (let b = beat - 1; b >= 1 && !s; b--) if (ctx.struct.states[b - 1]?.wheels[sl.source]?.running && !ctx.struct.states[b]?.wheels[sl.source]?.running) s = b;
    if (!s) return ctx.struct.states[0]?.wheels[sl.source]?.running ? { kind: 'stopped', beat: null, actor: null } : { kind: 'idle' };
    const by = ctx.struct.reports[s - 1]?.actions.find((r) => r.ok && !r.auto && r.action.type === 'stop' && r.action.wheel === sl.source);
    return { kind: 'stopped', beat: by ? s : null, actor: by?.actorId ?? null };
  }
  if (level.cues.some((q) => q.id === sl.source)) return { kind: 'quiet', source: 'cue' };
  return { kind: 'unknown' };
}

/**
 * 독립 검수 RV3: 인사 래치 연결 예약이 없을 때 래치 줄 꼬리 — 커튼콜 박 시작에 인사 장치(두 박 인사 bow2 작동기 — 머리 경첩)에 걸린 연결(구조 진행 signalLinkOf,
 * 계획 사실 — 관측 아님). 신호가 없으면 ' — {cue}박 커튼콜에 머리 경첩에 걸린 신호가 없음'. 인사 장치·커튼콜 박 상태가 없으면 ''.
 * 재검수 RV8: 연결(계획 사실)과 커튼콜 박의 신호 수신(엔진이 그 박에 실제로 발화·구동했나 — bowSignalFlow)을 가른다. '{연결}' = '{b}박 {배우}의 {도구} 연결로'
 * (사전 연결이면 '처음부터 걸린 {도구}로'):
 *  - fires   : ' — {cue}박 커튼콜에 머리 경첩은 {연결} {동력원} 신호를 받음'(RV3 문구 그대로)
 *  - stopped : ' — … {연결} {바퀴}에 이어져 있지만 {바퀴}가 {s}박 {배우}의 정지로 멈춰 있어 신호가 오지 않음'(정지 기록을 못 찾으면 '{바퀴}가 멈춰 있어 …')
 *  - idle    : ' — … {연결} {바퀴}에 이어져 있지만 {바퀴}가 가동되지 않아 신호가 오지 않음'
 *  - quiet   : 바퀴면 ' — … {연결} {바퀴}에 이어져 있고 {바퀴}는 가동 중이지만 {cue}박에는 {도구}가 발화하지 않아(캠이면 구동하지 않아) 신호가 오지 않음',
 *              큐면 ' — … {연결} {큐}에 이어져 있지만 {cue}박에는 {도구}가 발화하지 않아 신호가 오지 않음'
 *  - unknown : ' — … {연결} {동력원}에 이어져 있음'(신호 수신은 단정하지 않음)
 * 처방 줄(K5 latchStealFix '…이미 신호를 걸어 인사 래치를 걸 수 없음')은 R-5.5(작동기 하나에 신호 연결 하나) 용어라 바퀴가 멈춰도 참 — 그대로 둔다.
 */
function bowDeviceSignalText(level: LevelData, ctx: { struct: SimResult; plan: Plan }): string {
  const bw = level.bow;
  const hinge = level.tools.find((t) => t.type === 'actuator' && t.nailGesture === 'bow2');
  if (!bw || !hinge) return '';
  const at = Math.min(bw.cueBeat, level.totalBeats);
  if (!ctx.struct.states[at - 1]) return '';
  let sl: ReturnType<typeof signalLinkOf> = null;
  try {
    sl = signalLinkOf(level, ctx.plan, { states: ctx.struct.states, reports: ctx.struct.reports }, hinge.id, at);
  } catch {
    return '';
  }
  const hn = toolNameOf(level, hinge.id);
  if (!sl) return ` — ${at}박 커튼콜에 ${hn}에 걸린 신호가 없음`;
  const tool = toolNameOf(level, sl.tool);
  const src = sourceNameOf(level, sl.source);
  const who = sl.actor ? `${sl.beat}박 ${nameOf(level, sl.actor)}의` : `${sl.beat}박에 걸린`;
  const link = sl.kind === 'preinstalled' ? `${josa(hn, '은/는')} 처음부터 걸린 ${josa(tool, '(으)로')}` : `${josa(hn, '은/는')} ${who} ${tool} 연결로`;
  const head = ` — ${at}박 커튼콜에 ${link}`;
  const flow = bowSignalFlow(level, ctx, sl, at);
  switch (flow.kind) {
    case 'fires':
      return `${head} ${src} 신호를 받음`;
    case 'stopped':
      return `${head} ${src}에 이어져 있지만 ${josa(src, '이/가')} ${flow.beat !== null && flow.actor ? `${flow.beat}박 ${nameOf(level, flow.actor)}의 정지로 ` : ''}멈춰 있어 신호가 오지 않음`;
    case 'idle':
      return `${head} ${src}에 이어져 있지만 ${josa(src, '이/가')} 가동되지 않아 신호가 오지 않음`;
    case 'quiet': {
      const verb = sl.type === 'cam' ? '구동하지 않아' : '발화하지 않아';
      return flow.source === 'wheel'
        ? `${head} ${src}에 이어져 있고 ${josa(src, '은/는')} 가동 중이지만 ${at}박에는 ${josa(tool, '이/가')} ${verb} 신호가 오지 않음`
        : `${head} ${src}에 이어져 있지만 ${at}박에는 ${josa(tool, '이/가')} ${verb} 신호가 오지 않음`;
    }
    default:
      return `${head} ${src}에 이어져 있음`;
  }
}

/**
 * 11단계 [K5] 인사 래치 자리 뺏김: 래치 연결 예약이 없는데 인사 장치(인사 동작 'bow2' 작동기 — 머리 경첩)에 계획의 다른 연결이 신호를 걸었으면
 * (엔진 signalLinkOf — 커튼콜 큐 박 시작 상태) 그 연결을 짚는다(어느 빈 박에 래치를 넣어도 R-5.5 로 거부되므로) [b박 · 그 배우].
 * 그 (박, 배우) 항목을 래치 연결(래치 → 커튼콜 큐 → 머리 경첩)로 바꾼 계획을 판정 없이(구조) 그 박부터 끝까지 다시 진행해(가중 1/32 박 — 패널 예산 안에서만 — latchProbe)
 *  - 래치 연결이 받아들여지고 원래 성공하던 교대를 그 박 이하에 모두 지키면
 *    '{b}박 {배우}의 {도구} 연결이 머리 경첩에 이미 신호를 걸어 인사 래치를 걸 수 없음 — 그 연결을 래치로 바꾸기(그러면 {b}박 인사 래치 연결이 받아들여짐 — 다시 계산해 확인)'
 *    + 부작용 꼬리(12단계 L1 — edit 를 호출한 쪽이 tl.side 로: 편집 밖 행동의 새 거부·새 받아들여짐, 그 박의 다른 배우 행동부터),
 *  - 래치는 받아들여지지만 교대를 잃으면 '… — 그 연결을 래치로 바꾸면 {b}박 인사 래치 연결은 받아들여지지만 {H}박 {부위} 교대를 잃음(계산해 봄)'(단서 — 처방 아님),
 *  - 래치로 바꿔도 거부되면 '… — 그 연결을 래치로 바꿔도 {b}박 인사 래치 연결이 거부됨(계산해 봄)',
 *  - 예산이 모자라거나 계산 오류면 '… — 그 연결을 래치로 바꾸기(래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함)'.
 * 12단계 [L8] (b)(QA O-53): '빼기'는 쓰지 않는다 — 그 연결을 빼기만 해서는 래치 연결이 생기지 않고(계산하지 않은 처방), 계산한 편집은 '래치로 바꾸기'뿐이다.
 * '인사 성공'은 단정하지 않는다: 인사 판정(R-8.2 — 서브포즈 인사 분류)은 그 박부터 마지막 박까지 판정 진행이 필요해(9박이면 102박) 패널 예산을 넘는다(J5 와 같음).
 * 인사 장치에 신호가 없거나, 사전 신호거나, 그 신호가 래치면 null(예전 처방).
 */
function latchStealFix(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan },
  budget?: BlameBudget,
): { text: string; beat: number; actor: ActorId; edit?: PlanEditSpec; computed: boolean } | null {
  const bow = level.bow;
  const latch = level.tools.find((t) => t.type === 'latch');
  const hinge = level.tools.find((t) => t.type === 'actuator' && t.nailGesture === 'bow2');
  const cue = bow ? level.cues.find((q) => q.beats.includes(bow.cueBeat)) : undefined;
  if (!bow || !latch || !hinge || !cue) return null;
  let sl: ReturnType<typeof signalLinkOf> = null;
  try {
    sl = signalLinkOf(level, ctx.plan, { states: ctx.struct.states, reports: ctx.struct.reports }, hinge.id, Math.min(bow.cueBeat, level.totalBeats));
  } catch {
    sl = null;
  }
  if (!sl || sl.kind !== 'plan' || !sl.actor || sl.type === 'latch' || sl.beat < 1) return null;
  const b = sl.beat;
  const actor = sl.actor;
  const latchName = toolNameOf(level, latch.id);
  const head = `${b}박 ${nameOf(level, actor)}의 ${toolNameOf(level, sl.tool)} 연결이 ${toolNameOf(level, hinge.id)}에 이미 신호를 걸어 ${josa(latchName, '을/를')} 걸 수 없음 — `;
  const out = (text: string, computed = false, edit?: PlanEditSpec) => ({ text: `${head}${text}`, beat: b, actor, computed, ...(edit ? { edit } : {}) });
  const unchecked = () => out(`그 연결을 래치로 바꾸기(래치 연결이 받아들여지는지는 다시 계산 한도를 넘어 확인하지 못함)`);
  const latchAct: Action = { type: 'attach', tool: latch.id, source: cue.id, actuator: hinge.id };
  const pr = latchProbe(level, ctx, setAction(ctx.plan, b, actor, latchAct), b, { beat: b, actor, actuator: hinge.id }, budget);
  if (pr.kind !== 'ran') return unchecked();
  if (!pr.latchOk) return out(`그 연결을 래치로 바꿔도 ${b}박 ${latchName} 연결이 거부됨(계산해 봄)`);
  if (pr.lost) {
    const rn = level.roles.find((r) => r.id === pr.lost!.roleId)?.name ?? pr.lost.roleId;
    return out(`그 연결을 래치로 바꾸면 ${b}박 ${latchName} 연결은 받아들여지지만 ${pr.lost.beat}박 ${rn} 교대를 잃음(계산해 봄)`);
  }
  // 12단계 [L1·L6]: 편집 밖 부작용(그 박 다른 배우 행동부터 — 목표 = 그 래치 연결 자체)은 호출한 쪽이 꼬리로(tailFacts — 엔진과 같은 잣대: 장치 행동, 퇴장·잠금·효과 없는 가동·정지 제외, 딸린 거부)
  return out(`그 연결을 래치로 바꾸기(그러면 ${b}박 ${latchName} 연결이 받아들여짐 — 다시 계산해 확인)`, true, { drop: [], put: [{ beat: b, actor, action: latchAct }] });
}

/**
 * 10단계 [J5]: 연결 예약 entry 가 겨눈 작동기에 그 박 시작에 이미 걸린 신호를 건 앞선 연결 예약(받아들여진 것 중 가장 늦은 것 — 엔진이 'ACTUATOR_ALREADY_LINKED'로
 * 거부한 까닭). 그 신호가 계획 예약에서 오지 않았으면(사전 신호) null.
 */
function linkedBefore(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan },
  entry: { beat: number; actor: ActorId; action: Action },
): { beat: number; actor: ActorId; tool: ToolId; actuator: ToolId } | null {
  const a = entry.action;
  if (a.type !== 'attach') return null;
  const sim = { states: ctx.struct.states, reports: ctx.struct.reports };
  // 10단계 J5: 엔진 도우미 signalLinkOf(그 박 시작 상태에서 그 작동기에 신호를 건 연결 — 받아들여진 계획 항목·사전 연결)
  let sl: ReturnType<typeof signalLinkOf> = null;
  try {
    sl = signalLinkOf(level, ctx.plan, sim, a.actuator, entry.beat);
    // 박 시작엔 신호가 없으면 같은 박에 먼저 처리된 다른 배우의 연결이 그 작동기를 차지함(엔진 같은 박 차지) — 다음 박 시작 상태의 그 신호가 이 박에 걸린 것
    if (!sl) {
      const nx = signalLinkOf(level, ctx.plan, sim, a.actuator, entry.beat + 1);
      sl = nx && nx.beat === entry.beat && nx.actor !== entry.actor ? nx : null;
    }
  } catch {
    sl = null;
  }
  return sl && sl.kind === 'plan' && sl.actor ? { beat: sl.beat, actor: sl.actor, tool: sl.tool, actuator: a.actuator } : null;
}

/** I-g 문구만(9단계 호환 — 버튼 박은 unlinkedSignalFix 의 go) */
export function unlinkedSignalText(
  level: LevelData,
  ctx: { struct: SimResult; plan: Plan; issues?: readonly PlanIssue[] },
  part: string,
  unlinked: readonly string[],
  handoverBeat: number,
  actorId: ActorId | null,
): string {
  return unlinkedSignalFix(level, ctx, part, unlinked, handoverBeat, actorId).text;
}

/** 연결(못·캠)이 바퀴 쪽 사유로 거부되는 것 — 손이 닿지 않음·없는 동력원·기계식 큐에 못·캠·캠 주기 다름(엔진 RejectReason) */
const WHEEL_REJECTS: ReadonlySet<string> = new Set(['OUT_OF_REACH', 'NO_SUCH_SOURCE', 'CUE_NEEDS_LATCH', 'CAM_PERIOD_MISMATCH']);

/**
 * 10단계 [J5]: 배우 actor 가 beat 박 시작 상태 st 에서 실제로 못·캠을 걸 수 있는 바퀴(엔진 validateAction — 계획 점검·박 진행과 같은 합법성 검사를 그대로 씀).
 * 바퀴 w(wheels 순)·도구 t(tools 순)마다 '{t}를 {w}에 고정하고 {actuator}에 연결'을 검사해, 바퀴 쪽 사유(WHEEL_REJECTS)로 거부되지 않는 짝이 하나라도 있으면
 * 그 바퀴를 넣는다(작동기 쪽 사유 — 작동기 없음·이미 신호 — 와 배우 사유는 바퀴를 가리지 않음). tools = 그 바퀴들 중 하나와 짝이 되는 도구.
 * 판정 경로는 고치지 않는 안내 전용 도우미 — 엔진이 같은 도우미를 core 에 내면 이 함수만 바꿔 끼운다.
 */
export function connectableWheels(
  level: LevelData,
  st: SimResult['states'][number],
  actor: ActorId,
  beat: number,
  wheels: readonly string[],
  tools: readonly ToolId[],
  actuator: ToolId,
): { wheels: string[]; tools: ToolId[] } {
  const okW: string[] = [];
  const okT = new Set<ToolId>();
  for (const w of wheels) {
    if (!level.wheels.some((x) => x.id === w)) continue;
    let any = false;
    for (const t of tools) {
      // 10단계 J5: 엔진 도우미 attachTargets(validateAction 그대로) — 그 (도구, 바퀴, 작동기)가 받아들여지면 됨.
      // 받아들여지지 않으면 그 사유가 바퀴 쪽인지만 본다(작동기·배우 쪽 사유는 바퀴를 가리지 않음 — 연결 안 된 그 장치를 겨눈 처방이므로)
      let ok = false;
      try {
        ok = attachTargets(level, st, actor, beat, t, { source: w, actuator }).length > 0;
        if (!ok) ok = !WHEEL_REJECTS.has(validateAction(level, st, actor, { type: 'attach', tool: t, source: w, actuator }, beat).reason ?? '');
      } catch {
        ok = false;
      }
      if (ok) {
        any = true;
        okT.add(t);
      }
    }
    if (any && !okW.includes(w)) okW.push(w);
  }
  return { wheels: okW, tools: tools.filter((t) => okT.has(t)) };
}

/** B2 멈춘 바퀴 확인 한도: 판정 없는 진행 박 수(1박 ≈ 0.07ms) — 가동 칸·위상 조합을 다 보아도 수십 ms 안 */
export const DIAG_RESTART_LIMITS: Readonly<{ maxSimBeats: number }> = { maxSimBeats: 800 };

/**
 * B2: 꼬리의 '바퀴가 멈춘' 장치(stopped 표시 이름 — 첫 장치)의 동력 바퀴에 교대 전 빈 박 '가동'을 넣어 교대를 계산해 본다(엔진 probeWheelStart).
 * 결과: verdict(문구용) + 처방 줄 [N박 보기] 칸(at = 가동 칸, tuneAt = 바꿀 조정 칸). 장치·바퀴를 못 찾거나 예외면 'unknown'.
 */
function restartVerdict(
  level: LevelData,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan },
  stopped: readonly string[],
  roleId: RoleId,
  handoverBeat: number,
  unlinked: readonly string[] = [],
  budget?: BlameBudget,
): { verdict: RestartVerdict; at: { beat: number; actor: ActorId } | null; tuneAt: { beat: number; actor: ActorId } | null; probe?: WheelStartProbe | null } {
  const unknown = (wheelName: string, probe?: WheelStartProbe | null) => ({ verdict: { kind: 'unknown' as const, handoverBeat, wheelName }, at: null, tuneAt: null, probe });
  const st = ctx.struct.states[Math.max(0, handoverBeat - 1)];
  const ids = toolsByLabel(level, ctx, stopped, handoverBeat);
  const sg = st ? Object.values(st.signals).find((x) => x.type !== 'latch' && ids.includes(x.actuatorId) && level.wheels.some((w) => w.id === x.sourceId)) : undefined;
  if (!sg) return unknown('바퀴');
  const wheelName = level.wheels.find((w) => w.id === sg.sourceId)?.name ?? sg.sourceId;
  // 멈춘 장치에 그 신호를 건 연결 예약(받아들여진 것 중 교대 박 전 마지막) — 창 안에 연결 안 된 장치가 있으면 옮겨 걸기도 시험
  let linkIdx = -1;
  ctx.plan.entries.forEach((e, i) => {
    const a = e.action;
    if (a.type !== 'attach' || a.tool !== sg.toolId || a.actuator !== sg.actuatorId || e.beat >= handoverBeat || !acceptedEntry(ctx, e.beat, e.actor)) return;
    if (linkIdx < 0 || e.beat >= ctx.plan.entries[linkIdx]!.beat) linkIdx = i;
  });
  const spare = unlinked.length ? toolsByLabel(level, ctx, unlinked, handoverBeat) : [];
  let p: WheelStartProbe | null = null;
  try {
    p = probeWheelStart(level, ctx.plan, { states: ctx.struct.states, reports: ctx.reports as BeatReport[] }, roleId, handoverBeat, sg.sourceId, {
      ...DIAG_RESTART_LIMITS,
      ...(linkIdx >= 0 && spare.length ? { relink: { entryIndex: linkIdx, actuators: spare } } : {}),
      ...(budget ? { budget } : {}),
      // 12단계 [L6]: 꼬리(목표 뒤 부작용·동반 꼬리)는 패널 본 계산 뒤 남은 예산에서(diagnosePanel)
      tails: false,
    });
  } catch {
    p = null;
  }
  if (!p) return unknown(wheelName, p);
  const lbl = (id: string) => {
    const t = level.tools.find((x) => x.id === id);
    const a = st?.actuators[id];
    return t && a ? `${t.name}(${cellLabel(level, a.cell)})` : id;
  };
  // 10단계 [J3·J4]: 고른 편집(J1 '고쳐짐' 확인을 통과한 것만 start·retune·relinked)의 잔여·동반 실패 꼬리 — 11단계: 동반 처방 유효성(K3)·새 거부(K7)를
  // 함께 보는 꼬리는 패널 단계(diagnoseLinesRaw·diagnosePanel — probe.check·probe.edit)에서 만든다(이 결과는 같은 패널의 다른 항목이 동반 처방으로 먼저 부를 수 있어 꼬리 없이 둠)
  if (p.start)
    return { verdict: { kind: 'start', handoverBeat, wheelName, start: { beat: p.start.beat, actor: nameOf(level, p.start.actor) } }, at: p.start, tuneAt: null, probe: p };
  if (p.retune)
    return {
      verdict: {
        kind: 'retune',
        handoverBeat,
        wheelName,
        start: { beat: p.retune.start.beat, actor: nameOf(level, p.retune.start.actor) },
        retune: { beat: p.retune.beat, actor: nameOf(level, p.retune.actor), period: p.retune.period, phase: p.retune.phase },
      },
      at: p.retune.start,
      tuneAt: { beat: p.retune.beat, actor: p.retune.actor },
      probe: p,
    };
  if (p.relinked)
    return {
      verdict: {
        kind: 'relink',
        handoverBeat,
        wheelName,
        start: { beat: p.relinked.start.beat, actor: nameOf(level, p.relinked.start.actor) },
        relink: { beat: p.relinked.beat, signal: toolNameOf(level, sg.toolId), device: lbl(p.relinked.actuator) },
      },
      at: p.relinked.start,
      tuneAt: { beat: p.relinked.beat, actor: p.relinked.actor },
      probe: p,
    };
  // 10단계 [J1]: 모든 시험이 '고쳐짐' 확인에 걸렸거나 (i) 부터 안 됨 — 처방하지 않는다(호출한 쪽이 교대 실패 지목 blameHandover 로 넘어감).
  // (i) 은 통과했지만 걸린 첫 시험은 단서로(처방 아님)
  const rj: WheelStartReject | undefined = p.rejected[0];
  const rejected: RestartVerdict['rejected'] = rj
    ? {
        kind: rj.kind,
        start: { beat: rj.start.beat, actor: nameOf(level, rj.start.actor) },
        ...(rj.retune ? { retune: { beat: rj.retune.beat, period: rj.retune.period, phase: rj.retune.phase } } : {}),
        ...(rj.relinked ? { relink: { beat: rj.relinked.beat, signal: toolNameOf(level, sg.toolId), device: lbl(rj.relinked.actuator) } } : {}),
        why: editRejectText(level, rj),
      }
    : null;
  const v = p.exhausted ? unknown(wheelName, p) : { verdict: { kind: 'none' as const, handoverBeat, wheelName }, at: null, tuneAt: null, probe: p };
  return rejected?.why ? { ...v, verdict: { ...v.verdict, rejected } } : v;
}

/**
 * E2: 엉뚱한 연결 예약(link)의 못·캠을 꼬리의 '연결 안 된' 장치로 옮겨 걸었다고 계산해 교대를 본다(엔진 probeRelink, 안내 전용).
 * 하나라도 교대가 성공하면 ok(그 장치들만 tools). 모두 실패하면 ok=false(첫 장치의 IoU)이고, 8단계 G4 로
 *  - 어느 장치든 옮겨 걸기와 함께 조정 편집(9단계 H4 probe.phaseFixAt — 실제 계획으로 다시 계산해 교대 성공)이 있으면 phaseFix
 *    (그 장치·바퀴·편집 — 계산으로 확인된 것이라 다른 장치를 계산 못 했어도 씀). 교대 박 시작만 바꾼 가정(probe.phaseFix)은 쓰지 않는다,
 *  - 아니면 계산할 수 없는 장치가 있거나 예산으로 위상 편집 확인을 다 못 했고 자세 하나도 맞지 않으면 null(중립 문구 — '지금 자리로는 맞지 않음'을 단정하지 않음),
 *  - 아니면 원래 위상에서 지정 자세 하나라도 장치 IoU ≥ 0.80(probe.anySubposeOk)인 장치가 있으면 anySubposeOk(그 장치 subposeTool).
 * 계산할 수 없으면(장치를 못 찾음·연결이 거부됨) null.
 */
function relinkVerdict(
  level: LevelData,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan },
  link: { entryIndex: number },
  unlinked: readonly string[],
  roleId: RoleId,
  handoverBeat: number,
  budget?: BlameBudget,
): RelinkVerdict | null {
  const st = ctx.struct.states[Math.max(0, handoverBeat - 1)];
  const ids = toolsByLabel(level, ctx, unlinked, handoverBeat);
  if (!ids.length) return null;
  const label = (id: string) => {
    const t = level.tools.find((x) => x.id === id);
    const a = st?.actuators[id];
    return t && a ? `${t.name}(${cellLabel(level, a.cell)})` : id;
  };
  const okTools: string[] = [];
  const okIds: string[] = [];
  let bad: number[] | null = null;
  let unknown = false;
  let phaseFix: RelinkVerdict['phaseFix'] = null;
  let subposeTool: string | null = null;
  let exhausted = false;
  let phaseRejected: RelinkVerdict['phaseRejected'] = null;
  const rn = level.roles.find((r) => r.id === roleId)?.name ?? roleId;
  // H4: 실제 계획 편집(조정 값 바꾸기·빈 칸 넣기) 위상 처방 문구 재료 — 바퀴는 그 연결의 동력 바퀴(바꾸기면 그 조정의 바퀴)
  const phaseOf = (id: string, at: PhaseFixAt, p: NonNullable<ReturnType<typeof probeRelink>>): NonNullable<RelinkVerdict['phaseFix']> => {
    const o = at.kind === 'change' ? ctx.plan.entries[at.entryIndex]?.action : undefined;
    const st0 = ctx.struct.states[Math.max(0, at.beat - 1)];
    const att = ctx.plan.entries[link.entryIndex]?.action;
    const wheelId = o?.type === 'tune' ? o.wheel : att?.type === 'attach' ? att.source : p.phaseFix?.wheel ?? '';
    return {
      tool: label(id),
      wheelName: wheelNameOf(level, wheelId),
      period: at.period,
      phase: at.phase,
      at: {
        beat: at.beat,
        actor: nameOf(level, at.actor),
        actorId: at.actor,
        kind: at.kind,
        now: o?.type === 'tune' ? { period: o.period, phase: o.phase } : st0?.wheels[wheelId] ? { period: st0.wheels[wheelId]!.period, phase: st0.wheels[wheelId]!.phase } : null,
      },
      handoverBeat,
      roleName: rn,
    };
  };
  for (const id of ids) {
    let p: ReturnType<typeof probeRelink> = null;
    try {
      p = probeRelink(level, ctx.plan, { states: ctx.struct.states, reports: ctx.reports as BeatReport[] }, link.entryIndex, id, {
        roleId,
        handoverBeat,
        ...(budget ? { budget } : {}),
        tails: false,
      });
    } catch {
      p = null;
    }
    if (!p || !p.attachOk) {
      unknown = true;
      continue;
    }
    if (p.handoverOk) {
      okTools.push(label(id));
      okIds.push(id);
    }
    else {
      if (!bad) bad = p.deviceIoU;
      if (p.exhausted) exhausted = true;
      const at = p.phaseFixAt;
      if (!phaseFix && at) {
        // H4 + 10단계 J1: 실제 계획 편집으로 확인되고 '고쳐짐'(교대 보존·새 실패·의심 앞당김 없음)까지 통과한 위상 처방.
        // 잔여·동반 실패 꼬리(J3·J4 — 11단계 K3·K7)는 패널 단계에서 edit·check 로 만든다
        phaseFix = { ...phaseOf(id, at, p), edit: p.phaseFixEdit ?? null, check: p.phaseFixCheck };
      }
      // 10단계 J1: 위상 편집이 (i) 교대는 성공하지만 걸려 버렸으면 그 첫 편집과 이유(단서 — 처방 아님)
      const pr = p.phaseFixRejected?.[0];
      if (!phaseRejected && !at && pr) {
        const why = editRejectText(level, pr);
        if (why) phaseRejected = { ...phaseOf(id, pr, p), why };
      }
      if (!subposeTool && p.anySubposeOk) subposeTool = label(id);
    }
  }
  if (okTools.length) return { ok: true, ious: [], tools: okTools, okIds };
  if (phaseFix && bad) return { ok: false, ious: bad, phaseFix, anySubposeOk: !!subposeTool, ...(subposeTool ? { subposeTool } : {}) };
  // 10단계 J1: 자리는 맞음(옮겨 걸고 위상을 바꾸면 그 교대는 성공 — 계산 사실)이지만 그 편집은 걸림 — 다른 장치를 계산하지 못했어도 이 사실은 참
  if (phaseRejected && bad) return { ok: false, ious: bad, phaseFix: null, phaseRejected, anySubposeOk: !!subposeTool, ...(subposeTool ? { subposeTool } : {}) };
  if (unknown || !bad) return null;
  if (subposeTool) return { ok: false, ious: bad, phaseFix: null, anySubposeOk: true, subposeTool };
  // 예산으로 위상 편집 확인을 다 못 했으면 '지금 자리로는 맞지 않음'을 단정하지 않는다(중립 문구)
  if (exhausted) return null;
  return { ok: false, ious: bad, phaseFix: null, anySubposeOk: false };
}


/**
 * 8단계 G9: 그 역할 장치에 실제로 걸린 신호 도구 이름(못·캠 — 인사 래치 제외, 도구 순): 턱 '못', 꼬리 '꼬리 못', 날개 '쌍못'.
 * 그 박 시작 상태에서 그 역할 장치(교대 장치, 없으면 처음 맡은 배우가 만든 작동기)에 걸린 것. 없으면 일반 표현 '못·캠'.
 */
export function roleSignalText(level: LevelData, roleId: RoleId, ctx: { struct: SimResult; plan: Plan; reports?: readonly BeatReport[] }, beat: number): string {
  const st = ctx.struct.states[Math.min(Math.max(0, beat - 1), ctx.struct.states.length - 1)];
  if (!st) return '못·캠';
  const H = roleHandoverBeat(roleId, ctx, beat, level);
  const fromH = H !== null ? handoverDevices(level, roleId, ctx, H) : new Set<string>();
  const pool = fromH.size ? fromH : roleDevicePool(level, roleId, ctx, beat);
  const ids = new Set<string>();
  for (const sg of Object.values(st.signals)) if (pool.has(sg.actuatorId) && sg.type !== 'latch') ids.add(sg.toolId);
  const names = level.tools.filter((t) => ids.has(t.id)).map((t) => t.name);
  return names.length ? names.join('·') : '못·캠';
}

/** B1: culprit 반사실에서 새로 성공한 교대 — '15박 꼬리 교대' */
function securedText(level: LevelData, secured: readonly RoleBeat[] | undefined): string {
  return (secured ?? []).map((x) => `${x.beat}박 ${level.roles.find((r) => r.id === x.roleId)?.name ?? x.roleId} 교대`).join('·');
}

/** 의심 culprit 의 원래 계획 항목 행동(값 바꾸기 후보면 바꾸기 전 행동) */
function originalAction(c: BlameStepCandidate & Partial<Pick<SuspicionCandidate, 'change' | 'inserted'>>, ctx: { plan: Plan }): Action {
  return c.change && !c.inserted ? ctx.plan.entries[c.entryIndex]?.action ?? c.action : c.action;
}

/**
 * 8단계 G5 (2) 원인 줄: drop '{b}박 {배우}: {행동} — 이 행동을 빼면 {F}박까지 의심 {after} < {한도}(다시 계산해 확인)'.
 * 8단계 보완(B1) 값 바꾸기·넣기: '… — 조정을 주기 P·위상 p로 바꾸면 …' / '… — 설치 칸을 {칸}으로 바꾸면 …' /
 * '{b}박 {배우}: (빈 칸) — {바퀴}를 주기 P·위상 p로 조정하면 …'. 새로 성공한 교대가 있으면 '…, 15박 꼬리 교대도 성공'.
 */
export function suspicionCauseText(
  level: LevelData,
  sb: Pick<SuspicionBlame, 'after' | 'limit' | 'failBeat'> & { secured?: readonly RoleBeat[] },
  c: BlameStepCandidate & Partial<Pick<SuspicionCandidate, 'change' | 'inserted'>>,
  ctx: { struct: SimResult; plan: Plan },
): string {
  const tail = `${sb.failBeat}박까지 의심 ${sb.after} < ${sb.limit}${sb.secured?.length ? `, ${securedText(level, sb.secured)}도 성공` : ''}(다시 계산해 확인)`;
  const who = `${c.beat}박 ${nameOf(level, c.actor)}`;
  const ch = c.change;
  if (ch?.kind === 'tune' && c.inserted && c.action.type === 'tune') {
    const wid = c.action.wheel;
    const wn = level.wheels.find((w) => w.id === wid)?.name ?? '바퀴';
    return `${who}: (빈 칸) — ${josa(wn, '을/를')} 주기 ${ch.period}·위상 ${josa(String(ch.phase), '(으)로')} 조정해 넣으면 ${tail}`;
  }
  const orig = originalAction(c, ctx);
  if (ch?.kind === 'tune') return `${who}: ${describeAction(level, orig)} — 조정을 주기 ${ch.period}·위상 ${josa(String(ch.phase), '(으)로')} 바꾸면 ${tail}`;
  if (ch?.kind === 'install') return `${who}: ${describeAction(level, orig)} — 설치 칸을 ${josa(cellLabel(level, ch.cell), '(으)로')} 바꾸면 ${tail}`;
  return `${who}: ${blameActText(level, c, ctx)} — 이 행동을 빼면 ${tail}`;
}

/** 의심 갈래 노출 처방(15단계까지 문구 그대로 — 드러난 박이 날개 필수 박이 아니거나 그 박 날개 큐가 통과한 경우) */
export const EXPOSURE_FIX_TEXT = '드러난 박에 그 배우를 날개가 올라가는 박(●)에 걷게 하거나, 서지 말고 수그려 걷기';

/**
 * 의심 갈래 노출 처방(R-3.4 — 몸은 실제 그림자에만 가려지고 목표 윤곽은 가리지 않음, 독립 검수 RV1).
 * 드러난 박이 날개 필수 박(●)이고 (a) 그 박 날개 창의 실제 날개 그림자(장치 ∪ 역할 소품, 배우 몸 제외 — holdIoU)가 지정 서브포즈에서
 * 목표 날개와 맞지 않으며(IoU < 0.80) (b) 목표 날개 폴리곤을 실제 그림자에 더하면 그 배우 노출이 네 서브포즈 모두 0.10 이하로 내려가면
 * — 곧 날개가 목표대로 움직였다면 가려졌을 박이면 — '●박에 걷기'(이미 지킴) 대신 그 박 날개 장치를 고치라고 한다.
 * 그 밖(날개가 목표대로 움직였는데도 드러남·날개로는 가려지지 않는 자리)은 15단계 문구 그대로. 모두 계산한 사실(구조 진행 상태로 장면을 다시 그림).
 */
export function exposureFixText(level: LevelData, ctx: { struct: SimResult; plan: Plan }, beat: number, actorId: ActorId | null): string {
  const wing = level.roles.find((r) => r.id === 'wing');
  const st = ctx.struct.states[beat - 1];
  if (!wing || !st || !actorId || !isRequiredBeat(level, wing.id, beat)) return EXPOSURE_FIX_TEXT;
  const acts = actionsForBeat(ctx.plan, beat);
  const scenes = ([0, 1, 2, 3] as const).map((q) => sceneAt(level, st, acts, beat, q));
  if (wing.designatedSubposes.every((q) => holdIoU(level, scenes[q]!, wing.id) >= CUE_IOU_MIN)) return EXPOSURE_FIX_TEXT;
  const body = `body:${actorId}`;
  const coveredByTargetWing = scenes.every((sc) => {
    const tw = sc.target[wing.partId];
    const plus = tw ? { ...sc, casters: [...sc.casters, { id: 'target:wing', kind: 'setPiece' as const, label: '', screen: tw, depth: 0 }] } : sc;
    const A = castersMask(level, plus, (_, id) => id === body).data;
    const O = castersMask(level, plus, (_, id) => id !== body).data;
    let area = 0;
    let bare = 0;
    for (let k = 0; k < A.length; k++) {
      if (!A[k]) continue;
      area++;
      if (!O[k]) bare++;
    }
    return area === 0 || bare / area <= EXPOSURE_MAX;
  });
  if (!coveredByTargetWing) return EXPOSURE_FIX_TEXT;
  const wn = wing.name;
  return `${beat}박은 ${wn} 필수 박(●)이지만 실제 ${wn} 그림자(장치·역할 소품)가 목표대로 움직이지 않아 드러남 — 목표 윤곽은 몸을 가려 주지 않음(${josa(wn, '이/가')} 목표대로 움직였다면 가려짐 — 계산해 봄): 그 박에 ${wn} 장치가 목표대로 움직이게 고치거나, 서지 말고 수그려 걷기`;
}

/**
 * 8단계 G5 (2): 의심 반사실 culprit 처방(행동 종류별). 머리 '의심(오차 +4·노출 +10)이 한도에 닿지 않게 — '.
 *  설치 '{b}박 {도구} 설치를 빼거나 그림자가 목표 윤곽·부위 창을 가리지 않는 칸에 두기' · 옮기기 '…옮기기를 빼거나 원래 자리(…)로 되돌리기'
 *  · 조정 '…조정을 빼거나 바퀴 주기·위상을 다시 맞추기(그 전 값 …)' · 정지 '…정지(·짝 재가동)를 빼기' · 가동 · 연결
 * 8단계 보완(B1) 값 바꾸기·넣기(교대를 앞둔 장치 — 빼면 교대가 안 되므로 값만 바꿈):
 *  조정 '{b}박 조정을 주기 P·위상 p로 바꾸기(지금 주기 P·위상 q)' · 설치 '{b}박 {도구} 설치 칸을 {칸}으로 바꾸기(지금 {칸})'
 *  · 넣기 '{b}박에 {배우}가 {바퀴}를 주기 P·위상 p로 조정(그 박 빈 칸에 넣기)'. 새로 성공하는 교대가 있으면 끝에 ' — {H}박 {부위} 교대도 성립'.
 */
export function suspicionFixText(
  level: LevelData,
  c: BlameStepCandidate & Partial<Pick<SuspicionCandidate, 'change' | 'inserted'>>,
  ctx: { struct: SimResult; plan: Plan },
  secured?: readonly RoleBeat[],
): string {
  const head = '의심(오차 +4·노출 +10)이 한도에 닿지 않게 — ';
  const a = c.action;
  const b = c.beat;
  const sec = secured?.length ? ` — ${securedText(level, secured)}도 성립` : '';
  const ch = c.change;
  if (ch?.kind === 'tune' && a.type === 'tune') {
    const wn = level.wheels.find((w) => w.id === a.wheel)?.name ?? '바퀴';
    if (c.inserted)
      return `${head}${b}박에 ${josa(nameOf(level, c.actor), '이/가')} ${josa(wn, '을/를')} 주기 ${ch.period}·위상 ${josa(String(ch.phase), '(으)로')} 조정(그 박 빈 칸에 넣기)${sec}`;
    const o = originalAction(c, ctx);
    const now = o.type === 'tune' ? `(지금 주기 ${o.period}·위상 ${o.phase})` : '';
    return `${head}${b}박 조정을 주기 ${ch.period}·위상 ${josa(String(ch.phase), '(으)로')} 바꾸기${now}${sec}`;
  }
  if (ch?.kind === 'install' && a.type === 'install') {
    const o = originalAction(c, ctx);
    const now = o.type === 'install' ? `(지금 ${cellLabel(level, o.cell)})` : '';
    return `${head}${b}박 ${toolNameOf(level, a.tool)} 설치 칸을 ${josa(cellLabel(level, ch.cell), '(으)로')} 바꾸기${now}${sec}`;
  }
  switch (a.type) {
    case 'install':
      return `${head}${b}박 ${toolNameOf(level, a.tool)} 설치를 빼거나 그림자가 목표 윤곽·부위 창을 가리지 않는 칸에 두기${sec}`;
    case 'shift': {
      const from = c.before.kind === 'actuator' && c.before.cell ? `(${cellLabel(level, c.before.cell)})` : '';
      return `${head}${b}박 ${toolNameOf(level, a.actuator)} 옮기기를 빼거나 원래 자리${from}로 되돌리기${sec}`;
    }
    case 'tune': {
      const was = tuneBefore(c);
      return `${head}${b}박 조정을 빼거나 바퀴 주기·위상을 다시 맞추기${was ? `(그 전 값 ${was})` : ''}${sec}`;
    }
    case 'stop': {
      const re = nextRestart(ctx, a.wheel, b);
      return `${head}${b}박 정지${re ? `·${re.beat}박 재가동을` : '를'} 빼기(멈춘 동안 필수 박 동작이 빠짐)${sec}`;
    }
    case 'start':
      return `${head}${b}박 ${stoppedBeforeBeat(ctx, a.wheel, b) ? '재가동' : '가동'}을 빼거나 가동 박·바퀴 주기·위상을 다시 맞추기${sec}`;
    default:
      return `${head}${b}박 연결을 빼거나 못·캠 연결(어느 바퀴·어느 장치)을 바꾸기${sec}`;
  }
}

/** G6 다른 부위 줄 최대 역할 수 */
export const OTHER_ROLE_MAX = 2;

/**
 * 8단계 G6: 실패 박까지 다른 역할도 어긋났으면 그 역할마다 원인 줄 하나(처음 어긋난 박 순, 최대 OTHER_ROLE_MAX 개):
 *  (a) 교대(사전 설치 역할은 0박) 뒤 그 역할 큐 실패 → 반사실 지목(blameFor, 캐시)
 *      '다른 부위도 어긋남: {부위} {F}박({●|○})부터 — {b}박 {배우}: {행동}' [b박 보기 · 그 배우]
 *      9단계 H5: 빼기 culprit 이 없고 값 바꾸기(culpritChange)가 있으면 '— {b}박 {배우}: {행동}({조정을 … 바꾸면} 통과 — 다시 계산해 확인)'
 *  (b) 성공한 교대 없이 교대 실패 → 기존 교대 처방 지목(D1: 엉뚱한 연결 예약), 9단계 H3: 없으면 교대 실패 지목(blameHandover)
 *      '다른 부위도 어긋남: {부위} {H}박(●) 교대 실패부터 — {b}박 {배우}: {행동}'
 *      / '… — {b}박 {배우}: {행동} — {이 행동을 빼면 | 조정을 … 바꾸면} {H}박 {부위} 교대 성공(다시 계산해 확인)'
 *  지목이 없으면 '…부터 (원인 하나로 정해지지 않음)'(한도로 시험을 다 못 했으면 '(다시 계산 한도를 넘어 원인을 확인하지 못함)')
 *  [교대 박 보기 · 교대한(하려던) 배우] — 사전 설치 역할이면 [F박 보기].
 *  9단계 H6 a: 지목이 없는데 이 패널의 다른 고칠 것 줄이 그 부위를 배우·박으로 짚으면(more.covered) 그 줄을 내지 않는다(모순 없애기).
 *  9단계 H6 b: more.prefix — 주 부위가 없는 의심 일반 문구 갈래는 '부위별로 어긋남:'(기본 '다른 부위도 어긋남:').
 * mainRole(이 패널이 짚은 역할)은 빼고, 지목이 이 패널의 원인 행동(mainCulprit)과 같으면(같은 행동이 그 부위도 설명) 줄을 넣지 않는다.
 * 8단계 보완: explained(이 패널의 의심 culprit 반사실에서 교대가 새로 성공한 역할 — SuspicionBlame.secured)도 같은 행동이 설명하므로 뺀다.
 * 비용: 판정 보고서로 그 역할이 실제로 어긋났는지·처음 어긋난 박을 먼저 보고, 그 박 순으로 줄이 OTHER_ROLE_MAX 개 찰 때까지만 반사실 지목
 * (9단계 H2 — 패널 공유 예산을 버릴 줄에 쓰지 않음, 같은 계획·같은 실패 박은 캐시).
 */
export function otherRoleLines(
  level: LevelData,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan },
  failBeat: number,
  mainRole: RoleId | null,
  mainCulprit: { beat: number; actor: ActorId } | null,
  blameOpts?: BlameOptions,
  explained: readonly RoleId[] = [],
  more: { prefix?: string; covered?: ReadonlySet<RoleId> } = {},
): DiagLine[] {
  return otherRoleItems(level, ctx, failBeat, mainRole, mainCulprit, blameOpts, explained, more).map((x) => x.line);
}

/** 다른 부위 줄 하나와 그 역할·지목 여부(10단계 J6 — 같은 패널 뒤 항목의 같은 부위 줄 생략에 씀) */
interface OtherRoleItem {
  line: DiagLine;
  roleId: RoleId;
  /** 계산된 원인 행동(culprit·값 바꾸기·교대 편집·D1 연결)을 짚음 — false 면 '(원인 하나로 정해지지 않음)'·'(…확인하지 못함)' */
  pointed: boolean;
  /**
   * 12단계 [L4]: 이 줄의 계산된 교대 편집(blameHandover)이 패널 박 Fp 까지 판정 진행으로 확인돼 그 박의 실패를 악화시키지 않으면(safe) 고칠 것 줄로 만드는 함수 —
   * 패널 첫 항목이 일반 문구뿐일 때 첫 고칠 것으로 올린다(promoteComputed). 글 = '{부위} {H}박(●) 교대 실패 — {교대 편집 처방}{꼬리}', [편집 박·배우].
   * 13단계 [M1]: 확인이 예산에 끊긴 것(반증 없음)도 후보로 남기고(pending = 그 편집 — 승격 확인 몫으로 다시 확인), [M2] remain = 확인한 진행에서 Fp 에 남은 실패(엔진 값).
   */
  promo?: OtherPromo;
}

/** 13단계 [M1·M2]: 다른 부위 줄의 승격 후보(교대 편집) — make = 고칠 것 줄 만들기, pending = 승격 확인 몫으로 확인할 편집(엔진 확인이 끊김), remain = 엔진 확인이 Fp 에 남긴 실패 */
interface OtherPromo {
  make: (tl: Pick<Tails, 'side' | 'res'>) => DiagLine;
  pending: PlanEditSpec | null;
  remain: CoFailure[];
  /** 13단계 [M7]: 엔진 확인이 끝까지 간 것(pending = null)이면 그 진행이 Fp 에 남긴 실패 전부(FixMeta.remain), 아니면 null */
  fp: CoFailure[] | null;
}

function otherRoleItems(
  level: LevelData,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan; issues?: readonly PlanIssue[] },
  failBeat: number,
  mainRole: RoleId | null,
  mainCulprit: { beat: number; actor: ActorId } | null,
  blameOpts?: BlameOptions,
  explained: readonly RoleId[] = [],
  more: { prefix?: string; covered?: ReadonlySet<RoleId> } = {},
  tl?: Pick<Tails, 'side'>,
  pairSeen?: PairTarget[],
): OtherRoleItem[] {
  const reps = ctx.reports.filter((r) => r && r.beat <= failBeat);
  // 12단계 [L1·L5·L6]: 지목 편집의 부작용 꼬리(목표 뒤는 패널 본 계산 뒤 남은 예산에서 — tl 이 없으면 엔진 결과 그대로)
  const sideOf = (x: SideEffects, edit: PlanEditSpec | null | undefined, goal: number) => (tl ? tl.side(x, edit, goal) : sideEffectTailText(level, x));
  const budget = blameOpts?.budget;
  const same = (c: { beat: number; actor: ActorId } | null | undefined) => !!c && !!mainCulprit && c.beat === mainCulprit.beat && c.actor === mainCulprit.actor;
  // 1) 어긋난 역할과 처음 어긋난 박(판정 보고서만 — 계산 없음)
  type Pending = { role: (typeof level.roles)[number]; F: number; H: number | null; hoActor: ActorId | null; hf: { beat: number; actor: ActorId; reason?: string; devs: number[] } | null };
  const pend: Pending[] = [];
  for (const role of level.roles) {
    if (role.id === mainRole || explained.includes(role.id)) continue;
    let H: number | null = null;
    let hoActor: ActorId | null = null;
    for (const r of reps)
      for (const h of r.handovers)
        if (h.roleId === role.id && h.ok) {
          H = r.beat;
          hoActor = h.actorId;
        }
    if (H === null && preinstalledRole(level, role.id)) H = 0;
    if (H !== null) {
      const h0 = H;
      const fr = reps.find((r) => r.beat > h0 && r.cueChecks.some((c) => c.roleId === role.id && !c.ok));
      if (fr) pend.push({ role, F: fr.beat, H, hoActor, hf: null });
      continue;
    }
    for (const r of reps) {
      const h = r.handovers.find((x) => x.roleId === role.id && !x.ok);
      if (h) {
        pend.push({ role, F: r.beat, H: null, hoActor: h.actorId, hf: { beat: r.beat, actor: h.actorId, reason: h.reason, devs: [...h.deviceIoU] } });
        break;
      }
    }
  }
  pend.sort((a, b) => a.F - b.F);
  // 2) 그 박 순으로 지목(줄이 다 차면 멈춤)
  const found: Array<{
    roleId: RoleId;
    rn: string;
    F: number;
    kind: 'required' | 'hold' | 'handover';
    tail: string | null;
    unknown: boolean;
    go: { beat: number; actor: ActorId | null };
    promo?: OtherRoleItem['promo'];
  }> = [];
  const origFails = ctx.reports[failBeat - 1]?.failures ?? [];
  for (const p of pend) {
    if (found.length >= OTHER_ROLE_MAX) break;
    const role = p.role;
    if (p.H !== null) {
      // residual 은 이 줄에 쓰지 않는다 — 찾지 않아 지연을 줄임(캐시에 residual 까지 한 결과가 있으면 그것을 씀)
      const bl = blameFor(level, role.id, ctx, failBeat, { ...blameOpts, residual: false });
      if (!bl) continue;
      const c = bl.culprit;
      const ch = !c && !bl.culpritGroup ? bl.culpritChange : null;
      const pick = c ?? ch;
      if (same(pick)) continue;
      if (!pick && more.covered?.has(role.id)) continue;
      let tail: string | null = null;
      // 11단계 [K7]: 지목이 편집 밖 항목을 새로 거부되게 만든 것이면 '(그러면 … 거부됨)'
      // 12단계 [L8] (a): 빼기 지목도 계산한 사실을 표지로 — '(이 행동을 빼면 통과 — 다시 계산해 확인)'(값 바꾸기 '(… 바꾸면 통과 — …)'와 같은 꼴)
      if (c) tail = `${c.beat}박 ${nameOf(level, c.actor)}: ${blameActText(level, c, ctx)}(이 행동을 빼면 통과 — 다시 계산해 확인)${sideOf(bl, bl.edit, bl.failBeat)}`;
      else if (ch)
        tail = `${ch.beat}박 ${nameOf(level, ch.actor)}: ${describeAction(level, entryAction(ctx, ch))}(${changeClause(level, ch.change) ?? '값을 바꾸면'} 통과 — 다시 계산해 확인)${sideOf(bl, bl.edit, bl.failBeat)}`;
      found.push({
        roleId: role.id,
        rn: role.name,
        F: bl.failBeat,
        kind: bl.failKind,
        tail,
        unknown: !pick && bl.exhausted,
        go: pick ? { beat: pick.beat, actor: pick.actor } : bl.handoverBeat >= 1 ? { beat: bl.handoverBeat, actor: p.hoActor } : { beat: bl.failBeat, actor: null },
      });
      continue;
    }
    const hf = p.hf!;
    const hint = handoverDeviceHint(hf.reason);
    const link = hint && nearZeroLink(hint, hf.devs) ? wrongLinkEntry(level, ctx, hint.running, hf.beat) : null;
    if (link) {
      if (same(link)) continue;
      // 12단계 [L8] (a): D1 지목(연결된 장치가 목표와 거의 겹치지 않음 — 판정 보고서의 사실)은 고치면 교대가 되는지 계산하지 않았으므로 단서를 붙인다(YY53 — 표지 없는 지목 금지)
      found.push({
        roleId: role.id,
        rn: role.name,
        F: hf.beat,
        kind: 'handover',
        tail: `${link.beat}박 ${nameOf(level, link.actor)}: ${link.desc}(연결된 장치가 ${role.name} 목표와 거의 겹치지 않음 — 이 연결을 고치면 ${hf.beat}박 교대가 되는지는 확인하지 못함)`,
        unknown: false,
        go: { beat: link.beat, actor: link.actor },
      });
      continue;
    }
    // H3: 교대 실패 지목 — 그 교대를 성공시키는 편집 하나(계산으로 확인)
    const hb = handoverBlameFor(level, role.id, ctx, hf.beat, failBeat, { budget, tails: false });
    const hc = hb?.culprit ?? null;
    // 14단계 [N2]: 본 계산이 살핀 이 교대 실패에 단일 편집 지목이 없으면 묶음 목표(줄을 내지 않는 경우 — 다른 고칠 것 줄이 그 부위를 짚음 — 도 살핀 것이라 넣는다)
    if (pairSeen && hb && !hc) pairSeen.push({ roleId: role.id, T: hf.beat, first: hb, own: false });
    if (same(hc)) continue;
    if (!hc && more.covered?.has(role.id)) continue;
    found.push({
      roleId: role.id,
      rn: role.name,
      F: hf.beat,
      kind: 'handover',
      tail: hc ? `${handoverEditCauseText(level, hc, ctx, hb!.handoverBeat, role.name)}${sideOf(hb!, hb!.edit, hb!.handoverBeat)}` : null,
      unknown: !hc && !!hb?.exhausted,
      go: hc ? handoverEditGo(hc) : { beat: hf.beat, actor: hf.actor },
      // 12단계 [L4]: 계산된 교대 편집이 패널 박까지 확인됐으면(잔여 찾기가 끊기지 않았고 패널 박 앞 새 실패 없음) 첫 고칠 것으로 올릴 수 있음
      // 13단계 [M1]: 잔여 찾기가 예산에 끊긴 것(반증 없음)은 pending 으로 — 승격 확인 몫으로 다시 확인해 확인될 때만 올린다
      ...(() => {
        if (!hc || !hb) return {};
        const m = editMeta(hb.residual, hb.residualExhausted, failBeat, origFails, hb.edit, hb.coFailures ?? []);
        if (!m.safe && !m.pending) return {};
        const remain = m.safe ? fpRemain(hb.residual, hb.coFailures ?? [], failBeat) : [];
        return {
          promo: {
            make: (t: Pick<Tails, 'side' | 'res'>): DiagLine => ({
              kind: 'fix',
              text: `${role.name} ${hf.beat}박(●) 교대 실패 — ${handoverEditFixText(level, hc, ctx, hb.handoverBeat, role.name)}${t.side(hb, hb.edit, hb.handoverBeat)}${t.res(hb.residual, hb.coFailures ?? [], hb.edit ?? null, true)}`,
              beat: handoverEditGo(hc).beat,
              actorId: handoverEditGo(hc).actor,
            }),
            pending: m.safe ? null : m.pending!,
            remain,
            fp: m.safe ? m.remain ?? null : null,
          } satisfies OtherPromo,
        };
      })(),
    });
  }
  const prefix = more.prefix ?? '다른 부위도 어긋남:';
  return found
    .sort((a, b) => a.F - b.F)
    .slice(0, OTHER_ROLE_MAX)
    .map((x) => {
      const where = `${x.rn} ${x.F}박(${x.kind === 'hold' ? '○' : '●'})${x.kind === 'handover' ? ' 교대 실패' : ''}부터`;
      const text = x.tail
        ? `${prefix} ${where} — ${x.tail}`
        : `${prefix} ${where} ${x.unknown ? '(다시 계산 한도를 넘어 원인을 확인하지 못함)' : '(원인 하나로 정해지지 않음)'}`;
      return { line: { kind: 'cause' as const, text, beat: x.go.beat, actorId: x.go.actor }, roleId: x.roleId, pointed: !!x.tail, ...(x.promo ? { promo: x.promo } : {}) };
    });
}

// ───────────── 11단계 [K3·K5·K6·K7]: 패널 항목 계산(메모)·동반 처방 꼬리·새 거부 꼬리·퇴장 이동 처방 ─────────────

type PanelCtx = { reports: readonly BeatReport[]; struct: SimResult; plan: Plan; issues: PlanIssue[] };

/** 11단계 [K7]: 행동 낱말 — '쌍못 연결'·'조정'·'가동'·'퇴장 이동' … (새 거부 꼬리·퇴장 이동 처방) */
function actWord(level: LevelData, a: Action): string {
  switch (a.type) {
    case 'tune':
      return '조정';
    case 'stop':
      return '정지';
    case 'start':
      return '가동';
    case 'install':
      return `${toolNameOf(level, a.tool)} 설치`;
    case 'shift':
      return `${toolNameOf(level, a.actuator)} 옮기기`;
    case 'attach':
      return `${toolNameOf(level, a.tool)} 연결`;
    case 'move':
      return isExitMove(a) ? '퇴장 이동' : '이동';
    case 'handover':
      return '교대';
    default:
      return '행동';
  }
}

/**
 * 12단계 [L1·L5] 부작용 꼬리 한 묶음에 적는 행동 수: 박 순으로 앞 TAIL_SHOW 개를 '·'로 잇고, 나머지는 '외 N개'(같은 묶음 — 거부됨 · 대상이 없어 거부됨 ·
 * 새로 받아들여짐 — 마다). 패널 한 줄이 휴대폰 폭에서 처방보다 길어지지 않게 하는 원리(처방 편집 하나의 부작용은 박 순 앞 둘이면 무엇이 바뀌는지 알 수 있고,
 * 나머지는 수로 밝힌다 — 숨기지 않음). 모두 계산한 사실.
 */
export const TAIL_SHOW = 2;
/**
 * 엔진이 꼬리 목록 하나(목표 이하 독립·딸린 새 거부 각각, 목표 뒤 새 거부, 목표 이하·뒤 새 받아들여짐 각각)에 남기는 최대 수 — blame.ts REJECT_KEEP 과 같은 값.
 * 목록이 이 수에 닿았으면 더 있을 수 있어(엔진이 그 뒤를 세지 않음) '외 N개 이상'으로 쓴다(확인하지 않은 수를 단정하지 않음).
 */
const ENGINE_TAIL_KEEP = 4;

type TailItem = { beat: number; actor: ActorId; action: Action };

/** 꼬리 묶음 글: '{b}박 {배우} {행동}·{b}박 {배우} {행동}' + (더 있으면) ' 외 N개'(capped 면 ' 외 N개 이상') — 박 순(같은 박은 엔진 순) */
function tailList(level: LevelData, xs: readonly TailItem[], capped: boolean): string {
  const s = [...xs].sort((a, b) => a.beat - b.beat);
  const head = s
    .slice(0, TAIL_SHOW)
    .map((x) => `${x.beat}박 ${nameOf(level, x.actor)} ${actWord(level, x.action)}`)
    .join('·');
  const rest = s.length - TAIL_SHOW;
  return rest > 0 ? `${head} 외 ${rest}개${capped ? ' 이상' : ''}` : head;
}

/** 같은 (박, 배우)는 한 번(엔진 본 계산과 꼬리 계산이 겹쳐 넘겨도) */
function uniqTail<T extends TailItem>(xs: readonly T[]): T[] {
  const seen = new Set<string>();
  return xs.filter((x) => {
    const k = `${x.beat}|${x.actor}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * 12단계 [L1·L5] 처방 편집의 편집 밖 부작용(모두 계산한 사실) — 엔진 본 계산(목표 박 이하: newlyRejected·newlyAccepted beforeGoal)과
 * 꼬리 계산(목표 박 뒤: laterRejected·newlyAccepted — tailFacts)을 합친 것. cutFrom = 꼬리 계산이 예산으로 그 박 앞에서 멈춤(그 박부터는 모름).
 */
export interface SideEffects {
  newlyRejected?: readonly NewReject[] | null;
  laterRejected?: readonly NewReject[] | null;
  newlyAccepted?: readonly NewAccept[] | null;
  cutFrom?: number | null;
}

/**
 * 12단계 [L1·L5] 부작용 꼬리(K7·K7′ 를 넓힘 — 처방 편집의 부작용은 모두 밝힌다). 묶음 순서:
 *  - 거부됨 ' (그러면 {b}박 {배우} {행동}이 거부됨)' — 목표 박 이하의 새 거부(K7 — 강등된 부작용 처방) + 목표 박 뒤의 새 거부(L1 b)
 *  - 딸린 거부 ' (그러면 {b}박 {배우} {행동}도 대상이 없어 거부됨)' — 편집이 놓거나 치우거나 옮긴 장치를 대상으로 하던 행동(엔진 dep — L5, 강등 사유 아님)
 *  - 새로 받아들여짐 ' (그러면 {b}박 {배우} {행동}이 새로 받아들여짐)' — 목표 박 이하 목표 길 밖(L1 a — 다른 목표의 제 계획이 풀린 것도 같은 말: 계산한 사실)
 *    + 목표 박 뒤(K7′)
 *  - 꼬리 계산이 예산으로 멈췄으면 ' ({N}박부터 다른 행동에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)'(L6 — 없다고 단정하지 않음)
 * 각 묶음은 박 순 앞 TAIL_SHOW(2)개 + '외 N개'(엔진 목록이 한도에 닿았으면 '외 N개 이상'). 없으면 ''.
 */
export function sideEffectTailText(level: LevelData, se: SideEffects): string {
  const nr = se.newlyRejected ?? [];
  const lr = se.laterRejected ?? [];
  const na = se.newlyAccepted ?? [];
  const rej = uniqTail([...nr, ...lr].filter((x) => !x.dep));
  const dep = uniqTail([...nr, ...lr].filter((x) => !!x.dep));
  const acc = uniqTail(na);
  const lrCap = lr.length >= ENGINE_TAIL_KEEP;
  const capRej = nr.filter((x) => !x.dep).length >= ENGINE_TAIL_KEEP || lrCap;
  const capDep = nr.filter((x) => !!x.dep).length >= ENGINE_TAIL_KEEP || lrCap;
  const capAcc = na.filter((x) => x.beforeGoal).length >= ENGINE_TAIL_KEEP || na.filter((x) => !x.beforeGoal).length >= ENGINE_TAIL_KEEP;
  let out = '';
  if (rej.length) out += ` (그러면 ${josa(tailList(level, rej, capRej), '이/가')} 거부됨)`;
  if (dep.length) out += ` (그러면 ${tailList(level, dep, capDep)}도 대상이 없어 거부됨)`;
  if (acc.length) out += ` (그러면 ${josa(tailList(level, acc, capAcc), '이/가')} 새로 받아들여짐)`;
  if (typeof se.cutFrom === 'number') out += ` (${se.cutFrom}박부터 다른 행동에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)`;
  return out;
}

/**
 * 11단계 [K7] 부작용 꼬리: 처방 편집이 편집 밖 항목(원래 받아들여지던 행동)을 새로 거부되게 만들면 ' (그러면 33박 맏이 쌍못 연결이 거부됨)'.
 * 12단계 [L5]: 딸린 거부(dep)는 ' (그러면 32박 맏이 날개 부채 옮기기도 대상이 없어 거부됨)'. 박 순 앞 2개 + '외 N개'(sideEffectTailText). 없으면 ''.
 */
export function newlyRejectedText(level: LevelData, nr: readonly NewReject[] | null | undefined): string {
  return sideEffectTailText(level, { newlyRejected: nr ?? [] });
}

/**
 * 11단계 보완 [K7′]·12단계 [L1] (a) 밝힘 꼬리: 처방 편집이 편집 밖 장치 행동(원래 거부되던 것 — 목표 박 뒤, 또는 목표 박 이하의 목표 길 밖)을 받아들여지게 만들면
 * ' (그러면 33박 맏이 큰 우산 설치가 새로 받아들여짐)'. 박 순 앞 2개 + '외 N개'(sideEffectTailText). 없으면 ''.
 */
export function newlyAcceptedText(level: LevelData, na: readonly NewAccept[] | null | undefined): string {
  return sideEffectTailText(level, { newlyAccepted: na ?? [] });
}

/** J4 꼬리의 동반 실패 이름('둘째 막차 놓침'·'턱 퇴장 뒤 부위 큐 실패' — 중복 없이 '·'로) */
function coWhat(level: LevelData, cos: readonly CoFailure[]): string {
  return [
    ...new Set(
      cos.map((c) => {
        const who = c.roleId ? level.roles.find((x) => x.id === c.roleId)?.name ?? c.roleId : c.actorId ? nameOf(level, c.actorId) : null;
        return `${who ? `${who} ` : ''}${failLabel(level, c.reason)}`;
      }),
    ),
  ].join('·');
}

/**
 * 11단계 [K3] 동반 실패 단서: 이 처방을 따르면 같은 박 동반 실패(그 패널의 다른 항목)의 원래 처방이 그대로 성립하지 않거나(계산해 봄) 확인하지 못했을 때 —
 * ' (같은 박(35박) 둘째 막차 놓침의 처방이 바뀔 수 있음 — 고친 뒤 다시 진행해 확인)'. 없으면 ''.
 */
export function coChangeText(level: LevelData, cos: readonly CoFailure[]): string {
  if (!cos.length) return '';
  return ` (같은 박(${cos[0]!.beat}박) ${coWhat(level, cos)}의 처방이 바뀔 수 있음 — 고친 뒤 다시 진행해 확인)`;
}

/** 11단계: 교대 실패 막차 놓침(MISSED_BUS) 항목의 계산 — 패널 메모(같은 패널의 다른 항목이 동반 처방으로 먼저 불러도 같은 값, 예산은 한 번만) */
type HoAttempt = ReturnType<typeof handoverAttempts>[number];
interface MissedBusDecision {
  role: LevelData['roles'][number] | null;
  okHo: HoAttempt | undefined;
  failHo: HoAttempt[];
  hint0: ReturnType<typeof handoverDeviceHint>;
  link: ReturnType<typeof wrongLinkEntry>;
  hf: HoAttempt | undefined;
  hint: ReturnType<typeof handoverDeviceHint>;
  relink: RelinkVerdict | null;
  restart: ReturnType<typeof restartVerdict> | null;
  /** 멈춘 바퀴 갈래로 처방할 때 첫 편집 칸(K4: linkFirst 면 교대 실패 지목이 고쳐짐을 찾았을 때 null) */
  rsGo: { beat: number; actor: ActorId } | null;
  /** 교대 실패 지목(blameHandover) — 처방에 쓰는 것(멈춘 바퀴 갈래로 처방하면 null) */
  hb: HandoverBlame | null;
  ig: ReturnType<typeof unlinkedSignalFix> | null;
  /** 11단계 [K6]: 교대를 마쳤거나 역할이 없는 배우의 퇴장 이동 처방(probeExitMove) */
  exit: ExitMoveProbe | null;
  /** 11단계 [K3]: 이 항목의 원래 처방(편집 + 목표) — 같은 패널 다른 항목의 동반 꼬리 확인용. 계산된 처방이 없으면 null */
  coFix: CoFix | null;
}

const missedBusKey = (level: LevelData, f: FailRecord, ctx: PanelCtx) => `${level.id}|MBD|${f.beat}|${f.actorId ?? ''}|${ctx.reports.length}|${planKeyOf(ctx.plan)}`;

function missedBusDecision(level: LevelData, f: FailRecord, ctx: PanelCtx, budget: BlameBudget): MissedBusDecision {
  const memo = memoOf(budget)!;
  const key = missedBusKey(level, f, ctx);
  if (memo.has(key)) return memo.get(key) as MissedBusDecision;
  const id = f.actorId ?? null;
  const spec = level.actors.find((a) => a.id === id);
  const dl = spec?.deadlineBeat ?? f.beat;
  const role = spec?.roleId ? level.roles.find((r) => r.id === spec.roleId) ?? null : null;
  const hos = id ? handoverAttempts(id, ctx.reports, ctx.struct) : [];
  const okHo = hos.find((x) => x.ok);
  const failHo = hos.filter((x) => !x.ok);
  // D1(O-9 반례 T1): 연결된 장치가 목표와 거의 안 겹치고(꼬리에 c 와 a 가 함께) — 못·캠을 엉뚱한 장치에 건 연결 예약
  const hf0 = role && !okHo ? failHo[0] : undefined;
  const hint0 = handoverDeviceHint(hf0?.reason);
  const link = hf0 && nearZeroLink(hint0, hf0.devs) ? wrongLinkEntry(level, ctx, hint0!.running, hf0.beat) : null;
  const d: MissedBusDecision = { role, okHo, failHo, hint0, link, hf: undefined, hint: null, relink: null, restart: null, rsGo: null, hb: null, ig: null, exit: null, coFix: null };
  if (role && !okHo) {
    const hf = failHo[0];
    const hint = handoverDeviceHint(hf?.reason);
    d.hf = hf;
    d.hint = hint;
    // E2: 엉뚱한 연결의 못·캠을 연결 안 된 장치로 옮겨 걸었다고 계산(연결 예약을 못 찾으면 중립 문구)
    d.relink = hf && link && hint0 ? relinkVerdict(level, ctx, link, hint0.unlinked, role.id, hf.beat, budget) : null;
    // B2: 바퀴가 멈춘 장치 — 교대 전 빈 박에 '가동'을 넣어(필요하면 기존 조정 위상도 바꿔) 교대가 성공하는 박을 계산으로 찾는다
    const restart = hf && hint?.stopped.length ? restartVerdict(level, ctx, hint.stopped, role.id, hf.beat, hint.unlinked, budget) : null;
    d.restart = restart;
    const rk = restart?.verdict.kind;
    const rs0 = link ? null : rk === 'start' ? restart!.at : rk === 'retune' || rk === 'relink' ? restart!.tuneAt : null;
    const relinkFixed = !!d.relink && (d.relink.ok || !!d.relink.phaseFix);
    // 11단계 [K4]: 이 역할 자신의 연결이 다른 역할의 바퀴에 걸려 있으면(probe.linkFirst) 멈춘 바퀴 갈래(가동·위상 바꾸기·옮겨 걸기)보다 교대 실패 지목을 먼저 —
    // blameHandover 안의 순서(의심스러운 연결 값 바꾸기 → … → wheelStart 에서 이 probe 재사용)가 연결 바퀴 바꾸기를 먼저 시험한다(원리: 엉뚱한 바퀴에 건 연결이 먼저 의심)
    const linkFirst = !!rs0 && !!restart?.probe?.linkFirst;
    // H3: 특정 갈래(옮겨 걸기 성공·위상 편집, 멈춘 바퀴 가동 확인)가 아니면 교대 실패 지목 — 계산으로 확인된 편집 하나
    const hb = hf && !relinkFixed && (!rs0 || linkFirst) ? handoverBlameFor(level, role.id, ctx, hf.beat, f.beat, { budget, tails: false, ...(restart ? { wheelStart: restart.probe ?? null } : {}) }) : null;
    // K4: 지목이 고쳐짐을 찾으면 그것, 못 찾으면 멈춘 바퀴 갈래(계산으로 확인된 가동·위상) 그대로
    d.rsGo = rs0 && !(linkFirst && hb?.culprit) ? rs0 : null;
    d.hb = d.rsGo ? null : hb;
    // I-g: 신호 없는 장치 처방 — 실제 작업대 도구·바퀴·연결 예약 박
    d.ig = hf && hint?.unlinked.length && !hint.running.length ? unlinkedSignalFix(level, ctx, hint.part, hint.unlinked, hf.beat, id) : null;
    // K3: 이 항목의 원래 처방(교대 처방 — 목표 = 그 교대 성공)
    const goal = hf ? { kind: 'handover' as const, roleId: role.id, beat: hf.beat } : null;
    const lk = link ? ctx.plan.entries[link.entryIndex] : undefined;
    if (goal && id && lk?.action.type === 'attach' && d.relink?.ok && d.relink.okIds?.length)
      d.coFix = { failure: { reason: 'MISSED_BUS', actorId: id }, edit: { drop: [], put: [{ beat: lk.beat, actor: lk.actor, action: { ...lk.action, actuator: d.relink.okIds[0]! } }] }, goal };
    else if (goal && id && d.relink && !d.relink.ok && d.relink.phaseFix?.edit) d.coFix = { failure: { reason: 'MISSED_BUS', actorId: id }, edit: d.relink.phaseFix.edit, goal };
    else if (d.rsGo && id) d.coFix = wheelStartCoFix(restart?.probe ?? null, id);
    else if (d.hb?.culprit) d.coFix = handoverCoFix(d.hb);
  }
  // 11단계 [K6]: 교대를 마쳤거나 역할이 없는 배우의 막차 놓침 — 그 배우 퇴장 이동 항목 하나를 고치는 편집을 계산(엔진 probeExitMove — 탑승·(ii)~(iv)·부작용 확인)
  if (id && (!role || okHo) && f.beat === dl) {
    try {
      d.exit = probeExitMove(level, ctx.plan, { states: ctx.struct.states, reports: ctx.reports as BeatReport[] }, id, f.beat, { budget, tails: false });
    } catch {
      d.exit = null;
    }
    if (!d.coFix && d.exit?.fix) d.coFix = exitMoveCoFix(d.exit);
  }
  memo.set(key, d);
  return d;
}

/** 11단계: 의심 실패(SUSPICION) 항목의 지목 계산 — (1) 교대 뒤 역할 큐 지목(의심도 내리는 것) → (2) 의심 반사실. 패널 메모(동반 처방으로 먼저 불러도 같은 값) */
interface SuspicionDecision {
  /** (1) 갈래: 그 역할·지목·의심 확인(keep — true 면 의심 반사실로 확인, 'unknown' 이면 예산으로 확인 못 함) */
  role: { rid: RoleId; bl: BlameResult; keep: true | 'unknown'; c0: { beat: number; actor: ActorId } } | null;
  sb: SuspicionBlame | null;
  coFix: CoFix | null;
}

const pointedOf = (bl: BlameResult | null) => bl?.culprit ?? bl?.culpritGroup?.lead ?? bl?.culpritChange ?? null;

function suspicionDecision(level: LevelData, f: FailRecord, ctx: PanelCtx, opts: DiagnoseOptions, budget: BlameBudget): SuspicionDecision {
  const memo = memoOf(budget)!;
  const key = `${level.id}|SPD|${f.beat}|${ctx.reports.length}|${JSON.stringify(opts.blame ?? {})}|${JSON.stringify(opts.suspicion ?? {})}|${planKeyOf(ctx.plan)}`;
  if (memo.has(key)) return memo.get(key) as SuspicionDecision;
  const blameOpts: BlameOptions = { ...opts.blame, budget, trackSuspicion: true, tails: false };
  const suspOpts: SuspicionOptions = { ...opts.suspicion, budget, tails: false };
  // 오차 박에 부위 큐(필수·걸쇠 유지)가 실패한 역할, 첫 실패 박 순(diagnoseLinesRaw 의심 갈래와 같은 순서)
  const cueRoles: RoleId[] = [];
  for (const r of ctx.reports) {
    if (!r || r.beat > f.beat || !r.errorAdded) continue;
    for (const cc of r.cueChecks) if (!cc.ok && !cueRoles.includes(cc.roleId)) cueRoles.push(cc.roleId);
  }
  // 8단계 G5·I-c·9단계 H2·H5: (1) 역할 큐 지목은 그것을 뺀(바꾼) 계획의 실패 박 의심이 한도 미만일 때만(또는 예산으로 확인 못 함 — 단서와 함께)
  let role: SuspicionDecision['role'] = null;
  let sb: SuspicionBlame | null = null;
  for (const rid of cueRoles.slice(0, 2)) {
    const bl = blameFor(level, rid, ctx, f.beat, blameOpts);
    const c0 = pointedOf(bl);
    if (bl && c0) {
      let keep: boolean | 'unknown';
      if (bl.culpritSuspicion) keep = bl.culpritSuspicion.ok;
      else if (bl.culprit) {
        sb = suspicionFor(level, ctx, f.beat, { ...suspOpts, prefer: [{ beat: c0.beat, actor: c0.actor }] });
        keep = !sb
          ? true
          : sb.culprit
            ? !sb.culprit.change && !sb.culprit.inserted && sb.culprit.beat === c0.beat && sb.culprit.actor === c0.actor
            : sb.exhausted
              ? 'unknown'
              : false;
      } else keep = budget.exhausted ? 'unknown' : false;
      if (keep) role = { rid, bl, keep, c0 };
      break;
    }
  }
  if (!role && !sb) sb = suspicionFor(level, ctx, f.beat, suspOpts);
  // K3: 이 항목의 원래 처방 — (1) 역할 큐 지목(의심 확인됨 → 목표 의심, 확인 못 함 → 목표 그 역할 큐) / (2) 의심 반사실 지목
  let coFix: CoFix | null = null;
  if (role?.bl.edit)
    coFix = {
      failure: { reason: 'SUSPICION' },
      edit: role.bl.edit,
      goal: role.keep === true ? { kind: 'suspicion', beat: f.beat } : { kind: 'roleCue', roleId: role.rid, beat: role.bl.failBeat },
    };
  else if (!role) coFix = suspicionCoFix(sb);
  const d: SuspicionDecision = { role, sb, coFix };
  memo.set(key, d);
  return d;
}

/** 11단계 [K3]: 패널(같은 박) 다른 항목 g 의 원래 처방 — 그 항목 갈래가 쓰는 계산(패널 메모)을 그대로 불러 같은 값 */
function coFixOf(level: LevelData, g: FailRecord, ctx: PanelCtx, opts: DiagnoseOptions, budget: BlameBudget): CoFix | null {
  switch (g.reason) {
    case 'MISSED_BUS':
      return missedBusDecision(level, g, ctx, budget).coFix;
    case 'SUSPICION':
      return suspicionDecision(level, g, ctx, opts, budget).coFix;
    case 'POST_EXIT_CUE': {
      if (!g.roleId) return null;
      const bl = blameFor(level, g.roleId, ctx, g.beat, { ...opts.blame, budget, tails: false });
      return pointedOf(bl) ? roleCueCoFix(bl) : null;
    }
    default:
      return null;
  }
}

/** 11단계 [K3]: 두 처방을 함께 적용해도 동반 처방의 목표가 성립하는가(엔진 coFixHolds — 패널 예산, 패널 메모) */
function coFixHoldsFor(level: LevelData, ctx: PanelCtx, edit: PlanEditSpec, cf: CoFix, budget: BlameBudget): boolean | null {
  const memo = memoOf(budget)!;
  const key = `CFH|${JSON.stringify(edit)}|${JSON.stringify(cf.edit)}|${JSON.stringify(cf.goal)}`;
  if (memo.has(key)) return memo.get(key) as boolean | null;
  // 이 편집이 동반 처방 편집에 그대로 들어 있으면(같은 (박, 배우)를 같게 고침 — 예: 의심 처방과 역할 큐 처방이 같은 1박 조정 빼기) 합친 계획 = 그 처방의 계획 —
  // 그 목표는 엔진이 그 처방을 고를 때 이미 계산으로 확인했으므로 다시 진행하지 않는다(예산 0)
  const outcome = (x: PlanEditSpec) => {
    const m = new Map<string, string>();
    for (const d of x.drop) m.set(`${d.beat}|${d.actor}`, 'null');
    for (const q of x.put) m.set(`${q.beat}|${q.actor}`, JSON.stringify(q.action));
    return m;
  };
  const mine = outcome(edit);
  const theirs = outcome(cf.edit);
  if ([...mine].every(([k, v]) => theirs.get(k) === v)) {
    memo.set(key, true);
    return true;
  }
  let v: boolean | null;
  try {
    v = coFixHolds(level, ctx.plan, { states: ctx.struct.states, reports: ctx.reports as BeatReport[] }, edit, cf, { budget });
  } catch {
    v = null;
  }
  memo.set(key, v);
  return v;
}

/**
 * 패널 꼬리 도우미(11단계 K3 동반 처방 유효성 · 12단계 L1·L5·L6 부작용 꼬리) — diagnosePanel 이 항목마다 만든다.
 * 12단계 [L6]: 꼬리는 모두 자리표로 두고, 패널의 모든 항목의 원인 줄·첫 고칠 것(다른 부위 줄까지 — 본 계산)이 끝난 뒤 항목 순·만든 순으로 남은 예산에서 계산한다
 * (diagnosePanel — resolve). 엔진 처방 함수는 tails = false 로 부르고(꼬리 없이 고름), 목표 박 뒤 부작용은 tailFacts 로 따로 센다.
 */
interface Tails {
  /**
   * 동반 실패 꼬리: 그 실패의 원래 처방이 이 편집과 함께 성립(계산해 봄)하면 J4 '따로 고침', 아니면(무너짐·확인 못 함·계산된 처방 없음) K3 단서.
   * omitSelf = 이 항목 자신의 실패는 빼고(12단계 L4 — 다른 부위 줄에서 올린 처방 줄은 그 항목 안에 있으므로 '이 패널의 다른 항목'이 아님)
   */
  co(edit: PlanEditSpec | null | undefined, cos: readonly CoFailure[], omitSelf?: boolean): string;
  /** 잔여(G3)·동반 실패 꼬리(editTailText 의 K3 판) */
  res(r: HandoverResidual | null | undefined, cos: readonly CoFailure[], edit: PlanEditSpec | null | undefined, omitSelf?: boolean): string;
  /**
   * 12단계 [L1·L5·L6] 부작용 꼬리 자리표: main = 엔진 본 계산이 이미 센 것(목표 박 이하 새 거부·길 밖 새 받아들여짐 — 고르는 순서에 쓰임),
   * edit·goal = 그 처방 편집과 목표 박(목표 박 뒤 새 받아들여짐·새 거부는 꼬리 계산 tailFacts — 남은 예산). skip = 세지 않을 항목(그 처방의 목표 행동 자체).
   * 13단계 [M4]: bow = 그 편집의 인사 부위 변화도 밝힘(기본 true — 목표가 인사인 처방(J5 래치 지목·K5 래치 자리 뺏김)만 false). 부작용 묶음 뒤·한도 단서 앞에
   * 인사 꼬리(bowChangeText) — 패널의 다른 꼬리를 모두 계산한 뒤(resolveBow) 남은 예산에서.
   */
  side(main: SideEffects, edit: PlanEditSpec | null | undefined, goal: number, skip?: (x: TailItem) => boolean, bow?: boolean): string;
  /** 편집 확인(EditCheck)의 꼬리 — 부작용(side) + 잔여·동반 실패(K3). cut(예산)이면 엔진이 잔여·동반을 비워 둠 */
  check(ck: EditCheck | null | undefined, edit: PlanEditSpec | null | undefined, goal: number): string;
  /** 미뤄 둔 꼬리를 계산해 줄 글의 자리표를 바꾼다(패널의 본 계산이 모두 끝난 뒤, 만든 순서대로) */
  resolve(lines: DiagLine[]): void;
  /**
   * 13단계 [M4]: 미뤄 둔 인사 꼬리(side 의 bow)를 계산해 자리표를 바꾼다 — 패널의 모든 항목의 resolve(다른 꼬리) 뒤 남은 예산에서(밝힘이 다른 꼬리의 예산을
   * 먼저 쓰지 않음 — 기존 꼬리는 그대로). lines 는 패널 표시 순서(승격 줄 → 항목 순, 항목 안은 첫 고칠 것 → 원인 → 나머지 고칠 것 — diagDisplayOrder)로 주고,
   * 줄마다 글에 나온 순서로 센다(사람이 먼저 읽는 처방의 밝힘이 먼저 예산을 씀). 같은 편집은 패널에 한 번(패널 메모). 주지 않은 줄의 자리표는 버린다.
   */
  resolveBow(lines: DiagLine[]): void;
  /**
   * 15단계 [V5] 힌트 교대 보존 확인(handoverKeepProbe — 판정 없는 진행, 가중 1/32 × 박): 편집을 넣은 계획에서 원래 성공하던 교대(편집 첫 박 이후)를 잃는가.
   * RoleBeat = 처음 잃는 교대, null = 모두 지킴, undefined = 확인하지 못함(예산·계산 오류). 같은 편집은 패널 메모(한 번만 셈). 남은 예산에서(resolveHint 때 부름).
   */
  keep(edit: PlanEditSpec): RoleBeat | null | undefined;
  /** 15단계 [V5] 미뤄 둔 글 자리표(compute 는 resolveHint 때 — 패널의 다른 꼬리·인사 꼬리를 모두 계산한 뒤 남은 예산에서) */
  defer(compute: () => string): string;
  /** 15단계 [V5] 미뤄 둔 글 자리표를 계산해 바꾼다(줄에 나온 순서·만든 순 — 결정적). 주지 않은 줄의 자리표는 버린다 */
  resolveHint(lines: DiagLine[]): void;
  /**
   * 15단계 보완 [되살리기 묶음 목표]: 힌트가 짚은 빼기 하나가 원래 성공하던 교대를 잃게 함이 계산됐을 때(V5 — 엔진 반사실 breaks 또는 handoverKeepProbe) 그 빼기와 잃는 교대를 적어 둔다
   * (같은 빼기는 한 번 — 만든 순). 묶음 단계(pairStage)가 묶음 몫으로 '빼기 + 잃은 교대 되살리기' 묶음(blameRestorePair)을 찾는 목표.
   */
  lose(drop: { beat: number; actor: ActorId }, lost: RoleBeat, rn: string): void;
  /** 15단계 보완: lose 로 적은 목표(만든 순) */
  restore: RestoreTarget[];
}

/** 15단계 보완 [되살리기 묶음 목표]: 힌트(그 역할 rn 의 장치 처방)가 짚은 빼기 drop 이 잃게 하는 교대 lost */
interface RestoreTarget {
  drop: { beat: number; actor: ActorId };
  lost: RoleBeat;
  rn: string;
}

function makeTails(level: LevelData, ctx: PanelCtx, opts: DiagnoseOptions, budget: BlameBudget, self: FailRecord): Tails {
  // 꼬리는 자리표로 두고 본 계산 뒤에 계산한다 — 자리표는 글에 나올 수 없는 문자(NUL)로 감싼다.
  const pending: Array<{ token: string; compute: () => string }> = [];
  const isSelfFail = (c: Pick<CoFailure, 'reason' | 'roleId' | 'actorId'>) =>
    c.reason === self.reason && (c.roleId ?? null) === (self.roleId ?? null) && (c.actorId ?? null) === (self.actorId ?? null);
  const co = (edit: PlanEditSpec | null | undefined, cos0: readonly CoFailure[], omitSelf = false): string => {
    const cos = omitSelf ? cos0.filter((c) => !isSelfFail(c)) : cos0;
    if (!cos.length) return '';
    const token = `\u0000K3:${pending.length}\u0000`;
    pending.push({ token, compute: () => coNow(edit, cos) });
    return token;
  };
  // 12단계 [L6]: 목표 박 뒤 부작용(K7′ 새 받아들여짐·L1 (b) 새 거부) — 엔진 tailFacts(남은 예산, 판정 없는 진행). 같은 편집·목표는 패널 메모(한 번만)
  const tailOf = (edit: PlanEditSpec, goal: number): TailFacts => {
    const memo = memoOf(budget)!;
    const key = `TF|${goal}|${JSON.stringify(edit)}`;
    if (memo.has(key)) return memo.get(key) as TailFacts;
    let tf: TailFacts;
    try {
      tf = tailFacts(level, ctx.plan, { states: ctx.struct.states, reports: ctx.reports as BeatReport[] }, edit, goal, { budget });
    } catch {
      tf = { newlyAccepted: [], laterRejected: [], coFailures: [], scannedTo: goal, cut: true };
    }
    memo.set(key, tf);
    return tf;
  };
  // 13단계 [M4]: 인사 꼬리 자리표(다른 꼬리를 모두 계산한 뒤 — resolveBow). 같은 편집의 인사 부위 변화는 패널 메모(한 번만 셈)
  const bowPending: Array<{ token: string; compute: () => string }> = [];
  const bowOf = (edit: PlanEditSpec): BowScan => {
    const memo = memoOf(budget)!;
    const key = `BOW|${JSON.stringify(edit)}`;
    if (memo.has(key)) return memo.get(key) as BowScan;
    let sc: BowScan;
    try {
      sc = bowChangeOf(level, ctx.plan, { states: ctx.struct.states, reports: ctx.reports as BeatReport[] }, edit, { budget });
    } catch {
      sc = { change: null, cut: true, exact: false };
    }
    memo.set(key, sc);
    return sc;
  };
  /** 인사 꼬리 자리표 — sideCut() = 같은 처방의 부작용 꼬리가 예산으로 멈춘 박(한도 단서를 인사 꼬리 뒤로 옮겨 하나로 합침), 없으면 null */
  const bowToken = (edit: PlanEditSpec, sideCut: () => number | null): string => {
    const token = `\u0000BW:${bowPending.length}\u0000`;
    bowPending.push({ token, compute: () => (level.bow ? bowChangeText(bowOf(edit), sideCut()) : cutFromText(sideCut())) });
    return token;
  };
  const side = (main: SideEffects, edit: PlanEditSpec | null | undefined, goal: number, skip?: (x: TailItem) => boolean, bow = true): string => {
    const keep = <T extends TailItem>(xs: readonly T[] | null | undefined): T[] => (xs ?? []).filter((x) => !skip?.(x));
    const hasEdit = !!edit && (edit.drop.length > 0 || edit.put.length > 0);
    // 엔진이 꼬리까지 센 결과(laterRejected 있음)거나 편집이 없으면 그대로(13단계 [M4]: 편집이 있으면 뒤에 인사 꼬리 자리표)
    if (!hasEdit || main.laterRejected) {
      const t = sideEffectTailText(level, { ...main, newlyRejected: keep(main.newlyRejected), laterRejected: keep(main.laterRejected), newlyAccepted: keep(main.newlyAccepted) });
      return hasEdit && bow && level.bow ? `${t}${bowToken(edit!, () => null)}` : t;
    }
    // 13단계 [M4]: 인사 꼬리를 밝히면 부작용 꼬리의 한도 단서(cutFrom)는 인사 꼬리 자리표 쪽에서 쓴다(사실 → 단서 순, 둘 다 한도면 한 단서로)
    const withBow = bow && !!level.bow;
    let cutFrom: number | null = null;
    const token = `\u0000SE:${pending.length}\u0000`;
    pending.push({
      token,
      compute: () => {
        const tf = tailOf(edit!, goal);
        cutFrom = tf.cut ? Math.max(tf.scannedTo + 1, goal + 1) : null;
        return sideEffectTailText(level, {
          newlyRejected: keep(main.newlyRejected),
          laterRejected: keep(tf.laterRejected),
          newlyAccepted: [...keep(main.newlyAccepted), ...keep(tf.newlyAccepted)],
          cutFrom: withBow ? null : cutFrom,
        });
      },
    });
    return withBow ? `${token}${bowToken(edit!, () => cutFrom)}` : token;
  };
  const coNow = (edit: PlanEditSpec | null | undefined, cos: readonly CoFailure[]): string => {
    const ok: CoFailure[] = [];
    const no: CoFailure[] = [];
    for (const c of cos) {
      let h: boolean | null | undefined = c.stillFixable;
      if (h === undefined) {
        const g = ctx.reports[c.beat - 1]?.failures.find((x) => x.reason === c.reason && (x.roleId ?? null) === (c.roleId ?? null) && (x.actorId ?? null) === (c.actorId ?? null));
        const isSelf = !!g && isSelfFail(g);
        let cf: CoFix | null = null;
        if (g && edit && !isSelf) {
          // 막차 놓침 동반 실패의 처방(교대·탑승 목표 — 판정 없는 확인, 최대 (실패 박 × 1/32))은 그 확인 몫을 남겨 두고 계산한다:
          // 이 처방의 꼬리(단정)를 확인하는 것이 동반 실패 처방을 더 깊이 찾는 것보다 앞선다(그 항목이 아직 계산되지 않았을 때만 — 결정적)
          const reserve = g.reason === 'MISSED_BUS' && !memoOf(budget)!.has(missedBusKey(level, g, ctx)) ? g.beat * BLAME_BUDGET_WEIGHTS.structural : 0;
          budget.limit -= reserve;
          try {
            cf = coFixOf(level, g, ctx, opts, budget);
          } finally {
            budget.limit += reserve;
          }
        }
        h = isSelf ? true : cf && edit ? coFixHoldsFor(level, ctx, edit, cf, budget) : null;
      }
      (h === true ? ok : no).push(c);
    }
    return coFailureText(level, ok) + coChangeText(level, no);
  };
  const res = (r: HandoverResidual | null | undefined, cos: readonly CoFailure[], edit: PlanEditSpec | null | undefined, omitSelf = false): string => {
    const rt = r && !r.coFailure ? handoverResidualText(level, r) : '';
    const cl = cos.length ? cos : r?.coFailure ? [{ beat: r.beat, reason: r.reason, ...(r.roleId ? { roleId: r.roleId } : {}), ...(r.actorId ? { actorId: r.actorId } : {}) }] : [];
    // 잔여가 패널 실패 박보다 앞이면(그 박에서 다시 멈춤) 동반 실패 꼬리는 쓰지 않는다 — 그 박까지 가지 못함(editTailText 와 같음)
    return rt + (cl.length && (!r || r.coFailure || r.beat >= cl[0]!.beat) ? co(edit, cl, omitSelf) : '');
  };
  const check = (ck: EditCheck | null | undefined, edit: PlanEditSpec | null | undefined, goal: number): string =>
    ck ? `${side(ck, edit, goal)}${res(ck.residual, ck.coFailures, edit)}` : '';
  const run = (ps: Array<{ token: string; compute: () => string }>, lines: DiagLine[]): void => {
    for (const p of ps) {
      const v = p.compute();
      for (const l of lines) if (l.text.includes(p.token)) l.text = l.text.split(p.token).join(v);
    }
    ps.length = 0;
  };
  const resolve = (lines: DiagLine[]): void => run(pending, lines);
  const resolveBow = (lines: DiagLine[]): void => {
    for (const l of lines) {
      // 그 줄의 인사 꼬리 자리표를 글에 나온 순서로(계산한 자리표는 목록에서 뺌 — 다시 부르면 남은 것만)
      const found = [...l.text.matchAll(/\u0000BW:\d+\u0000/g)].map((m) => m[0]);
      for (const tk of found) {
        const i = bowPending.findIndex((p) => p.token === tk);
        if (i < 0) continue;
        const [p] = bowPending.splice(i, 1);
        const v = p!.compute();
        for (const l2 of lines) if (l2.text.includes(tk)) l2.text = l2.text.split(tk).join(v);
      }
    }
  };
  // 15단계 [V5]: 힌트 교대 보존 확인(같은 편집은 패널 메모) · 미뤄 둔 글 자리표
  const keep = (edit: PlanEditSpec): RoleBeat | null | undefined => {
    const memo = memoOf(budget)!;
    const key = `KEEP|${JSON.stringify(edit)}`;
    if (memo.has(key)) return memo.get(key) as RoleBeat | null | undefined;
    const pr = handoverKeepProbe(level, ctx, edit, budget);
    const v = pr.kind === 'ran' ? pr.lost : undefined;
    memo.set(key, v);
    return v;
  };
  const hintPending: Array<{ token: string; compute: () => string }> = [];
  let hintSeq = 0;
  const defer = (compute: () => string): string => {
    const token = `\u0000HK:${hintSeq++}\u0000`;
    hintPending.push({ token, compute });
    return token;
  };
  const resolveHint = (lines: DiagLine[]): void => {
    for (const l of lines) {
      const found = [...l.text.matchAll(/\u0000HK:\d+\u0000/g)].map((m) => m[0]);
      for (const tk of found) {
        const i = hintPending.findIndex((p) => p.token === tk);
        if (i < 0) continue;
        const [p] = hintPending.splice(i, 1);
        const v = p!.compute();
        for (const l2 of lines) if (l2.text.includes(tk)) l2.text = l2.text.split(tk).join(v);
      }
    }
    hintPending.length = 0;
  };
  // 15단계 보완: 되살리기 묶음 목표(같은 빼기는 한 번)
  const restore: RestoreTarget[] = [];
  const lose = (drop: { beat: number; actor: ActorId }, lost: RoleBeat, rn: string): void => {
    if (restore.some((r) => r.drop.beat === drop.beat && r.drop.actor === drop.actor)) return;
    restore.push({ drop: { beat: drop.beat, actor: drop.actor }, lost: { roleId: lost.roleId, beat: lost.beat }, rn });
  };
  return { co, res, side, check, resolve, resolveBow, keep, defer, resolveHint, lose, restore };
}

/** 13단계 [M4]: 패널 표시 순서(play.ts diagItems — 첫 고칠 것(15단계 [V6]: + 이어진 '함께 고칠 것') → 원인들 → 나머지 고칠 것, a11y diagDisplayOrder)로 늘어놓은 줄(같은 객체) */
function displayOrdered(lines: readonly DiagLine[]): DiagLine[] {
  return diagDisplayOrder(lines).map((i) => lines[i]!);
}

/** 12단계 [L6] 부작용 꼬리 한도 단서(sideEffectTailText 의 cutFrom 과 같은 글) — 없으면 '' */
function cutFromText(cutFrom: number | null): string {
  return typeof cutFrom === 'number' ? ` (${cutFrom}박부터 다른 행동에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)` : '';
}

/**
 * 13단계 [M4] 계산 처방의 인사 부위 변화 꼬리(엔진 bowChangeOf — BowScan, 계산한 사실만):
 *  - (a) 인사 수를 끝 박까지 계산함(change.exact): ' (그러면 인사가 {n}회가 됨 — 계산해 봄)' — 이른 인사 수도 바뀌면
 *    ' (그러면 인사 {n}회·이른 인사 {e}회가 됨 — 계산해 봄)'(R-8.3 두 수 — 결과 표시 '인사 n회 · 이른 인사 e회'와 같은 말)
 *  - (b) 머리를 움직이는 작동기의 자세가 처음 달라지는 박만 계산함(!change.exact): ' (그러면 {b}박부터 머리 움직임이 달라짐 — 인사는 끝까지 진행해 확인)'
 *  - 편집 구간 비교도 예산으로 끝나지 않음(cut): 기존 한도 단서 문체 ' (인사에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)' —
 *    같은 처방의 부작용 꼬리도 sideCut 박에서 멈췄으면 한 단서로 ' (인사와 {N}박부터 다른 행동에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)'
 *  - 그 밖(인사 판정 그대로 — 계산, 또는 (b) 구간 끝까지 머리 움직임 같음): '' (그때도 sideCut 이면 부작용 한도 단서는 그대로 씀)
 * 순서: 부작용 묶음(거부됨 · 대상이 없어 거부됨 · 새로 받아들여짐) 뒤, 한도 단서 앞(사실 → 단서).
 */
export function bowChangeText(sc: Pick<BowScan, 'change' | 'cut'> | null | undefined, sideCut: number | null = null): string {
  const ch = sc?.change ?? null;
  if (ch?.exact && ch.to) {
    const to = ch.to;
    const earlySame = !ch.from || ch.from.early === to.early;
    const t = earlySame ? `인사가 ${to.inWindow}회가 됨` : `인사 ${to.inWindow}회·이른 인사 ${to.early}회가 됨`;
    return ` (그러면 ${t} — 계산해 봄)${cutFromText(sideCut)}`;
  }
  if (ch && !ch.exact && typeof ch.firstBeat === 'number') return ` (그러면 ${ch.firstBeat}박부터 머리 움직임이 달라짐 — 인사는 끝까지 진행해 확인)${cutFromText(sideCut)}`;
  if (!ch && sc?.cut) {
    return typeof sideCut === 'number'
      ? ` (인사와 ${sideCut}박부터 다른 행동에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)`
      : ' (인사에 미치는 영향은 다시 계산 한도를 넘어 확인하지 못함)';
  }
  return cutFromText(sideCut);
}

/**
 * 11단계 [K6] 퇴장 이동 처방(엔진 probeExitMove fix — 마감까지 탑승·교대 보존·새 실패·의심 앞당김 없음을 계산으로 확인):
 *  - move   : '{b}박 {배우} 퇴장 이동을 {b2}박으로 당기기|미루기' / '{b}박 {배우} 이동(‘{이동}’)을 {b2}박으로 당기기'(원래 항목이 거부됐으면 '(지금 {b}박에서는 거부됨: …)')
 *  - path   : '{b}박 {배우} 퇴장 이동을 ‘{이동}’으로 바꾸기(지금 ‘{이동}’ — 거부됨: …)'
 *  - insert : '{b}박에 {배우}가 ‘{이동}’(그 박 빈 칸에 넣기)'
 * 끝 ' — 그러면 {N}박 탑승(다시 계산해 확인)'. 버튼 = [편집 뒤 그 이동 박(toBeat) · 그 배우].
 */
export function exitMoveFixText(
  level: LevelData,
  fx: Pick<ExitMoveFix, 'kind' | 'beat' | 'actor' | 'toBeat' | 'action' | 'before' | 'rejectedReason' | 'boardBeat'>,
  ctx: { issues?: readonly PlanIssue[] },
): string {
  const nm = nameOf(level, fx.actor);
  const rej = fx.rejectedReason
    ? ctx.issues?.find((i) => i.beat === fx.beat && i.actorId === fx.actor)?.message ?? rejectMessage(fx.rejectedReason as Parameters<typeof rejectMessage>[0])
    : null;
  const q = (a: Action) => `‘${describeAction(level, a)}’`;
  const qTo = (a: Action) => {
    const d = describeAction(level, a);
    return `‘${d}’${josa(d, '(으)로').slice(d.length)}`;
  };
  const before = fx.before ?? fx.action;
  let t: string;
  if (fx.kind === 'insert') t = `${fx.beat}박에 ${josa(nm, '이/가')} ${q(fx.action)}(그 박 빈 칸에 넣기)`;
  else if (fx.kind === 'path') t = `${fx.beat}박 ${nm} ${josa(actWord(level, before), '을/를')} ${qTo(fx.action)} 바꾸기(지금 ${q(before)}${rej ? ` — 거부됨: ${rej}` : ''})`;
  else {
    const w = isExitMove(before as { type: string; path?: unknown[] }) ? '퇴장 이동' : `이동(${q(before)})`;
    t = `${fx.beat}박 ${nm} ${josaParen(w, '을/를')} ${fx.toBeat}박으로 ${fx.toBeat < fx.beat ? '당기기' : '미루기'}${rej ? `(지금 ${fx.beat}박에서는 거부됨: ${rej})` : ''}`;
  }
  return `${t} — 그러면 ${fx.boardBeat}박 탑승(다시 계산해 확인)`;
}

/**
 * 실패 하나의 원인·고칠 것 줄. opts.blame = 반사실 지목 한도 덮어쓰기(테스트용 — 기본 DIAG_BLAME_LIMITS), opts.suspicion = 의심 반사실 한도(기본 DIAG_SUSPICION_LIMITS).
 * 반사실 지목(R-12.14)을 쓰는 곳: 잠금 뒤 걸쇠 유지 moved=false(POST_EXIT_CUE hold), 잠금 뒤 필수 박 큐 실패(POST_EXIT_CUE required),
 * 교대 뒤 그 역할 큐 실패가 섞인 의심(SUSPICION — 8단계 G5: 없으면 의심 반사실 blameSuspicion). 교대 처방의 옮겨 걸기 문구는 probeRelink 로 정한다(E2·G4).
 * 8단계 G6: 실패 박까지 다른 역할도 어긋났으면(교대 뒤 큐 실패·교대 실패) 주 실패 줄 뒤에 '다른 부위도 어긋남: …' 원인 줄(최대 2개 역할 — otherRoleLines).
 * 9단계:
 *  - [H2] opts.budget = 패널 공유 예산 한도(기본 DIAG_PANEL_BUDGET) 또는 예산 객체(그 실패 하나에 그대로 써서 호출한 쪽이 쓴 양·소진을 읽음).
 *    모든 반사실·가정 시험이 이 예산 하나를 쓴다. 실패 패널 하나 = 그 박의 실패 전부(play.ts 가 차례로 그림)라 한도는 그 박 실패들이 함께 쓴다 —
 *    같은 박의 앞선 실패(판정 보고서의 failures 순)를 먼저 같은 예산으로 진단하고(캐시) 남은 것으로 이 실패를 진단한다.
 *    판정 보고서는 실패 박까지만 본다(호출한 쪽이 더 넘겨도 같은 결과 — 결정성).
 *  - [H3] 교대 실패(MISSED_BUS) 처방: 교대 예약 없음·멈춘 바퀴 가동(start·retune·relink)·옮겨 걸기(성공·위상 편집) 갈래가 아니면 교대 실패 지목(blameHandover)
 *    culprit 을 일반 문구 대신 쓴다([b박 보기] = 그 박·그 배우, residual 이면 G3 꼬리). 못 찾으면 일반 문구 + 단서(handoverCaveat).
 *  - [H4] 옮겨 걸기 위상 처방은 phaseFixAt(실제 계획 편집)만 — 첫 고칠 것 [연결 박], 바로 다음 고칠 것 줄 [조정 박].
 *  - [H5] 잠금 뒤 걸쇠 유지 '움직임'(moved=true)·의심 걸쇠 유지 줄도 반사실 지목(culprit·묶음·값 바꾸기) — 없으면 예전 문구 + G7 단서.
 *  - [H6] 의심 갈래: 계산으로 확인된 culprit 처방을 노출 처방보다 앞에(I-h), culprit 이 있으면 '오차 박을 탭해 …' 줄을 내지 않음,
 *    주 부위 없는 일반 문구 갈래의 다른 부위 줄은 '부위별로 어긋남:', 다른 고칠 것 줄이 짚은 부위는 '원인 하나로 정해지지 않음' 줄을 내지 않음.
 * 10단계:
 *  - [J6] 같은 박의 앞선 실패(패널의 앞 항목)가 다룬 부위(주 역할·걸쇠 유지 줄·새로 성립하는 교대·다른 부위 줄)의 다른 부위 줄은 이 실패의 줄에서 뺀다
 *    (지목 없는 줄이거나 같은 지목 — dropRepeatedParts). 앞 항목은 늘 먼저 진단하므로(예산 공유) 결과는 여전히 (계획, 그 실패)만의 함수.
 *    opts.budget 에 예산 객체를 주면(측정·테스트) 그 실패 하나만 진단하고 이 정리는 하지 않는다.
 *  - [J5]·[J6] 문구·버튼: 머리 주석 '10단계'.
 */
export function diagnoseFailure(
  level: LevelData,
  f: FailRecord,
  ctx0: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan; issues: PlanIssue[] },
  opts: DiagnoseOptions = {},
): DiagLine[] {
  // 판정 보고서는 실패 박까지(play.ts 와 같은 입력 — 더 넘겨도 같은 결과)
  const ctx = ctx0.reports.length > f.beat ? { ...ctx0, reports: ctx0.reports.slice(0, f.beat) } : ctx0;
  if (typeof opts.budget === 'object') return diagnoseSingle(level, f, ctx, opts, opts.budget).lines;
  // H2·L6: 패널 공유 예산 — 실패 패널 하나는 그 박의 실패 전부를 차례로 보여 주므로(play.ts showFailure) 패널 전체를 한 번에 진단한다(diagnosePanel —
  // 모든 항목의 본 계산 → 꼬리, 캐시). 결과는 (계획, 그 박 실패들, 예산)만의 함수 — 어느 항목을 먼저 불러도·어디서(Worker·동기·미리 진단) 불러도 같다.
  const fs = ctx.reports[f.beat - 1]?.failures ?? [];
  const idx = fs.findIndex((g) => g.reason === f.reason && g.actorId === f.actorId && g.roleId === f.roleId && g.message === f.message);
  const panel = idx < 0 ? [f] : fs;
  return diagnosePanel(level, panel, ctx, opts)[Math.max(0, idx)]!.map((l) => ({ ...l }));
}

/** diagnoseFailure 선택: blame·suspicion = 엔진 한도 덮어쓰기(테스트), budget = 패널 예산 한도(수) 또는 예산 객체(그 실패 하나에 그대로 씀 — 호출한 쪽이 쓴 양을 읽음) */
export interface DiagnoseOptions {
  blame?: BlameOptions;
  suspicion?: SuspicionOptions;
  budget?: number | BlameBudget;
  /** 13단계 [M1]: 승격 확인 몫 P 덮어쓰기(측정·테스트 — 기본 DIAG_PROMO_BUDGET). 본 예산과 따로 센다 */
  promoCheck?: number;
  /** 13단계 [M4]: 인사 꼬리 몫 덮어쓰기(측정·테스트 — 기본 DIAG_BOW_BUDGET). 다른 꼬리를 모두 계산한 뒤 남은 예산에 더해 인사 꼬리에만 쓴다 */
  bowCheck?: number;
  /** 14단계 [N2]: 두 편집 묶음 몫 Q 덮어쓰기(측정·테스트 — 기본 DIAG_PAIR_BUDGET, 0 이면 묶음을 찾지 않음). 본 예산·P·W 와 따로 센다 */
  pairCheck?: number;
}

/**
 * 실패 하나의 진단 결과(10단계 J6 — 줄 + 같은 패널 정리에 쓰는 표시): spoke = 이 항목이 원인·처방으로 다룬 부위(주 역할·걸쇠 유지 줄·새로 성립하는 교대·다른 부위 줄),
 * other = 다른 부위 줄('다른 부위도 어긋남:'·'부위별로 어긋남:')의 줄 번호·역할·지목 여부.
 * 12단계 [L4]: computedFix = 계산으로 확인된 처방 줄이 있음, promo = 앞 항목으로 올릴 수 있는 첫 계산 처방 줄 번호(패널 박 앞 항목을 악화시키지 않음이 확인됨).
 */
interface CoreOut {
  lines: DiagLine[];
  spoke: RoleId[];
  other: Array<{ index: number; roleId: RoleId; pointed: boolean }>;
  computedFix: boolean;
  /**
   * [L4·M1] 앞 항목으로 올릴 수 있는 계산 처방 줄 후보(그 항목 lines 안 번호, 줄 순): 확인된 것(pending = null)과 확인이 예산에 끊긴 것(pending = 그 편집 — 승격 확인 몫으로 확인).
   * 반증된 처방·계산하지 않은 줄은 없음.
   */
  cands: Array<{ line: number; pending: PlanEditSpec | null; remain: CoFailure[] | null }>;
  /** 13단계 [M7]: 계산된 처방 줄은 있지만 모두 이 항목의 실패를 고치지 못함이 계산됨(FixMeta.refutes) — L4 승격은 패널 실패를 고친다고 확인된 처방만 */
  refutedFix: boolean;
  /** [L4·M1] 다른 부위 줄의 승격 후보(OtherRoleItem.promo — 줄 순). 없으면 [] */
  otherCands: OtherPromo[];
  /**
   * 14단계 [N2]: 이 항목의 본 계산이 살핀 교대 실패 가운데 단일 편집 지목이 없는 것(본 계산의 blameHandover 결과 그대로 — 살핀 순: 막차 놓침 배우 자신의 역할 →
   * 다른 부위 줄의 교대 실패). 묶음 몫으로 두 편집 묶음을 찾는 목표(diagnosePanel — pairStage). 없으면 []
   */
  pairTargets: PairTarget[];
  /** 14단계 [N2]: 인사 래치 연결이 '이미 신호'로 거부된 BOW 항목이면 그 래치 연결(박·배우) — 막는 연결 둘 묶음(blameLatchPair)의 목표. 아니면 null */
  latchTarget: { beat: number; actor: ActorId } | null;
  /** 15단계 [V3]: '막는 연결 빼기 + 래치 값 바꾸기' 묶음 힌트(latchValueFix·latchRepairFix 의 반증 — 막은 계획 연결을 찾음). 아니면 null */
  latchPair: LatchPairHint | null;
}
const copyOut = (o: CoreOut): CoreOut => ({
  ...o,
  lines: o.lines.map((l) => ({ ...l })),
  spoke: [...o.spoke],
  other: o.other.map((x) => ({ ...x })),
  cands: o.cands.map((x) => ({ ...x })),
  otherCands: [...o.otherCands],
  pairTargets: [...o.pairTargets],
  latchTarget: o.latchTarget ? { ...o.latchTarget } : null,
  latchPair: o.latchPair ? { ...o.latchPair } : null,
});

/**
 * 실패 하나만 진단(예산 객체를 받음 — 측정·테스트): 본 계산 → 그 항목의 꼬리(L6). 같은 입력·같은 남은 예산이면 캐시(쓴 양·패널 메모를 되살림 — 결과가 캐시 이력과 무관).
 * 같은 패널 정리(J6)·승격(L4)은 하지 않는다.
 */
const coreCache = new Map<string, { out: CoreOut; used: number; ex: boolean; memo: Array<[string, unknown]> }>();

function diagnoseSingle(
  level: LevelData,
  f: FailRecord,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan; issues: PlanIssue[] },
  opts: DiagnoseOptions,
  budget: BlameBudget,
): CoreOut {
  const W = opts.bowCheck ?? DIAG_BOW_BUDGET;
  const key = `${level.id}|${ctx.reports.length}|${f.beat}|${f.reason}|${f.actorId ?? ''}|${f.roleId ?? ''}|${f.message}|${JSON.stringify(opts.blame ?? {})}|${JSON.stringify(opts.suspicion ?? {})}|${budgetTag(budget)}|W${W}|${planKeyOf(ctx.plan)}`;
  const memo = memoOf(budget)!;
  const c = lruGet(coreCache, key);
  if (c.hit) {
    const e = c.v!;
    budget.used += e.used;
    if (e.ex) budget.exhausted = true;
    for (const [k, v] of e.memo) memo.set(k, v);
    return copyOut(e.out);
  }
  const u0 = budget.used;
  const before = new Set(memo.keys());
  const tl = makeTails(level, ctx, opts, budget, f);
  const out = diagnoseLinesRaw(level, f, ctx, opts, budget, tl);
  tl.resolve(out.lines);
  // 13단계 [M4]: 인사 꼬리는 남은 예산 + 인사 꼬리 몫 W(호출한 쪽 예산 객체의 한도는 되돌림 — 쓴 양에는 들어감)
  budget.limit += W;
  try {
    tl.resolveBow(displayOrdered(out.lines));
    // 15단계 [V5]: 힌트 교대 보존 확인(인사 꼬리 뒤 남은 예산)
    tl.resolveHint(out.lines);
  } finally {
    budget.limit -= W;
  }
  lruSet(coreCache, key, {
    out: copyOut(out),
    used: budget.used - u0,
    ex: budget.exhausted,
    memo: [...memo.entries()].filter(([k]) => !before.has(k)),
  });
  return out;
}

/** 패널(그 박 실패 전부) 진단 결과 캐시: 키 = 레벨·보고서 길이·실패 박·실패 목록·한도 덮어쓰기·예산 한도·계획 → 항목마다 줄(정리·승격까지 끝난 것) */
const panelCache = new Map<string, DiagLine[][]>();

/**
 * 실패 패널 하나(같은 박 실패 전부, 패널 순서) 진단 — 패널 공유 예산 하나(createBlameBudget(opts.budget ?? DIAG_PANEL_BUDGET)).
 *  1) [L6] 본 계산: 항목마다 원인 줄·첫 고칠 것·다른 부위 줄(엔진 처방 함수는 tails = false — 꼬리는 자리표)
 *  2) [L6] 꼬리: 항목 순·만든 순으로 남은 예산에서(목표 뒤 부작용 tailFacts · 동반 처방 유효성 coFixHolds). 모자라면 단정 없는 단서
 *  3) [J6] 같은 부위 줄은 앞 항목에 한 번만(dropRepeatedParts)
 *  4) [L4] 첫 항목이 일반 문구뿐이면 계산된 처방이 있는 첫 뒤 항목의 처방을 첫 항목의 첫 고칠 것으로 올림(promoteComputed)
 * 13단계: [M1·M7] 올릴 처방은 본 계산 직후 고름(promoPick — 확인이 끊긴 후보는 승격 확인 몫 P), [M4] 2) 뒤 인사 꼬리(resolveBow — 표시 순서, 남은 예산 + W)
 */
function diagnosePanel(
  level: LevelData,
  fs: readonly FailRecord[],
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan; issues: PlanIssue[] },
  opts: DiagnoseOptions,
): DiagLine[][] {
  const limit = typeof opts.budget === 'number' ? opts.budget : DIAG_PANEL_BUDGET;
  const P = opts.promoCheck ?? DIAG_PROMO_BUDGET;
  const W = opts.bowCheck ?? DIAG_BOW_BUDGET;
  const Q = opts.pairCheck ?? DIAG_PAIR_BUDGET;
  const fk = fs.map((g) => `${g.reason}/${g.actorId ?? ''}/${g.roleId ?? ''}/${g.message}`).join('§');
  const key = `${level.id}|${ctx.reports.length}|${fs[0]?.beat ?? 0}|${fk}|${JSON.stringify(opts.blame ?? {})}|${JSON.stringify(opts.suspicion ?? {})}|L${limit}|P${P}|W${W}|Q${Q}|${planKeyOf(ctx.plan)}`;
  const hit = lruGet(panelCache, key);
  if (hit.hit) return hit.v!;
  const budget = createBlameBudget(limit);
  // 1) 본 계산(모든 항목)
  const tls = fs.map((g) => makeTails(level, ctx, opts, budget, g));
  const outs = fs.map((g, i) => diagnoseLinesRaw(level, g, ctx, opts, budget, tls[i]!));
  // [L4] 올릴 처방(본 계산으로 정함) — 다른 부위 줄에서 만드는 고칠 것 줄은 첫 항목의 꼬리 순서에 넣는다(패널 첫 고칠 것의 꼬리가 먼저)
  // 13단계 [M1]: 확인이 본 예산에 끊긴 후보는 승격 확인 몫(P — 본 예산과 따로 셈)으로 확인한다. 본 예산은 쓰지 않으므로 본 계산·꼬리는 그대로다.
  const Fp = fs[0]?.beat ?? 0;
  const pick = promoPick(outs, promoChecker(level, ctx, Fp, ctx.reports[Fp - 1]?.failures ?? [], P), fs[0]);
  const made = pick && 'make' in pick ? pick.make(tls[0]!) : null;
  // 2) 꼬리(항목 순, 만든 순) — 13단계 [M4]: 그 뒤 인사 꼬리(항목 순, 만든 순 — 다른 꼬리를 모두 계산한 뒤 남은 예산에서)
  const withMade = (o: CoreOut, i: number) => (i === 0 && made ? [...o.lines, made] : o.lines);
  outs.forEach((o, i) => tls[i]!.resolve(withMade(o, i)));
  // 13단계 [M4]: 인사 꼬리는 패널 표시 순서대로 — 승격 줄(패널의 첫 고칠 것이 될 줄)부터, 그다음 항목 순(항목 안은 첫 고칠 것 → 원인 → 나머지 고칠 것)
  const promoSrc = made ?? (pick && 'line' in pick ? outs[pick.j]!.lines[pick.line]! : null);
  budget.limit += W;
  if (pick && promoSrc) tls[made ? 0 : pick.j]!.resolveBow([promoSrc]);
  outs.forEach((o, i) => tls[i]!.resolveBow(displayOrdered(o.lines)));
  // 15단계 [V5]: 힌트 교대 보존 확인(본 계산 줄의 꼬리·인사 꼬리를 모두 계산한 뒤 남은 본 예산(W 포함)에서 — 항목 순, 줄 순)
  outs.forEach((o, i) => tls[i]!.resolveHint(withMade(o, i)));
  // 3) J6 정리 — 4) L4 승격(13단계 [M2]: 확인한 진행이 패널 박에 남긴 실패 중 그 줄이 말하지 않은 것을 줄 끝에)
  const lines = outs.map((o, i) => dropRepeatedParts(o, outs.slice(0, i)));
  const promoLine0 = made ?? (pick && 'line' in pick ? { ...outs[pick.j]!.lines[pick.line]! } : null);
  const promoLine = promoLine0 && pick ? { ...promoLine0, text: `${promoLine0.text}${remainTailText(level, Fp, pick.remain)}` } : null;
  // 5) 14단계 [N2]: 그래도 패널 첫 고칠 것이 계산 처방이 아니면(첫 항목에 계산된 처방 없음·승격 없음) 묶음 몫 Q 로 두 편집 묶음(pairStage — 본 계산 줄은 그대로)
  const pairLines = !promoLine && Q > 0 && outs.length > 0 && !outs[0]!.computedFix ? pairStage(level, ctx, opts, fs, outs, budget, Q, tls.flatMap((t) => t.restore)) : null;
  const res = promoLine ? promoteComputed(lines, promoLine) : pairLines ? promoteComputed(lines, ...pairLines) : lines;
  lruSet(panelCache, key, res);
  return res;
}

/**
 * 13단계 [M1] 승격 확인 몫 P(가중 박 — 판정 진행 1박 = BLAME_BUDGET_WEIGHTS.judged = 1): L4 승격 후보의 안전 확인(따른 뒤 패널 박 앞 실패 없음·패널 박 실패는
 * 원래 것만 — L4-promo-safe)이 본 예산(DIAG_PANEL_BUDGET)에 끊겼을 때만 쓰는, 본 예산과 따로 세는 고정 예산(패널 하나에 P — 후보 여럿이면 함께 씀).
 * 본 계산(원인 줄·첫 고칠 것·다른 부위 줄)과 꼬리는 이 몫을 쓰지 않으므로 바뀌지 않는다 — 바뀌는 것은 승격(첫 항목의 첫 고칠 것 자리)뿐.
 * 값은 측정으로 골랐다(13단계 보고 — 고정물 MM251·MM334·MM756·MM805·MM1384·MM2316·MM3657·MM3749·Q107·R134·S61(M1, 최대 30박)과 M7 의 MM4945(2박 편집 ·
 * 35박 패널 — 34박)가 모두 승격되는 가장 작은 값 34 에 여유 2(35박 마감 패널의 1박 편집까지 덮음) — L7 (c) 네 조건을 지킴. 13단계 UI 진단 1차 값은 32).
 * 편집 첫 박 b 부터 패널 박 Fp 까지 판정 진행 (Fp − b + 1) 박이 남은 몫을 넘는 후보는 확인하지 않는다(확인되지 않은 것은 올리지 않음).
 */
export const DIAG_PROMO_BUDGET: number = 36;

/**
 * 13단계 [M4] 인사 꼬리 몫 W(가중 박 — BLAME_BUDGET_WEIGHTS 눈금): 패널의 다른 꼬리를 모두 계산한 뒤 남은 본 예산에 이 몫을 더해 인사 꼬리(bowChangeOf)에만 쓴다
 * (다른 줄·꼬리는 이 몫을 쓰지 않으므로 바뀌지 않는다). 결정적(박 수로 셈). 값은 측정으로 골랐다(13단계 UI 진단 2차 보고 — 다섯 말뭉치 + 최악 계획에서
 * 남은 예산만 쓰면(W = 0) 의심·다중 실패 패널은 본 계산이 예산을 다 써 인사 꼬리 288개가 '확인하지 못함' 단서였고 그중 254개는 실제로 인사가 같음(소음),
 * W = 16 이면 단서 3개·(b) 1개 — 실제 인사 변화는 모두 (a) 로 밝힘. 인사 꼬리 하나의 비용은 최대 약 14 가중 박).
 */
export const DIAG_BOW_BUDGET: number = 16;

/**
 * 14단계 [N2] 두 편집 묶음 몫 Q(가중 진행 박 — BLAME_BUDGET_WEIGHTS 눈금, P·W 처럼 박 수로 셈 — 결정적): 패널 첫 고칠 것이 본 계산·L4 승격 뒤에도 계산 처방이 아닐 때만
 * (첫 항목에 계산된 처방 줄이 없고 승격할 단일 편집 처방도 없음 — 일반 문구·I-g 힌트·단서) 쓰는, 본 예산·P·W 와 따로 세는 고정 몫. 묶음 탐색(엔진 blameHandoverPair·
 * blameLatchPair — 진전 계획 진행·둘째 편집 시험·합친 편집 확인)이 이 몫만 쓰고, 묶음 줄의 꼬리(목표 뒤 부작용 tailFacts·동반 처방 유효성·인사 꼬리 bowChangeOf)는
 * 본 계산 줄의 꼬리·인사 꼬리를 모두 계산한 뒤 남은 몫 + 본 예산(W 포함)의 남은 양에서 — 그래서 패널 최악 비용 = DIAG_PANEL_BUDGET + P + W + Q 이고 본 계산 줄은 바뀌지 않는다.
 * 값은 측정으로 골랐다(14단계 UI 진단 2차 보고 — 고정물 WW0·WW5·WW13·WW16·YY42 3단계·T19 2단계·Y33·Y250·M5_PLAN 이 모두 묶음 줄을 내는 가장 작은 값 51(YY42 3단계)에
 * 여유 13 — 엔진 권고와 같음. 아홉 말뭉치 + 따라하기 단계 2890패널 중 묶음 단계가 돈 233패널에서 묶음 줄 151(무제한 158), 따르면 끝까지 성공 116. L7 (c): Node 패널 최대
 * 178.2ms(상위 51패널 5회 최솟값)·언덕 오르기 182.1ms, Chromium 실제 26.9ms·차가운 wait 396.2ms·miss 357.4ms, 결정성·경로 같은 줄).
 * 15단계 [V1] 다시 고름 → 80(새 눈금 — 엔진 PAIR_COST: 묶음 단계의 가중 박 × 3/2 + 진전 편집·보존 검사 고정분을 세어 묶음 1 단위 ≈ 1ms, 14단계 눈금의 64 는 새 눈금 약 96 의
 * 일). 조건 L7 (c) (1)(Node 패널 3회 최솟값의 최대 ≤ 200ms — 열 말뭉치 + 최악 계획 + 언덕 오르기, 단독)이 고정물보다 먼저: Q 후보마다 묶음 단계가 도는 패널(290 — 상위 45 와
 * 언덕 오르기 8 은 Q 사이를 번갈아 7회)을 잰 최댓값이 0 → 124 · 48 → 152 · 64 → 167 · 80 → 185 · 88 → 190ms(앞 3회 최솟값 199 — 측정 흔들림 안에서 경계), 고정물이 묶음 줄을
 * 내는 가장 작은 Q 는 WW0 34.4 · WW5 71.1 · WW13 16.3 · WW16 15.6 · YY42 3단계 77.1 · T19 2단계 51 · Y33 2단계 18.1 · Y250 2단계 27.1 · M5_PLAN 5.1 · (V4) O2_10 23.5 ·
 * O2_16 35.1 · O2_17 22.9 · O2_4 82 · (V3) V_4 4.9 · V_37 4.8. 80 은 (1) 을 지키는 값 가운데 O2_4(45박 패널 — 맏이 날개 회전팔 설치 넣기 + 연결 두 칸 바꾸기, 1박부터 45박까지
 * 판정 확인이 길어 82 가 듦)만 빼고 모두 푼다(15단계 UI 진단 2차 보고 — Q 표·L7 (c) 재측정).
 * 15단계 보완 → 96(같은 눈금): 합류 검사(엔진 origSame)가 상태 전체를 키 정렬 직렬화하던 비용을 mechDiffers 앞 거르개로 없애(결과 같음 — 말뭉치 전 패널 줄 같음) 패널 시간이
 * 묶음 패널에서 약 25~43%, 상위 패널 전체에서 약 23% 줄었다(같은 프로세스 번갈아 잼). 그 여유로 14단계(Q 64 옛 눈금)에 찾던 묶음 다섯(D:OO37 91.0 · K:D_2 2단계 93.75 ·
 * K:O2_48 88.7 · K:W2_30 82.0 · K:T3_40 81.0)과 고정물 O2_4(82.0)를 되찾는다 — 묶음 몫을 다 쓰는 패널·묶음을 찾는 무거운 패널(OO37 — 본 계산 약 80ms + 묶음 약 80ms)이
 * 본 계산·승격만으로 무거운 패널(MM4945·MM1984·NN2127 — 묶음 몫과 무관, 약 150ms)보다 무겁지 않은 가장 큰 값(112 는 검토관 W2_11(필요 111.1)을 찾으며 그 패널이 상위로 —
 * 15단계 보완 보고 L7 (c) 표). 검토관 W2_11·W2_25·W2_35·T3_47·T3_52(109~118 — 14단계에도 못 찾음)는 이 값 밖.
 */
export const DIAG_PAIR_BUDGET: number = 96;

/** 14단계 [N2] 묶음 목표: 본 계산이 살핀 교대 실패(역할·첫 실패 박 T)와 그 본 계산 결과(blameHandover — 단일 지목 없음). own = 막차 놓침 배우 자신의 역할(그 항목의 실패를 직접 낸 교대) */
interface PairTarget {
  roleId: RoleId;
  T: number;
  first: HandoverBlame;
  own: boolean;
}

/** 14단계 [N2] 묶음 편집 하나의 짧은 이름(함께 고칠 것 줄 머리): '2박 하품 캠 연결 빼기' · '3박 조정 바꾸기' · '1박 빨래집게 설치 칸 바꾸기' · '7박 조정 넣기' · '4박 못 연결을 3박으로 옮기기' */
function pairEditWord(
  level: LevelData,
  c: Pick<HandoverCandidate, 'beat' | 'action' | 'entryIndex' | 'removed' | 'change' | 'inserted'>,
  ctx: { struct: SimResult; plan: Plan },
): string {
  const o = { beat: c.beat, action: c.inserted ? c.action : entryAction(ctx, c) };
  if (c.removed) return `${c.beat}박 ${dropWord(level, o, ctx)} 빼기`;
  if (c.change?.kind === 'move') return `${c.beat}박 ${josa(dropWord(level, o, ctx), '을/를')} ${c.change.toBeat}박으로 옮기기`;
  if (c.inserted) return `${c.beat}박 ${actWord(level, c.action)} 넣기`;
  const a = o.action;
  if (c.change?.kind === 'install' && a.type === 'install') return `${c.beat}박 ${toolNameOf(level, a.tool)} 설치 칸 바꾸기`;
  if (c.change?.kind === 'shift' && a.type === 'shift') return `${c.beat}박 ${toolNameOf(level, a.actuator)} 옮길 칸 바꾸기`;
  return `${c.beat}박 ${actWord(level, a)} 바꾸기`;
}

/**
 * 14단계 [N2] 두 편집 묶음 처방 글(꼬리 없이): '{머리}두 곳을 함께 고치기: {편집1} · {편집2} — 그러면 {목표}(다시 계산해 확인)'.
 * 편집 글은 단일 교대 편집과 같은 문체(handoverEditStepText — 빼기·값 바꾸기(지금 … — 거부됨: …)·넣기·박 옮기기), 박 순(엔진 steps).
 */
export function pairFixText(
  level: LevelData,
  steps: readonly [Parameters<typeof handoverEditStepText>[1], Parameters<typeof handoverEditStepText>[1]],
  ctx: { struct: SimResult; plan: Plan; issues?: readonly PlanIssue[] },
  head: string,
  goal: string,
): string {
  return `${head}두 곳을 함께 고치기: ${handoverEditStepText(level, steps[0], ctx)} · ${handoverEditStepText(level, steps[1], ctx)} — 그러면 ${goal}(다시 계산해 확인)`;
}

/**
 * 14단계 [N2] 묶음 단계(diagnosePanel — 본 계산·L4 승격·본 꼬리·인사 꼬리가 모두 끝난 뒤, 패널 첫 고칠 것이 계산 처방이 아닐 때만): 묶음 몫 Q 로
 *  (1) 교대 실패 묶음 — 패널 항목 순·본 계산이 살핀 순의 묶음 목표(CoreOut.pairTargets — 같은 역할·박은 한 번)마다 엔진 blameHandoverPair(본 계산의 blameHandover 결과를
 *      first 로 그대로 — 단일 편집 시험을 다시 하지 않음, untilBeat = 패널 박, 꼬리 없이). 처음 확인된 묶음을 쓴다. 첫 항목 자신의 교대(막차 놓침 배우의 역할)가 아닌
 *      목표는 L4 승격과 같은 잣대(패널 박 앞 새 실패 없음·패널 박 실패는 원래 것뿐 — residualSafe)를 통과한 것만, 첫 항목에 반증된 처방만 있으면(M7 strict) 패널 박에
 *      첫 항목의 실패가 남지 않는 것만. 몫이 한 번 모자라면 멈춘다(엔진과 같은 규칙 — 결정적).
 *  (2) 없으면 첫 항목이 '이미 신호'로 거부된 인사 래치 연결이면 엔진 blameLatchPair(막는 연결 둘 — 둘 다 빼면 래치 연결이 받아들여지고 원래 교대를 지킴).
 * 묶음 줄: 교대 '{부위} {T}박(●) 교대 실패 — 두 곳을 함께 고치기: … · … — 그러면 {T}박 {부위} 교대 성공(다시 계산해 확인)' + 부작용·인사 꼬리(목표 = T) + 잔여·동반 꼬리
 * (+ 첫 항목 자신의 교대가 아니면 M2 '제자리' 꼬리 — 승격한 다른 부위 줄과 같음), 래치 '{p}박 {래치} 연결 거부 — 두 곳을 함께 고치기: … · … — 그러면 {p}박 {래치} 연결이
 * 받아들여짐(다시 계산해 확인)' + 부작용 꼬리(인사 꼬리 없음 — 목표가 인사). 버튼 = 박 순 첫 편집 [박·배우](handoverEditGo). 두 편집의 배우가 다르면 J6 와 같이 둘째 편집을
 * '함께 고칠 것({b1}박 … 와 함께) — {배우}: {편집2}' 다음 고칠 것 줄로 [그 박·그 배우](같은 배우면 그 배우 박 보기 하나로 두 박을 고칠 수 있어 줄을 더하지 않음).
 * 꼬리는 몫 객체의 패널 메모(본 계산 메모를 옮겨 담음 — 동반 처방은 본 계산 값 그대로)로 계산하고, 묶음 몫의 남은 양 + 본 예산(W 포함)의 남은 양을 쓴다(본 계산 줄 불변).
 * 결과 = 첫 항목의 첫 고칠 것 자리에 넣을 줄들(없으면 null).
 */
function pairStage(
  level: LevelData,
  ctx: PanelCtx,
  opts: DiagnoseOptions,
  fs: readonly FailRecord[],
  outs: readonly CoreOut[],
  budget: BlameBudget,
  Q: number,
  restores: readonly RestoreTarget[] = [],
): DiagLine[] | null {
  const self = fs[0]!;
  const Fp = self.beat;
  const origFails = ctx.reports[Fp - 1]?.failures ?? [];
  const isSelf = (c: Pick<CoFailure, 'reason' | 'roleId' | 'actorId'>) =>
    c.reason === self.reason && (c.roleId ?? null) === (self.roleId ?? null) && (c.actorId ?? null) === (self.actorId ?? null);
  const strict = outs[0]!.refutedFix;
  const targets = outs.flatMap((o, j) => o.pairTargets.map((t) => ({ ...t, own: j === 0 && t.own })));
  const lt = outs[0]!.latchTarget;
  const lp = outs[0]!.latchPair;
  if (!targets.length && !lt && !lp && !restores.length) return null;
  pairCheckCount.panels++;
  const sim = { states: ctx.struct.states, reports: ctx.reports as BeatReport[] };
  const qb = createBlameBudget(Q);
  const qm = memoOf(qb)!;
  for (const [k, v] of memoOf(budget)!) qm.set(k, v);
  type Made = (tl: Tails) => DiagLine[];
  let make: Made | null = null;
  // (1) 교대 실패 묶음
  const seen = new Set<string>();
  for (const t of targets) {
    const k = `${t.roleId}|${t.T}`;
    if (seen.has(k)) continue;
    seen.add(k);
    if (qb.exhausted) break;
    pairCheckCount.tries++;
    let p: HandoverPair | null = null;
    try {
      p = blameHandoverPair(level, ctx.plan, sim, t.roleId, t.T, { first: t.first, budget: qb, untilBeat: Fp, tails: false })?.pair ?? null;
    } catch {
      p = null;
    }
    // '두 곳'은 편집 둘 — 함께 가동을 넣는 편집(alsoStart — 그것만으로 편집 둘)이 든 묶음은 세 곳이라 이 틀로 말하지 않는다(말뭉치 0회 — 방어)
    if (!p || p.steps.some((s) => s.alsoStart)) continue;
    const safe = residualSafe(p.residual, p.residualExhausted, Fp, origFails);
    if (!t.own && !safe) continue;
    if (strict && (!safe || fpAll(p.residual, p.coFailures, Fp).some(isSelf))) continue;
    const pair = p;
    const own = t.own;
    make = (tl) => {
      const rn = level.roles.find((r) => r.id === pair.roleId)?.name ?? pair.roleId;
      const T = pair.handoverBeat;
      const [s0, s1] = pair.steps;
      const go = handoverEditGo(s0);
      const remain = own ? '' : remainTailText(level, Fp, fpRemain(pair.residual, pair.coFailures, Fp).filter(isSelf));
      const text = `${pairFixText(level, pair.steps, ctx, `${rn} ${T}박(●) 교대 실패 — `, `${T}박 ${rn} 교대 성공`)}${tl.side(pair, pair.edit, T)}${tl.res(pair.residual, pair.coFailures, pair.edit, !own)}${remain}`;
      const out: DiagLine[] = [{ kind: 'fix', text, beat: go.beat, actorId: go.actor }];
      if (s0.actor !== s1.actor) out.push(partnerLine(level, pairEditWord(level, s0, ctx), handoverEditGo(s1), handoverEditStepText(level, s1, ctx), false));
      return out;
    };
    break;
  }
  // (1′) 15단계 보완 [되살리기 묶음]: 힌트가 짚은 빼기가 원래 성공하던 교대를 잃게 하면(V5 — 계산 사실) 그 빼기 + 잃은 교대를 되살리는 편집 하나(blameRestorePair — blameHandoverPair
  // 2단계와 같은 후보·같은 확인, 목표 = 그 교대 박). 패널 박까지 실패가 하나도 남지 않음(잔여 없음 — 확인이 끝까지 감)이 확인된 묶음만 처방한다(그 빼기가 고치려던 패널 실패도 사라짐)
  if (!make && restores.length && !qb.exhausted) {
    for (const r of restores) {
      if (qb.exhausted) break;
      pairCheckCount.tries++;
      let p: HandoverPair | null = null;
      try {
        p = blameRestorePair(level, ctx.plan, sim, { drop: [r.drop], put: [] }, r.lost.roleId, r.lost.beat, { budget: qb, untilBeat: Fp, tails: false })?.pair ?? null;
      } catch {
        p = null;
      }
      if (!p || p.steps.some((x) => x.alsoStart) || p.residual || p.residualExhausted || p.coFailures.length) continue;
      const pair = p;
      const head = roleFixHead(r.rn);
      make = (tl) => {
        const pn = level.roles.find((x) => x.id === pair.roleId)?.name ?? pair.roleId;
        const hAt = pair.second.handoverAt ?? pair.handoverBeat;
        const [s0, s1] = pair.steps;
        const go = handoverEditGo(s0);
        const text = `${pairFixText(level, pair.steps, ctx, head, `${hAt}박 ${pn} 교대 성공 · ${Fp}박까지 실패 없음`)}${tl.side(pair, pair.edit, pair.handoverBeat)}`;
        const out: DiagLine[] = [{ kind: 'fix', text, beat: go.beat, actorId: go.actor }];
        if (s0.actor !== s1.actor) out.push(partnerLine(level, pairEditWord(level, s0, ctx), handoverEditGo(s1), handoverEditStepText(level, s1, ctx), false));
        return out;
      };
      break;
    }
  }
  // (2′) 15단계 [V3]: 막는 연결 빼기 + 래치 값 바꾸기(래치 값이 규칙과 맞지 않고 규칙 값으로 바꾸면 그 작동기를 계획 연결이 막음 — latchPairStage)
  if (!make && lp && !qb.exhausted) {
    pairCheckCount.tries++;
    make = latchPairStage(level, ctx, lp, qb);
  }
  // (2) 인사 래치를 막는 연결 둘
  if (!make && lt && !qb.exhausted) {
    pairCheckCount.tries++;
    let lp: ReturnType<typeof blameLatchPair> = null;
    try {
      lp = blameLatchPair(level, ctx.plan, sim, lt, { budget: qb });
    } catch {
      lp = null;
    }
    const edit = lp?.pair?.edit;
    const la = lp?.latch;
    if (edit && la && edit.drop.length === 2 && !edit.put.length) {
      const lastOf = (b: number, a: ActorId) => {
        let i = -1;
        ctx.plan.entries.forEach((e, n) => {
          if (e.beat === b && e.actor === a) i = n;
        });
        return i;
      };
      const steps = edit.drop
        .map((d) => {
          const entryIndex = lastOf(d.beat, d.actor);
          return { beat: d.beat, actor: d.actor, entryIndex, action: ctx.plan.entries[entryIndex]?.action, removed: true, change: null, inserted: false, alsoStart: null };
        })
        .sort((x, y) => x.beat - y.beat);
      if (steps.every((s) => s.entryIndex >= 0 && s.action)) {
        const st = steps as Array<(typeof steps)[number] & { action: Action }>;
        const latchEntry = ctx.plan.entries[lastOf(la.beat, la.actor)]?.action;
        const latch = latchEntry?.type === 'attach' ? toolNameOf(level, latchEntry.tool) : '래치';
        make = (tl) => {
          const [s0, s1] = [st[0]!, st[1]!];
          const text = `${pairFixText(level, [s0, s1], ctx, `${la.beat}박 ${latch} 연결 거부 — `, `${la.beat}박 ${latch} 연결이 받아들여짐`)}${tl.side({}, edit, s0.beat - 1, (x) => x.beat === la.beat && x.actor === la.actor, false)}`;
          const out: DiagLine[] = [{ kind: 'fix', text, beat: s0.beat, actorId: s0.actor }];
          if (s0.actor !== s1.actor) out.push(partnerLine(level, pairEditWord(level, s0, ctx), { beat: s1.beat, actor: s1.actor }, handoverEditStepText(level, s1, ctx), false));
          return out;
        };
      }
    }
  }
  pairCheckCount.used += qb.used;
  if (!make) return null;
  pairCheckCount.found++;
  const tl = makeTails(level, ctx, opts, qb, self);
  const made = make(tl);
  // 꼬리: 묶음 몫의 남은 양 + 본 예산(W 포함 — 본 계산 줄의 꼬리·인사 꼬리는 모두 끝남)의 남은 양
  qb.limit += Math.max(0, budget.limit - budget.used);
  tl.resolve(made);
  tl.resolveBow(made);
  return made;
}

/**
 * 15단계 [V1] 묶음 몫 Q 의 눈금으로 다른 계산을 센다: 남은 몫 ÷ PAIR_COST.scale 을 한도로 한 예산으로 fn 을 돌리고 쓴 양 × scale 을 몫에 더한다(한도 소진도 옮김).
 * 결정적(2 의 거듭제곱 분수 — 3/2 × 1/32 = 3/64). 엔진 blameHandoverPair·blameLatchPair 의 묶음 눈금(Meter scale)과 같은 셈.
 */
function pairScaled<T>(qb: BlameBudget, fn: (sb: BlameBudget) => T): T {
  const sb = createBlameBudget(Math.max(0, (qb.limit - qb.used) / PAIR_COST.scale));
  try {
    return fn(sb);
  } finally {
    qb.used += sb.used * PAIR_COST.scale;
    if (sb.exhausted) qb.exhausted = true;
  }
}

/**
 * 15단계 [V3] 묶음 단계 (2′) '막는 연결 빼기 + 래치 값 바꾸기'(pairStage — 묶음 몫 Q 안): 래치 값 바꾸기(규칙 값)가 '그 작동기에는 이미 신호'로 반증되고 같은 진행이 그 작동기를
 * 막은 계획 연결을 찾았으면(LatchPairHint — latchValueFix·latchRepairFix) 두 편집(막는 연결 빼기 · 래치 연결 값 바꾸기)을 함께 넣은 계획을 같은 잣대로 확인한다 —
 * latchProbe(편집 첫 박부터 끝까지 구조 진행: 래치 연결 받아들여짐 · 원래 성공하던 교대 지킴, 가중 1/32 × 진행 박), 원래 받아들여진 래치(값만 틀림)면 더해 엔진 bowChangeOf 로
 * 인사 1회·이른 인사 0회(정확 계산일 때만). 확인되면 줄을 만든다(아니면 null — 반증·예산 부족은 묶음 줄을 내지 않음):
 *  '{p}박 {래치} 연결 거부 — 두 곳을 함께 고치기: {b}박 {도구} 연결을 빼기 · {p}박 {래치} 연결 … 바꾸기(지금 … — 거부됨: …) — 그러면 {p}박 {래치} 연결이 받아들여짐(다시 계산해 확인)'
 *  (받아들여진 래치면 '{창}박 인사 판정 실패 — 두 곳을 함께 고치기: … — 그러면 인사 1회·이른 인사 0회가 됨(다시 계산해 확인)') + 부작용 꼬리(래치 연결 자신은 빼고, 인사 꼬리 없음 —
 * 목표가 인사). 버튼 = 박 순 첫 편집, 배우가 다르면 J6 '함께 고칠 것' 줄(N2 와 같음). 결정적.
 */
function latchPairStage(level: LevelData, ctx: PanelCtx, h: LatchPairHint, qb: BlameBudget): ((tl: Tails) => DiagLine[]) | null {
  const lastOf = (b: number, a: ActorId) => {
    let i = -1;
    ctx.plan.entries.forEach((e, n) => {
      if (e.beat === b && e.actor === a) i = n;
    });
    return i;
  };
  const di = lastOf(h.drop.beat, h.drop.actor);
  const li = lastOf(h.latch.beat, h.latch.actor);
  if (di < 0 || li < 0 || di === li) return null;
  const edit: PlanEditSpec = { drop: [{ beat: h.drop.beat, actor: h.drop.actor }], put: [{ beat: h.latch.beat, actor: h.latch.actor, action: h.to }] };
  const from = Math.min(h.drop.beat, h.latch.beat);
  // 15단계 [V1]: 묶음 몫 Q 는 묶음 단계 눈금(엔진 PAIR_COST.scale — 가중 박 × 3/2, 실측 판정 없는 1박이 1/32 ms 보다 무거움)으로 센다 — 이 단계의 진행도 같은 눈금
  const pr = pairScaled(qb, (sb) => latchProbe(level, ctx, applyPlanEdit(ctx.plan, edit), from, { beat: h.latch.beat, actor: h.latch.actor, actuator: h.to.actuator }, sb));
  if (pr.kind !== 'ran' || !pr.latchOk || pr.lost) return null;
  const accepted = h.rejectedReason === null;
  if (accepted) {
    let sc: BowScan | null = null;
    try {
      sc = pairScaled(qb, (sb) => bowChangeOf(level, ctx.plan, { states: ctx.struct.states, reports: ctx.reports as BeatReport[] }, edit, { budget: sb }));
    } catch {
      sc = null;
    }
    const to = sc?.change?.exact ? sc.change.to : undefined;
    if (!to || to.inWindow !== 1 || to.early !== 0) return null;
  }
  const dropAct = ctx.plan.entries[di]!.action;
  const s0 = { beat: h.drop.beat, actor: h.drop.actor, entryIndex: di, action: dropAct, removed: true, change: null, inserted: false, alsoStart: null };
  const s1 = {
    beat: h.latch.beat,
    actor: h.latch.actor,
    entryIndex: li,
    action: h.from as Action,
    removed: false,
    change: { kind: 'attach' as const, tool: h.to.tool, source: h.to.source, actuator: h.to.actuator, changed: [] },
    inserted: false,
    alsoStart: null,
    rejectedReason: h.rejectedReason,
  };
  const steps = (s0.beat <= s1.beat ? [s0, s1] : [s1, s0]) as [Parameters<typeof handoverEditStepText>[1], Parameters<typeof handoverEditStepText>[1]];
  const latch = toolNameOf(level, h.from.tool);
  const bw = level.bow;
  const head = accepted ? `${bw ? `${bw.windowStart}~${bw.windowEnd}박 ` : ''}인사 판정 실패 — ` : `${h.latch.beat}박 ${latch} 연결 거부 — `;
  const goal = accepted ? '인사 1회·이른 인사 0회가 됨' : `${h.latch.beat}박 ${latch} 연결이 받아들여짐`;
  return (tl) => {
    const [a, b] = steps;
    const text = `${pairFixText(level, steps, ctx, head, goal)}${tl.side({}, edit, from - 1, (x) => x.beat === h.latch.beat && x.actor === h.latch.actor, false)}`;
    const out: DiagLine[] = [{ kind: 'fix', text, beat: a.beat, actorId: a.actor }];
    if (a.actor !== b.actor) out.push(partnerLine(level, pairEditWord(level, a, ctx), { beat: b.beat, actor: b.actor }, handoverEditStepText(level, b, ctx), false));
    return out;
  };
}

/**
 * [M2] 다른 부위 줄 승격 줄의 동반 꼬리(Tails.res)가 받는 패널 박 Fp 의 동반 실패 목록(엔진 확인이 끝까지 간 것 — 그 줄은 omitSelf 로 첫 항목 자신의 실패를 빼고 쓴다):
 * res 와 같은 규칙 — 동반 실패 목록(없으면 잔여가 동반 실패면 그것), 잔여(새 실패)가 그 박보다 앞이면 없음. 잔여(그 처방 대상 자신의 실패)는 res 가 잔여 예고로 이미 쓴다.
 */
function fpRemain(r: HandoverResidual | null | undefined, cos: readonly CoFailure[], Fp: number): CoFailure[] {
  const cl: CoFailure[] = cos.length ? cos.map((c) => ({ ...c })) : r?.coFailure ? [{ beat: r.beat, reason: r.reason, ...(r.roleId ? { roleId: r.roleId } : {}), ...(r.actorId ? { actorId: r.actorId } : {}) }] : [];
  if (!cl.length || (r && !r.coFailure && r.beat < cl[0]!.beat)) return [];
  return cl.filter((c) => c.beat === Fp);
}

/**
 * 13단계 [M2] 승격 줄 끝 '제자리' 꼬리: 승격한 처방을 따라도 패널 박 Fp 에 남는 실패(계산한 진행으로 확인한 것 — 승격 확인 몫의 판정 진행, 또는 엔진 확인의 잔여·동반 실패
 * 가운데 그 줄의 다른 꼬리가 말하지 않은 것)를 잔여 예고 문체로 — ' (이것만 고치면 20박 막내 막차 놓침은 그대로 남음 — 그다음 고칠 것 참고)'. 계산하지 않았거나 없으면 ''.
 */
/** 13단계 [M7]: 편집 확인(끝까지 간 것)이 Fp 에 남긴 실패 전부 — fpRemain(동반 실패) + Fp 의 잔여(원래 Fp 실패와 같은 것 — residualSafe 가 허용한 것) */
function fpAll(r: HandoverResidual | null | undefined, cos: readonly CoFailure[], Fp: number): CoFailure[] {
  const out = fpRemain(r, cos, Fp);
  if (r && !r.coFailure && r.beat === Fp && !out.some((c) => c.reason === r.reason && (c.roleId ?? null) === (r.roleId ?? null) && (c.actorId ?? null) === (r.actorId ?? null)))
    out.push({ beat: r.beat, reason: r.reason, ...(r.roleId ? { roleId: r.roleId } : {}), ...(r.actorId ? { actorId: r.actorId } : {}) });
  return out;
}

export function remainTailText(level: LevelData, Fp: number, remain: readonly CoFailure[]): string {
  if (!remain.length) return '';
  return ` (이것만 고치면 ${Fp}박 ${josa(coWhat(level, remain), '은/는')} 그대로 남음 — 그다음 고칠 것 참고)`;
}

/** [M1] 승격 확인 결과: ok 면 remain = 따른 진행이 패널 박에 남긴 실패(모두 원래 실패) */
type PromoCheck = (edit: PlanEditSpec) => { remain: CoFailure[] } | null;

/**
 * 13단계 [M1] 승격 확인기(패널 하나 — 승격 확인 몫 P 를 후보들이 함께 씀, 같은 편집은 한 번만): 편집을 넣은 계획을 편집 첫 박 b 부터 패널 박 Fp 까지 판정 진행
 * (시작 = 구조 진행 상태 b − 1 + 원래 판정 보고서의 의심 — 엔진 확인기와 같은 시작)해 L4-promo-safe 를 확인한다:
 *  - 넣은 행동이 모두 받아들여지고, b..Fp − 1 에 실패가 없고, Fp 의 실패가 모두 원래 Fp 실패(같은 사유·역할·배우)면 확인됨 → { remain: Fp 실패 }
 *  - 아니면(반증) null. (Fp − b + 1) × judged 가 남은 몫을 넘거나 Fp 가 인사 판정 박(인사 누적 재생 필요 — 이 확인은 하지 않음)이면 확인하지 않음 → null.
 * 결정적(박 수로 셈 — 시계 없음). 예외는 확인 못 함(null).
 */
function promoChecker(level: LevelData, ctx: PanelCtx, Fp: number, orig: readonly FailRecord[], P: number): PromoCheck {
  let left = P;
  const memo = new Map<string, { remain: CoFailure[] } | null>();
  const same = (a: Pick<FailRecord, 'reason' | 'roleId' | 'actorId'>, b: Pick<FailRecord, 'reason' | 'roleId' | 'actorId'>) =>
    a.reason === b.reason && (a.roleId ?? null) === (b.roleId ?? null) && (a.actorId ?? null) === (b.actorId ?? null);
  return (edit) => {
    const k = JSON.stringify(edit);
    if (memo.has(k)) return memo.get(k)!;
    const run = (): { remain: CoFailure[] } | null => {
      const beats = [...edit.drop.map((d) => d.beat), ...edit.put.map((p) => p.beat)];
      if (!beats.length || Fp < 1) return null;
      const b = Math.min(...beats);
      if (!Number.isInteger(b) || b < 1 || b > Fp || !ctx.struct.states[b - 1]) return null;
      if (level.bow && Fp === level.totalBeats) return null;
      const cost = (Fp - b + 1) * BLAME_BUDGET_WEIGHTS.judged;
      if (cost > left + 1e-9) {
        promoCheckCount.over++;
        return null;
      }
      left -= cost;
      promoCheckCount.runs++;
      try {
        const plan2 = applyPlanEdit(ctx.plan, edit);
        let state = { ...ctx.struct.states[b - 1]!, suspicion: b >= 2 ? ctx.reports[b - 2]?.suspicionAfter ?? 0 : 0 };
        for (let n = b; n <= Fp; n++) {
          const { state: s, report } = stepBeat(level, state, actionsForBeat(plan2, n), { judge: true });
          promoCheckCount.beats++;
          for (const p of edit.put) {
            if (p.beat !== n) continue;
            const r = report.actions.find((x) => x.actorId === p.actor && !x.auto);
            if (!r || !r.ok || r.action.type !== p.action.type) return null;
          }
          if (n < Fp) {
            if (report.failures.length) return null;
          } else {
            if (!report.failures.every((g) => orig.some((o) => same(o, g)))) return null;
            return { remain: report.failures.map((g) => ({ beat: n, reason: g.reason, ...(g.roleId ? { roleId: g.roleId } : {}), ...(g.actorId ? { actorId: g.actorId } : {}) })) };
          }
          state = s;
        }
      } catch {
        return null;
      }
      return null;
    };
    const v = run();
    memo.set(k, v);
    return v;
  };
}

/** [L4·M1·M2] 고른 승격: 뒤 항목의 줄(line) 또는 다른 부위 줄에서 만든 줄(make), remain = M2 꼬리로 밝힐 패널 박의 남은 실패(그 줄이 말하지 않은 것) */
type PromoPick = ({ j: number; line: number } | { j: number; make: (tl: Pick<Tails, 'side' | 'res'>) => DiagLine }) & { remain: CoFailure[] };

/**
 * 12단계 [L4] 올릴 처방 고르기: 패널 첫 항목에 계산된 처방 줄이 없을 때만, 패널 순서로 — 첫 항목의 다른 부위 줄(계산된 교대 편집) → 둘째 항목의 계산 처방 줄 →
 * 그 항목의 다른 부위 줄 → … 에서 패널 박의 실패를 악화시키지 않음이 확인된 첫 것(FixMeta.safe·OtherRoleItem.promo). 없으면 null.
 * 13단계 [M1]: 본 예산에 확인이 끊긴 후보(pending)는 그 자리 순서에서 승격 확인 몫으로 확인해(check) 확인되면 고른다 — 순서는 그대로.
 * [M2] remain: 확인 몫으로 확인한 후보는 그 진행이 패널 박에 남긴 실패 전부(그 줄에는 끊긴 확인이라 잔여·동반 꼬리가 없음), 다른 부위 줄의 확인된 후보는
 * 엔진 확인이 남긴 것 가운데 첫 항목 자신의 실패(그 줄의 동반 꼬리는 자기 항목을 뺌 — omitSelf), 뒤 항목의 확인된 줄은 없음(그 줄의 잔여·동반 꼬리가 이미 말함).
 */
function promoPick(outs: readonly CoreOut[], check: PromoCheck, self?: FailRecord): PromoPick | null {
  if (!outs.length || outs[0]!.computedFix) return null;
  const isSelf = (c: CoFailure) => !!self && c.reason === self.reason && (c.roleId ?? null) === (self.roleId ?? null) && (c.actorId ?? null) === (self.actorId ?? null);
  // 13단계 [M7]: 첫 항목의 계산된 처방이 모두 그 실패를 고치지 못함이 계산된 것(refutedFix)이면, 패널 박에 첫 항목의 실패가 남지 않음까지 계산으로 확인된 처방만 올린다
  // (계산된 부분 처방을 확인된 해결 처방이 앞선다 — 남은 실패를 모르면 올리지 않음)
  const strict = outs[0]!.refutedFix;
  const resolves = (rem: readonly CoFailure[] | null | undefined) => !strict || (!!rem && !rem.some(isSelf));
  for (let j = 0; j < outs.length; j++) {
    const o = outs[j]!;
    if (j > 0)
      for (const c of o.cands) {
        if (!c.pending) {
          if (resolves(c.remain)) return { j, line: c.line, remain: [] };
          continue;
        }
        const r = check(c.pending);
        if (r && resolves(r.remain)) return { j, line: c.line, remain: r.remain };
      }
    for (const p of o.otherCands) {
      if (!p.pending) {
        if (resolves(p.fp)) return { j, make: p.make, remain: p.remain.filter(isSelf) };
        continue;
      }
      const r = check(p.pending);
      if (r && resolves(r.remain)) return { j, make: p.make, remain: r.remain };
    }
  }
  return null;
}

/**
 * 12단계 [L4] 계산 처방 승격: 패널의 첫 고칠 것(첫 항목의 첫 고칠 것 줄)이 일반 문구뿐일 때(첫 항목에 계산된 처방 줄이 없음 — promoPick), 올릴 처방 줄
 * (뒤 항목의 계산 처방 줄은 같은 글·같은 [박·배우], 다른 부위 줄의 교대 편집은 '{부위} {H}박(●) 교대 실패 — {처방}' 고칠 것 줄)을 첫 항목의 첫 고칠 것 자리
 * (첫 고칠 것 줄 바로 앞)에 넣는다. 첫 항목의 일반 문구는 그 뒤 고칠 것 줄로 남고 원인 줄 순서는 그대로다. 뒤 항목의 처방 줄은 그 항목에도 그대로 있다.
 */
function promoteComputed(lines: DiagLine[][], ...promo: DiagLine[]): DiagLine[][] {
  const first = lines[0]!;
  const i = first.findIndex((l) => l.kind === 'fix');
  const at = i < 0 ? first.length : i;
  return [[...first.slice(0, at), ...promo, ...first.slice(at)], ...lines.slice(1)];
}

/**
 * 10단계 [J6]: 같은 패널(같은 박 실패 여럿)의 뒤 항목에서 앞 항목이 이미 다룬 부위의 다른 부위 줄을 뺀다 — 한 부위의 원인 줄은 처음 짚은 항목에 한 번만.
 * 뺄 때: 그 부위를 앞 항목이 다뤘고(spoke), 이 줄이 지목 없는 줄이거나 그 지목(박·배우)이 앞 항목 줄에 이미 있음(같은 지목 되풀이).
 * 앞 항목과 다른 원인 행동을 짚는 줄은 남긴다(새 정보).
 */
function dropRepeatedParts(out: CoreOut, earlier: readonly CoreOut[]): DiagLine[] {
  if (!earlier.length || !out.other.length) return out.lines;
  const spoke = new Set(earlier.flatMap((o) => o.spoke));
  const ptr = new Set(earlier.flatMap((o) => o.lines.filter((l) => l.beat !== null && l.actorId).map((l) => `${l.beat}|${l.actorId}`)));
  const drop = new Set(
    out.other
      .filter((x) => {
        const l = out.lines[x.index]!;
        return spoke.has(x.roleId) && (!x.pointed || ptr.has(`${l.beat}|${l.actorId}`));
      })
      .map((x) => x.index),
  );
  return out.lines.filter((_, i) => !drop.has(i));
}

function diagnoseLinesRaw(
  level: LevelData,
  f: FailRecord,
  ctx: { reports: readonly BeatReport[]; struct: SimResult; plan: Plan; issues: PlanIssue[] },
  opts: DiagnoseOptions,
  budget: BlameBudget,
  tl: Tails,
): CoreOut {
  // 12단계 [L6]: 엔진 처방 함수는 꼬리 없이(tails = false) — 꼬리는 패널 본 계산 뒤(Tails.side·co — diagnosePanel)
  const blameOpts: BlameOptions = { ...opts.blame, budget, tails: false };
  const lines: DiagLine[] = [];
  // 12단계 [L4]: 고칠 것 줄의 성격(계산된 처방인가 · 패널 박 앞 항목을 악화시키지 않음이 확인됐나) — 승격(promoteComputed)에 씀
  const metaOf = new Map<DiagLine, FixMeta>();
  const mark = (l: DiagLine, m: FixMeta): DiagLine => {
    if (m.computed) metaOf.set(l, m);
    return l;
  };
  const cause = (text: string, beat: number | null, actorId: ActorId | null = null) => lines.push({ text, beat, actorId, kind: 'cause' });
  const fix = (text: string, beat: number | null = null, actorId: ActorId | null = null, m: FixMeta = NOT_COMPUTED) => {
    const l: DiagLine = { text, beat, actorId, kind: 'fix' };
    lines.push(mark(l, m));
  };
  // 패널 박의 원래 실패(같은 박 앞 항목 — 승격한 처방이 악화시키지 않는지 확인할 대상)
  const Fp = f.beat;
  const origFails = ctx.reports[f.beat - 1]?.failures ?? [];
  // 의심 실패(SUSPICION)면 culprit 반사실의 의심도 센다(I-c — 같은 계산으로 (1) 갈래 culprit 이 의심도 내리는지 확인)
  const blame = (roleId: RoleId) => blameFor(level, roleId, ctx, f.beat, f.reason === 'SUSPICION' ? { ...blameOpts, trackSuspicion: true } : blameOpts);
  const pointed = (bl: BlameResult | null) => bl?.culprit ?? bl?.culpritGroup?.lead ?? bl?.culpritChange ?? null;
  // G6: 이 패널이 짚은 역할(다른 부위 줄에서 뺌)과 원인 행동(같은 행동이 다른 부위도 설명하면 그 줄은 뺌)
  let mainRole: RoleId | null = null;
  let mainCulprit: { beat: number; actor: ActorId } | null = null;
  let explained: RoleId[] = [];
  // H6 a·b: 고칠 것 줄이 배우·박으로 짚은 역할 / 다른 부위 줄 머리
  const covered = new Set<RoleId>();
  let otherPrefix: string | undefined;
  // 10단계 J6: 이 항목이 원인·처방으로 다룬 부위(주 역할·걸쇠 유지 줄·새로 성립하는 교대·다른 부위 줄) — 같은 패널 뒤 항목의 같은 부위 줄 생략
  const spoke = new Set<RoleId>();
  // 14단계 [N2]: 본 계산이 살핀 교대 실패 중 단일 편집 지목이 없는 것(살핀 순) · 인사 래치 '이미 신호' 거부 — 묶음 목표(본 계산은 이것을 쓰지 않음)
  const pairTargets: PairTarget[] = [];
  let latchTarget: CoreOut['latchTarget'] = null;
  // 15단계 [V3]: '막는 연결 빼기 + 래치 값 바꾸기' 묶음 힌트(래치 값 바꾸기가 '이미 신호'로 반증되고 막은 계획 연결을 찾음 — 묶음 몫으로 확인)
  let latchPair: LatchPairHint | null = null;

  switch (f.reason) {
    case 'MISSED_BUS': {
      const id = f.actorId ?? null;
      const spec = level.actors.find((a) => a.id === id);
      const nm = nameOf(level, id);
      const dl = spec?.deadlineBeat ?? f.beat;
      // 11단계: 이 항목의 계산(교대 처방 갈래·퇴장 이동 처방)은 패널 메모 — 같은 패널의 앞 항목이 동반 처방(K3)으로 먼저 불렀으면 그 값
      const dec = missedBusDecision(level, f, ctx, budget);
      const { role, okHo, failHo, hint0, link } = dec;
      for (const hf of failHo.slice(0, 2)) {
        if (okHo && hf.beat > okHo.beat) continue;
        cause(
          `${hf.beat}박 ${nm} 교대 실패 — ${hf.reason ?? (hf.dev < 0.8 ? `장치 그림자가 ${josa(role?.name ?? '역할', '와/과')} 안 맞음(장치 IoU ${fix2(hf.dev)} < 0.80)` : `역할 IoU ${fix2(hf.role)}`)}${
            role && dec.hf === hf ? windowFactText(level, dec.hb, role.name, nm, hf.reason) : ''
          }`,
          hf.beat,
          id,
        );
      }
      // D1(O-9 반례 T1): 연결된 장치가 목표와 거의 안 겹치고(꼬리에 c 와 a 가 함께) — 못·캠을 엉뚱한 장치에 건 연결 예약을 짚는다
      const hf0 = role && !okHo ? failHo[0] : undefined;
      mainRole = role?.id ?? null;
      if (link) mainCulprit = { beat: link.beat, actor: link.actor };
      if (hf0 && link && hint0) {
        cause(
          `${link.beat}박 ${nameOf(level, link.actor)}: ${link.desc} — 연결된 ${hint0.running.join('·')}의 그림자가 ${role!.name} 목표와 거의 겹치지 않음(장치 IoU ${hf0.devs.map(fix2).join('/')}), ${hint0.part} 창 안 ${josaParen(hint0.unlinked.join('·'), '은/는')} 연결 안 됨`,
          link.beat,
          link.actor,
        );
      }
      const rejected = ctx.issues.filter((i) => i.actorId === id && i.beat <= dl + 2);
      let boundBeat: number | null = null;
      for (const i of rejected.slice(0, 2)) {
        if (i.reason === 'STILL_BOUND') {
          const sb = stillBoundText(level, role?.id ?? null, i.beat);
          if (boundBeat === null) boundBeat = sb.beat;
          cause(`${i.beat}박 ${nm} 퇴장 거부: ${sb.text}`, i.beat, id);
        } else {
          cause(`${i.beat}박 ${nm} 행동 거부 — ${i.message}`, i.beat, id);
          // J5: '그 작동기에는 이미 신호가 연결돼 있음'이면 그 신호를 건 앞선 연결 예약을 원인 줄로([그 박 · 그 배우])
          const e = i.reason === 'ACTUATOR_ALREADY_LINKED' ? ctx.plan.entries.find((x) => x.beat === i.beat && x.actor === i.actorId) : undefined;
          const pr = e ? linkedBefore(level, ctx, e) : null;
          if (pr) cause(`${pr.beat}박 ${nameOf(level, pr.actor)}: ${toolNameOf(level, pr.tool)} 연결이 ${toolNameOf(level, pr.actuator)}에 먼저 신호를 걸어 ${i.beat}박 연결이 거부됨`, pr.beat, pr.actor);
        }
      }
      const exits = ctx.plan.entries.filter((e) => e.actor === id && isExitMove(e.action as { type: string; path?: unknown[] }));
      const lateExit = exits.find((e) => e.beat > dl);
      if (!exits.length) cause(`${nm}의 퇴장(출구로 이동) 예약이 없음`, null, id);
      else if (lateExit && !rejected.some((i) => i.beat === lateExit.beat))
        cause(`${nm} 퇴장 예약이 ${lateExit.beat}박 — 마감 ${dl}박(${clockLabel(level, dl)})보다 ${lateExit.beat - dl}박 늦음`, lateExit.beat, id);
      if (role && !okHo) {
        spoke.add(role.id);
        // 교대 실패 사유에 장치 안내 꼬리(연결 안 된 장치 / 바퀴가 멈춘 장치)가 있으면 처방을 그에 맞춘다(R-12.6)
        const { hf, hint, restart, rsGo, hb, ig } = dec;
        const head = `${nm}: ${role.name} 필수 박(●)에 ‘교대’가 성공해야 손을 떼고 나갈 수 있음 — `;
        // E2·G4·H4: 옮겨 걸기 판정(위상 편집이면 그 편집의 꼬리 — 11단계 K3·K7)
        const rl0 = dec.relink;
        // 12단계 [L1·L6]: 부작용 꼬리의 목표 = 그 교대 박
        const relink = rl0?.phaseFix ? { ...rl0, phaseFix: { ...rl0.phaseFix, tail: tl.check(rl0.phaseFix.check, rl0.phaseFix.edit, rl0.phaseFix.handoverBeat ?? hf?.beat ?? f.beat) } } : rl0;
        const rk = restart?.verdict.kind;
        // B2: 멈춘 바퀴 가동 처방(계산 확인)의 꼬리 — 11단계 K3·K7
        const rv = restart && rsGo ? { ...restart.verdict, tail: tl.check(restart.probe?.check, restart.probe?.edit, restart.verdict.handoverBeat) } : restart?.verdict ?? null;
        const hc = hb?.culprit ?? null;
        // 10단계 [J3·J4]: 고른 값 그대로 + 잔여(이 편집 뒤 처음 난 실패) 또는 같은 박 동반 실패 꼬리. 11단계: 새 거부(K7)·동반 처방 유효성(K3). 12단계: 부작용(L1·L5)
        const culpritText = hc
          ? `${handoverEditFixText(level, hc, ctx, hb!.handoverBeat, role.name)}${tl.side(hb!, hb!.edit, hb!.handoverBeat)}${tl.res(hb!.residual, hb!.coFailures ?? [], hb!.edit ?? null)}`
          : null;
        if (hc && !link) mainCulprit = { beat: hc.beat, actor: hc.actor };
        const unlinkedText = ig?.text ?? null;
        // I-g 문구는 culprit·멈춘 바퀴 relink 가 없을 때만 처방에 들어간다(handoverFixText) — 그때 그 거부 예약 박이 첫 편집 항목
        const igGo = ig?.go && !hc && rk !== 'relink' ? ig.go : null;
        // [N박 보기]: 첫 편집 항목 — 교대 편집이면 그 박(10단계 J2: 박 옮기기는 옮길 새 박, 넣기는 넣을 박)
        const go = link ? { beat: link.beat, actor: link.actor } : rsGo ? rsGo : hc ? handoverEditGo(hc) : igGo;
        // 12단계 [L4]: 이 줄이 계산된 처방인가(버튼이 계산된 편집을 짚을 때만 앞 항목으로 올릴 수 있음 — safe)
        let hm: FixMeta = NOT_COMPUTED;
        if (hf) {
          const pf0 = relink && !relink.ok ? relink.phaseFix : null;
          if (link) {
            if (relink?.ok) hm = { computed: true, safe: false };
            else if (pf0?.at && pf0.handoverBeat && pf0.roleName) hm = editMeta(pf0.check?.residual, !pf0.check || pf0.check.cut, Fp, origFails, pf0.edit, pf0.check?.coFailures);
            else if (hc) hm = { computed: true, safe: false };
          } else if (rsGo) {
            const ck = restart?.probe?.check ?? null;
            hm = editMeta(ck?.residual, !ck || ck.cut, Fp, origFails, restart?.probe?.edit, ck?.coFailures);
          } else if (hc) hm = editMeta(hb!.residual, hb!.residualExhausted, Fp, origFails, hb!.edit, hb!.coFailures ?? []);
        }
        // 14단계 [N2]: 이 교대 처방이 계산된 처방이 아니고(일반 문구·I-g 힌트·단서) 본 계산의 교대 실패 지목에 단일 편집이 없으면 묶음 목표(막차 놓침 배우 자신의 역할)
        if (hf && !hm.computed && hb && !hb.culprit) pairTargets.push({ roleId: role.id, T: hf.beat, first: hb, own: true });
        fix(
          hf
            ? `${head}${handoverFixText(hf.reason, {
                deviceIoU: hf.devs,
                link: link ? { beat: link.beat, tool: link.tool } : null,
                relink,
                restart: rv,
                culprit: culpritText,
                caveat: hb && !hc ? handoverCaveat(hb, hf.beat, role.name) : '',
                unlinkedText,
              })}`
            : ctx.plan.entries.some((e) => e.actor === id && e.action.type === 'handover')
              ? `${head}교대 예약이 판정되지 못함(거부): ${role.name} 자리·필수 박인지 확인`
              : noHandoverText(level, ctx, role.id, id, boundBeat, nm, role.name),
          go ? go.beat : hf && hint ? Math.max(1, hf.beat - 1) : hf?.beat ?? boundBeat,
          go ? go.actor : id,
          hm,
        );
        // H4: 옮겨 걸기 위상 편집 — 조정 박을 바로 다음 고칠 것 줄로([조정 박 보기])
        const pf = relink && !relink.ok ? relink.phaseFix : null;
        if (pf?.at && link) {
          const at = pf.at;
          fix(
            at.kind === 'insert'
              ? `함께 고칠 것(${link.beat}박 옮겨 걸기와 함께) — ${at.beat}박 ${at.actor}: 그 박 빈 칸에 ${josa(pf.wheelName, '을/를')} 주기 ${pf.period}·위상 ${josa(String(pf.phase), '(으)로')} 조정 넣기`
              : `함께 고칠 것(${link.beat}박 옮겨 걸기와 함께) — ${at.beat}박 ${at.actor}: ${pf.wheelName} 조정을 주기 ${pf.period}·위상 ${josa(String(pf.phase), '(으)로')} 바꾸기${at.now ? `(지금 주기 ${at.now.period}·위상 ${at.now.phase})` : ''}`,
            at.beat,
            at.actorId ?? null,
          );
        }
        // J6: 처방 한 줄에 배우가 다른 편집 둘(멈춘 바퀴 조정 바꾸기·옮겨 걸기 + 가동, 교대 편집 + 가동)이면 둘째를 다음 고칠 것 줄로([그 박 · 그 배우])
        lines.push(...handoverPartnerLines(level, link || !rsGo ? null : restart, hc, link));
      }
      // 11단계 [K6]: 교대를 마쳤거나 역할이 없으면 '더 일찍 교대하고'를 빼고, 퇴장 이동 처방을 계산했으면 그것([옮긴·바꾼 이동 박 · 그 배우])
      const ex = dec.exit?.fix ?? null;
      if (ex) {
        const ck = dec.exit!.check;
        fix(
          `${nm}: ${dl}박(${clockLabel(level, dl)})까지 출구에 닿도록 ${exitMoveFixText(level, ex, ctx)}${tl.check(ck, dec.exit!.edit, f.beat)}`,
          ex.toBeat,
          ex.actor,
          editMeta(ck?.residual, !ck || ck.cut, Fp, origFails, dec.exit!.edit, ck?.coFailures),
        );
      } else fix(`${nm}: ${dl}박(${clockLabel(level, dl)})까지 출구에 닿도록 ${role && !okHo ? '더 일찍 교대하고 ' : ''}이동`, dl, id);
      break;
    }
    case 'SUSPICION': {
      const err: number[] = [];
      const exp: Array<{ beat: number; who: string; actor: ActorId | null }> = [];
      // 오차 까닭별 박: 걸쇠 유지(빈 박에 움직임 / 멈춘 채 틀린 자세, R-7.4b) / 필수 박 부위 큐 / 윤곽 IoU
      const holdBeats = new Map<RoleId, number[]>();
      const holdStill = new Map<RoleId, number[]>(); // moved=false 박(잠금 뒤에만)
      const cueRoles: RoleId[] = []; // 오차 박에 부위 큐(필수·걸쇠 유지)가 실패한 역할, 첫 실패 박 순
      let cueErr = 0;
      let iouErr = 0;
      for (const r of ctx.reports) {
        if (!r || r.beat > f.beat) continue;
        if (r.errorAdded) {
          err.push(r.beat);
          for (const cc of r.cueChecks) {
            if (cc.ok) continue;
            if (!cueRoles.includes(cc.roleId)) cueRoles.push(cc.roleId);
            if (cc.kind === 'hold') {
              holdBeats.set(cc.roleId, [...(holdBeats.get(cc.roleId) ?? []), r.beat]);
              if (cc.moved === false) holdStill.set(cc.roleId, [...(holdStill.get(cc.roleId) ?? []), r.beat]);
            }
            else cueErr++;
          }
          if (r.minIoU < 0.9) iouErr++;
        }
        if (r.exposureAdded)
          exp.push({
            beat: r.beat,
            who: r.exposedActors.map((a) => `${nameOf(level, a)} ${Math.round(r.maxExposure * 100)}%`).join('·'),
            actor: r.exposedActors[0] ?? null,
          });
      }
      // 'N박 보기'가 드러난 배우를 고르도록 배우 id 를 넘긴다(O-1)
      for (const e of exp.slice(0, 3)) cause(`${e.beat}박 노출 +10 — ${e.who} 몸이 용 밖으로 드러남`, e.beat, e.actor);
      if (exp.length > 3) cause(`그 밖에 노출 ${exp.length - 3}박`, null);
      if (err.length) {
        const first = err.slice(0, 6).join('·');
        const why: string[] = [];
        for (const [rid, bs] of holdBeats) {
          const still = holdStill.get(rid)?.length ?? 0;
          const moved = bs.length - still;
          const kinds = still === 0 ? '빈 박에 움직임' : moved === 0 ? '멈춘 채 틀린 자세' : `빈 박에 움직임 ${moved}박·멈춘 채 틀린 자세 ${still}박`;
          why.push(`${level.roles.find((x) => x.id === rid)?.name ?? rid} 제자리 실패 ${bs.length}박(${kinds})`);
        }
        if (cueErr) why.push('필수 박 부위 큐 실패');
        if (iouErr) why.push('그림자 윤곽 IoU < 0.90');
        cause(`오차 +4 ${err.length}박(${first}${err.length > 6 ? '…' : ''}) — ${why.length ? why.join(' · ') : '그림자 윤곽 IoU < 0.90 또는 부위 큐 실패'}`, err[0]);
      }
      // 8단계 G5 갈래 순서: (1) 교대 뒤 역할 큐 반사실 지목(R-12.14 — 첫 실패 역할부터 둘까지, culprit 이 있을 때만 줄을 더함)
      //  → (2) 없으면 의심 반사실(blameSuspicion) culprit → (3) 둘 다 없으면 일반 문구(첫 고칠 것 [N박 보기] = 의심이 가장 많이 쌓인 구간 시작 박)
      // 8단계 보완(I-c): (1) 의 역할 큐 culprit 은 그것을 뺀 계획의 실패 박 의심이 한도 미만일 때만(의심 반사실에서 맨 앞에 시험) 첫 고칠 것으로 쓴다.
      // 아니면(그 역할 큐는 고쳐져도 의심은 다른 역할 때문에 그대로) (1) 을 버리고 (2) 로 — 그 역할 culprit 은 '다른 부위도 어긋남' 줄로 남는다(G6).
      // 9단계 H5: (1) 의 지목은 culprit → 묶음 → 값 바꾸기(culpritChange) 순 — 묶음·값 바꾸기는 엔진이 그 반사실의 의심을 센 것(culpritSuspicion)으로만 확인.
      // 9단계 H2: 예산이 모자라 (1) 의 의심 확인을 하지 못했으면(의심 이어 가기·의심 반사실 모두 한도에 막힘) 그 역할 큐 처방을 쓰되
      // '의심이 한도 밑으로 내려가는지는 확인하지 못함'을 붙인다(역할 큐가 통과함은 계산으로 확인됨 — 의심 쪽만 단정하지 않음).
      // 11단계: (1)·(2) 지목 계산은 패널 메모(suspicionDecision — 같은 패널의 다른 항목이 동반 처방(K3)으로 먼저 불렀으면 그 값)
      const sd = suspicionDecision(level, f, ctx, opts, budget);
      let culprit: ReturnType<typeof roleBlameLines> | null = null;
      let culpritRole: RoleId | null = null;
      let sb: SuspicionBlame | null = sd.sb;
      if (sd.role) {
        culprit = roleBlameLines(level, sd.role.rid, ctx, f.beat, sd.role.bl, tl, Fp);
        if (sd.role.keep === 'unknown') culprit = { ...culprit, fix: { ...culprit.fix, text: `${culprit.fix.text}${SUSPICION_UNCHECKED}` } };
        mark(culprit.fix, culprit.meta);
        culpritRole = sd.role.rid;
        mainCulprit = sd.role.c0;
      }
      mainRole = culpritRole;
      if (culpritRole) spoke.add(culpritRole);
      const sc = culprit ? null : sb?.culprit ?? null;
      // 11단계 [K3]: 의심 지목의 같은 박 동반 실패 꼬리(그 실패의 원래 처방이 이 편집과 함께 성립할 때만 '따로 고침') — 원인 줄·처방 줄 모두
      const sTail = sb && sc ? tl.co(sb.edit, sb.coFailures ?? []) : '';
      if (culprit) lines.push(...culprit.causes);
      else if (sb && sc) {
        cause(`${suspicionCauseText(level, sb, sc, ctx)}${sTail}`, sc.beat, sc.actor);
        mainCulprit = sc;
        explained = sb.secured.map((x) => x.roleId);
        for (const r of explained) spoke.add(r);
      }
      // (2) 의심 반사실 culprit 처방이 첫 고칠 것(빼면 — 또는 값을 바꾸면 — 실패 박까지 의심 < 한도·교대 보존이 계산으로 확인됨)
      if (sc && sb) {
        // 10단계 [J4]: 같은 박 동반 실패(그 패널의 다른 항목)는 따로 고침 — 꼬리로 알림
        // 12단계 [L1·L5·L6]: 부작용 꼬리(목표 = 의심 실패 박) — 의심 반사실은 그 박까지 판정 진행으로 확인(앞 항목을 악화시키지 않음)
        fix(`${suspicionFixText(level, sc, ctx, sb.secured)}${tl.side(sb, sb.edit, sb.failBeat)}${sTail}`, sc.beat, sc.actor, { computed: true, safe: true });
        // J6: '{b}박 정지·{r}박 재가동을 빼기'의 재가동이 다른 배우 것이면 다음 고칠 것 줄로
        const sa = sc.action;
        const re = sa.type === 'stop' && !sc.change ? nextRestart(ctx, sa.wheel, sc.beat) : null;
        if (re && re.actor !== sc.actor && sa.type === 'stop') lines.push(partnerLine(level, `${sc.beat}박 정지 빼기`, re, `${wheelNameOf(level, sa.wheel)} 재가동 빼기`));
      }
      // H6 f(I-h): (1) 역할 큐 culprit 처방도 계산으로 확인됐으므로 노출 처방보다 앞에
      if (culprit) lines.push(culprit.fix, ...culprit.extra);
      // (3) 의심이 가장 많이 쌓인 구간(peak) — 그 안의 첫 노출·오차 박을 [N박 보기]로
      const peak = !culprit && !sc ? sb?.peak ?? null : null;
      const inPeak = (b: number) => !!peak && b >= peak.from && b <= peak.to;
      const exp0 = (peak && exp.find((e) => inPeak(e.beat))) || exp[0];
      const err0 = (peak && err.find(inPeak)) ?? err[0];
      // H6 c: culprit(역할 큐·의심)이 있으면 '오차 박을 탭해 …' 줄을 내지 않는다(남은 오차는 해법에도 있는 조립 오차 — 의심 한도 밑으로 확인됨)
      const showErrFix = err.length > 0 && !culprit && !sc && (iouErr > 0 || cueErr > 0 || !holdBeats.size);
      const errFix = () => {
        const tail = peak && err0 !== err[0] ? ` — 의심이 가장 많이 쌓인 ${peak.from}~${peak.to}박(+${peak.added})부터` : '';
        fix(`오차 박을 탭해 누락(파랑 빗금)·돌출(주황 점)을 보고 장치 위치·위상을 고치기${tail}`, err0);
      };
      // 걸쇠 유지 실패(R-7.4b, 잠금 전이면 +4 만) 줄 — 그 역할 장치를 움직이는 바퀴를 마지막으로 조정한 박·배우를 가리킨다(아래에서 순서를 정해 넣음)
      let holdLines: DiagLine[] = [];
      let holdComputed = false;
      if (holdBeats.size && [...holdBeats.keys()][0] !== culpritRole) {
        const [rid, bs] = [...holdBeats][0]!;
        const rn = level.roles.find((x) => x.id === rid)?.name ?? rid;
        const tuned = roleDeviceWheels(level, rid, ctx, bs[0]!).find((w) => w.tune);
        const stillFirst = holdStill.get(rid)?.[0] === bs[0];
        // G9: 그 역할 장치에 실제로 걸린 신호 도구 이름(턱 '못', 날개 '쌍못' …)
        const sig = roleSignalText(level, rid, ctx, bs[0]!);
        // H5: 그 역할의 반사실 지목(같은 패널 계산이면 메모) — culprit·묶음·값 바꾸기가 있으면 그 처방
        const hbl = blame(rid);
        spoke.add(rid);
        if (stillFirst || pointed(hbl)) {
          const rb = roleBlameLines(level, rid, ctx, bs[0]!, hbl, tl, Fp);
          mark(rb.fix, rb.meta);
          holdLines = [rb.fix, ...rb.extra];
          if (rb.fix.actorId) covered.add(rid);
          // 10단계 J6: (3) 갈래(주 지목 없음)에서 계산된 지목(culprit·묶음·값 바꾸기)이면 '오차 박을 탭해' 줄보다 앞 — 의심 쪽은 단정하지 않는 단서와 함께
          if (!culprit && !sc && hbl && pointed(hbl)) {
            holdComputed = true;
            // 13단계 [M7]: '이것만으로는 … 의심이 한도 밑으로 내려가지 않음 — 계산해 봄'이면 이 항목(의심)을 고치지 못함이 계산된 처방(refutes)
            const hc0 = holdSuspicionCaveat(level, hbl, sb, f.beat);
            holdLines[0] = mark({ ...rb.fix, text: `${rb.fix.text}${hc0}` }, hc0 === suspicionStaysText(f.beat) ? { ...rb.meta, refutes: true } : rb.meta);
          }
        } else {
          holdLines = [
            {
              kind: 'fix',
              text: `${rn} 장치는 필수 박(●)에만 움직이고 빈 박(○)엔 멈춰 있어야 함 — ${
                tuned ? `${tuned.tune!.beat}박 ${josa(nameOf(level, tuned.tune!.actor), '이/가')} 맞춘 ${tuned.name}(주기 ${tuned.period}·위상 ${tuned.phase})와 ${sig} 확인` : `바퀴 주기·위상·${sig} 확인`
              }${g7Caveat(hbl)}`,
              beat: tuned ? tuned.tune!.beat : bs[0]!,
              actorId: tuned ? tuned.tune!.actor : null,
            },
          ];
          if (tuned) covered.add(rid);
        }
      }
      if (holdComputed) lines.push(...holdLines);
      // (3) 구간 시작 박이 노출 박이 아니면 오차 처방을 첫 고칠 것으로(J6: 계산된 걸쇠 유지 지목이 있으면 그 다음)
      const errFirst = !!peak && showErrFix && !exp.some((e) => e.beat === peak.from);
      if (errFirst) errFix();
      if (exp0) fix(exposureFixText(level, ctx, exp0.beat, exp0.actor), exp0.beat, exp0.actor);
      if (!holdComputed) lines.push(...holdLines);
      if (showErrFix && !errFirst) errFix();
      // H6 b: 주 부위가 없는 일반 문구 갈래((3))면 다른 부위 줄은 '부위별로 어긋남:'
      if (!culprit && !sc) otherPrefix = '부위별로 어긋남:';
      break;
    }
    case 'POST_EXIT_CUE': {
      const role = level.roles.find((r) => r.id === f.roleId);
      const holder = level.actors.find((a) => a.roleId === f.roleId);
      const r = ctx.reports.find((x) => x && x.beat === f.beat);
      const ccs = r?.cueChecks.filter((c) => c.roleId === f.roleId) ?? [];
      const cc = ccs.find((c) => !c.ok) ?? ccs[0];
      const rn = role?.name ?? '부위';
      mainRole = role?.id ?? null;
      if (role) spoke.add(role.id);
      if (cc && cc.kind === 'hold' && cc.moved === false && role) {
        // R-7.4b(O-12): 잠금 뒤 빈 박에 장치가 움직이지 않았는데 직전 자세(목표)와 다른 자세로 멈춰 있음 — 정지·재가동·주기 변경으로 필수 박 동작이 빠짐
        const w = worstCueSubpose(level, cc);
        cause(
          `${f.beat}박(${rn} 빈 박)에 ${rn} 장치가 움직임 없이 직전 자세와 다른 자세로 멈춰 있음 — 필수 박 동작이 빠짐${w ? ` (제자리 IoU 최저 ${fix2(w.iou)} < 0.80, ${w.q + 1}/4 자세)` : ''}`,
          f.beat,
        );
        // R-12.14: 반사실 지목(culprit) — 없으면 D2 지목(noop 제외) + '하나만 빼서는 고쳐지지 않음'
        const bl = blame(role.id);
        mainCulprit = pointed(bl);
        const rb = roleBlameLines(level, role.id, ctx, f.beat, bl, tl, Fp);
        lines.push(...rb.causes, mark(rb.fix, rb.meta), ...rb.extra);
        break;
      }
      if (cc && cc.kind === 'hold') {
        // R-7.4b: 잠금 뒤 빈 박에 장치가 엉뚱하게 움직임(걸쇠가 직전 자세를 지키지 못함)
        const w = worstCueSubpose(level, cc);
        cause(
          `${f.beat}박(${rn} 빈 박)에 ${rn} 장치가 제자리를 지키지 못함 — 엉뚱한 박에 움직임${w ? ` (제자리 IoU 최저 ${fix2(w.iou)} < 0.80, ${w.q + 1}/4 자세)` : ''}`,
          f.beat,
        );
        // H5(O-26·I-d): 반사실 지목(culprit → 묶음 → 값 바꾸기) — 있으면 그 원인 줄·처방, 없으면 예전 바퀴 줄 + G7 단서
        const bl = role ? blame(role.id) : null;
        if (role && bl && pointed(bl)) {
          mainCulprit = pointed(bl);
          const rb = roleBlameLines(level, role.id, ctx, f.beat, bl, tl, Fp);
          lines.push(...rb.causes, mark(rb.fix, rb.meta), ...rb.extra);
          break;
        }
        const wheels = role ? roleDeviceWheels(level, role.id, ctx, f.beat) : [];
        const per = role?.required.period ?? 0;
        let wasPointed = false;
        for (const wh of wheels.slice(0, 2)) {
          const who = wh.tune ? nameOf(level, wh.tune.actor) : holder?.name ?? '배우';
          const off = per > 0 && wh.period % per !== 0 && per % wh.period === 0;
          const txt = `${wh.name} 주기 ${wh.period}·위상 ${wh.phase}${
            off ? ` — ${rn} 필수 박은 ${per}박마다(●)인데 주기 ${wh.period}라 빈 박(○)에도 움직임` : ''
          }`;
          if (wh.tune) {
            cause(`${wh.tune.beat}박 ${who}: ${txt}`, wh.tune.beat, wh.tune.actor);
            wasPointed = true;
          } else cause(txt, null, holder?.id ?? null);
        }
        // G9: 그 역할 장치에 실제로 걸린 신호 도구 이름(턱 '못' …) — 없으면 '못·캠'
        fix(
          `${rn} 장치는 필수 박(●)에만 움직이고 빈 박(○)엔 멈춰 있어야 함 — 바퀴 주기·위상·${role ? roleSignalText(level, role.id, ctx, f.beat) : '못·캠'} 확인${g7Caveat(bl)}`,
          wasPointed ? wheels.find((x) => x.tune)!.tune!.beat : f.beat,
          wasPointed ? wheels.find((x) => x.tune)!.tune!.actor : null,
        );
        break;
      }
      cause(
        `${f.beat}박 ${rn} 큐 실패${cc ? `(창 IoU ${cc.ious.map(fix2).join('/')} < 0.80)` : ''} — 배우가 모두 나간 뒤라 장치만 남음`,
        f.beat,
      );
      // R-12.14: 교대 뒤 그 역할 큐가 처음 실패한 박 F 와 그 원인 행동(반사실 지목)
      const bl = role ? blame(role.id) : null;
      if (role && bl) {
        mainCulprit = pointed(bl);
        const rb = roleBlameLines(level, role.id, ctx, f.beat, bl, tl, Fp);
        mark(rb.fix, rb.meta);
        lines.push(...rb.causes);
        if (bl.handoverBeat === 0) {
          // G2: 사전 설치 역할(리허설 2 턱) — 교대가 없다. [N박 보기]는 처음 어긋난 박
          cause(`처음부터 장치가 맡은 ${rn}(교대 없음) — ${blameCueText(rn, bl)}부터 어긋남`, bl.failBeat, null);
        } else {
          const hoActor = ctx.reports[bl.handoverBeat - 1]?.handovers.find((h) => h.roleId === role.id && h.ok)?.actorId ?? holder?.id ?? null;
          cause(`${bl.handoverBeat}박 ${nameOf(level, hoActor)} 교대는 성공 — 그 뒤 ${blameCueText(rn, bl)}부터 어긋남`, bl.handoverBeat, hoActor);
        }
        lines.push(rb.fix, ...rb.extra);
        break;
      }
      if (holder) {
        const hos = handoverAttempts(holder.id, ctx.reports, ctx.struct);
        const ok = hos.find((x) => x.ok);
        if (ok) cause(`${ok.beat}박 ${holder.name} 교대는 성공 — 그 뒤 장치가 박자를 놓침(위상·주기·정지 확인)`, ok.beat, holder.id);
        else if (hos.length) cause(`${hos[0].beat}박 ${holder.name} 교대 실패(장치 IoU ${fix2(hos[0].dev)})`, hos[0].beat, holder.id);
      }
      fix(`${role?.name ?? '그 부위'} 장치가 필수 박(●)마다 같은 모양으로 움직이게: 위치(레일)·위상·가동을 고치기`, f.beat);
      break;
    }
    case 'BOW': {
      const latchTool = level.tools.find((t) => t.type === 'latch');
      const owner = latchTool ? level.actors.find((a) => a.workbench.includes(latchTool.id)) : undefined;
      const planned = ctx.plan.entries.find((e) => e.action.type === 'attach' && latchTool && (e.action as { tool: string }).tool === latchTool.id);
      const bad = planned ? ctx.issues.find((i) => i.beat === planned.beat && i.actorId === planned.actor) : undefined;
      // 독립 검수 RV3: 래치의 유무(계획 사실 — 없으면 커튼콜 박에 인사 장치가 받는 신호)와 판정된 인사(엔진 기록 — bowJudgedLine)를 서로 다른 원인 줄로.
      // 관측('머리가 숙여지지 않음' 등)은 판정 보고서에서만 — 래치 줄에 붙이지 않는다(15단계는 예약이 없으면 늘 '105박 커튼콜에 머리가 숙여지지 않음').
      if (!planned) cause(`${latchTool?.name ?? '래치'} 연결 예약이 없음${bowDeviceSignalText(level, ctx)}`, null, owner?.id ?? null);
      else if (bad) cause(`${planned.beat}박 ${latchTool?.name ?? '래치'} 연결이 거부됨 — ${bad.message}`, planned.beat, planned.actor);
      const judged = bowJudgedLine(level, ctx, f.beat);
      if (judged) cause(judged.text, judged.beat, null);
      else if (planned && !bad) cause(f.message, f.beat);
      // 15단계 [V3]: 래치 값이 인사 규칙과 맞지 않음(latchRuleCandidates — R-6.3·R-6.4) — 래치를 받아들여지게만 하는 편집은 이 실패(인사)를 고치지 못함이 규칙으로 정해짐
      const ruleWrong = planned?.action.type === 'attach' ? latchRuleCandidates(level, planned.action).length > 0 : false;
      if (planned && bad?.reason === 'ACTUATOR_ALREADY_LINKED') {
        // 14단계 [N2]: '이미 신호'로 거부된 래치 연결 — 이 항목에 계산된 처방이 없으면 막는 연결 둘 묶음의 목표(diagnosePanel — 본 계산은 쓰지 않음)
        latchTarget = { beat: planned.beat, actor: planned.actor };
        // 14단계 [N1 a]: 래치 연결 자신의 값(동력원·작동기)이 인사 규칙과 맞지 않으면 그 값 바꾸기를 구조 진행으로 확인해 첫 고칠 것으로 [래치 박·그 배우]
        // (확인되지 않으면 아래 J5 앞선 연결 지목으로 — 계산하지 않은 값 바꾸기는 내지 않음)
        const lv = latchValueFix(level, ctx, planned, budget);
        if (lv?.kind === 'refuted' && lv.pair) latchPair = lv.pair;
        if (lv?.kind === 'ok') {
          // 부작용 꼬리(목표 = 그 래치 연결 — 그 박의 다른 배우 행동부터) · 목표가 인사라 인사 꼬리 없음(bow = false) · 인사 판정은 계산하지 않음 — 앞 항목으로 올리지 않음
          fix(`${lv.text}${tl.side({}, lv.edit, lv.beat - 1, undefined, false)}`, lv.beat, lv.actor, { computed: true, safe: false });
          break;
        }
        if (lv?.kind === 'limit') {
          // 래치 값 시험도 하지 못한 예산이면 앞선 연결을 빼는 시험(비용이 더 큼)도 할 수 없다 — 원인 후보(래치 값)를 표지와 함께 한 줄로
          fix(lv.text, lv.beat, lv.actor);
          break;
        }
        // 10단계 [J5]: '그 작동기에는 이미 신호가 연결돼 있음'으로 거부 — 그 신호를 건 앞선 연결 예약을 짚는다(어느 박에 래치를 넣어도 거부되므로 예전 처방 대신)
        const lk = latchBlockerFix(level, ctx, planned, budget);
        if (lk) {
          // 12단계 [L1·L6]: 그 연결을 뺀 편집의 부작용 꼬리(목표 = 래치 연결 — 그 래치 연결 자체는 세지 않음, 편집 박의 다른 배우 행동부터)
          // 13단계 [M4]: 목표가 인사(래치 연결)인 처방이라 인사 꼬리는 붙이지 않는다(bow = false)
          const tail = lk.edit ? tl.side({}, lk.edit, lk.beat - 1, (x) => x.beat === planned.beat && x.actor === planned.actor, false) : '';
          // 인사 판정은 계산하지 않음(구조 진행만) — 앞 항목으로 올리지 않음.
          // 15단계 [V3]: 래치 값이 규칙과 맞지 않으면 그 래치를 받아들여지게만 하는 '빼기'는 인사 실패를 고치지 못함(refutes — 묶음 단계가 '막는 연결 빼기 + 래치 값 바꾸기'를 찾음)
          fix(`${lk.text}${tail}`, lk.beat, lk.actor, { computed: !!lk.edit, safe: false, ...(lk.edit && ruleWrong ? { refutes: true } : {}) });
          // 14단계 [N1 a]: 래치 값 바꾸기가 반증됐으면 그 계산 사실을 다음 줄로(처방 아님)
          if (lv?.kind === 'refuted') fix(lv.text, lv.beat, lv.actor);
          break;
        }
        // 15단계 [V7]: 앞선 계획 연결을 찾지 못함(사전 신호 등 — lk null)에도 래치 값 바꾸기의 반증 사실 줄은 남긴다(계산한 사실 — 일반 문구는 예약이 있으므로 내지 않음)
        if (lv?.kind === 'refuted') {
          fix(lv.text, lv.beat, lv.actor);
          break;
        }
      }
      // 15단계 [V3]: 래치 연결 예약이 있으면 거부 사유와 무관하게(받아들여졌는데 인사가 틀린 것도) 래치 연결 자신의 값·박을 원리로 고친다(latchRepairFix)
      // — 일반 문구 '설치 → 인사 래치 … 연결'은 래치 연결 예약이 아예 없을 때만
      const rp = planned ? latchRepairFix(level, ctx, planned, bad, budget) : null;
      if (rp?.kind === 'refuted' && rp.pair && !latchPair) latchPair = rp.pair;
      if (rp?.kind === 'ok') {
        // 부작용 꼬리(편집 첫 박의 다른 배우 행동부터 — 목표 = 그 래치 연결) · 목표가 인사라 인사 꼬리 없음 · 앞 항목으로 올리지 않음(N1 a 와 같음)
        const b0 = Math.min(...rp.edit.drop.map((d) => d.beat), ...rp.edit.put.map((x) => x.beat));
        fix(`${rp.text}${tl.side({}, rp.edit, b0 - 1, undefined, false)}`, rp.beat, rp.actor, { computed: true, safe: false });
        break;
      }
      if (rp) {
        fix(rp.text, rp.beat, rp.actor);
        break;
      }
      if (planned && !bad) {
        // 15단계 [V3]: 래치가 인사 규칙 값으로 받아들여졌는데 인사가 틀림 — 래치 값은 원인이 아님(규칙). 계산하지 않은 래치 명령 대신 머리 창 확인 안내(처방 아님)
        const bw = level.bow;
        fix(`${planned.beat}박 ${latchTool?.name ?? '래치'} 연결은 인사 규칙 값으로 받아들여짐 — ${bw ? `${bw.windowStart}~${bw.windowEnd}박 ` : ''}머리 창 그림자를 가리는 장치·배우를 확인`, f.beat, null);
        break;
      }
      // 11단계 [K5]: 래치 연결 예약이 없는데 인사 장치(머리 경첩)에 계획의 다른 연결이 신호를 걸었으면 그 연결을 짚는다(어느 빈 박에 래치를 넣어도 거부되므로)
      const st = !planned ? latchStealFix(level, ctx, budget) : null;
      if (st) {
        // 12단계 [L1·L6]: 래치로 바꾼 편집의 부작용 꼬리(목표 = 그 래치 연결 — 그 박의 다른 배우 행동부터)
        // 13단계 [M4]: 목표가 인사(래치 연결)인 처방 — 인사 꼬리 없음(bow = false)
        fix(`${st.text}${st.edit ? tl.side({}, st.edit, st.beat - 1, undefined, false) : ''}`, st.beat, st.actor, { computed: st.computed, safe: false });
        break;
      }
      fix(
        `${owner ? josa(owner.name, '이/가') + ' ' : ''}퇴장 전 빈 박에 ‘설치 → ${latchTool?.name ?? '래치'}’를 커튼콜 큐·머리 경첩에 연결`,
        planned?.beat ?? null,
        owner?.id ?? null,
      );
      break;
    }
  }
  if (f.reason === 'MISSED_BUS' || f.reason === 'SUSPICION' || f.reason === 'POST_EXIT_CUE') {
    // G6: 주 실패 줄(원인 줄들) 뒤 — 첫 고칠 것 앞에 넣는다(표시 순서: 첫 고칠 것 → 원인들 → 나머지 고칠 것). 예산은 주 실패 원인·처방 뒤에 남은 것만
    const more = otherRoleItems(level, ctx, f.beat, mainRole, mainCulprit, blameOpts, explained, { ...(otherPrefix ? { prefix: otherPrefix } : {}), covered }, tl, pairTargets);
    if (more.length) {
      const i = lines.findIndex((l) => l.kind === 'fix');
      const at = i < 0 ? lines.length : i;
      lines.splice(at, 0, ...more.map((x) => x.line));
      for (const x of more) spoke.add(x.roleId);
      return {
        lines,
        spoke: [...spoke],
        other: more.map((x, k) => ({ index: at + k, roleId: x.roleId, pointed: x.pointed })),
        ...fixInfo(lines, metaOf),
        otherCands: more.flatMap((x) => (x.promo ? [x.promo] : [])),
        pairTargets,
        latchTarget,
        latchPair,
      };
    }
  }
  return { lines, spoke: [...spoke], other: [], ...fixInfo(lines, metaOf), otherCands: [], pairTargets, latchTarget, latchPair };
}

/** 12단계 [L4]·13단계 [M1]: 항목의 계산된 처방 여부와 앞 항목으로 올릴 수 있는 계산 처방 줄 후보(그 항목 lines 안 번호 — 확인된 것·확인이 끊긴 것, 줄 순) */
function fixInfo(lines: readonly DiagLine[], metaOf: ReadonlyMap<DiagLine, FixMeta>): Pick<CoreOut, 'computedFix' | 'refutedFix' | 'cands'> {
  // 13단계 [M7]: 이 항목의 실패를 고치지 못함이 계산된 처방(refutes)은 '계산된 처방 있음'으로 치지 않고 refutedFix 로 따로
  const computedFix = lines.some((l) => l.kind === 'fix' && metaOf.get(l)?.computed && !metaOf.get(l)?.refutes);
  const refutedFix = !computedFix && lines.some((l) => l.kind === 'fix' && metaOf.get(l)?.refutes);
  const cands: CoreOut['cands'] = [];
  lines.forEach((l, i) => {
    const m = l.kind === 'fix' ? metaOf.get(l) : undefined;
    if (m?.computed && (m.safe || m.pending)) cands.push({ line: i, pending: m.safe ? null : m.pending!, remain: m.safe ? m.remain ?? null : null });
  });
  return { computedFix, refutedFix, cands };
}
