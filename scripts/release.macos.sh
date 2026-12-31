#!/usr/bin/env bash
# dsh-session-cleaner macOS 发版脚本。
# 与 scripts/release.ps1 对齐：校验版本号 → 打包 zip → 同步 profile → git 提交/标签/推送
# → 更新仓库 About → 创建 Release 并上传 zip。
#
# 依赖：bash、node、git、zip、shasum、curl、rsync（--skip-sync 时不需要 rsync）。
# git 推送使用现有 remote（SSH 即可）。About / Release 需要已登录的 gh，或
# GH_TOKEN / GITHUB_TOKEN，或 macOS Keychain 中保存的 GitHub HTTPS 凭据。
# 修改发行说明时，请同步 scripts/release.ps1 中的「本次更新」和「兼容口径」两段。

set -Eeuo pipefail

usage() {
  cat <<'EOF'
用法: bash scripts/release.macos.sh [选项]

  --dry-run        校验版本并生成 zip；跳过 profile 同步、git 提交/推送和 GitHub API
  --skip-git       跳过 git 提交、标签和推送
  --skip-sync      跳过同步到 DSH profile 的两处目录
  --skip-about     跳过更新仓库 About
  --skip-release   跳过创建 Release 和上传 zip
  --proxy URL      GitHub API 使用的 HTTP(S) 代理；默认直连（遵循 curl 的环境代理）
  --dsh-home DIR   DSH 主目录，默认 ${DSH_HOME:-$HOME/.dsh}
  -h, --help       显示本帮助

Git 推送使用现有 remote（SSH 即可）。更新 About 和创建 Release 需要已登录的 gh，
或 GH_TOKEN / GITHUB_TOKEN；脚本也会尝试 macOS Keychain 中已保存的 GitHub HTTPS 凭据。
EOF
}

