<#
.SYNOPSIS
    dsh-session-cleaner 发版脚本：校验版本号 → 打包 zip → 提交打标签 → 推送 → 更新仓库 About → 建 Release 并上传 zip。

.DESCRIPTION
    维护者工具，不属于插件运行时（不出现在 package.json 的 files 列表里，不会被装进发行包）。
    版本号以 package.json 的 version 为唯一来源，脚本会校验 lib/index.js 的 buildId 是否一致。
    About 文本以 package.json 的 about 字段为准（缺失时回退 description），
    发版前记得随「已验证的 DSH 版本」一起改。

    鉴权与代理：
      - 优先用 GitHub CLI（已登录则直接使用）；
      - 否则从 Windows 凭据管理器取 git:https://github.com 的令牌，
        或由环境变量 GH_TOKEN / 参数 -Token 提供（令牌只放进程环境变量，不写日志、不进命令行历史）；
      - 代理默认 http://127.0.0.1:7890，可用 -Proxy '' 关闭。

.EXAMPLE
    # 先干跑一遍，只打印将要执行的动作，不改任何东西
    pwsh -NoProfile -File scripts/release.ps1 -DryRun

.EXAMPLE
    # 正式发版：打包 + 提交 + 打标签 + 推送 + 更新 About + 建 Release + 传 zip
    pwsh -NoProfile -File scripts/release.ps1

.EXAMPLE
    # 已手工建好 Release，只补传 zip
    pwsh -NoProfile -File scripts/release.ps1 -SkipGit -SkipRelease
#>
[CmdletBinding()]
param(
    # 只打印动作，不修改任何东西
    [switch]$DryRun,
    # 跳过 git 提交/打标签/推送
    [switch]$SkipGit,
    # 跳过创建 Release（若 Release 不存在则只提示命令）
    [switch]$SkipRelease,
    # 跳过更新 GitHub 仓库 About
    [switch]$SkipAbout,
    # 跳过同步到 DSH 的两处安装目录
    [switch]$SkipSync,
    # 代理地址；传空字符串表示直连
    [string]$Proxy = 'http://127.0.0.1:7890',
    # GitHub 令牌；默认依次取 $env:GH_TOKEN、凭据管理器
    [string]$Token,
    # DSH 主目录；默认 %USERPROFILE%\.dsh
    [string]$DshHome = (Join-Path $env:USERPROFILE '.dsh')
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Write-Step([string]$text) { Write-Host ''; Write-Host "==> $text" -ForegroundColor Cyan }
function Write-Ok([string]$text)   { Write-Host "    [OK] $text" -ForegroundColor Green }
function Write-Skip([string]$text) { Write-Host "    [跳过] $text" -ForegroundColor DarkGray }
function Write-Warn2([string]$text){ Write-Host "    [!] $text" -ForegroundColor Yellow }
function Write-Plan([string]$text) { Write-Host "    [将执行] $text" -ForegroundColor Magenta }

# ── 仓库根目录（脚本位于 <repo>/scripts/）──────────────────────────────
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

$proxyArgs = @()
if ($Proxy -ne '') { $proxyArgs = @('-x', $Proxy, '--ssl-no-revoke') }

# ── 1. 读取并校验版本号 ────────────────────────────────────────────────
Write-Step '1/8 校验版本号'
$pkgPath = Join-Path $repoRoot 'package.json'
$pkg = Get-Content -LiteralPath $pkgPath -Raw | ConvertFrom-Json
$version = [string]$pkg.version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "package.json 的 version 不是 x.y.z 形式: '$version'" }
$tag = "v$version"
Write-Ok "package.json version = $version  (标签 $tag)"

$indexPath = Join-Path $repoRoot 'lib\index.js'
$indexText = Get-Content -LiteralPath $indexPath -Raw
$buildMatch = [regex]::Match($indexText, 'buildId\s*=\s*"dsh-session-cleaner v([^"]+)"')
if (-not $buildMatch.Success) { throw 'lib/index.js 里找不到 buildId = "dsh-session-cleaner vX.Y.Z"' }
$buildVersion = $buildMatch.Groups[1].Value
if ($buildVersion -ne $version) {
    throw "版本号不一致：package.json=$version，lib/index.js buildId=v$buildVersion。请先把两处改成同一个版本号。"
}
Write-Ok "lib/index.js buildId = v$buildVersion（与 package.json 一致）"

