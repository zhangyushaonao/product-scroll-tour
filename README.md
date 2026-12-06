# Product Scroll Tour

面向桌面端的酒水饮料商品导览 Skill。用浏览器的实际滚动串起六站商品海报，支持一键播放、暂停、手动接管和重播。每个新项目先确认包装、风格和六站内容，再制作场景小样与定格图。

## 一句话安装（发给 Agent）

打开要使用这个 Skill 的项目，把下面这句话复制给你的 Agent：

> 请从 https://github.com/zhangyushaonao/product-scroll-tour 获取完整的 `product-scroll-tour` Skill，按 README 安装到当前项目中你的客户端对应的技能目录（保留 `SKILL.md` 和 `ipa-beverage/`，不要覆盖现有安装），并核对文件后告诉我安装路径和用法，先不要运行示例或生成素材。

## 安装 Skill

### 手动安装

下面以 **当前项目** 为例。在你准备制作商品导览的项目根目录里运行（需 Git，适用于 macOS / Linux / Windows Git Bash）：

```sh
skill_dir=.agents/skills/product-scroll-tour
mkdir -p "$(dirname "$skill_dir")"
git clone --depth 1 https://github.com/zhangyushaonao/product-scroll-tour.git "$skill_dir"
```

上面的路径适用于 [Codex](https://developers.openai.com/api/reference/cli) 和 [Gemini CLI](https://geminicli.com/docs/cli/skills/)。使用 [Claude Code](https://code.claude.com/docs/en/skills) 时，把第一行的路径换成 `.claude/skills/product-scroll-tour`。其他支持 Agent Skills 的客户端请使用对应的技能目录。

也可以在 GitHub 点击 **Code → Download ZIP**，把解压后的整个目录重命名为 `product-scroll-tour`，放进上述技能目录。这种方式不包含嵌套的 `.git`，适合把 Skill 一起提交到你的项目仓库。不论哪种方式，确认 `SKILL.md` 就在 `product-scroll-tour/` 下一层，旁边是 `ipa-beverage/`；不要只复制单个文件。

重新打开目标项目或启动新会话，再输入：

> 用 product-scroll-tour 做一份桌面端柠檬气泡水导览。先跟我确认包装、风格和六站内容，不要直接出图。

## 模板与示例

- **IPA 六站模板**：`ipa-beverage/` 保留从 IPA 拆解出的六站叙事、滚动轨迹和定格节奏，可用于制作新的酒水饮料导览。本仓库不包含原版 IPA 网站或其素材。
- **Bramble 可运行示例**：同一套模板预装了虚构气泡饮 Bramble 的六站配置和 8 张配套图。无需自行出图，下载后就能在本地体验自动导览。

## 运行 Bramble 示例

从**本仓库根目录**运行；如果你已经按上文安装 Skill，先进入安装目录。需要 Node.js 22.12+（或较新的受支持 LTS）和 npm。

```sh
cd ipa-beverage/assets/site
npm ci
npm run dev -- --host 127.0.0.1
```

用桌面浏览器打开终端显示的本地地址。点击播放，或在地址后加 `?tour=1`。更换产品、文案和图片的方法见 [模板说明](ipa-beverage/assets/site/README.md)。

在 `ipa-beverage/assets/site` 下还可以运行：

```sh
npm run check
npm run build
cd ../../..
node --test ipa-beverage/scripts/guide.test.mjs
```

## 许可

本仓库原创代码和文档采用 [MIT 许可](LICENSE)。Bramble 示例图随仓库提供，用于运行和查看演示，不纳入 MIT 许可。GSAP、字体等第三方依赖沿用各自许可，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