DRY_RUN=0
SKIP_GIT=0
SKIP_SYNC=0
SKIP_ABOUT=0
SKIP_RELEASE=0
PROXY=""
DSH_HOME_DIR="${DSH_HOME:-$HOME/.dsh}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --skip-git) SKIP_GIT=1 ;;
    --skip-sync) SKIP_SYNC=1 ;;
    --skip-about) SKIP_ABOUT=1 ;;
    --skip-release) SKIP_RELEASE=1 ;;
    --proxy)
      shift
      [[ $# -gt 0 ]] || { printf '错误: --proxy 需要参数\n' >&2; exit 2; }
      PROXY="$1"
      ;;
    --dsh-home)
      shift
      [[ $# -gt 0 ]] || { printf '错误: --dsh-home 需要参数\n' >&2; exit 2; }
      DSH_HOME_DIR="$1"
      ;;
    -h|--help) usage; exit 0 ;;
    *) printf '未知参数: %s\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

REPO_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$REPO_ROOT"

step() { printf '\n==> %s\n' "$*"; }
ok() { printf '    [OK] %s\n' "$*"; }
skip() { printf '    [跳过] %s\n' "$*"; }
warn() { printf '    [!] %s\n' "$*" >&2; }
plan() { printf '    [将执行] %s\n' "$*"; }
die() { printf '错误: %s\n' "$*" >&2; exit 1; }

for c in node git zip shasum curl; do
  command -v "$c" >/dev/null 2>&1 || die "缺少命令: $c"
done
if [[ $SKIP_SYNC -eq 0 ]]; then
  command -v rsync >/dev/null 2>&1 || die '缺少命令: rsync（或用 --skip-sync）'
fi

json_field() {
  node -e 'const fs=require("fs"); const p=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); const v=p[process.argv[2]]; process.stdout.write(v === undefined || v === null ? "" : String(v))' "$1" "$2"
}

response_message() {
  node -e 'try { const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); process.stdout.write(j.message || j.error || "") } catch (_) {}' "$1" 2>/dev/null || true
}

api_curl() {
  local method="$1" url="$2" out="$3" data="${4:-}"
  local -a args
  args=(-sS -o "$out" -w '%{http_code}' -X "$method"
    -H 'User-Agent: dsh-release'
    -H "Authorization: Bearer $token"
    -H 'Accept: application/vnd.github+json')
  if [[ -n "$PROXY" ]]; then args+=(--proxy "$PROXY"); fi
  if [[ -n "$data" ]]; then
    args+=(-H 'Content-Type: application/json; charset=utf-8' --data-binary "@$data")
  fi
  curl "${args[@]}" "$url"
}

upload_curl() {
  local url="$1" out="$2"
  local -a args
  args=(-sS -o "$out" -w '%{http_code}' -X POST
    -H 'User-Agent: dsh-release'
    -H "Authorization: Bearer $token"
    -H 'Accept: application/vnd.github+json'
    -H 'Content-Type: application/zip'
    --data-binary "@$zip_path")
  if [[ -n "$PROXY" ]]; then args+=(--proxy "$PROXY"); fi
  curl "${args[@]}" "$url"
}

# ── 1. 读取并校验版本号 ────────────────────────────────────────────────
step '1/8 校验版本号'
pkg_version=$(json_field "$REPO_ROOT/package.json" version)
[[ "$pkg_version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "package.json 的 version 不是 x.y.z 形式: '$pkg_version'"
tag="v$pkg_version"
ok "package.json version = $pkg_version  (标签 $tag)"

build_version=$(sed -n 's/.*buildId = "dsh-session-cleaner v\([^"]*\)".*/\1/p' "$REPO_ROOT/lib/index.js" | head -n 1)
[[ -n "$build_version" ]] || die 'lib/index.js 里找不到 buildId = "dsh-session-cleaner vX.Y.Z"'
if [[ "$build_version" != "$pkg_version" ]]; then
  die "版本号不一致：package.json=${pkg_version}，lib/index.js buildId=v${build_version}。请先把两处改成同一个版本号。"
fi
ok "lib/index.js buildId = v${build_version}（与 package.json 一致）"

WORKDIR=$(mktemp -d "${TMPDIR:-/tmp}/scl-release-stage-$pkg_version.XXXXXX")
trap 'rm -rf "$WORKDIR"' EXIT
STAGE="$WORKDIR/stage"
STAGE_ROOT="$STAGE/dsh-session-cleaner"

# ── 2. 打包 zip ───────────────────────────────────────────────────────
step '2/8 打包发行 zip'
zip_name="dsh-session-cleaner-$pkg_version.zip"
zip_path="$REPO_ROOT/$zip_name"
mkdir -p "$STAGE_ROOT/lib"
for f in package.json README.md README.en.md LICENSE cordis.patch.yml; do
  cp "$REPO_ROOT/$f" "$STAGE_ROOT/$f"
done
cp -R "$REPO_ROOT/lib/." "$STAGE_ROOT/lib/"
cp "$REPO_ROOT/icon.svg" "$STAGE_ROOT/icon.svg"
cp "$REPO_ROOT/screenshots.json" "$STAGE_ROOT/screenshots.json"
cp -R "$REPO_ROOT/locale" "$STAGE_ROOT/locale"
cp -R "$REPO_ROOT/assets" "$STAGE_ROOT/assets"
find "$STAGE_ROOT" -name '.DS_Store' -delete
for f in lib/client.js lib/index.js lib/host-compat.js lib/deletion-lock.js locale/zh.json locale/en.json locale/detail.zh.md locale/detail.en.md icon.svg; do
  [[ -f "$STAGE_ROOT/$f" ]] || die "发行包缺少运行文件: $f"
done
rm -f "$zip_path"
(cd "$STAGE" && zip -r -X -q -9 "$zip_path" dsh-session-cleaner)
sha=$(shasum -a 256 "$zip_path" | awk '{print $1}')
size_kb=$(node -e 'const s=require("fs").statSync(process.argv[1]).size; process.stdout.write((s / 1024).toFixed(1))' "$zip_path")
ok "$zip_name  ${size_kb} KB"
ok "SHA256 = $sha"
if [[ $DRY_RUN -eq 1 ]]; then
  plan '干跑：zip 已生成；profile 同步、git 与 GitHub API 步骤只显示计划'
fi

# ── 3. 同步到 DSH 的两处安装目录 ───────────────────────────────────────
step '3/8 同步到 DSH 安装目录'
if [[ $SKIP_SYNC -eq 1 ]]; then
  skip '按参数要求跳过'
else
  targets=(
    "$DSH_HOME_DIR/profiles/desktop/local/dsh-session-cleaner"
    "$DSH_HOME_DIR/profiles/desktop/node_modules/dsh-session-cleaner"
  )
  for t in "${targets[@]}"; do
    if [[ ! -d "$t" ]]; then
      warn "不存在（跳过）: $t"
      continue
    fi
    if [[ $DRY_RUN -eq 1 ]]; then
      plan "覆盖 $t 下的 lib、locale、assets、package.json、README、icon.svg 等发布文件"
      continue
    fi
    mkdir -p "$t/lib"
    cp -R "$REPO_ROOT/lib/." "$t/lib/"
    mkdir -p "$t/locale" "$t/assets"
    cp -R "$REPO_ROOT/locale/." "$t/locale/"
    cp -R "$REPO_ROOT/assets/." "$t/assets/"
    for f in package.json cordis.patch.yml icon.svg LICENSE README.md README.en.md screenshots.json; do
      cp -f "$REPO_ROOT/$f" "$t/$f"
    done
    installed=$(json_field "$t/package.json" version)
    ok "$t  ->  $installed"
  done
fi

# ── 4. git 提交、打标签、推送 ──────────────────────────────────────────
step '4/8 git 提交 / 标签 / 推送'
if [[ $SKIP_GIT -eq 1 ]]; then
  skip '按参数要求跳过'
else
  branch=$(git symbolic-ref --short HEAD 2>/dev/null || true)
  [[ "$branch" == "main" ]] || die "当前分支不是 main（${branch}）；请在 main 上发版"
  if [[ -n "$(git status --porcelain)" ]]; then
    if [[ $DRY_RUN -eq 1 ]]; then
      plan '提交当前改动并推送 main'
    else
      git add -A
      git commit -m "release: $tag" >/dev/null
      ok "已提交: release: $tag"
    fi
  else
    ok '没有待提交改动'
  fi

  # 即使工作区干净也要推送，这样“已提交但未推送”的本地提交不会漏掉。
  if [[ $DRY_RUN -eq 1 ]]; then
    plan '推送 main'
  else
    git push origin main
    ok 'main 已推送'
  fi

  if git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then
    tag_commit=$(git rev-list -n 1 "$tag")
    head_commit=$(git rev-parse HEAD)
    [[ "$tag_commit" == "$head_commit" ]] || die "标签 $tag 已存在，但指向 ${tag_commit}，而不是当前 HEAD $head_commit"
    ok "标签 $tag 已存在（指向当前 HEAD）"
  else
    if [[ $DRY_RUN -eq 1 ]]; then
      plan "创建标签 $tag"
    else
      git tag -a "$tag" -m "dsh-session-cleaner $tag"
      ok "标签 $tag 已创建"
    fi
  fi

  if [[ $DRY_RUN -eq 1 ]]; then
    plan "推送标签 $tag"
  else
    if git ls-remote --exit-code --tags origin "refs/tags/$tag" >/dev/null 2>&1; then
      ok "标签 $tag 已在远端"
    else
      git push origin "$tag"
      ok "标签 $tag 已推送"
    fi
  fi
fi

# ── 5. 准备 GitHub 鉴权 ────────────────────────────────────────────────
need_api=0
if [[ $SKIP_ABOUT -eq 0 || $SKIP_RELEASE -eq 0 ]]; then need_api=1; fi
use_gh=0
token=""
auth_state="none"

step '5/8 准备 GitHub 鉴权'
if [[ $need_api -eq 0 ]]; then
  skip 'About 与 Release 均跳过，无需 GitHub API 鉴权'
else
  if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
    use_gh=1
    auth_state="gh"
    ok '检测到已登录的 GitHub CLI，用 gh 调用 API'
  else
    token="${GH_TOKEN:-${GITHUB_TOKEN:-}}"
    if [[ -z "$token" && $DRY_RUN -eq 0 ]]; then
      token=$(printf 'protocol=https\nhost=github.com\n\n' | git credential-osxkeychain get 2>/dev/null | sed -n 's/^password=//p' || true)
    fi
    if [[ -n "$token" ]]; then
      auth_state="token"
      ok '令牌已就绪（来自环境变量或 macOS Keychain）'
    else
      warn '没拿到令牌：将跳过 About 与 Release，只保留本地 zip 并提示手工操作'
      if [[ $DRY_RUN -eq 1 ]]; then
        warn '（干跑不读取 macOS Keychain；正式运行时会尝试）'
      fi
    fi
  fi
fi

api_base="${GITHUB_API_URL:-https://api.github.com}"
remote_url=$(git remote get-url origin 2>/dev/null || true)
repo_slug=$(printf '%s\n' "$remote_url" | sed -nE 's#.*github\.com[:/]([^/]+)/([^/.]+)(\.git)?$#\1/\2#p')
if [[ -z "$repo_slug" ]]; then
  repo_slug='jackxiao17/dsh-session-cleaner'
fi
ok "目标仓库: $repo_slug"

# ── 6. 更新仓库 About ──────────────────────────────────────────────────
step '6/8 更新 GitHub 仓库 About'
about=$(json_field "$REPO_ROOT/package.json" about)
if [[ -z "$about" ]]; then
  about=$(json_field "$REPO_ROOT/package.json" description)
  warn 'package.json 没有 about 字段，回退用 description'
fi
about_len=$(node -e 'process.stdout.write(String([...process.argv[1]].length))' "$about")
about_state='未更新'

if [[ $SKIP_ABOUT -eq 1 ]]; then
  skip '按参数要求跳过'
  about_state='已跳过（--skip-about）'
elif [[ -z "$about" ]]; then
  warn 'About 与 description 都为空，跳过更新'
  about_state='未更新（无文本）'
else
  [[ "$about_len" -le 350 ]] || die "About 超过 GitHub 的 350 字符限制：$about_len 字符"
  if [[ "$about" == *$'\n'* || "$about" == *$'\r'* ]]; then die 'About 不能包含换行'; fi
  if [[ $DRY_RUN -eq 1 ]]; then
    plan "把仓库 About 更新为（$about_len 字符）：$about"
    about_state='将更新'
  elif [[ "$auth_state" == "none" ]]; then
    warn '无令牌，跳过 About 更新；请手工把仓库 About 改成：'
    printf '      %s\n' "$about"
    about_state='未更新（无令牌）'
  else
    if [[ $use_gh -eq 1 ]]; then
      gh api --method PATCH "repos/$repo_slug" -f "description=$about" >/dev/null
    else
      about_payload="$WORKDIR/about.json"
      node -e 'process.stdout.write(JSON.stringify({description: process.argv[1]}))' "$about" > "$about_payload"
      code=$(api_curl PATCH "$api_base/repos/$repo_slug" "$WORKDIR/about-resp.json" "$about_payload")
      if [[ "$code" != "200" ]]; then
        msg=$(response_message "$WORKDIR/about-resp.json")
        die "更新 About 失败（HTTP ${code}）: $msg"
      fi
    fi
    ok "About 已更新（$about_len 字符）: https://github.com/$repo_slug"
    about_state='已更新'
  fi
fi

# ── 7. 创建 Release 并上传 zip ─────────────────────────────────────────
step '7/8 创建 Release 并上传 zip'
asset_url="https://github.com/$repo_slug/releases/download/$tag/$zip_name"
release_state='未创建'

write_release_notes() {
  local notes="$1"
  cat > "$notes" <<EOF
## dsh-session-cleaner $tag

### 安装
下载下方 \`$zip_name\` 解压得到 \`dsh-session-cleaner/\` 文件夹，按 README「安装」小节放入 \`~/.dsh/profiles/desktop/local/\` 并在 profile 的 \`package.json\` 里登记后重启 DSH。
已装用户直接覆盖两处插件目录即可（详见 README「开发与同步」）。

### 本次更新
- 接入 DSH 0.4 官方 \`contextMenus\`、Theme token 与 \`sessionPersistence.reserveDeletion()\` 删除锁；活动会话先做无副作用预检并保留强制删除确认，确认后通过官方 \`AgentHandle.dispose()\` 关闭再搬移；句柄捕获在进程级 WeakMap 中按 \`AgentRegistry\` 共享，DSH HMR 或插件重载后仍可使用。
- 完善回收站体验：垃圾桶入口、默认不抢搜索框焦点、搜索区/筛选区分组不拆行、固定宽度下拉与长路径中间省略、“你 / 助手”标签、焦点陷阱/Escape/焦点归还，以及结构化 HTTP 409 的 \`forceAvailable\` 传递。
- 修复启动对账回滚顺序与失败快照保留、\`origin: side\` 子会话级联、归档会话任务恢复、原工作区缺失的降级恢复、pending 空白会话提示、批量恢复失败汇总和详情请求竞态。
详见 README「更新记录」。

### 兼容口径
当前验证基线为 DSH \`0.4.0-rc.2\`（本机正在运行并逐项复核的宿主版本）；\`engines.dsh\` 仅声明下限 \`>=0.4.0-rc.2\`，不设上限。低于下限的 DSH 0.2/0.3 请继续使用 0.8.8；更高版本上按 fail-closed 设计，最坏是功能降级或拒绝操作，不会产生误删。

### 校验
\`\`SHA256($zip_name) = $sha\`\`
EOF
}

if [[ $SKIP_RELEASE -eq 1 ]]; then
  skip '按参数要求跳过'
  release_state='已跳过（--skip-release）'
elif [[ "$auth_state" == "none" ]]; then
  warn '无令牌，跳过。可手工在 GitHub 上以标签建 Release 并上传下列文件：'
  printf '      %s\n' "$zip_path"
  release_state='未创建（无令牌）'
elif [[ $DRY_RUN -eq 1 ]]; then
  plan "创建 Release ${tag}（标题 dsh-session-cleaner ${tag}）并上传 $zip_name"
  release_state='将创建'
else
  notes_path="$WORKDIR/release-notes.md"
  if [[ $use_gh -eq 1 ]]; then
    if gh release view "$tag" --json url -q .url >/dev/null 2>&1; then
      warn "Release $tag 已存在（见仓库 Releases）"
      release_state='已存在'
    else
      write_release_notes "$notes_path"
      gh release create "$tag" --title "dsh-session-cleaner $tag" --notes-file "$notes_path" "$zip_path" >/dev/null
      ok "Release $tag 已创建并上传"
      release_state='已创建'
    fi
  else
    code=$(api_curl GET "$api_base/repos/$repo_slug/releases/tags/$tag" "$WORKDIR/release-exists.json")
    if [[ "$code" == "200" ]]; then
      warn "Release $tag 已存在（见仓库 Releases）"
      release_state='已存在'
    elif [[ "$code" == "404" ]]; then
      write_release_notes "$notes_path"
      release_payload="$WORKDIR/release.json"
      TAG="$tag" NAME="dsh-session-cleaner $tag" BODY_FILE="$notes_path" node -e 'const fs=require("fs"); process.stdout.write(JSON.stringify({tag_name: process.env.TAG, name: process.env.NAME, body: fs.readFileSync(process.env.BODY_FILE,"utf8"), draft: false, prerelease: false}))' > "$release_payload"
      code=$(api_curl POST "$api_base/repos/$repo_slug/releases" "$WORKDIR/release-resp.json" "$release_payload")
      if [[ "$code" != "201" ]]; then
        msg=$(response_message "$WORKDIR/release-resp.json")
        die "创建 Release 失败（HTTP ${code}）: $msg"
      fi
      release_url=$(node -e 'const fs=require("fs"); const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); process.stdout.write(j.html_url || "")' "$WORKDIR/release-resp.json")
      upload_url=$(node -e 'const fs=require("fs"); const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); process.stdout.write(String(j.upload_url || "").replace(/\{[^}]*\}$/, ""))' "$WORKDIR/release-resp.json")
      [[ -n "$upload_url" ]] || die 'GitHub 返回的 Release 响应缺少 upload_url'
      code=$(upload_curl "$upload_url?name=$zip_name" "$WORKDIR/upload-resp.json")
      if [[ "$code" != "201" ]]; then
        msg=$(response_message "$WORKDIR/upload-resp.json")
        die "上传 zip 失败（HTTP ${code}）: $msg"
      fi
      release_state='已创建'
      ok "Release 已创建: $release_url"
      ok "附件已上传: $zip_name"
    else
      msg=$(response_message "$WORKDIR/release-exists.json")
      die "检查 Release 失败（HTTP ${code}）: $msg"
    fi
  fi
fi

# ── 8. 结果汇总 ────────────────────────────────────────────────────────
step '8/8 汇总'
printf '    版本      : %s\n' "$pkg_version"
printf '    标签      : %s\n' "$tag"
printf '    发行包    : %s\n' "$zip_path"
printf '    SHA256    : %s\n' "$sha"
printf '    下载直链  : %s\n' "$asset_url"
printf '    Release   : https://github.com/%s/releases/tag/%s\n' "$repo_slug" "$tag"
printf '    About     : %s\n' "$about_state"
printf '    Release状态: %s\n' "$release_state"
