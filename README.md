# NeurIPS 2026 论文浏览器

在浏览器中打开 `index.html` 即可使用。搜索、筛选和收藏在本机运行。点击论文标题进入 OpenReview，点击 PDF 在浏览器打开原文。目录只包含标题、作者、摘要、关键词、录用类型、日程和外链。

- [在线论文浏览器](https://stevenzyzhao.github.io/NeurIPS26-Papers/)
- [COLM 2026 原版样式](https://stevenzyzhao.github.io/COLM26-Papers/)

## 浏览

- 按 **Oral / Spotlight / Poster**、研究方向、会场、场次和资源筛选。勾选多个研究方向会匹配其中任一个。
- 可在标题、作者和摘要内搜索。按 `/` 聚焦搜索框，用双引号搜索精确短语。
- 支持卡片、列表、表格、随机阅读、浏览器内收藏和 CSV 导出。CSV 包含当前筛选命中的全部论文。
- 筛选条件保存在网址片段里。本地文件地址只适用于可以访问同一路径的浏览器。

## 数据来源

2026-12-08 生成的目录包含 **7,896 篇**，分别为 **113 Oral、291 Spotlight、7,492 Poster**。论文及录用分类来自公开的 OpenReview 主赛道元数据快照，日程和项目链接由 NeurIPS 官方目录补充。两份数据按 OpenReview forum ID 关联。已有海报和口头报告两条日程的论文只计一次。带「标题匹配」或「候选」的 arXiv 链接沿用镜像的匹配标记。

此次拉取 OpenReview 录用列表时遇到浏览器验证，因此使用可取得的元数据快照。NeurIPS 主赛道总结公布的是 **7,899 篇**，各类型数字也与快照有差异。这里保留快照中的实际记录和录用类型。

- [OpenReview 主赛道](https://openreview.net/group?id=NeurIPS.cc/2026/Conference#tab-accept-oral)
- [公开 OpenReview 元数据镜像](https://huggingface.co/datasets/ai-conferences/NeurIPS2026)
- [NeurIPS 官方论文日程](https://neurips.cc/virtual/2026/papers.html)
- [NeurIPS 主赛道总结](https://blog.neurips.cc/2026/12/04/reflections-on-the-neurips-2026-main-track-review-process/)

## 重建目录

`data.js` 已生成，浏览页面无需安装依赖。重新生成同一来源的快照需要 Python 3.9+ 和 PyArrow。

```sh
python3 -m pip install pyarrow
python3 build_catalog.py
```

也可以通过 `--mirror-file` 和 `--program-file` 使用已有的元数据文件。数据脚本只请求元数据端点。已通过正常方式获得 OpenReview API 访问令牌时，可以在环境中设置 `NEURIPS_OPENREVIEW_TOKEN`，然后以 `python3 build_catalog.py --source openreview` 查询三个录用标签并重建目录。
