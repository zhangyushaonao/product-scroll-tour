# IPA 酒水饮料六站模板

这是可复制到任意目录的 React、Vite 和 GSAP 静态展示。示例 Bramble 为虚构柑橘草本气泡饮。包装主动跨过六站，在第五站进第一格，第六站落在餐桌上。项目依赖由锁文件固定，图像和字体在运行时全部来自本站。

```sh
npm ci
npm run check
npm run dev -- --host 127.0.0.1
npm run build
npm run preview -- --host 127.0.0.1
```

首页点 ▶ 开始，↻ 重播。使用 01–06 或滚轮手动浏览。`/?tour=1` 等待素材加载后播放一次。`/#flavor` 直达第四站。

## 配置产品

编辑 `site.json`。固定顺序是 `poster / story / mouthfeel / flavor / lineup / pairing`。`title` 是一行或两行数组。每站有 `hold` 和 `travel`（秒），示例提供默认时序。可按允许的范围设置实际项目的阅读时长。颜色位于 `palette`，本地图片放入 `public/media`，并在 `assets` 中配角色和替代文字。

- `hero`、`pour`、`glass` 和 `pairing` 四个键固定。瓶和杯需要 alpha。瓶图配置填像素宽高和可见范围。按真实产品比例渲染。
- `flavor.notes` 按三层品鉴顺序配三张图。适用于风味意象的图应避免被理解成原料表。
- `lineup.package` 写真实主包装规格。仅一款时保持 `lineup.additional: []`；其他真实规格为 `{ asset, label, detail }`，`asset` 需要独立包装图，角色为 `package`。`lineup.detail` 可改为 `null` 或提供细节图。
- `pairingBottle` 是瓶位在餐桌图片里的水平中心、距底部距离与高度，均为百分比。先取一张留出了瓶位的照片，再调到台面位置。
- 用于实际产品时将 `mode` 改为 `production`、更换演示文案和素材，并用技能内的阶段台账记录来源、事实核实和复验证据。示例图的生成提示词在 [original-assets.md](original-assets.md)。

`npm run check` 验配置、六站、素材格式和角色。`npm run build` 生成 `dist/`。替换照片后的可见边界、对齐和正文可读性需要从预览入口实测。
