# Relay 프로젝트 읽기 전용 연결

이 연결은 Firebase Functions에서 실행됩니다. 기존 Vercel 배포, Firestore 보안 규칙,
팀 멤버 권한, 기존 Firebase 스케줄러를 건드리지 않습니다. Google이 발급하는
함수 런타임 인증을 사용하므로 서비스 계정 JSON을 내려받거나 공유할 필요가 없습니다.

## 운영자가 배포하기

1. Firebase 콘솔의 Firestore `projects`에서 승인할 워크스페이스의 문서 ID를 확인합니다.
   Relay 초대 코드나 Firebase 프로젝트 ID와 다릅니다.
2. 승인한 문서 ID를 로컬 `firebase-reader/.env.<Firebase project ID>`의
   `RELAY_READER_PROJECT_ID`에 설정합니다. 실제 문서 ID를 공개 저장소에 커밋하지 않습니다.
3. 배포 권한이 있는 Google 계정으로 Firebase CLI에 로그인하고, **해당 Firebase 프로젝트**의
   Secret Manager에 소문자 64자리의 무작위 32바이트 키를 저장합니다.
   아래 명령의 대화형 입력에만 넣고, 채팅이나 CLI 명령 인수에 키를 쓰지 않습니다.

   ```shell
   firebase --project <Firebase-project-ID> functions:secrets:set RELAY_READER_ACCESS_KEY
   firebase --project <Firebase-project-ID> --config firebase.reader.json deploy --only functions:workspace-reader
   ```

4. 배포가 출력한 서울 리전 `cloudfunctions.net/workspaceReader` 주소를 사용합니다.
   로그아웃 상태에서 대화가 보이지 않는지 확인한 뒤 승인된 창으로 들어가 키를 입력합니다.
   기본 동작은 읽기 전용이며 대화 전송, 읽음 처리, 첨부파일 조회는 하지 않습니다.

## 범위와 철회

- 서버가 승인한 단일 워크스페이스에만 Firestore 읽기 쿼리를 보냅니다.
  최근 14일의 최신 메시지 최대 60개 및 메시지당 최신 답글 10개만 표시합니다.
  첨부 메타데이터와 URL은 표시하지 않습니다. 대화 본문에 직접 적힌 개인정보까지
  자동 비식별화하는 기능은 아닙니다.
- 일반 인증이 없는 GET은 로그인 화면만 표시하고, 잘못된 키는 401을 반환합니다.
  클라이언트가 보낸 프로젝트 선택 값은 권한에 영향을 주지 않습니다.
  함수가 허용한 호스트 이외에는 404를 반환합니다.
- 브라우저 세션은 7일 후 만료됩니다. 키를 교체한 뒤 해당 함수만 재배포하면
  새 버전에서 이전 세션이 무효화됩니다. 사용하지 않을 경우 함수만 내립니다.
- 로컬 테스트: `node --test tests/workspace-reader.test.js`.
