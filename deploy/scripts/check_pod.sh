#!/usr/bin/env bash
# ============================================================
# 部署后一键自检 - 验证 geo-toolkit Pod 的健康 / 接口 / OSS 存储模式
#
# 用法(三选一):
#   1) Pod 内直接跑(kubectl exec 进去):
#        bash check_pod.sh
#   2) 从外部对 Pod 端口转发后跑:
#        kubectl -n <ns> port-forward deploy/geo-toolkit 14000:4000 &
#        APP_URL=http://127.0.0.1:14000 bash check_pod.sh
#   3) 直接对 Service ClusterIP / 外网域名跑:
#        APP_URL=https://geo.airdoc.com bash check_pod.sh
# ============================================================
set -euo pipefail

APP_URL="${APP_URL:-http://127.0.0.1:4000}"
echo "===================================================="
echo " GEO Toolkit 部署后自检"
echo " 目标: $APP_URL"
echo " 时间: $(date '+%Y-%m-%d %H:%M:%S')"
echo "===================================================="

pass=0
fail=0
check() {
    local name="$1"
    local ok="$2"
    local detail="${3:-}"
    if [ "$ok" = "1" ]; then
        echo "✅ $name${detail:+  | $detail}"
        pass=$((pass+1))
    else
        echo "❌ $name${detail:+  | $detail}"
        fail=$((fail+1))
    fi
}

# ----- 1. 健康检查 -----
echo ""
echo "[1/4] 健康检查 /api/health"
http_code=$(curl -s -o /tmp/geo_health.json -w "%{http_code}" "$APP_URL/api/health" || echo "000")
if [ "$http_code" = "200" ]; then
    check "GET /api/health 返回 200" 1 "$(cat /tmp/geo_health.json)"
else
    check "GET /api/health 返回 200" 0 "实际 http_code=$http_code"
    echo ""
    echo "❌ 服务不可达,后续检查跳过"
    exit 1
fi

# ----- 2. DB 连通(health 里的 ok=true 已代表 SELECT 1 通过)-----
echo ""
echo "[2/4] 数据库连通"
db_ok=$(python3 -c "import json; d=json.load(open('/tmp/geo_health.json')); print('1' if d.get('ok') else '0')" 2>/dev/null || echo "0")
db_name=$(python3 -c "import json; d=json.load(open('/tmp/geo_health.json')); print(d.get('db') or '-')" 2>/dev/null || echo "-")
check "DB SELECT 1 通过" "$db_ok" "db=$db_name"

# ----- 3. 前端 SPA 托管 -----
echo ""
echo "[3/4] 前端 SPA(GET / 应返回 HTML)"
root_code=$(curl -s -o /tmp/geo_root.html -w "%{http_code}" "$APP_URL/" || echo "000")
if [ "$root_code" = "200" ] && grep -qi "<!doctype html\|<html" /tmp/geo_root.html; then
    check "GET / 返回 HTML" 1 "http_code=$root_code"
else
    check "GET / 返回 HTML" 0 "http_code=$root_code(SPA 产物可能未拷入 server/public)"
fi

# ----- 4. 图片资源库接口 + OSS 存储模式 -----
echo ""
echo "[4/4] GET /api/assets(校验列表接口 + 存储模式)"
curl -s "$APP_URL/api/assets" -o /tmp/geo_assets.json
assets_ok=$(python3 -c "import json; d=json.load(open('/tmp/geo_assets.json')); print('1' if 'items' in d else '0')" 2>/dev/null || echo "0")
storages=$(python3 -c "import json; d=json.load(open('/tmp/geo_assets.json')); s=set(x.get('storage') for x in d.get('items',[])); print(','.join(sorted(filter(None,s))) or '(空图库)')" 2>/dev/null || echo "?")
check "资源库列表接口可用" "$assets_ok" "现有图片存储模式: $storages"
if echo "$storages" | grep -q "local"; then
    echo "ℹ️  检测到 local 存储的图片:说明有图片落在 Pod 本地目录(非持久卷,重建即丢)。生产建议全部走 OSS。"
fi

echo ""
echo "===================================================="
echo " 总计: ✅ $pass 通过 / ❌ $fail 失败"
echo "===================================================="

if [ "$fail" -gt "0" ]; then
    exit 1
fi
