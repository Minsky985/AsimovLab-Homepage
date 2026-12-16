# 개인 블로그 (GitHub Pages)

빌드 과정이 없는 정적 블로그입니다.

## 배포
1. GitHub에서 Public 저장소를 만듭니다. (`사용자명.github.io`로 만들면 주소가 가장 짧습니다)
2. 압축을 푼 폴더 **안의** 파일 전체를 저장소 최상위에 올립니다.
   - 숨김 파일 `.nojekyll`이 반드시 있어야 합니다. 웹 업로드에서 빠졌다면 Add file → Create new file 로 빈 `.nojekyll`을 만드세요.
3. Settings → Pages → Source: **Deploy from a branch**, `main` / `/ (root)` 저장.

## 관리자 설정 (최초 1회)
1. GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token
   - Repository access: **Only select repositories** → 블로그 저장소만
   - Permissions → Repository → **Contents: Read and write**
   - 만료일 지정
2. 블로그 주소 뒤에 `/admin.html`을 열고 토큰, 관리자 ID, 비밀번호를 입력합니다.

## 보안
- 이 로그인은 서버 인증이 아닙니다. ID/PW는 GitHub 토큰의 암호를 푸는 열쇠입니다. 저장소를 바꿀 수 있는 것은 토큰을 가진 사람뿐입니다.
- 기본값은 암호화된 토큰을 **해당 브라우저에만** 저장합니다.
- "다른 기기에서도 로그인"을 켜면 `data/auth.json`이 공개됩니다. 긴 고유 비밀번호를 쓰고, 유출이 의심되면 GitHub에서 토큰을 폐기하세요. (파일을 지워도 커밋 이력에는 남습니다)
- 발행한 글, 이미지, 삭제한 글의 이력은 공개 저장소에 남습니다. 회사 기밀은 올리지 마세요.
- 공용 PC에서는 사용 후 브라우저 데이터를 삭제하세요.

## 토큰 만료·비밀번호 변경
로그인 화면의 "설정 다시 하기"를 누릅니다. `data/auth.json`을 올렸다면 새 설정에서 "다른 기기에서도 로그인"을 다시 켜거나 파일을 삭제하세요.

## 구조
| 파일 | 내용 |
|---|---|
| `data/site.json` | 블로그 이름, 소개, 디렉토리 |
| `data/posts.json` | 글 목록 |
| `posts/*.md` | 글 본문 |
| `assets/style.css` | 디자인 (색상은 상단 `:root`) |

## 글꼴·라이브러리
라틴 문자는 Helvetica 계열, 한글은 Pretendard(SIL OFL 1.1). marked(MIT), DOMPurify(Apache-2.0 / MPL-2.0).
