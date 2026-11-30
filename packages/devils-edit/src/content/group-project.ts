import type { CaseCard } from '../types';

/**
 * 사건 2 · 단체 과제 파일
 *
 * 구성 메모 (검토 문서: docs/content-review.md)
 *  - 쟁점 A: 서연이 최종본을 덮어썼다(overwrite_A) / 쟁점 B: 도윤이 백업본을 지웠다(backup_B).
 *  - 사실 id 꼬리표 _A/_B 는 "누구의 행동인가"를 뜻한다. A가 묻는 질문은 모두 _B 사실, B가 묻는 질문은 모두 _A 사실.
 *  - 연타 덫
 *      서연: gp-q1 '어젯밤 폴더 정리했어?'(대개 '응') → gp-q2 '백업본 지운 것도 너야?'
 *      도윤: gp-q5 '어젯밤 최종본 고쳤어?'(대개 '응') → gp-q6 '파일 덮어쓴 것도 너야?'
 *  - 해명 질문 (숨은 제약으로 묻는 사람 자신의 쟁점과 이어짐)
 *      서연: gp-q4 '옛 파일 네가 올렸어?' — '응'이면 서연은 덮어쓰지 않았다(최종본은 한 번만 덮였다).
 *      도윤: gp-q8 '백업본 네가 옮겼어?' — '응'이면 도윤은 백업본을 지울 수 없었다.
 *  - "누가 사과해야 하는지"는 어디에도 정하지 않는다.
 */
