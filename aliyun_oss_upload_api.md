# 阿里云 OSS 上传功能说明文档

> 本文档整理自 eye-ak（Airdoc 盘古后端）项目中阿里云 OSS 的封装实现，供其他项目复用参考。
> 核心封装类：`Air\Package\Oss\OssHandler`（`package/oss/OssHandler.class.php`）

---

## 1. 依赖与整体架构

- **SDK**：`aliyuncs/oss-sdk-php: ^2.3`（Composer 引入，命名空间 `OSS\`）
- **核心类**：`OSS\OssClient`、`OSS\Core\OssException`
- **封装类**：`OssHandler`，全部为静态方法，每次调用**新建** `OssClient`（无长连接复用）
- **凭证**：AK/SK **不硬编码**，运行时经 KMS 凭证管理拉取并缓存
- **配置**：bucket 名、endpoint、CDN 域名以 PHP 常量定义在环境配置文件

架构分三层：
1. 凭证层：`KmsHandler` → 阿里云 KMS 凭证管理（密钥名 `acs/ram/user/oss`）
2. 客户端层：`OssHandler::getOssClient()` 用 AK/SK + endpoint 创建 `OssClient`
3. 业务层：`uploadFile` / `uploadFileByBin` / `uploadFileByUrl` / `deleteObjects` / `getSignUrl` 等

---

## 2. 凭证获取（关键：如何拿 AccessKey）

本项目 AK/SK 通过阿里云 **KMS 凭证管理（Secrets Manager）** 获取，底层链路：

```
ECS RAM Role 临时 token (元数据地址)
  → STS Client
  → KMS getSecretValue('acs/ram/user/oss')
  → 返回 { AccessKeyId, AccessKeySecret }
  → Redis 缓存（默认 86400s；带轮转的降到 7200s；TTL<600s 抢锁提前刷新）
```

```php
// OssHandler::getKeys()
private static function getKeys()
{
    return KmsHandler::getSecretValue('acs/ram/user/oss', '');
    // 返回：['AccessKeyId' => '...', 'AccessKeySecret' => '...']
}
```

> **移植到其他项目时**：如果目标项目没有这套 KMS 体系，可直接改为从配置/环境变量读取固定 AK/SK：
> ```php
> private static function getKeys() {
>     return ['AccessKeyId' => getenv('OSS_AK'), 'AccessKeySecret' => getenv('OSS_SK')];
> }
> ```
> 生产建议使用 RAM 子账号 AK 或 STS 临时凭证，避免主账号 AK 泄漏。

---

## 3. 配置常量

定义位置：`config/{production,common_test,dev}/config.inc.php`（生产与测试值一致）

| 常量 | 值 | 说明 |
|------|-----|------|
| `OSS_BUCKET` | `adc-fundus` | 默认 bucket（眼底图，**私有**） |
| `OSS_ENDPOINT` | `oss-cn-beijing.aliyuncs.com` | 北京 endpoint |
| `OSS_ENDPOINT_SHANGHAI` | `oss-cn-shanghai.aliyuncs.com` | 上海 endpoint（SAT 小票） |
| `IMG_SWITCH_OSS` | `1` | OSS 开关 |
| `IMG_DOMAIN_OSS` | `https://img8.airdoc.com/` | `adc-fundus` 外网 CDN 域名 |
| `IMG_DOMAIN_OSS_VPC` | `http://adc-fundus.oss-cn-beijing-internal.aliyuncs.com/` | `adc-fundus` 内网 VPC 域名 |
| `IMG10_DOMAIN_OSS` | `https://img10.airdoc.com/` | `airdoc-image` 外网域名 |
| `IMG10_DOMAIN_OSS_VPC` | `http://airdoc-image.oss-cn-beijing-internal.aliyuncs.com/` | `airdoc-image` 内网 VPC 域名 |
| `IMG_DOMAIN_OSS_SAT` | `https://airdoc-sat.oss-cn-shanghai.aliyuncs.com/` | `airdoc-sat`（小票 OCR，上海） |
| `IMG_DOMAIN_OSS_SAT_VPC` | `https://oss-cn-shanghai-internal.aliyuncs.com/` | SAT 内网域名 |

**三个 bucket**：
- `adc-fundus`（默认）→ `img8.airdoc.com`（私有，读取需签名）
- `airdoc-image` → `img10.airdoc.com`（大量图片处理/裁剪场景）
- `airdoc-sat` → `airdoc-sat.oss-cn-shanghai.aliyuncs.com`（上海，小票 OCR，私有）

