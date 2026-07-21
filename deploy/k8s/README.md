# Kubernetes 部署模板(生产)

`geo-toolkit`(React SPA + Express 后端,单容器)上线的最小可用 K8s manifest 模板。生产环境**所有敏感值都不入仓**。

## 架构

单容器同时提供两类流量,经同一个 Service/Ingress 暴露:

| 路径 | 处理方 |
|:---|:---|
| `/api/*` | Express 业务接口(`server/index.js`) |
| 其余路径 | 前端 SPA(构建产物 `server/public`,由 Express 托管,BrowserRouter fallback) |

## 文件清单

| 文件 | 作用 | 是否含敏感信息 |
|:---|:---|:---|
| `configmap.yaml` | 非敏感配置(DB host/port/库名/用户名、OSS bucket/endpoint/CDN 域名) | 否,可入 git |
| `secret.yaml.example` | Secret **结构模板**(占位符) | 否,可入 git |
| `deployment.yaml` | 应用主体,通过 `envFrom` 同时挂 ConfigMap + Secret | 否 |
| `service.yaml` | ClusterIP,集群内 80 → Pod 4000 | 否 |
| `ingress.yaml` | 对外入口,host=geo.airdoc.com | 否 |

> 真实凭据:由运维在堡垒机/CI 通过 `kubectl create secret` 注入,**不进 yaml、不进 git**。

## 占位符一览

| 占位 | 说明 | 谁填 |
|:---|:---|:---|
| `__NAMESPACE__` | K8s 命名空间 | 运维(如 `fundus-ext-prod`) |
| `__PROD_RDS_HOST__` | 生产 RDS 内网域名 | 运维 |
| `__PROD_DB_USER__` | 生产 DB 用户名 | 运维 |
| `__DB_PASSWORD__` | 生产 DB 密码 | 仅在 secret create 命令现场填,绝不写文件 |
| `__OSS_ACCESS_KEY_ID__` | OSS RAM 子账号 AccessKeyId | 运维 |
| `__OSS_ACCESS_KEY_SECRET__` | OSS RAM 子账号 AccessKeySecret | 运维 |
| `__IMAGE_TAG__` | 镜像 tag(Jenkins 推送格式 `${BRANCH}-${COMMIT}`) | CD 流程 |

## 标准上线流程

### 1. 创建 namespace

```bash
kubectl create namespace <namespace>
```

### 2. 创建 Secret(命令行,真值不落地)

```bash
kubectl -n <namespace> create secret generic geo-toolkit-secret \
  --from-literal=GEO_DB_PASSWORD='<生产 RDS 密码>' \
  --from-literal=OSS_AK='<RAM 子账号 AccessKeyId>' \
  --from-literal=OSS_SK='<RAM 子账号 AccessKeySecret>'
```

> ⚠️ 这条命令本身**不要**写进任何脚本/wiki/聊天记录,运维在堡垒机直接执行。
> 更规范的做法:接入 **阿里云 KMS / Vault / SealedSecrets / external-secrets-operator**。

### 3. 部署应用

把所有 `__XXX__` 替换为真值后:

```bash
kubectl apply -f configmap.yaml
kubectl apply -f deployment.yaml
kubectl apply -f service.yaml
kubectl apply -f ingress.yaml
```

或用 `envsubst` 批量替换占位符 → kubectl apply。团队规范允许时优先用 **kustomize** 或 **helm** 二次封装。

### 4. 验证

```bash
kubectl -n <namespace> rollout status deployment/geo-toolkit
kubectl -n <namespace> logs -l app=geo-toolkit --tail=50
kubectl -n <namespace> exec deploy/geo-toolkit -- curl -s localhost:4000/api/health
```

或用自检脚本:

```bash
kubectl -n <ns> port-forward deploy/geo-toolkit 14000:4000 &
APP_URL=http://127.0.0.1:14000 bash ../scripts/check_pod.sh
```

### 5. 数据库初始化

后端启动时会自动 `ensureDatabaseAndSchema()`(跑 `server/schema.sql`)+ `ensureColumns()`(幂等补列),
因此**首次部署无需手动建表**,只要 DB 账号有建库/建表权限即可。若账号权限受限,可预先手动执行:

```bash
mysql -h <RDS_HOST> -u <DB_USER> -p<DB_PASSWORD> < server/schema.sql
```

## 升级镜像版本

```bash
kubectl -n <namespace> set image deployment/geo-toolkit \
  app=registry-vpc.cn-beijing.aliyuncs.com/airdoc/geo-toolkit:<new-tag>
```

## 应用读取的环境变量

`server/index.js` 与 `server/oss-config.js` 全部走 `process.env`,K8s 注入的 env var 直接生效:

| 来源 | 字段 |
|:---|:---|
| ConfigMap | `NODE_ENV / GEO_SERVER_PORT / GEO_DB_HOST / GEO_DB_PORT / GEO_DB_USER / GEO_DB_NAME / OSS_BUCKET / OSS_ENDPOINT / OSS_REGION / OSS_DOMAIN` |
| Secret | `GEO_DB_PASSWORD / OSS_AK / OSS_SK` |

> OSS 未配置(AK/SK 为空)时,上传接口会**自动回退到 Pod 本地目录**(`server/asset-images`、`server/generated-images`)。
> 这些目录不是持久卷,Pod 重建即丢——**生产必须配置 OSS**,或自行挂 PVC。

镜像不需要任何改动,跨环境(测试/线上)只换 ConfigMap 和 Secret 即可。

## 进阶:模板化建议

| 方案 | 适合 |
|:---|:---|
| **kustomize**(K8s 原生) | 多环境(dev/test/prod)叠 patch,无额外依赖 |
| **Helm Chart** | 团队有 Helm 仓库,版本化发布 |
| **ArgoCD + GitOps** | 模板入仓 + secret 加密(SealedSecrets/SOPS),CI 只负责构建,部署完全声明式 |

本模板停留在 plain manifest 层,运维可按团队规范二次封装。
