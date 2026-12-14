# 내 생활 Android

Windows에서 Node 24, JDK 21, Android SDK 36 및 Build Tools 35.0.0을 사용한다. JAVA_HOME과 ANDROID_HOME을 설정한다. 이 작업 폴더에서는 .mobile-tools 아래의 jdk-21 폴더와 sdk를 사용할 수 있다.

1. 새 체크아웃에서 `npm ci` 후 `npm run android:setup`을 한 번 실행한다.
2. 테스트 빌드는 `npm run android:debug`를 실행한다. 웹 파일은 prepare-mobile.cjs에 명시한 파일만 포함한다. android와 www는 생성 결과이며 네이티브 변경은 mobile에서 관리한다.
3. 릴리스는 `npm run android:sync` 후 android 폴더에서 `.\gradlew.bat "-Pandroid.overridePathCheck=true" assembleRelease`를 실행한다. 루트로 돌아와 `.\mobile\sign.ps1`로 MyLife.apk를 만들고 서명을 검증한다.
4. 업데이트 시 같은 앱 ID와 서명 키를 유지하고 버전 코드를 올린다. 서명 파일은 %LOCALAPPDATA%\MyLife-Signing에 보관된다. 비밀번호는 해당 Windows 사용자에게 묶인 DPAPI로 암호화된다. PC 이전 전 원래 계정에서 키와 비밀번호를 안전하게 백업한다. 저장소에 올리지 않는다.

## 설치와 데이터

기존 웹의 설정·백업에서 JSON을 저장한다. 휴대폰에 MyLife.apk를 복사해 설치한 뒤 앱 설정·백업에서 JSON을 불러온다. 동기화 연결은 기기별로 설정한다. 원본과 복원한 내용을 비교한 뒤 편집한다. 앱을 삭제하면 로컬 기록이 사라진다.

홈 화면의 빈 곳을 길게 눌러 위젯에서 내 생활 캘린더(4×2)를 추가한다. 기존 위젯이 큰 상태로 남아 있으면 크기를 조절하거나 위젯만 제거한 뒤 다시 추가한다.

왼쪽은 이번 달 달력이다. 오늘은 진한 초록색이고 일정이 있는 날은 연보라색, 모두 완료한 날은 연녹색이다. 오른쪽에는 일요일부터 토요일까지의 일정 제목과 시작 시간이 최대 4건 표시된다. 넘치면 진행 중이거나 예정된 미완료 일정을 우선하고 남은 건수를 +숫자로 표시한다. 기간 일정은 한 번만 나온다. 날짜나 일정을 누르면 해당 날짜가 열린다.

업데이트 후 앱을 한 번 열어 위젯에 제목과 시간을 반영한다. 홈 화면에 일정 제목이 노출되며 메모는 위젯에 전달하지 않는다. 앱이 닫힌 동안 위젯은 구글시트를 직접 조회하지 않는다. 웹 배포 후 APK는 별도 빌드와 설치가 필요하다.