---

## 4. 客户端初始化

```php
private static function getOssClient($isCname = false, $is_shanghai = 0)
{
    try {
        $key_info = self::getKeys();
        $endpoint = $is_shanghai ? OSS_ENDPOINT_SHANGHAI : OSS_ENDPOINT;
        $ossClient = new OssClient(
            $key_info['AccessKeyId'],
            $key_info['AccessKeySecret'],
            $endpoint,
            $isCname   // 是否使用自定义域名 CNAME
        );
    } catch (OssException $e) {
        Logger::error(["[Oss error getOssClient]", $e->getErrorCode(), $e->getErrorMessage(), $e->getMessage()], "oss_error");
        return null;
    }
    return $ossClient;
}
```

---

## 5. 核心上传方法

### 5.1 `uploadFile()` — 本地文件上传

```php
/**
 * @param string $fileName oss 上相对 bucket 的路径（object key）
 * @param string $filePath 上传文件的本地路径
 * @param string $bucket   目标 bucket，默认 OSS_BUCKET
 * @return string|false    成功返回完整可访问 URL，失败返回 false
 */
public static function uploadFile($fileName, $filePath, $bucket = OSS_BUCKET)
{
    $ossFileUrl = $bucket == OSS_BUCKET ? IMG_DOMAIN_OSS . $fileName : IMG10_DOMAIN_OSS . $fileName;
    $ossClient = self::getOssClient();
    try {
        $ossClient->uploadFile($bucket, $fileName, $filePath);
    } catch (OssException $e) {
        Logger::error([...], "oss_error");
        return false;
    }
    return $ossFileUrl;
}
```

### 5.2 `uploadFileByBin()` — 二进制内容上传

```php
/**
 * @param string $fileName object key
 * @param string $bin      文件二进制内容
 * @param string $bucket   目标 bucket
 * @param array  $option   OSS 处理参数（如 x-oss-process）
 * @return string|false    成功返回 URL
 */
public static function uploadFileByBin($fileName, $bin, $bucket = OSS_BUCKET, $option = NULL)
{
    $ossFileUrl = $bucket == OSS_BUCKET ? IMG_DOMAIN_OSS . $fileName : IMG10_DOMAIN_OSS . $fileName;
    $ossClient = self::getOssClient();
    try {
        $ret = $ossClient->putObject($bucket, $fileName, $bin, $option);
    } catch (OssException $e) {
        Logger::error([...], "oss_error");
        return false;
    }
    return $ossFileUrl;
}
```

### 5.3 `uploadFileByUrl()` — 从远程 URL 拉取后上传

```php
/**
 * @param string $fileName object key
 * @param string $url      远程文件 URL
 * @param string $bucket   目标 bucket
 * @param array  $option   OSS 处理参数
 * @param bool   $ret_md5  为 true 时返回 ['url'=>..., 'md5'=>...]
 * @return string|array|false
 */
public static function uploadFileByUrl($fileName, $url, $bucket = OSS_BUCKET, $option = NULL, $ret_md5 = FALSE)
{
    $bin = Utilities::curl($url, [], ['is_post' => 0, 'timeout' => 10, 'need_decode' => 0]);
    if (strlen($bin) < 1000) {   // 内容太小视为拉取失败
        return FALSE;
    }
    $ret = self::uploadFileByBin($fileName, $bin, $bucket, $option);
    if ($ret && $ret_md5) {
        $ret = ['url' => $ret, 'md5' => md5($bin)];
    }
    return $ret;
}
```

### 5.4 `uploadSatFile()` — 上海 SAT 小票专用

```php
public static function uploadSatFile($fileName, $filePath)
{
    $ossFileUrl = IMG_DOMAIN_OSS_SAT . $fileName;
    $ossClient = self::getOssClient(false, 1);   // 第二个参数=1 走上海 endpoint
    try {
        $ossClient->uploadFile('airdoc-sat', $fileName, $filePath);
    } catch (OssException $e) {
        return false;
    }
    return $ossFileUrl;
}
```

### 5.5 `deleteObjects()` — 批量删除

```php
public static function deleteObjects($objects, $bucket = OSS_BUCKET)
{
    // $objects 为 object key 数组
    $ossClient = self::getOssClient();
    try {
        $ossClient->deleteObjects($bucket, $objects);
    } catch (OssException $e) {
        return false;
    }
    return true;
}
```

---

## 6. 私有 bucket 访问：URL 签名

私有 bucket（`adc-fundus`/img8、`airdoc-sat`/img9）读取需生成带签名的临时 URL；`airdoc-image`（img10）内网直读不签名。

```php
/**
 * 生成签名访问 URL（私有 bucket）
 * @param string $url     文件 URL
 * @param int    $timeout 签名有效期（秒），默认 36000
 * @param array  $option  附加 query（如 x-oss-process 图片处理参数）
 * @return string|false
 */
public static function getSignUrl($url, $timeout = 36000, $option = [])
{
    $uinfo = parse_url($url);
    // 已签名直接返回
    if (strpos($url, 'Signature=') && strpos($url, 'Expires=') && strpos($url, 'OSSAccessKeyId')) {
        return $url;
    }
    parse_str($uinfo['query'], $url_option);
    if (is_array($url_option)) {
        $option = array_merge($option, $url_option);
    }
    $bucket = OSS_BUCKET;
    $is_shanghai = 0;
    // 根据 host 判定 bucket
    if (strpos('pre' . $uinfo['host'], substr(IMG10_DOMAIN_OSS, 8, 15))
        || strpos('pre' . $uinfo['host'], substr(IMG10_DOMAIN_OSS_VPC, 8, 30))) {
        // airdoc-image 内网/公网直读，不签名，仅拼接 x-oss-process
        $bucket = 'airdoc-image';
        if (empty($option)) {
            return $uinfo['scheme'] . '://' . $uinfo['host'] . $uinfo['path'] . '?t=20220105';
        } else {
            return $uinfo['scheme'] . '://' . $uinfo['host'] . $uinfo['path'] . '?' . http_build_query($option);
        }
    } elseif (strpos('pre' . $uinfo['host'], substr(IMG_DOMAIN_OSS_SAT, 8, 30))
        || strpos('pre' . $uinfo['host'], 'img9.airdoc.com')) {
        $bucket = 'airdoc-sat';
        $is_shanghai = 1;
    }
    try {
        $ossClient = self::getOssClient(false, $is_shanghai);
        $signedUrl = $ossClient->signUrl($bucket, trim($uinfo['path'], '/'), $timeout, "GET", $option);
    } catch (OssException $e) {
        return false;
    }
    $sign_uinfo = parse_url($signedUrl);
    $uinfo['query'] && $sign_uinfo['query'] .= '&' . $uinfo['query'];
    return $uinfo['scheme'] . '://' . $uinfo['host'] . $uinfo['path'] . '?' . $sign_uinfo['query'];
}
```

---

## 7. 图片处理参数（x-oss-process）

阿里云 OSS 图片处理通过 `x-oss-process` 参数完成，可放在上传 `option` 或 URL query 中。

**裁剪模板**：
```php
public static $method_crop = "image/crop,w_%s,h_%s,x_%s,y_%s/auto-orient,1/quality,q_95/format,jpg";

// 用法：作为 putObject 的 option
$option = [OssClient::OSS_PROCESS => sprintf(self::$method_crop, $w, $h, $x, $y)];
// OssClient::OSS_PROCESS 常量值 = "x-oss-process"
```

**缩放**：
```
x-oss-process=image/resize,m_lfit,h_250,w_250          // 等比缩放不超边
x-oss-process=image/resize,m_lfit,h_{h},w_{w},limit_0  // 允许放大
```

**获取图片信息**（`getSizeInfo()`）：
```php
$url = $url . '?x-oss-process=image/info';
// 返回 { ImageWidth, ImageHeight, FileSize, Format }
```

---

## 8. VPC 内网 / 公网 URL 互转

内网上传/处理走 VPC 域名可省公网流量。

```php
getVpcUrl($url)  // img10.airdoc.com → airdoc-image 内网 VPC 域名
getOutUrl($url)  // 内网 VPC → 外网 img10.airdoc.com
```

---

## 9. object key（上传路径）命名规律

各业务按「业务前缀 + 日期目录 + md5/唯一名」组织 key：

| 场景 | key 规则 |
|------|---------|
| OpenAPI 原图 | `raw/{ymd}/{原文件名}` |
| SAT 小票 | `ocr/{uniqueId}.{ext}` |
| 裂隙灯视频 | `video/slitlamp/{md5}.{ext}` |
| 设备配置 | `afc/config/{原文件名}` |
| 眼底图备份 | `{ymd}/{md5bin}.{ext}` |
| 图片存储抽象层 | `retina/{ymd}/{new_name}` |
| 报告裁剪图 | `crop_report/{ymd}/crop_report_ak_{md5}.jpg` |

---

## 10. 调用示例

```php
use Air\Package\Oss\OssHandler;

// 1) 本地文件上传（默认 bucket）
$file_name = 'raw/' . date('ymd') . '/' . $_FILES['file']['name'];
$url = OssHandler::uploadFile($file_name, $_FILES['file']['tmp_name']);
if (empty($url)) {
    $url = OssHandler::uploadFile($file_name, $_FILES['file']['tmp_name']); // 失败重试一次
}

// 2) 上传到指定 bucket
$url = OssHandler::uploadFile($oss_key, $file_path, 'airdoc-image');

// 3) 二进制上传
$url = OssHandler::uploadFileByBin($oss_key, $binaryContent, 'airdoc-image');

// 4) 从远程 URL 转存
$url = OssHandler::uploadFileByUrl($oss_key, $remoteUrl, 'airdoc-image');

// 5) 生成私有 bucket 签名访问 URL
$signedUrl = OssHandler::getSignUrl($url);

// 6) 删除
OssHandler::deleteObjects([$oss_key], 'airdoc-image');
```

---

## 11. 移植到其他项目的最小实现清单

要在新项目复用，需要准备：

1. **Composer 依赖**：`composer require aliyuncs/oss-sdk-php:^2.3`
2. **凭证获取**：实现 `getKeys()` 返回 `['AccessKeyId'=>..., 'AccessKeySecret'=>...]`（用固定 AK 或 STS）
3. **配置常量/变量**：bucket 名、endpoint、外网访问域名
4. **拷贝核心方法**：`getOssClient()` + `uploadFile()` / `uploadFileByBin()` / `uploadFileByUrl()` / `deleteObjects()` / `getSignUrl()`
5. **日志**：把 `Logger::error(...)` 换成目标项目的日志方式
6. **私有 bucket** 才需要 `getSignUrl()`；公共读 bucket 直接拼域名即可访问

一份不依赖本项目框架的精简版可参考如下：

```php
use OSS\OssClient;
use OSS\Core\OssException;

class SimpleOss
{
    private static $ak       = 'YOUR_ACCESS_KEY_ID';
    private static $sk       = 'YOUR_ACCESS_KEY_SECRET';
    private static $endpoint = 'oss-cn-beijing.aliyuncs.com';
    private static $bucket   = 'your-bucket';
    private static $domain   = 'https://your-cdn-domain/';

    private static function client()
    {
        return new OssClient(self::$ak, self::$sk, self::$endpoint);
    }

    public static function uploadFile($key, $localPath)
    {
        try {
            self::client()->uploadFile(self::$bucket, $key, $localPath);
            return self::$domain . $key;
        } catch (OssException $e) {
            error_log('[OSS] ' . $e->getMessage());
            return false;
        }
    }

    public static function uploadBin($key, $bin, $option = null)
    {
        try {
            self::client()->putObject(self::$bucket, $key, $bin, $option);
            return self::$domain . $key;
        } catch (OssException $e) {
            error_log('[OSS] ' . $e->getMessage());
            return false;
        }
    }

    // 私有 bucket 生成临时签名 URL
    public static function signUrl($key, $timeout = 3600)
    {
        try {
            return self::client()->signUrl(self::$bucket, $key, $timeout, 'GET');
        } catch (OssException $e) {
            return false;
        }
    }
}
```

---

## 附：关键源码文件路径

| 用途 | 路径 |
|------|------|
| OSS 核心封装 | `package/oss/OssHandler.class.php` |
| 凭证获取（KMS） | `package/kms/KmsHandler.class.php` |
| 多存储抽象（七牛/OSS/Azure 路由） | `package/image/ImageStorageHandler.class.php` |
| 签名缓存统一入口 | `package/checklist/helper/RedisImageUrl.class.php` |
| 配置常量 | `config/{production,common_test,dev}/config.inc.php` |
| 调用示例 | `modules/openapi/Img_upload_raw.class.php`、`modules/sat/Upload_receipt.class.php`、`modules/afc/UploadDeviceConfig.class.php`、`modules/image/Img_upload2.class.php` |
