# 12/12 IR 피칭데이 현장 대응 안내

Claude Code가 이 파일을 먼저 읽고 고치도록 만든 안내입니다.

## 주소

1. 참석자 투자: https://e-mba.io/invest (QR: /invest/qr.svg, e-mba.io 맨 아래에도 링크)
2. 진행(관리자) 화면: https://e-mba.io/invest/admin (bob@khu.ac.kr 이메일 인증 로그인)
3. 럭키드로우 추첨 화면: https://e-mba.io/lucky (로그인 없음, 노트북 → HDMI)
4. 체험(저장 안 됨): https://e-mba.io/invest?demo=1

## 파일 지도

1. api/event.js: 서버 전체(투자 접수, 집계, 상태, 추첨번호 목록 op=pool, 기기 1대 1명 제한)
   - 팀 목록 기본값: DEFAULT_TEAMS, 발표 순서: PITCH_ORDER
   - 시상: AWARDS, 관리자 화면 경품: PRIZES
2. invest/app.js: 참석자 휴대폰 화면(입장, 투자, 응원 메시지, 추첨번호)
3. invest/admin.js, invest/admin.html: 진행 화면(투자 시작·마감·결과 공개)
4. invest/lucky.html, invest/lucky.js: 럭키드로우 추첨 화면(별 애니메이션, 번호 공개)
   - 경품 순서: lucky.js의 prizeAt()
   - 뽑힌 번호는 그 노트북 브라우저(localStorage emba_lucky_v1)에만 저장됨
5. invest/style.css: 휴대폰·진행 화면 공통 디자인
6. dept/index.html, dept/app.js: e-mba.io 본문(IR 발표팀 목록 IRTEAMS, 맨 아래 투자 참여 QR)
7. vercel.json: 주소 연결(/lucky → /invest/lucky)

## 자주 생길 문제와 처리

1. 휴대폰에서 "이 휴대폰으로는 이미 다른 분이 참여했습니다"
   - 한 휴대폰에서 두 사람이 참여하려는 경우입니다. 본인 휴대폰으로 접속하게 안내합니다.
2. 명단에 없다고 나옴
   - 진행 화면 → 설정 → 참석자 명단에 「이름, 전화번호」 줄을 추가하고 저장합니다(행사 중에도 가능).
3. 추첨 화면에 참여 인원이 0명
   - 인터넷 연결을 확인합니다. 투자를 마친 사람만 추첨 대상입니다.
4. 추첨을 처음부터 다시
   - 추첨 화면 아래 「초기화」를 두 번 누릅니다(이 노트북의 추첨 기록만 지워짐, 투자 기록은 그대로).
5. 당첨자가 자리에 없음
   - 번호가 나온 뒤 「불참 · 같은 경품 다시 뽑기」를 누르고 「추첨 시작」을 다시 누릅니다.
6. 리허설 기록 지우기
   - 진행 화면 → 설정 → 초기화 칸에 「초기화」 입력 → 모든 기록 지우기(투자·추첨번호·기기 기록 삭제).

## 고치는 방법

1. 저장소: https://github.com/bobkim79/emba-conference (main에 푸시하면 Vercel이 1~2분 안에 자동 배포)
2. 푸시 전 반드시 확인: `git remote get-url origin`이 위 주소인지.
3. 문법 확인: `node --check api/event.js invest/app.js invest/admin.js invest/lucky.js`
4. 급할 때 되돌리기: Vercel 대시보드 → emba-conference 프로젝트 → Deployments → 정상이던 배포의 「…」 → Promote to Production(또는 Instant Rollback).
