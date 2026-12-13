#!/bin/bash
# 本地定制(CC Care):一条命令打出 Cindy 定制版 DMG,每一步失败都立即停下。
# 必须在系统 Terminal.app 里运行(CC Care / Cindy / Claude 会话里的 shell 有沙箱,Swift 构建会失败)。
# 用法:bash ~/Documents/cindy/scripts/local/build-mac-dmg.sh
#
# 2026-12-02 教训:`pnpm run package | tail` 会吞掉打包失败(管道结果是 tail 的),补签脚本又把
# 上一次的旧包重新签了一遍,看起来一切正常。所以这里:pipefail、打包前移走旧产物、
# 打包后核对 cindy-source.json 的提交等于 HEAD,不一致就不签名、不出 DMG。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DESKTOP="$ROOT/apps/desktop"
OUT="$DESKTOP/out"
APP="$OUT/Cindy-darwin-arm64/Cindy.app"

fail() { echo "✖ $*" >&2; exit 1; }
step() { echo; echo "==> $*"; }

[ "$(uname -s)" = Darwin ] || fail "只能在 macOS 上运行"
if [ -n "${CINDY_INPUT_HANDOFF_ROUTE:-}" ] || [ -n "${CLAUDECODE:-}" ]; then
  fail "当前在 Cindy / Claude 会话的终端里。请打开系统 Terminal.app 再运行这条命令。"
fi

export PATH="$HOME/.local/opt/node/bin:$HOME/.local/bin:$PATH"
export CINDY_AUTH_REGION=global
export SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk
# 开发流量不走 CC Care 的 Claude 出口,也不带外层会话的设置(见 cc-care-custom-branch.md 第 7 节)。
unset HTTPS_PROXY https_proxy HTTP_PROXY http_proxy ALL_PROXY all_proxy NODE_OPTIONS CLAUDE_CONFIG_DIR CLAUDECODE
# 2026-12-13:上游主进程变大,forge 默认的 8 GB 堆在 Vite 构建 src/main/index.ts 时内存不足,这里给 12 GB。
export NODE_OPTIONS=--max-old-space-size=12288
command -v pnpm >/dev/null || fail "找不到 pnpm(应在 ~/.local/bin)"
[ -d "$SDKROOT" ] || fail "找不到 SDK:$SDKROOT"

cd "$ROOT"
step "检查分支与工作区"
BRANCH="$(git branch --show-current)"
[ "$BRANCH" = custom/cc-care-launcher ] || fail "当前分支是 $BRANCH,应为 custom/cc-care-launcher"
[ -z "$(git status --porcelain --untracked-files=no)" ] || fail "工作区有未提交的改动,先提交或告诉 Agent"
HEAD_FULL="$(git rev-parse HEAD)"
HEAD_SHORT="$(git rev-parse --short=10 HEAD)"
echo "提交:$HEAD_SHORT  $(git log -1 --format=%s)"
node scripts/local/check-cc-care-customization.mjs

step "安装依赖(与锁文件一致)"
pnpm install --frozen-lockfile

step "移走上一次的打包产物,避免误用旧包"
if [ -d "$OUT/Cindy-darwin-arm64" ]; then
  mkdir -p "$OUT/previous"
  rm -rf "$OUT/previous/Cindy-darwin-arm64"
  mv "$OUT/Cindy-darwin-arm64" "$OUT/previous/Cindy-darwin-arm64"
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
LOG="$OUT/package-$STAMP.log"
mkdir -p "$OUT"
step "打包(完整日志:$LOG)"
( cd "$DESKTOP" && pnpm run package ) 2>&1 | tee "$LOG" | tail -n 40
[ -d "$APP" ] || fail "打包没有产出 $APP,看日志:$LOG"

step "核对新包确实来自当前提交"
SOURCE_COMMIT="$(node -e 'console.log(require(process.argv[1]).sourceCommit||"")' "$APP/Contents/Resources/cindy-source.json")"
[ "$SOURCE_COMMIT" = "$HEAD_FULL" ] || fail "包里的提交是 $SOURCE_COMMIT,不是 $HEAD_FULL"
[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$APP/Contents/Info.plist")" = com.xd.cindy ] || fail "Bundle ID 不是 com.xd.cindy"
[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$APP/Contents/Info.plist")" = 0.0.0 ] || fail "版本不是 0.0.0"

step "整包 ad-hoc 签名并校验"
node scripts/local/adhoc-sign-mac.mjs "$APP"
codesign --verify --deep --strict "$APP"
codesign -dv "$APP" 2>&1 | grep -q '^Identifier=com.xd.cindy$' || fail "签名标识不是 com.xd.cindy"

step "生成 DMG"
NAME="Cindy-CC-Care-global-$(date +%Y%m%d)-$HEAD_SHORT-arm64"
DMG="$OUT/$NAME.dmg"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
ditto "$APP" "$STAGE/Cindy.app"
ln -s /Applications "$STAGE/Applications"
rm -f "$DMG" "$DMG.sha256"
hdiutil create -volname "Cindy (CC Care 定制)" -srcfolder "$STAGE" -fs APFS -format UDZO "$DMG" >/dev/null
hdiutil verify "$DMG" >/dev/null
( cd "$OUT" && shasum -a 256 "$NAME.dmg" > "$NAME.dmg.sha256" )

echo
echo "✔ 完成"
echo "  DMG:     $DMG"
echo "  SHA-256: $(cut -d' ' -f1 "$DMG.sha256")"
echo "  提交:    $HEAD_SHORT"
echo "  安装后需重新授权:tccutil reset ScreenCapture com.xd.cindy; tccutil reset Accessibility com.xd.cindy"