# ── 2. 打包 zip ───────────────────────────────────────────────────────
Write-Step '2/8 打包发行 zip'
$zipName = "dsh-session-cleaner-$version.zip"
$zipPath = Join-Path $repoRoot $zipName
$stage = Join-Path $env:TEMP "scl-release-stage-$version"
$stageRoot = Join-Path $stage 'dsh-session-cleaner'
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path (Join-Path $stageRoot 'lib') -Force | Out-Null
foreach ($f in 'package.json', 'README.md', 'README.en.md', 'LICENSE', 'cordis.patch.yml') {
    Copy-Item -LiteralPath (Join-Path $repoRoot $f) -Destination $stageRoot -Force
}
Copy-Item -Path (Join-Path $repoRoot 'lib\*') -Destination (Join-Path $stageRoot 'lib') -Force
# 图标与本地化：插件页的图标 / 标题 / 描述依赖它们，必须随发行包一起分发
Copy-Item -LiteralPath (Join-Path $repoRoot 'icon.svg') -Destination $stageRoot -Force
Copy-Item -LiteralPath (Join-Path $repoRoot 'locale')   -Destination $stageRoot -Recurse -Force
Copy-Item -LiteralPath (Join-Path $repoRoot 'assets')   -Destination $stageRoot -Recurse -Force
Copy-Item -LiteralPath (Join-Path $repoRoot 'screenshots.json') -Destination $stageRoot -Force
foreach ($required in 'lib\client.js', 'lib\index.js', 'lib\host-compat.js', 'lib\deletion-lock.js', 'locale\zh.json', 'locale\en.json', 'locale\detail.zh.md', 'locale\detail.en.md', 'icon.svg') {
    if (-not (Test-Path -LiteralPath (Join-Path $stageRoot $required))) { throw "发行包缺少运行文件: $required" }
}
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
Compress-Archive -Path $stageRoot -DestinationPath $zipPath -CompressionLevel Optimal
$sha = (Get-FileHash $zipPath -Algorithm SHA256).Hash
Write-Ok "$zipName  $([math]::Round((Get-Item $zipPath).Length / 1KB, 1)) KB"
Write-Ok "SHA256 = $sha"

# ── 3. 同步到 DSH 的两处安装目录 ───────────────────────────────────────
Write-Step '3/8 同步到 DSH 安装目录'
if ($SkipSync) {
    Write-Skip '按参数要求跳过'
} else {
    $targets = @(
        (Join-Path $DshHome 'profiles\desktop\local\dsh-session-cleaner'),
        (Join-Path $DshHome 'profiles\desktop\node_modules\dsh-session-cleaner')
    )
    foreach ($t in $targets) {
        if (-not (Test-Path $t)) { Write-Warn2 "不存在（跳过）: $t"; continue }
        if ($DryRun) { Write-Plan "覆盖 $t 下的 lib、locale、assets、package.json、README、icon.svg 等发布文件"; continue }
        New-Item -ItemType Directory -Path (Join-Path $t 'lib') -Force | Out-Null
        Copy-Item -Path (Join-Path $repoRoot 'lib\*') -Destination (Join-Path $t 'lib') -Force
        foreach ($dir in 'locale', 'assets') {
            New-Item -ItemType Directory -Path (Join-Path $t $dir) -Force | Out-Null
            Copy-Item -Path (Join-Path $repoRoot "$dir\*") -Destination (Join-Path $t $dir) -Recurse -Force
        }
        foreach ($file in 'package.json', 'cordis.patch.yml', 'icon.svg', 'LICENSE', 'README.md', 'README.en.md', 'screenshots.json') {
            Copy-Item -LiteralPath (Join-Path $repoRoot $file) -Destination (Join-Path $t $file) -Force
        }
        $installed = (Get-Content -LiteralPath (Join-Path $t 'package.json') -Raw | ConvertFrom-Json).version
        Write-Ok "$t  ->  $installed"
    }
}

