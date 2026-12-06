# Product Scroll Tour

面向桌面端的酒水饮料商品导览 Skill。用浏览器的实际滚动串起六站商品海报，支持一键播放、暂停、手动接管和重播。每个新项目先确认包装、风格和六站内容，再制作场景小样与定格图。

## 使用 Skill

把整个目录放入支持 Agent Skills 的客户端项目级技能目录，保留 `SKILL.md`、`ipa-beverage/` 和它们的相对位置。以 Codex 为例，入口是 `.agents/skills/product-scroll-tour/SKILL.md`。不要只复制说明文件，工作流、模板和验证脚本都随 Skill 一同使用。

> 用 product-scroll-tour 做一份桌面端柠檬气泡水导览。先跟我确认包装、风格和六站内容，不要直接出图。

## 运行示例

Bramble 是虚构的气泡饮示例，不是实际销售商品。需要 Node.js 22.12+（或较新的受支持 LTS）。

```sh
cd ipa-beverage/assets/site
npm ci
npm run dev -- --host 127.0.0.1
```

在终端给出的本地地址打开页面。点击播放，或在地址后加 `?tour=1`。模板配置与素材替换见 [模板说明](ipa-beverage/assets/site/README.md)。

```sh
npm run check
npm run build
cd ../../..
node --test ipa-beverage/scripts/guide.test.mjs
```

## 许可

本仓库原创代码和文档采用 [MIT 许可](LICENSE)。Bramble 示例图随仓库提供，用于运行和查看演示，不纳入 MIT 许可。GSAP、字体等第三方依赖沿用各自许可，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
