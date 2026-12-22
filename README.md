# TFT-measurement

- 사이트: https://tft-measurement.vercel.app
- 배포: `main` 브랜치에 푸시하면 Vercel이 자동으로 배포합니다.

## 잡트랙(JobTrack) — `jobtrack/`

취업 지원현황 트래커. PRD v2.0의 1·2단계(F-01~F-08)를 `jobtrack/index.html` 파일 하나로 구현했습니다. 루트의 TFT 측정 리포터와는 별개입니다.

- 사이트: `main`에 병합하면 https://tft-measurement.vercel.app/jobtrack/ 에서 열립니다.
- 저장: 브라우저 localStorage(`jobtrack.data`). 서버와 로그인은 없습니다.
- AI 공고 분석: 사용자가 자기 Claude API 키를 넣어 씁니다. 모델·하루 횟수(20회)·제한 시간은 코드의 `AI` 상수에서 바꿉니다.
- 자동 점검(PRD 부록 A): `node jobtrack/checklist.test.cjs` (Playwright 필요)

### 직접 확인하는 순서

1. **입력**: [지원 회사 등록] → 마감일을 내일로 저장 → 빨간색 `D-1`과 "저장했어요"가 보인다.
2. **새로고침**: 내용과 마지막에 고른 탭이 그대로 남아 있다.
3. **수정**: 카드를 눌러 상태를 바꾸고 저장 → 탭 건수가 바로 바뀐다.
4. **삭제**: 카드 → [삭제] → 확인 → 5초 안에 [되돌리기] → 원래 자리로 돌아온다.
5. **백업**: 설정 → JSON 저장 → 모든 데이터 삭제 → 파일 가져오기 → 복원된다.