# ── 4. git 提交、打标签、推送 ──────────────────────────────────────────
Write-Step '4/8 git 提交 / 标签 / 推送'
if ($SkipGit) {
    Write-Skip '按参数要求跳过'
} else {
    $dirty = @(git status --porcelain)
    if ($dirty.Count -eq 0) {
        Write-Ok '没有待提交改动'
    } elseif ($DryRun) {
        Write-Plan "提交 $($dirty.Count) 个文件并推送 main"
    } else {
        git add -A
        git commit -m "release: $tag" | Out-Null
        Write-Ok "已提交: release: $tag"
        git push origin main
        Write-Ok 'main 已推送'
    }
    $tagExists = [bool](git tag -l $tag)
    if ($tagExists) {
        Write-Ok "标签 $tag 已存在（指向 $(git rev-list -n 1 $tag))"
    } elseif ($DryRun) {
        Write-Plan "创建标签 $tag 并推送"
    } else {
        git tag -a $tag -m "dsh-session-cleaner $tag"
        git push origin $tag
        Write-Ok "标签 $tag 已创建并推送"
    }
}

# ── 5. 取得 GitHub 令牌 ────────────────────────────────────────────────
Write-Step '5/8 准备 GitHub 鉴权'
$useGh = $false
if (Get-Command gh -ErrorAction SilentlyContinue) {
    gh auth status *> $null
    if ($LASTEXITCODE -eq 0) { $useGh = $true }
}
if ($useGh) {
    Write-Ok '检测到已登录的 GitHub CLI，用 gh 调用 API'
} else {
    if (-not $Token) { $Token = $env:GH_TOKEN }
    if (-not $Token) {
        try {
            Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class SclCred {
  [DllImport("advapi32.dll", EntryPoint="CredReadW", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern bool CredRead(string target, int type, int flags, out IntPtr credential);
  [DllImport("advapi32.dll", EntryPoint="CredFree")]
  public static extern void CredFree(IntPtr buffer);
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public struct CREDENTIAL {
    public int Flags; public int Type; public IntPtr TargetName; public IntPtr Comment;
    public long LastWritten; public int CredentialBlobSize; public IntPtr CredentialBlob;
    public int Persist; public int AttributeCount; public IntPtr Attributes;
    public IntPtr TargetAlias; public IntPtr UserName;
  }
}
'@ -Language CSharp
            $ptr = [IntPtr]::Zero
            if ([SclCred]::CredRead('git:https://github.com', 1, 0, [ref]$ptr)) {
                $cred = [System.Runtime.InteropServices.Marshal]::PtrToStructure($ptr, [type][SclCred+CREDENTIAL])
                $Token = [System.Runtime.InteropServices.Marshal]::PtrToStringUni($cred.CredentialBlob, $cred.CredentialBlobSize / 2)
                [SclCred]::CredFree($ptr) | Out-Null
            }
        } catch { $Token = $null }
    }
    if ($Token) {
        $env:GH_TOKEN = $Token   # 只放环境变量，绝不打印，也不进命令行
        Write-Ok '令牌已就绪（来自环境变量或 Windows 凭据管理器）'
    } else {
        Write-Warn2 '没拿到令牌：将跳过 Release 创建，只把 zip 留在本地并打印手工操作提示'
    }
}

$repoSlug = 'jackxiao17/dsh-session-cleaner'
$remoteUrl = (git remote get-url origin) 2>$null
if ($remoteUrl -match 'github\.com[:/]([^/]+)/([^/.]+)') { $repoSlug = "$($matches[1])/$($matches[2])" }
Write-Ok "目标仓库: $repoSlug"

# ── 6. 更新仓库 About ──────────────────────────────────────────────────
Write-Step '6/8 更新 GitHub 仓库 About'
$about = [string]$pkg.about
if (-not $about) {
    $about = [string]$pkg.description
    Write-Warn2 'package.json 没有 about 字段，回退用 description（只有中文）'
}
$about = $about.Trim()
if (-not $SkipAbout -and $about.Length -gt 350) { throw "About 超过 GitHub 的 350 字符限制：$($about.Length) 字符" }
if ($about -match '[\r\n]') { throw 'About 不能包含换行' }
$aboutState = '已更新'
if (-not $about) {
    $aboutState = '未更新（无文本）'
    Write-Warn2 'About 与 description 都为空，跳过更新'
} elseif ($SkipAbout) {
    $aboutState = '已跳过（-SkipAbout）'
    Write-Skip '按参数要求跳过'
} elseif ($DryRun) {
    $aboutState = '将更新'
    Write-Plan "把仓库 About 更新为（$($about.Length) 字符）：$about"
} elseif (-not $useGh -and -not $env:GH_TOKEN) {
    $aboutState = '未更新（无令牌）'
    Write-Warn2 '无令牌，跳过 About 更新；请手工把仓库 About 改成：'
    Write-Host "      $about"
} else {
    if ($useGh) {
        gh api --method PATCH "repos/$repoSlug" -f "description=$about" *> $null
        if ($LASTEXITCODE -ne 0) { throw "更新 About 失败（gh api 退出码 $LASTEXITCODE）" }
    } else {
        $aboutFile = Join-Path $env:TEMP "scl-about-$version.json"
        $aboutRespFile = Join-Path $env:TEMP "scl-about-resp-$version.json"
        $aboutPayload = @{ description = $about } | ConvertTo-Json -Depth 3
        [System.IO.File]::WriteAllText($aboutFile, $aboutPayload, (New-Object System.Text.UTF8Encoding($false)))
        $codeA = & curl.exe -sS -o $aboutRespFile -w '%{http_code}' @proxyArgs `
            -X PATCH `
            -H 'User-Agent: dsh-release' -H "Authorization: Bearer $env:GH_TOKEN" `
            -H 'Accept: application/vnd.github+json' -H 'Content-Type: application/json; charset=utf-8' `
            --data-binary "@$aboutFile" "https://api.github.com/repos/$repoSlug"
        if ($codeA -ne '200') {
            $msg = ''
            try { $msg = ([System.IO.File]::ReadAllText($aboutRespFile, [System.Text.Encoding]::UTF8) | ConvertFrom-Json).message } catch { }
            Remove-Item $aboutFile, $aboutRespFile -Force -ErrorAction SilentlyContinue
            throw "更新 About 失败（HTTP $codeA）: $msg"
        }
        Remove-Item $aboutFile, $aboutRespFile -Force -ErrorAction SilentlyContinue
    }
    Write-Ok "About 已更新（$($about.Length) 字符）: https://github.com/$repoSlug"
}

# 该标签的 Release 是否已存在（重跑脚本时给明确提示，不当成失败）
$existingRelease = $null
if (-not $SkipRelease) {
    if ($useGh) {
        $ghOut = gh release view $tag --json url 2>$null
        if ($LASTEXITCODE -eq 0 -and $ghOut) { $existingRelease = @{ html_url = (($ghOut | ConvertFrom-Json).url) } }
    } elseif ($env:GH_TOKEN) {
        $exFile = Join-Path $env:TEMP "scl-release-exists-$version.json"
        $exCode = & curl.exe -sS -o $exFile -w '%{http_code}' @proxyArgs `
            -H 'User-Agent: dsh-release' -H "Authorization: Bearer $env:GH_TOKEN" `
            -H 'Accept: application/vnd.github+json' "https://api.github.com/repos/$repoSlug/releases/tags/$tag"
        if ($exCode -eq '200') {
            $existingRelease = [System.IO.File]::ReadAllText($exFile, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
        }
        Remove-Item $exFile -Force -ErrorAction SilentlyContinue
    }
}

# ── 7. 创建 Release 并上传 zip ─────────────────────────────────────────
Write-Step '7/8 创建 Release 并上传 zip'
$assetUrl = "https://github.com/$repoSlug/releases/download/$tag/$zipName"
if ($SkipRelease) {
    Write-Skip '按参数要求跳过'
} elseif (-not $useGh -and -not $env:GH_TOKEN) {
    Write-Warn2 '无令牌，跳过。可手工在 GitHub 上以标签建 Release 并上传下列文件：'
    Write-Host "      $zipPath"
} elseif ($existingRelease) {
    Write-Warn2 "Release $tag 已存在（$(if ($existingRelease.html_url) { $existingRelease.html_url } else { '见仓库 Releases' })）"
    Write-Warn2 "如需重发请先去 GitHub 删除该 Release，再重跑本脚本：$zipPath"
} elseif ($DryRun) {
    Write-Plan "创建 Release $tag（标题 dsh-session-cleaner $tag）并上传 $zipName"
} else {
    $notesPath = Join-Path $env:TEMP "scl-release-notes-$version.md"
    @(
        "## dsh-session-cleaner $tag"
        ''
        '### 安装'
        "下载下方 ``$zipName`` 解压得到 ``dsh-session-cleaner/`` 文件夹，按 README「安装」小节放入 ``~/.dsh/profiles/desktop/local/`` 并在 profile 的 ``package.json`` 里登记后重启 DSH。"
        '已装用户直接覆盖两处插件目录即可（详见 README「开发与同步」）。'
        ''
        '### 本次更新'
        '- 接入 DSH 0.4 官方 `contextMenus`、Theme token 与 `sessionPersistence.reserveDeletion()` 删除锁；活动会话先做无副作用预检并保留强制删除确认，确认后通过官方 `AgentHandle.dispose()` 关闭再搬移；句柄捕获在进程级 WeakMap 中按 `AgentRegistry` 共享，DSH HMR 或插件重载后仍可使用。'
        '- 完善回收站体验：垃圾桶入口、默认不抢搜索框焦点、搜索区/筛选区分组不拆行、固定宽度下拉与长路径中间省略、“你 / 助手”标签、焦点陷阱/Escape/焦点归还，以及结构化 HTTP 409 的 `forceAvailable` 传递。'
        '- 修复启动对账回滚顺序与失败快照保留、`origin: side` 子会话级联、归档会话任务恢复、原工作区缺失的降级恢复、pending 空白会话提示、批量恢复失败汇总和详情请求竞态。'
        '详见 README「更新记录」。'
        ''
        '### 兼容口径'
        '当前验证基线为 DSH `0.4.0-rc.2`（本机正在运行并逐项复核的宿主版本）；`engines.dsh` 仅声明下限 `>=0.4.0-rc.2`，不设上限。低于下限的 DSH 0.2/0.3 请继续使用 0.8.8；更高版本上按 fail-closed 设计，最坏是功能降级或拒绝操作，不会产生误删。'
        ''
        '### 校验'
        "``SHA256($zipName) = $sha``"
    ) | Set-Content -LiteralPath $notesPath -Encoding utf8

    if ($useGh) {
        gh release create $tag --title "dsh-session-cleaner $tag" --notes-file $notesPath $zipPath
        Write-Ok "Release $tag 已创建并上传"
    } else {
        $api = "https://api.github.com/repos/$repoSlug/releases"
        $payloadFile = Join-Path $env:TEMP "scl-release-body-$version.json"
        $bodyText = [System.IO.File]::ReadAllText($notesPath, [System.Text.Encoding]::UTF8)
        $payload = @{ tag_name = $tag; name = "dsh-session-cleaner $tag"; body = $bodyText; draft = $false; prerelease = $false } | ConvertTo-Json -Depth 4
        [System.IO.File]::WriteAllText($payloadFile, $payload, (New-Object System.Text.UTF8Encoding($false)))

        $respFile = Join-Path $env:TEMP "scl-release-resp-$version.json"
        $code = & curl.exe -sS -o $respFile -w '%{http_code}' @proxyArgs `
            -H 'User-Agent: dsh-release' -H "Authorization: Bearer $env:GH_TOKEN" `
            -H 'Accept: application/vnd.github+json' -H 'Content-Type: application/json; charset=utf-8' `
            --data-binary "@$payloadFile" $api
        $resp = [System.IO.File]::ReadAllText($respFile, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
        if ($code -ne '201') { throw "创建 Release 失败（HTTP $code）: $($resp.message)" }
        $uploadUrl = $resp.upload_url -replace '\{.*$', ''
        Write-Ok "Release 已创建: $($resp.html_url)"

        $assetRespFile = Join-Path $env:TEMP "scl-asset-resp-$version.json"
        $code2 = & curl.exe -sS -o $assetRespFile -w '%{http_code}' @proxyArgs `
            -H 'User-Agent: dsh-release' -H "Authorization: Bearer $env:GH_TOKEN" `
            -H 'Accept: application/vnd.github+json' -H 'Content-Type: application/zip' `
            --data-binary "@$zipPath" "$uploadUrl`?name=$zipName"
        $asset = [System.IO.File]::ReadAllText($assetRespFile, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
        if ($code2 -ne '201') { throw "上传 zip 失败（HTTP $code2）: $($asset.message)" }
        Write-Ok "附件已上传: $($asset.name)  $([math]::Round($asset.size / 1KB, 1)) KB"
        Remove-Item $payloadFile, $respFile, $assetRespFile, $notesPath -Force -ErrorAction SilentlyContinue
    }
}

# ── 8. 结果汇总 ────────────────────────────────────────────────────────
Write-Step '8/8 汇总'
Write-Host "    版本      : $version"
Write-Host "    标签      : $tag"
Write-Host "    发行包    : $zipPath"
Write-Host "    SHA256    : $sha"
Write-Host "    下载直链  : $assetUrl"
Write-Host "    Release   : https://github.com/$repoSlug/releases/tag/$tag"
Write-Host "    About     : $aboutState"
Write-Host ''
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue }
