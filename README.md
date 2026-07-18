# DualSubs.Crunchyroll

一个完全独立的 Shadowrocket 模块：拦截 Crunchyroll iOS App 的英文 ASS 字幕，通过 Google Translate 生成中英双语字幕。

本项目不修改、不依赖 DualSubs Universal。

## 安装

Shadowrocket 模块 URL：

```text
https://cdn.jsdelivr.net/gh/bluebearxv/DualSubs.Crunchyroll@main/DualSubs.Crunchyroll.srmodule
```

在 Shadowrocket 中依次打开：

```text
配置
↓
模块
↓
+
↓
URL 导入
```

粘贴上面的 URL，导入并启用模块。

## 使用前准备

1. 在 Shadowrocket 当前配置中启用 HTTPS 解密。
2. 安装并信任 Shadowrocket CA 证书。
3. 确认模块已启用。
4. 打开 Crunchyroll iOS App，播放带英文字幕的视频。

模块仅处理以下已确认链路：

```text
Host: vod-fy-mod.crunchyrollcdn.com
Path: *subtitle-*.ass
Format: ASS
```

MITM 范围为 `*.crunchyrollcdn.com`。

## tvOS Candidate（实验性）

Apple TV 的字幕链路尚未通过真机抓包确认。仓库因此提供一个与稳定版完全隔离的候选模块，用来验证 tvOS 是否请求独立的 ASS、SSA、VTT 或 WebVTT 字幕文件：

```text
https://cdn.jsdelivr.net/gh/bluebearxv/DualSubs.Crunchyroll@main/DualSubs.Crunchyroll.tvOS-Candidate.srmodule
```

候选模块扩大了匹配范围，但不会修改或替代现有的 `DualSubs.Crunchyroll.srmodule`。它仅处理 `vod-*.crunchyrollcdn.com` 下的独立 `.ass`、`.ssa`、`.vtt` 和 `.webvtt` 响应，扩展名不区分大小写并允许查询参数。它不会处理 `m3u8`、`mp4`、`m4s`、`ts` 或 `aac` 清单和媒体分片。

候选脚本会自动识别 ASS/SSA 与 WebVTT，并从 URL 推断 `en`、`ja`、`es`、`pt`、`fr`、`de` 或 `it`；无法判断时使用 Google Translate 的 `auto`。这是测试模块，不代表已经确认 Apple TV 的真实字幕格式。

### Apple TV 真机测试步骤

1. Universal 模块可以保留，但先在 Shadowrocket 中停用当前稳定版 `DualSubs: Crunchyroll`，避免两个响应脚本同时改写字幕。
2. 通过上面的 URL 导入并启用 `DualSubs: Crunchyroll tvOS Candidate`。
3. 开启 Shadowrocket 的 HTTPS 解密，确认 CA 证书已安装并信任，并确认 MITM 主机包含 `*.crunchyrollcdn.com`。
4. 强制退出 Apple TV 上的 Crunchyroll App，然后重新打开。
5. 打开测试用的同一集，优先选择英文或日文字幕，连续播放至少 60 秒。
6. 成功时记录实际命中的 URL、字幕扩展名是 ASS/SSA 还是 VTT/WebVTT，以及是否出现中英双语。
7. 若仍只有英文，先检查 Shadowrocket 日志中候选响应规则是否命中。若未命中，请按“tvOS 未命中单文件 ASS/VTT 候选规则”报告，并保存字幕或 manifest URL 和 `Content-Type`，下一阶段再根据真实样本适配 HLS 字幕 playlist/分片。若已经命中，则记录脚本日志和响应格式，优先排查格式识别或 Google 翻译失败，不要直接判断为 HLS。
8. 测试结束后停用候选模块，并重新启用稳定版，恢复平时使用模式。

## 工作方式

模块只处理 ASS 文件 `[Events]` 中的 `Dialogue:`：

```text
Demon Emperor Arago once emerged from another world
```

返回：

```text
Demon Emperor Arago once emerged from another world\N恶魔皇帝阿拉戈曾经从另一个世界出现
```

其中 `\N` 是 ASS 的换行符。播放器显示为上下两行英文和中文。

脚本会保留：

- `[Script Info]`、`[V4+ Styles]` 和其他 ASS 区块；
- 字体、样式、时间轴、位置和前九个 `Dialogue` 字段；
- 字幕正文中的逗号；
- 原始 `\N`、斜体、粗体和其他 `{...}` ASS 标签。

以下内容不会翻译：

- `Style` 为 `Signs` 的字幕；
- 空字幕；
- 只有 ASS 标签、没有可见英文的字幕。

## 批量翻译与缓存

脚本不会为每条字幕单独请求 Google。它会：

1. 对相同英文字幕去重；
2. 按安全 URL 长度将多条字幕组成批次；
3. 依次请求 Google Translate；
4. 将成功译文写入 Shadowrocket 持久化缓存；
5. 最多保留 500 条最近使用的译文。

翻译接口：

```text
https://translate.googleapis.com/translate_a/single
```

参数为 `client=gtx`、`sl=en`、`tl=zh-CN`、`dt=t`。

## 隐私说明

需要翻译的可见英文字幕文本会发送给 Google Translate。脚本不会保存或发送 Crunchyroll Cookie、账号、请求头或完整播放 URL。

缓存只保存英文文本和对应中文译文，存放在 Shadowrocket 的 `$persistentStore` 中。

## 失败处理

Google 请求失败、返回无效 JSON、批次边界损坏或 ASS 无法安全处理时，脚本会保留原始英文字幕。翻译故障不应阻止视频继续播放。

候选版使用 `$persistentStore` 保存译文缓存和已处理正文的指纹；如果持久化存储不可用或被清空，跨执行的重复追加保护也会随之失效。

Google 的免费 GTX 接口没有稳定性或译文措辞保证，可能遇到限流、网络失败或接口变化。机器翻译结果也可能随时间变化。

## 验证

本仓库使用 Deno 的内置测试器，不需要安装依赖：

```bash
deno task test
deno check Scripts/Crunchyroll.Subtitle.response.js
deno task test:live
```

前两条命令执行离线确定性测试与语法检查；`test:live` 会真实连接 Google Translate。测试覆盖模块格式、ASS 正文逗号、样式过滤、标签与逐行换行符保留、drawing 过滤、批量请求、去重、缓存上限和故障回退。

目标抓包文件名为 `subtitle-494699-en-US-1767648112.ass`。仅凭文件名无法重建其中动态 CDN 路径，公开检索也未找到该完整对象，因此仓库提供的是包含已确认目标句的 Crunchyroll 格式最小 fixture，不宣称保存了完整抓包文件。确定性测试使用固定模拟译文；在线冒烟测试只验证 Google 接口、简体中文输出和批次边界，因为实时机器翻译措辞可能变化。

## 排障

- **字幕完全没有变化**：确认模块已启用、HTTPS 解密已开启并且 CA 证书已安装和信任。
- **只有英文**：Google 接口可能暂时不可达或批次响应无法验证；脚本会安全回退到英文。
- **首次播放较慢**：首次出现的字幕需要联网翻译；缓存命中后不会重复请求。
- **更新没有立即生效**：jsDelivr 可能仍在使用缓存，稍后重新更新模块。

## 卸载

在 Shadowrocket 的“配置 → 模块”中停用或删除 `DualSubs.Crunchyroll`。如不再使用任何 HTTPS 解密模块，可自行关闭 HTTPS 解密；不要在仍使用其他 MITM 模块时误删其证书配置。

## License

[MIT](LICENSE)