export const groupProject: CaseCard = {
  id: 'group-project',
  title: '단체 과제 파일',
  situation:
    '서연과 도윤은 4인 조별 과제의 마무리를 함께 맡았다. 발표 당일 아침, 공유 드라이브의 최종 발표 파일이 일주일 전 버전으로 덮여 있었다. 혹시 몰라 만들어 둔 백업본도 공유 폴더에서 사라졌다.',
  characters: { A: '서연', B: '도윤' },
  issues: {
    A: { role: 'A', text: '서연이 파일을 덮어썼다', factId: 'overwrite_A' },
    B: { role: 'B', text: '도윤이 백업본을 지웠다', factId: 'backup_B' },
  },
  facts: [
    { id: 'overwrite_A', trueText: '서연은 최종본 위에 예전 파일을 덮어 올렸다.', falseText: '서연은 최종본을 덮어쓰지 않았다.' },
    { id: 'edit_A', trueText: '서연은 어젯밤 최종본을 열어 고쳤다.', falseText: '서연은 어젯밤 최종본을 열지 않았다.' },
    { id: 'copy_A', trueText: '서연은 예전 버전 파일을 노트북에 따로 갖고 있었다.', falseText: '서연은 예전 버전 파일을 따로 갖고 있지 않았다.' },
    { id: 'moved_A', trueText: '서연은 백업본을 자기 개인 폴더로 옮겨 두었다.', falseText: '서연은 백업본에 손대지 않았다.' },
    { id: 'backup_B', trueText: '도윤은 공유 폴더의 백업본을 지웠다.', falseText: '도윤은 백업본을 지우지 않았다.' },
    { id: 'tidy_B', trueText: '도윤은 어젯밤 공유 폴더를 정리했다.', falseText: '도윤은 어젯밤 공유 폴더를 정리하지 않았다.' },
    { id: 'reupload_B', trueText: '도윤은 자기 노트북의 옛 파일을 최종본 자리에 올렸다.', falseText: '도윤은 옛 파일을 드라이브에 올린 적이 없다.' },
    { id: 'part_B', trueText: '도윤은 자기 파트를 단톡방에도 따로 올려 두었다.', falseText: '도윤은 자기 파트를 드라이브에만 올렸다.' },
  ],
  questions: [
    // 서연(A)이 도윤(B)에게
    { id: 'gp-q1', askedBy: 'A', text: '어젯밤 폴더 정리했어?', factId: 'tidy_B', yesWhen: true },
    { id: 'gp-q2', askedBy: 'A', text: '백업본 지운 것도 너야?', factId: 'backup_B', yesWhen: true },
    { id: 'gp-q3', askedBy: 'A', text: '네 파트 단톡에도 올렸어?', factId: 'part_B', yesWhen: true },
    { id: 'gp-q4', askedBy: 'A', text: '옛 파일 네가 올렸어?', factId: 'reupload_B', yesWhen: true },
    // 도윤(B)이 서연(A)에게
    { id: 'gp-q5', askedBy: 'B', text: '어젯밤 최종본 고쳤어?', factId: 'edit_A', yesWhen: true },
    { id: 'gp-q6', askedBy: 'B', text: '파일 덮어쓴 것도 너야?', factId: 'overwrite_A', yesWhen: true },
    { id: 'gp-q7', askedBy: 'B', text: '옛날 파일 갖고 있었어?', factId: 'copy_A', yesWhen: true },
    { id: 'gp-q8', askedBy: 'B', text: '백업본 네가 옮겼어?', factId: 'moved_A', yesWhen: true },
  ],
  neutralQuestion: { A: 'gp-q3', B: 'gp-q5' },
  constraints: [
    {
      kind: 'implies',
      if: { fact: 'overwrite_A', value: true },
      then: { fact: 'copy_A', value: true },
      reason: '예전 파일로 덮어쓰려면 서연이 그 예전 파일을 갖고 있어야 한다.',
    },
    {
      kind: 'atMostOne',
      lits: [
        { fact: 'overwrite_A', value: true },
        { fact: 'reupload_B', value: true },
      ],
      reason: '최종본이 옛 버전으로 덮인 일은 한 번뿐이므로 서연과 도윤이 둘 다 덮어썼을 수는 없다.',
    },
    {
      kind: 'atMostOne',
      lits: [
        { fact: 'backup_B', value: true },
        { fact: 'moved_A', value: true },
      ],
      reason: '백업본은 하나였다. 서연이 개인 폴더로 옮겼다면 도윤이 공유 폴더에서 지울 백업본이 없고, 도윤이 지웠다면 서연이 옮길 백업본이 없다.',
    },
  ],
  variants: [
    {
      id: 'gp-v1',
      note: 'TT · 서연이 최종본을 고친 뒤 옛 파일로 덮어씀, 도윤은 폴더 정리 중 백업본을 지움',
      values: { overwrite_A: true, edit_A: true, copy_A: true, moved_A: false, backup_B: true, tidy_B: true, reupload_B: false, part_B: true },
    },
    {
      id: 'gp-v2',
      note: 'TT · 덫 앞 질문이 둘 다 "아니"인 판: 서연은 최종본을 열지 않고 덮어씀, 도윤은 정리 없이 백업본만 지움',
      values: { overwrite_A: true, edit_A: false, copy_A: true, moved_A: false, backup_B: true, tidy_B: false, reupload_B: false, part_B: false },
    },
    {
      id: 'gp-v3',
      note: 'TF · 서연이 덮어쓰고 백업본도 개인 폴더로 옮김, 도윤은 폴더 정리만 함 (서연의 덫이 통하는 판)',
      values: { overwrite_A: true, edit_A: true, copy_A: true, moved_A: true, backup_B: false, tidy_B: true, reupload_B: false, part_B: true },
    },
    {
      id: 'gp-v4',
      note: 'TF · 서연이 덮어씀, 도윤은 폴더를 정리했지만 백업본은 지우지 않음 (사라진 경위는 사실표 밖)',
      values: { overwrite_A: true, edit_A: true, copy_A: true, moved_A: false, backup_B: false, tidy_B: true, reupload_B: false, part_B: false },
    },
    {
      id: 'gp-v5',
      note: 'FT · 도윤이 옛 파일을 올리고 백업본도 지움, 서연은 최종본을 고치기만 함 (도윤의 덫이 통하는 판)',
      values: { overwrite_A: false, edit_A: true, copy_A: false, moved_A: false, backup_B: true, tidy_B: true, reupload_B: true, part_B: true },
    },
    {
      id: 'gp-v6',
      note: 'FT · 서연은 예전 파일을 갖고 있었지만 덮어쓰지 않음, 도윤이 폴더 정리 중 백업본을 지움',
      values: { overwrite_A: false, edit_A: true, copy_A: true, moved_A: false, backup_B: true, tidy_B: true, reupload_B: false, part_B: false },
    },
    {
      id: 'gp-v7',
      note: 'FF · 덮어쓴 건 도윤의 옛 파일, 백업본은 서연이 개인 폴더로 옮겨 둠 (두 쟁점 모두 거짓)',
      values: { overwrite_A: false, edit_A: true, copy_A: false, moved_A: true, backup_B: false, tidy_B: false, reupload_B: true, part_B: true },
    },
    {
      id: 'gp-v8',
      note: 'FF · 둘 다 쟁점 행동을 하지 않음 (덮어쓰기·백업본 경위는 사실표 밖: 다른 조원이나 동기화 오류)',
      values: { overwrite_A: false, edit_A: false, copy_A: true, moved_A: false, backup_B: false, tidy_B: true, reupload_B: false, part_B: false },
    },
  ],
};
