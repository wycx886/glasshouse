# Glasshouse · 全屋模型

四层住宅的土建模型网页，供业主在浏览器里核对空间、构件和电梯选型。当前版本 **v20**。

| 看什么 | 链接 |
| --- | --- |
| 全屋模型（首页） | [打开](https://wycx886.github.io/glasshouse/) |
| 四层平面与模型逐空间核对 | [打开](https://wycx886.github.io/glasshouse/05_3D%E5%9C%9F%E5%BB%BA%E6%A8%A1%E5%9E%8B/v20_%E8%AE%BE%E8%AE%A1%E5%B8%88%E6%96%B9%E6%A1%88/%E5%9B%9B%E5%B1%82%E9%80%90%E7%A9%BA%E9%97%B4%E6%A0%B8%E5%AF%B9.html) |
| 整屋土建漫游 | [打开](https://wycx886.github.io/glasshouse/05_3D%E5%9C%9F%E5%BB%BA%E6%A8%A1%E5%9E%8B/v20_%E8%AE%BE%E8%AE%A1%E5%B8%88%E6%96%B9%E6%A1%88/%E5%A7%91%E8%8B%8F%E9%99%A2%E5%AD%90_%E5%9C%9F%E5%BB%BA%E6%BC%AB%E6%B8%B8.html) |
| VP-243 美拉德 · 柔光黑边框（整屋采用） | [打开](https://wycx886.github.io/glasshouse/04_%E7%94%B5%E6%A2%AF%E8%B5%84%E6%96%99/04_%E4%B8%89%E7%BB%B4%E6%A8%A1%E5%9E%8B/VP243_%E6%9F%94%E5%85%89%E9%BB%91/%E7%94%B5%E6%A2%AF%E7%8B%AC%E7%AB%8B%E9%A2%84%E8%A7%88.html) |
| VP-244 提香红 · 麝香褐边框 | [打开](https://wycx886.github.io/glasshouse/04_%E7%94%B5%E6%A2%AF%E8%B5%84%E6%96%99/04_%E4%B8%89%E7%BB%B4%E6%A8%A1%E5%9E%8B/VP244_%E6%8F%90%E9%A6%99%E7%BA%A2/%E7%94%B5%E6%A2%AF%E7%8B%AC%E7%AB%8B%E9%A2%84%E8%A7%88.html) |
| VP-247 竹 | [打开](https://wycx886.github.io/glasshouse/04_%E7%94%B5%E6%A2%AF%E8%B5%84%E6%96%99/04_%E4%B8%89%E7%BB%B4%E6%A8%A1%E5%9E%8B/VP247_%E7%AB%B9/%E7%94%B5%E6%A2%AF%E7%8B%AC%E7%AB%8B%E9%A2%84%E8%A7%88.html) |
| VP-249 峦 | [打开](https://wycx886.github.io/glasshouse/04_%E7%94%B5%E6%A2%AF%E8%B5%84%E6%96%99/04_%E4%B8%89%E7%BB%B4%E6%A8%A1%E5%9E%8B/VP249_%E5%B3%A6/%E7%94%B5%E6%A2%AF%E7%8B%AC%E7%AB%8B%E9%A2%84%E8%A7%88.html) |
| VP-243 美拉德 · 雪山白边框（原选） | [打开](https://wycx886.github.io/glasshouse/04_%E7%94%B5%E6%A2%AF%E8%B5%84%E6%96%99/04_%E4%B8%89%E7%BB%B4%E6%A8%A1%E5%9E%8B/%E4%BE%A7%E7%8E%BB%E7%92%83%E7%BB%86%E5%8C%96%E7%89%88/%E7%94%B5%E6%A2%AF%E7%8B%AC%E7%AB%8B%E9%A2%84%E8%A7%88.html) |
| 平面图 二楼 | [PDF](https://wycx886.github.io/glasshouse/01_%E5%B9%B3%E9%9D%A2%E8%AE%BE%E8%AE%A1%E5%9B%BE/2.pdf) |
| 平面图 一楼 | [PDF](https://wycx886.github.io/glasshouse/01_%E5%B9%B3%E9%9D%A2%E8%AE%BE%E8%AE%A1%E5%9B%BE/1.pdf) |
| 平面图 负一楼 | [PDF](https://wycx886.github.io/glasshouse/01_%E5%B9%B3%E9%9D%A2%E8%AE%BE%E8%AE%A1%E5%9B%BE/-1.pdf) |
| 平面图 负二楼 | [PDF](https://wycx886.github.io/glasshouse/01_%E5%B9%B3%E9%9D%A2%E8%AE%BE%E8%AE%A1%E5%9B%BE/-2.pdf) |

## 目录

| 位置 | 内容 |
| --- | --- |
| `index.html`、`设计工作台.html` | 全屋模型首页，两个文件相同；内页的返回链接指向后者 |
| `工作台资源/` | 首页的脚本、样式、模型数据 `catalog.js` 和缩略图 |
| `05_3D土建模型/v20_设计师方案/` | 当前版本的整屋漫游、逐空间核对页和三张一楼梯厅渲染 |
| `04_电梯资料/04_三维模型/` | 各款电梯的独立三维预览，每款一个目录 |
| `01_平面设计图/` | 四层原始平面 PDF |

目录与项目文件夹保持一致，页内的相对链接因此不用改写。

## 更新方式

本仓库只放生成好的网页，内容由项目里的 `06_建模工具/发布网站.py` 按清单整理，请不要在这里手工增删文件。
Blender 母版、现场照片和合同等资料不在本仓库。
